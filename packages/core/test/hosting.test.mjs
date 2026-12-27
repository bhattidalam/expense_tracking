import assert from 'node:assert/strict';
import test from 'node:test';
import { hasPurchase } from '../src/supabase/dashboard.mjs';
import { syncActions } from '../src/plaid/sync-actions.mjs';

const refund = { account_id: 'a', merchant: 'Shop', category: 'shopping', reporting_date: '2026-06-30', amount_minor: -500 };
const purchase = { ...refund, merchant: 'SHOP', reporting_date: '2026-04-01', amount_minor: 500 };

test('a refund needs a matching purchase in the 90 days before it', () => {
  assert.equal(hasPurchase(refund, [purchase]), true);
  for (const change of [{ account_id: 'b' }, { category: 'food' }, { merchant: 'Other' }, { amount_minor: 499 },
    { reporting_date: '2026-03-31' }, { reporting_date: '2026-07-01' }]) {
    assert.equal(hasPurchase(refund, [{ ...purchase, ...change }]), false);
  }
});

test('a job that keeps being cut off is failed instead of reclaimed', async () => {
  const calls = [];
  const jobs = [{ job_id: 'j', lease_token: 'l', attempt_count: 7 }];
  const db = {
    rpc: async (name, fields) => {
      calls.push([name, fields]);
      return { data: name === 'claim_plaid_sync' ? jobs.splice(0, 1) : true };
    },
  };
  await syncActions(db).drain();
  assert.deepEqual(calls.map(([name]) => name), ['claim_plaid_sync', 'fail_plaid_sync', 'claim_plaid_sync']);
  assert.equal(calls[1][1].p_retryable, false);
});
