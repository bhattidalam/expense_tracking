import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import test from 'node:test';
import { acceptsPublicToken, initialLink, PlaidError } from '../src/plaid/client.mjs';
import { encryptToken, normalizeTransaction, pullSync } from '../src/plaid/sync.mjs';
import { syncActions } from '../src/plaid/sync-actions.mjs';
import { verifiedWebhook } from '../src/plaid/verify-webhook.mjs';

function fixtureEnvironment(context, values) {
  const original = Object.fromEntries(Object.keys(values).map((name) => [name, process.env[name]]));
  Object.assign(process.env, values);
  context.after(() => {
    for (const [name, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
}

const account = {
  account_id: 'test-account', name: 'Fictional chequing', mask: '1234', type: 'depository',
  subtype: 'checking', balances: { available: 22.26, current: 25.11, iso_currency_code: 'CAD' },
};
const transaction = {
  account_id: 'test-account', transaction_id: 'test-transaction', name: 'Fictional market',
  date: '2026-12-01', pending: false, iso_currency_code: 'CAD', amount: 12.34,
  personal_finance_category: { primary: 'FOOD_AND_DRINK', detailed: 'FOOD_AND_DRINK_GROCERIES' },
};
const page = (next_cursor, fields = {}) => ({
  next_cursor, has_more: false, accounts: [], added: [], modified: [], removed: [],
  transactions_update_status: 'HISTORICAL_UPDATE_COMPLETE', ...fields,
});

test('pagination retries from the original cursor and discards a partial attempt', async () => {
  const calls = [];
  const replies = [
    page('invalidated', { has_more: true, added: [{ ...transaction, transaction_id: 'discard' }] }),
    new PlaidError('TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION'),
    page('page-two', { has_more: true, added: [transaction] }),
    page('next', { modified: [{ ...transaction, amount: 17.89 }], removed: [{ transaction_id: 'old' }] }),
  ];
  const pull = await pullSync('fixture', 'original', async (path, body) => {
    if (path === '/accounts/get') return { accounts: [account] };
    calls.push(body.cursor);
    const result = replies.shift();
    if (result instanceof Error) throw result;
    return result;
  });
  assert.deepEqual(calls, ['original', 'invalidated', 'original', 'page-two']);
  assert.equal(pull.p_next_cursor, 'next');
  assert.deepEqual(pull.p_removed_ids, ['old']);
  assert.equal(pull.p_transactions.length, 1);
  assert.equal(pull.p_transactions[0].amount_minor, 1789);
  assert.equal(pull.p_accounts[0].available_balance_minor, 2226);
});

test('an initial empty Plaid response leaves the durable job pending', async () => {
  const pull = await pullSync('fixture', null, async (path, body) => {
    if (path === '/accounts/get') return { accounts: [account] };
    assert.equal(body.cursor, undefined);
    return page('', { transactions_update_status: 'NOT_READY' });
  });
  assert.equal(pull.p_initial_ready, false);
  assert.equal(pull.p_next_cursor, null);
  assert.equal(pull.p_accounts.length, 1);
});

test('normalization recognizes pending links and the signs of purchases, refunds and payments', () => {
  assert.equal(normalizeTransaction(transaction).kind, 'purchase');
  const refund = normalizeTransaction({ ...transaction, amount: -12.34, pending_transaction_id: 'pending' });
  assert.equal(refund.kind, 'refund');
  assert.equal(refund.amount_minor, -1234);
  assert.equal(refund.pending_provider_transaction_id, 'pending');
  assert.equal(normalizeTransaction({
    ...transaction, personal_finance_category: { primary: 'LOAN_PAYMENTS', detailed: 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT' },
  }).kind, 'payment');
  assert.equal(normalizeTransaction({
    ...transaction, personal_finance_category: { primary: 'TRANSFER_OUT' },
  }).kind, 'transfer');
});

test('webhooks require a fresh ES256 signature over the exact raw body hash', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const key = { ...publicKey.export({ format: 'jwk' }), alg: 'ES256', kid: 'test-key' };
  const payload = '{"webhook_type":"TRANSACTIONS","webhook_code":"SYNC_UPDATES_AVAILABLE","item_id":"fictional"}';
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = (iat, signingKey = privateKey) => {
    const header = encode({ alg: 'ES256', kid: key.kid });
    const claims = encode({ iat, request_body_sha256: createHash('sha256').update(payload).digest('hex') });
    const signed = header + '.' + claims;
    const signature = sign('sha256', Buffer.from(signed), { key: signingKey, dsaEncoding: 'ieee-p1363' });
    return signed + '.' + signature.toString('base64url');
  };
  const request = (jwt, body = payload) => new Request('http://127.0.0.1/api/webhooks/plaid', {
    method: 'POST', body, headers: { 'Plaid-Verification': jwt },
  });
  const current = Math.floor(Date.now() / 1000);
  const getKey = async (kid) => { assert.equal(kid, key.kid); return key; };
  const valid = token(current);
  assert.deepEqual(await verifiedWebhook(request(valid), getKey), JSON.parse(payload));
  await assert.rejects(verifiedWebhook(request(valid, payload + ' '), getKey), { status: 401 });
  await assert.rejects(verifiedWebhook(request(token(current - 301)), getKey), { status: 401 });
  const forged = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
  await assert.rejects(verifiedWebhook(request(token(current, forged)), getKey), { status: 401 });
});

test('production Link uses the Canadian Transactions product, selected subtypes and its own hostname', async (context) => {
  fixtureEnvironment(context, {
    PLAID_ENV: 'production',
    PLAID_CLIENT_ID: 'fixture-id',
    PLAID_SECRET: 'fixture-secret',
    PLAID_REDIRECT_URI: 'https://expenses.example.test/',
    PLAID_WEBHOOK_URL: 'https://expenses.example.test/api/webhooks/plaid',
    PLAID_LINK_CUSTOMIZATION_NAME: 'ca-spending',
  });
  const fetchMock = context.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://production.plaid.com/link/token/create');
    assert.equal(JSON.parse(options.body).transactions.days_requested, 730);
    const request = JSON.parse(options.body);
    assert.deepEqual(request.country_codes, ['CA']);
    assert.deepEqual(request.products, ['transactions']);
    assert.deepEqual(request.account_filters, {
      depository: { account_subtypes: ['checking', 'savings'] },
      credit: { account_subtypes: ['credit card'] },
    });
    assert.equal(request.link_customization_name, 'ca-spending');
    assert.equal(request.redirect_uri, 'https://expenses.example.test/');
    assert.equal(request.webhook, 'https://expenses.example.test/api/webhooks/plaid');
    return Response.json({ link_token: 'fixture-link-token' });
  });
  assert.deepEqual(await initialLink('owner-fixture'), { linkToken: 'fixture-link-token' });
  assert.equal(acceptsPublicToken('public-production-fixture'), true);
  assert.equal(acceptsPublicToken('public-sandbox-fixture'), false);
  process.env.PLAID_REDIRECT_URI = 'http://127.0.0.1/';
  await assert.rejects(initialLink('owner-fixture'), { code: 'PLAID_CALLBACK_INVALID' });
  assert.equal(fetchMock.mock.callCount(), 1);
});

test('production sync persists only chequing, savings and credit cards and their transactions', async (context) => {
  fixtureEnvironment(context, { PLAID_ENV: 'production' });
  const credit = { ...account, account_id: 'credit', type: 'credit', subtype: 'credit card' };
  const savings = { ...account, account_id: 'savings', subtype: 'savings' };
  const loan = { ...account, account_id: 'loan', type: 'loan', subtype: 'mortgage' };
  const pull = await pullSync('fixture', null, async (path) => {
    if (path === '/accounts/get') return { accounts: [account, credit, savings, loan] };
    return page('next', { added: [
      transaction,
      { ...transaction, account_id: 'credit', transaction_id: 'credit-item' },
      { ...transaction, account_id: 'savings', transaction_id: 'savings-item' },
      { ...transaction, account_id: 'loan', transaction_id: 'loan-item' },
    ] });
  });
  assert.deepEqual(pull.p_accounts.map((item) => item.provider_account_id), ['test-account', 'credit', 'savings']);
  assert.deepEqual(pull.p_transactions.map((item) => item.provider_transaction_id), ['test-transaction', 'credit-item', 'savings-item']);
});

test('update mode offers new accounts to a healthy bank but only a sign-in to one that needs it', async (context) => {
  fixtureEnvironment(context, {
    PLAID_ENV: 'production', PLAID_CLIENT_ID: 'fixture-id', PLAID_SECRET: 'fixture-secret',
    PLAID_TOKEN_KEY: '0'.repeat(64),
  });
  const sent = [];
  context.mock.method(globalThis, 'fetch', async (url, options) => {
    sent.push(JSON.parse(options.body));
    return Response.json({ link_token: 'fixture-link-token' });
  });
  for (const status of ['connected', 'reauth_required']) {
    const item = { status, encrypted_access_token: encryptToken('fixture-access') };
    const actions = syncActions({ rpc: async () => ({ data: [item] }) });
    await actions.handle(new Request('https://sync/update', { method: 'POST', body: '{"owner":"o","id":"c"}' }));
  }
  assert.deepEqual(sent[0].update, { account_selection_enabled: true });
  assert.deepEqual(sent[0].account_filters.depository.account_subtypes, ['checking', 'savings']);
  assert.equal(sent[1].update, undefined);
  assert.equal(sent[1].account_filters, undefined);
});
