export const categories = [
  { id: 'housing', name: 'Housing', icon: 'home', color: '#f2f2f5' },
  { id: 'groceries', name: 'Groceries', icon: 'basket', color: '#c1c5d1' },
  { id: 'food', name: 'Food & drink', icon: 'coffee', color: '#b8c9d7' },
  { id: 'transport', name: 'Transport', icon: 'car', color: '#939cad' },
  { id: 'shopping', name: 'Shopping', icon: 'bag', color: '#9ea8c4' },
  { id: 'subscriptions', name: 'Subscriptions', icon: 'play', color: '#808a9b' },
  { id: 'other', name: 'Other', icon: 'receipt', color: '#626d86' },
];

export const isMonth = (value) => /^20\d{2}-(0[1-9]|1[0-2])$/.test(value || '');
export const isUuid = (value) => typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
export function isDate(value) {
  return typeof value === 'string' && isMonth(value.slice(0, 7)) &&
    /^20\d{2}-\d{2}-[0-3]\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

export function monthOffset(month, offset) {
  const date = new Date(month + '-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

export function calendarDate(timeZone = 'America/Toronto') {
  return new Intl.DateTimeFormat('sv-SE', { timeZone }).format(new Date());
}

export const activityLabels = {
  payment: 'Credit card payment', transfer: 'Transfer', refund: 'Refund',
  income: 'Income', other: 'Other activity',
};

const cardCreditDescription = /^(?:(?:ONLINE(?: BANKING)?|MOBILE|AUTOMATIC|AUTOMATED|PRE AUTHORIZED) )?PAYMENT(?: THANK YOU| RECEIVED| FROM (?:CHEQUING|CHECKING)(?: ACCOUNT)?)?(?: \d{4})?$/;
const cardPaymentDescription = /^(?:(?:ONLINE(?: BANKING)?|MOBILE|AUTOMATIC|AUTOMATED|PRE AUTHORIZED|BILL) )?(?:PAYMENT (?:TO |FOR )?(?:(?:RBC(?: ROYAL BANK)?|ROYAL BANK) )?(?:CREDIT CARD|VISA|MASTERCARD|MASTER CARD)|(?:(?:RBC(?: ROYAL BANK)?|ROYAL BANK) )?(?:CREDIT CARD|VISA|MASTERCARD|MASTER CARD) (?:BILL )?PAYMENT)(?: \d{4})?$/;

// Apply the same rules to previously imported activity and new reporting reads.
export function reportingActivity(record, account) {
  if (record.source !== 'plaid' || !account) return record;
  const name = record.merchant.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const cardCredit = account.type === 'credit' && record.amount_minor < 0 && cardCreditDescription.test(name);
  if (cardCredit || cardPaymentDescription.test(name)) return { ...record, kind: 'payment' };
  return record;
}

export function balances(accounts) {
  const chequing = accounts.filter((account) => account.currency === 'CAD' && account.type === 'depository' && account.subtype === 'checking');
  return chequing.length && chequing.every((account) => Number.isSafeInteger(account.available_balance_minor))
    ? chequing.reduce((sum, account) => sum + account.available_balance_minor, 0)
    : null;
}

export function creditBalance(accounts) {
  const cards = accounts.filter((account) => account.currency === 'CAD' && account.type === 'credit');
  return cards.length && cards.every((account) => Number.isSafeInteger(account.current_balance_minor))
    ? cards.reduce((sum, account) => sum + account.current_balance_minor, 0)
    : null;
}

// Null when there is no savings account or a balance is missing, so a partial total is never shown.
export function savingsBalance(accounts) {
  const savings = accounts.filter((account) => account.currency === 'CAD' && account.type === 'depository' && account.subtype === 'savings');
  return savings.length && savings.every((account) => Number.isSafeInteger(account.current_balance_minor))
    ? savings.reduce((sum, account) => sum + account.current_balance_minor, 0)
    : null;
}

// The figures for one month, from posted purchases and refunds sorted newest first.
export function monthReport(expenses, month, earliest, showTrend) {
  const byMonth = new Map();
  for (const entry of expenses) {
    const key = entry.reporting_date.slice(0, 7);
    if (!byMonth.has(key)) byMonth.set(key, []);
    byMonth.get(key).push(entry);
  }
  const current = byMonth.get(month) || [];
  const prior = byMonth.get(monthOffset(month, -1));
  const previous = prior ? summarize(prior) : null;
  const trend = showTrend ? Array.from({ length: 6 }, (_, index) => monthOffset(month, index - 5))
    .filter((key) => key >= earliest)
    .map((key) => ({ month: key, net: summarize(byMonth.get(key) || []).net })) : [];
  return {
    ...summarize(current), priorNet: previous?.net ?? null, priorBreakdown: previous?.breakdown ?? null,
    recent: current.slice(0, 6), trend,
  };
}

export function summarize(records) {
  const daily = {};
  const breakdown = Object.fromEntries(categories.map(({ id }) => [id, 0]));
  let net = 0;
  let count = 0;
  let purchaseTotal = 0;
  for (const record of records) {
    if (record.kind !== 'purchase' && record.kind !== 'refund') continue;
    const amount = Number(record.amount_minor);
    net += amount;
    daily[record.reporting_date] = (daily[record.reporting_date] ?? 0) + amount;
    const category = Object.hasOwn(breakdown, record.category) ? record.category : 'other';
    breakdown[category] += amount;
    if (record.kind === 'purchase') {
      count++;
      purchaseTotal += amount;
    }
  }
  return { net, daily, breakdown, count, average: count ? Math.round(purchaseTotal / count) : 0 };
}
