import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { PlaidError, plaid, supportsAccount } from './client.mjs';

const mutation = 'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION';

function tokenKey() {
  const value = process.env.PLAID_TOKEN_KEY || '';
  if (!/^[0-9a-f]{64}$/i.test(value)) throw new Error('PLAID_TOKEN_KEY must be 32 bytes in hex.');
  return Buffer.from(value, 'hex');
}

export function encryptToken(token) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', tokenKey(), iv);
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.');
}

export function decryptToken(value) {
  const [version, iv, tag, data] = value.split('.');
  if (version !== 'v1') throw new Error('Unsupported encrypted token format.');
  const decipher = createDecipheriv('aes-256-gcm', tokenKey(), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
}

function minor(amount, currency) {
  if (amount == null) return null;
  const decimals = currency ? new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits : 2;
  const magnitude = Math.round((Math.abs(amount) + Number.EPSILON) * 10 ** decimals);
  if (!Number.isSafeInteger(magnitude)) throw new Error('Plaid returned an unsupported amount.');
  return Math.sign(amount) * magnitude;
}

function classification(transaction) {
  const { primary = '', detailed = '' } = transaction.personal_finance_category || {};
  const payment = detailed === 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT';
  const transfer = primary === 'TRANSFER_IN' || primary === 'TRANSFER_OUT';
  const category = detailed === 'FOOD_AND_DRINK_GROCERIES' ? 'groceries'
    : primary === 'FOOD_AND_DRINK' ? 'food'
    : primary === 'TRANSPORTATION' ? 'transport'
    : primary === 'GENERAL_MERCHANDISE' ? 'shopping'
    : primary === 'RENT_AND_UTILITIES' ? 'housing'
    : detailed === 'ENTERTAINMENT_TV_AND_MOVIES' ? 'subscriptions' : 'other';
  const kind = payment ? 'payment' : transfer ? 'transfer' : primary === 'INCOME' ? 'income'
    : transaction.amount > 0 ? 'purchase'
    : transaction.amount < 0 && primary && primary !== 'OTHER' && primary !== 'LOAN_PAYMENTS' ? 'refund' : 'other';
  return { category, kind };
}

export function normalizeAccount(account, observedAt) {
  const currency = account.balances.iso_currency_code ?? null;
  return {
    provider_account_id: account.account_id, name: account.name, mask: account.mask,
    type: account.type, subtype: account.subtype, currency,
    available_balance_minor: minor(account.balances.available, currency),
    current_balance_minor: minor(account.balances.current, currency),
    balance_at: account.balances.last_updated_datetime || observedAt,
  };
}

export function normalizeTransaction(transaction) {
  const currency = transaction.iso_currency_code ?? null;
  return {
    provider_transaction_id: transaction.transaction_id, provider_account_id: transaction.account_id,
    pending_provider_transaction_id: transaction.pending_transaction_id ?? null,
    reporting_date: transaction.date, amount_minor: minor(transaction.amount, currency), currency,
    merchant: transaction.merchant_name?.trim() || transaction.name?.trim() || 'Unknown merchant',
    pending: transaction.pending, ...classification(transaction),
  };
}

async function collectPages(accessToken, originalCursor, callPlaid) {
  const transactions = new Map();
  const removed = new Set();
  const cursors = new Set([originalCursor || '']);
  const accounts = new Map();
  let nextCursor = originalCursor || '';
  let status;
  let hasMore;
  do {
    const page = await callPlaid('/transactions/sync', {
      access_token: accessToken, ...(nextCursor ? { cursor: nextCursor } : {}),
      count: 500,
    });
    for (const account of page.accounts || []) accounts.set(account.account_id, account);
    for (const transaction of [...page.added, ...page.modified]) {
      transactions.set(transaction.transaction_id, transaction);
      removed.delete(transaction.transaction_id);
    }
    for (const transaction of page.removed) {
      removed.add(transaction.transaction_id);
      transactions.delete(transaction.transaction_id);
    }
    nextCursor = page.next_cursor;
    status = page.transactions_update_status || status;
    hasMore = page.has_more;
    if (hasMore && cursors.has(nextCursor)) throw new PlaidError('SYNC_CURSOR_REPEATED');
    cursors.add(nextCursor);
  } while (hasMore);

  return { nextCursor, status, accounts, transactions, removed };
}

export async function pullSync(accessToken, originalCursor, callPlaid = plaid) {
  let batch;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      batch = await collectPages(accessToken, originalCursor, callPlaid);
      break;
    } catch (error) {
      if (error.code !== mutation || attempt === 2) throw error;
    }
  }
  const { accounts } = await callPlaid('/accounts/get', { access_token: accessToken });
  for (const account of accounts) batch.accounts.set(account.account_id, account);
  if (process.env.PLAID_ENV === 'production') {
    for (const [id, account] of batch.accounts) {
      if (!supportsAccount(account)) batch.accounts.delete(id);
    }
  }
  const observedAt = new Date().toISOString();
  return {
    p_next_cursor: batch.nextCursor || originalCursor || null,
    p_accounts: [...batch.accounts.values()].map((account) => normalizeAccount(account, observedAt)),
    p_transactions: [...batch.transactions.values()]
      .filter((transaction) => process.env.PLAID_ENV !== 'production' || batch.accounts.has(transaction.account_id))
      .map(normalizeTransaction),
    p_removed_ids: [...batch.removed],
    p_initial_ready: batch.status === 'HISTORICAL_UPDATE_COMPLETE',
  };
}
