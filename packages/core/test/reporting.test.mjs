import assert from 'node:assert/strict';
import test from 'node:test';
import { reportingActivity, summarize } from '../src/reporting.mjs';

const credit = { type: 'credit' };
const chequing = { type: 'depository' };
const entry = (merchant, amount_minor, kind = 'purchase', source = 'plaid') => ({
  merchant, kind, source, amount_minor, reporting_date: '2026-11-05', category: 'other',
});

test('legacy payment entries stay visible and neither side changes net spending', () => {
  const debit = reportingActivity(entry('BILL PAYMENT - RBC VISA', 12500), chequing);
  const creditEntry = reportingActivity(entry('PAYMENT - THANK YOU', -12500, 'refund'), credit);
  const purchase = reportingActivity(entry('Local Cafe', 2500), credit);
  const refund = reportingActivity(entry('Local Cafe', -400, 'refund'), credit);
  assert.equal(debit.kind, 'payment');
  assert.equal(creditEntry.kind, 'payment');
  const report = summarize([debit, creditEntry, purchase, refund]);
  assert.equal(report.net, 2100);
  assert.equal(report.daily['2026-11-05'], 2100);
  assert.equal(report.count, 1);
});

test('generic payments and merchant refunds are not reclassified', () => {
  assert.equal(reportingActivity(entry('Online payment', 4000), chequing).kind, 'purchase');
  assert.equal(reportingActivity(entry('VISA Gift Card Shop', 4000), chequing).kind, 'purchase');
  assert.equal(reportingActivity(entry('Bookstore', -4000, 'refund'), credit).kind, 'refund');
  assert.equal(reportingActivity(entry('Payment - Thank You', -4000, 'refund', 'manual'), credit).kind, 'refund');
});
