import assert from 'node:assert/strict';
import test from 'node:test';
import { monthReport, reportingActivity, savingsBalance, summarize } from '../src/reporting.mjs';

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

test('a month report compares with the month before and only counts savings that are complete', () => {
  const on = (reporting_date, amount_minor) => ({ ...entry('Shop', amount_minor), reporting_date, category: 'food' });
  const report = monthReport([on('2026-11-03', 900), on('2026-10-20', 1200)], '2026-11', '2026-10', true);
  assert.equal(report.net, 900);
  assert.equal(report.priorNet, 1200);
  assert.equal(report.priorBreakdown.food, 1200);
  assert.deepEqual(report.trend, [{ month: '2026-10', net: 1200 }, { month: '2026-11', net: 900 }]);
  assert.equal(monthReport([], '2026-11', '2026-11', false).priorBreakdown, null);
  const savings = { type: 'depository', subtype: 'savings', currency: 'CAD', current_balance_minor: 5000 };
  assert.equal(savingsBalance([savings]), 5000);
  assert.equal(savingsBalance([savings, { ...savings, current_balance_minor: null }]), null);
  assert.equal(savingsBalance([]), null);
});
