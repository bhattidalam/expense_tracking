import { RequestError } from '../http.mjs';
import { balances, calendarDate, categories, creditBalance, isDate, isMonth, isUuid, monthOffset, monthReport, reportingActivity } from '../reporting.mjs';

const transactionFields = 'id,account_id,reporting_date,amount_minor,currency,merchant,category,pending,kind,source';
const accountFields = 'id,connection_id,name,mask,type,subtype,currency,available_balance_minor,current_balance_minor,balance_at';
const sortedTransactions = (query) => query.order('reporting_date', { ascending: false }).order('id', { ascending: false });

async function checked(result) {
  const { data, error } = await result;
  if (error) throw error;
  return data;
}

async function reportingDate(db) {
  const profile = await checked(db.from('profiles').select('time_zone').maybeSingle());
  return calendarDate(profile?.time_zone || undefined);
}

export async function listAccounts(db) {
  const [accounts, connections] = await Promise.all([
    checked(db.from('accounts').select(accountFields).order('name').order('id')),
    checked(db.from('connection_statuses').select('id,institution_name,status,last_successful_sync_at').order('institution_name')),
  ]);
  return { accounts, connections };
}

function monthQuery(query, month) {
  return query.gte('reporting_date', month + '-01').lt('reporting_date', monthOffset(month, 1) + '-01');
}

function after(query, cursor) {
  if (!cursor) return query;
  const [date, id] = cursor.split('~');
  if (!isDate(date) || !isUuid(id) || cursor !== date + '~' + id) {
    throw new RequestError(400, 'The transaction cursor is invalid.');
  }
  return query.or('reporting_date.lt.' + date + ',and(reporting_date.eq.' + date + ',id.lt.' + id + ')');
}

const cursorFor = (record) => record.reporting_date + '~' + record.id;

function merchantPattern(merchant) {
  return merchant.replace(/[\\%_*]/g, '\\$&');
}

async function flagManualDuplicates(db, records) {
  const manual = records.filter((record) => record.source === 'manual' && record.account_id);
  if (!manual.length) return records;
  const matches = await checked(db.from('transactions').select('account_id,reporting_date,amount_minor,merchant')
    .eq('source', 'plaid').eq('kind', 'purchase').eq('pending', false).eq('currency', 'CAD')
    .in('account_id', [...new Set(manual.map((record) => record.account_id))])
    .in('reporting_date', [...new Set(manual.map((record) => record.reporting_date))])
    .in('amount_minor', [...new Set(manual.map((record) => record.amount_minor))]));
  const duplicateKey = (record) => JSON.stringify([
    record.account_id, record.reporting_date, record.amount_minor, record.merchant.trim().toLocaleLowerCase('en-CA'),
  ]);
  const keys = new Set(matches.map(duplicateKey));
  return records.map((record) => record.source === 'manual' && keys.has(duplicateKey(record))
    ? { ...record, possibleDuplicate: true }
    : record);
}

const refundWindowStart = (date) => {
  const start = new Date(date + 'T00:00:00Z');
  start.setUTCDate(start.getUTCDate() - 90);
  return start.toISOString().slice(0, 10);
};

// A refund counts when the same account and merchant had a large enough purchase in the 90 days before it.
export function hasPurchase(refund, purchases) {
  const start = refundWindowStart(refund.reporting_date);
  const merchant = refund.merchant.toLocaleLowerCase('en-CA');
  return purchases.some((purchase) => purchase.account_id === refund.account_id &&
    purchase.category === refund.category && purchase.merchant.toLocaleLowerCase('en-CA') === merchant &&
    purchase.reporting_date >= start && purchase.reporting_date <= refund.reporting_date &&
    purchase.amount_minor >= -refund.amount_minor);
}

// Refunds are matched oldest first, and each one uses up that much of a purchase.
export function matchedRefunds(refunds, purchases) {
  const left = purchases.map((purchase) => ({ ...purchase })).sort((a, b) => a.amount_minor - b.amount_minor);
  const matched = new Set();
  for (const refund of [...refunds].sort((a, b) => a.reporting_date.localeCompare(b.reporting_date))) {
    const purchase = left.find((candidate) => hasPurchase(refund, [candidate]));
    if (!purchase) continue;
    purchase.amount_minor += refund.amount_minor;
    matched.add(refund.id);
  }
  return matched;
}

// One paged query for all refunds, to stay within the calls a Worker may make per request.
// It reaches further back than the refunds shown, so earlier refunds use up their purchases first.
async function matchRefunds(db, records) {
  const refunds = records.filter((record) => record.kind === 'refund' && record.account_id);
  const history = [];
  let earliest;
  if (refunds.length) {
    const dates = refunds.map((refund) => refund.reporting_date).sort();
    earliest = refundWindowStart(dates[0]);
    let cursor;
    for (;;) {
      const query = db.from('transactions').select('id,account_id,merchant,category,reporting_date,amount_minor,kind')
        .in('kind', ['purchase', 'refund']).eq('pending', false).eq('currency', 'CAD').eq('source', 'plaid')
        .in('account_id', [...new Set(refunds.map((refund) => refund.account_id))])
        .gte('reporting_date', refundWindowStart(earliest)).lte('reporting_date', dates.at(-1));
      const page = await checked(sortedTransactions(after(query, cursor)).limit(1000));
      history.push(...page);
      if (page.length < 1000) break;
      cursor = cursorFor(page.at(-1));
    }
  }
  const competing = history.filter((record) => record.kind === 'refund' && record.reporting_date >= earliest);
  const byId = new Map([...competing, ...refunds].map((refund) => [refund.id, refund]));
  const matched = matchedRefunds([...byId.values()], history.filter((record) => record.kind === 'purchase'));
  return records.filter((record) => record.kind !== 'refund' || matched.has(record.id));
}

function getMonth(search, fallback) {
  const month = search.get('month') || fallback;
  if (!isMonth(month)) throw new RequestError(400, 'Choose a valid reporting month.');
  return month;
}

function getAccount(search) {
  const account = search.get('account') || null;
  if (account && !isUuid(account)) throw new RequestError(400, 'Choose a valid account.');
  return account;
}

function classifyRows(records, accounts) {
  const byId = new Map(accounts.map((account) => [account.id, account]));
  return records.map((record) => reportingActivity(record, byId.get(record.account_id)));
}

export async function listTransactions(db, search) {
  const month = getMonth(search, search.get('month') ? null : (await reportingDate(db)).slice(0, 7));
  const account = getAccount(search);
  const category = search.get('category');
  const merchant = (search.get('query') || '').trim();
  if (category && !categories.some(({ id }) => id === category)) throw new RequestError(400, 'Choose a valid category.');
  if (merchant.length > 160) throw new RequestError(400, 'Search text is too long.');
  let query = monthQuery(db.from('transactions').select(transactionFields), month);
  if (account) query = query.eq('account_id', account);
  if (category) query = query.eq('category', category);
  if (merchant) query = query.ilike('merchant', '%' + merchantPattern(merchant) + '%');
  const [records, accounts] = await Promise.all([
    checked(sortedTransactions(after(query, search.get('cursor'))).limit(51)),
    checked(db.from('accounts').select('id,type')),
  ]);
  const transactions = await flagManualDuplicates(db, classifyRows(records.slice(0, 50), accounts));
  return { transactions, nextCursor: records.length > 50 ? cursorFor(transactions.at(-1)) : null };
}

async function reportRows(db, firstMonth, lastMonth, account) {
  const records = [];
  let cursor;
  for (;;) {
    // Build a fresh query each time so the prior page's cursor cannot accumulate.
    const query = db.from('transactions').select(transactionFields)
      .gte('reporting_date', firstMonth + '-01').lt('reporting_date', monthOffset(lastMonth, 1) + '-01')
      .eq('currency', 'CAD').eq('pending', false).in('kind', ['purchase', 'refund']);
    if (account) query.eq('account_id', account);
    const page = await checked(sortedTransactions(after(query, cursor)).limit(500));
    records.push(...page);
    if (page.length < 500) return records;
    cursor = cursorFor(page.at(-1));
  }
}

// Every month from the first transaction to the latest, using two queries however long the history is.
async function monthOptions(db, current, account) {
  const edge = (ascending) => {
    const query = db.from('transactions').select('reporting_date');
    if (account) query.eq('account_id', account);
    return checked(query.order('reporting_date', { ascending }).limit(1).maybeSingle());
  };
  const [first, last] = await Promise.all([edge(true), edge(false)]);
  const earliest = first?.reporting_date.slice(0, 7) || current;
  const latest = last && last.reporting_date.slice(0, 7) > current ? last.reporting_date.slice(0, 7) : current;
  const months = [];
  for (let month = latest; month >= earliest && month > '2000-01'; month = monthOffset(month, -1)) months.push(month);
  return months.includes(current) ? months : [current, ...months];
}

export async function overview(db, search) {
  const today = await reportingDate(db);
  const month = getMonth(search, today.slice(0, 7));
  const account = getAccount(search);
  const showTrend = search.get('trend') === '1';
  const [rows, wallet, months] = await Promise.all([
    reportRows(db, monthOffset(month, showTrend ? -5 : -1), month, account),
    listAccounts(db),
    monthOptions(db, today.slice(0, 7), account),
  ]);
  const classified = classifyRows(rows, wallet.accounts).filter(({ kind }) => kind === 'purchase' || kind === 'refund');
  const expenses = await matchRefunds(db, classified);
  return {
    month, today, months, account, wallet, available: balances(wallet.accounts),
    cardBalance: creditBalance(wallet.accounts), ...monthReport(expenses, month, months.at(-1), showTrend),
  };
}

// Linking a bank again would import every account and transaction a second time.
export function alreadyConnected({ accounts, connections }, institution, linking) {
  return connections.some((connection) => {
    if (connection.institution_name !== institution || connection.status === 'disconnecting') return false;
    const existing = accounts.filter(({ connection_id: id }) => id === connection.id);
    // Still importing, so there is nothing to compare with yet.
    if (!existing.length) return true;
    return linking.some((account) => existing.some((other) => other.subtype === account?.subtype &&
      (account.mask ? other.mask === account.mask : other.name === account.name)));
  });
}

export async function manualPurchase(db, owner, body) {
  const { accountId, date, cents, category, idempotencyKey } = body;
  const merchant = typeof body.merchant === 'string' && body.merchant.trim();
  if (!merchant || merchant.length > 80 || !Number.isSafeInteger(cents) || cents < 1 || cents > 99999999 ||
      !isDate(date) || !isUuid(accountId) || !isUuid(idempotencyKey) || !categories.some(({ id }) => id === category)) {
    throw new RequestError(400, 'Enter a CAD amount, merchant, date, category and account.');
  }
  const duplicate = async () => {
    const row = await checked(db.from('transactions').select(transactionFields)
      .eq('owner_id', owner).eq('idempotency_key', idempotencyKey).maybeSingle());
    if (!row) return null;
    if (row.account_id !== accountId || row.reporting_date !== date || row.amount_minor !== cents ||
        row.merchant !== merchant || row.category !== category) {
      throw new RequestError(409, 'This purchase key is already in use.');
    }
    return { id: row.id };
  };

  const existing = await duplicate();
  if (existing) return existing;
  const [today, account] = await Promise.all([
    reportingDate(db),
    checked(db.from('accounts').select('id').eq('id', accountId).eq('currency', 'CAD').maybeSingle()),
  ]);
  if (date > today) throw new RequestError(400, 'Choose today or an earlier date.');
  if (!account) throw new RequestError(404, 'That CAD account is unavailable.');
  const { data, error } = await db.from('transactions').insert({
    owner_id: owner, account_id: accountId, reporting_date: date, amount_minor: cents,
    currency: 'CAD', merchant, category, pending: false, kind: 'purchase', source: 'manual',
    idempotency_key: idempotencyKey,
  }).select('id').single();
  if (error?.code === '23505') {
    const raced = await duplicate();
    if (raced) return raced;
  }
  if (error) throw error;
  return data;
}
