// Made-up data behind /demo. It answers the same requests as the API, so the demo shows the real screens.
import { balances, creditBalance, monthOffset, monthReport } from '@expense/core/reporting.mjs';

// The workspace only accepts account filters shaped like real ids.
const ids = Object.fromEntries(['chequing', 'savings', 'one', 'two']
  .map((name, index) => [name, '00000000-0000-4000-8000-00000000000' + (index + 1)]));
const account = (id, name, mask, type, subtype, connection, available, current) => ({
  id: ids[id], connection_id: 'demo-' + connection, name, mask, type, subtype, currency: 'CAD',
  available_balance_minor: available, current_balance_minor: current,
});

// merchant, category, cents, day of month, account
const monthly = [
  ['Maple Residences', 'housing', 125000, 1, 'chequing'],
  ['Corner Grocer', 'groceries', 14210, 4, 'one'],
  ['City Transit', 'transport', 12800, 5, 'chequing'],
  ['Northstream', 'subscriptions', 1899, 7, 'two'],
  ['Noodle House', 'food', 3860, 9, 'one'],
  ['Green Basket', 'groceries', 16385, 11, 'one'],
  ['Paper Lantern Books', 'shopping', 4290, 13, 'two'],
  ['Harbour Coffee', 'food', 645, 15, 'one'],
  ['Pharmacy', 'other', 3218, 17, 'two'],
  ['Corner Grocer', 'groceries', 8412, 19, 'one'],
  ['Fuel Stop', 'transport', 6140, 21, 'two'],
  ['Home Goods', 'shopping', 15970, 23, 'two'],
  ['Harbour Coffee', 'food', 1290, 26, 'one'],
];
// How the months differ, oldest first.
const scale = [1.02, 1.14, .94, 1.2, 1.09, 1];

export function createDemoApi(today) {
  const month = today.slice(0, 7);
  const months = Array.from({ length: 6 }, (_, index) => monthOffset(month, -index));
  const accounts = [
    account('chequing', 'Chequing', '1042', 'depository', 'checking', 'north', 641852, 650264),
    account('savings', 'Savings', '5530', 'depository', 'savings', 'north', 1225000, 1225000),
    account('one', 'Card one', '2207', 'credit', 'credit card', 'maple', null, 84216),
    account('two', 'Card two', '8815', 'credit', 'credit card', 'maple', null, 31944),
  ].map((entry) => ({ ...entry, balance_at: today + 'T12:00:00Z' }));
  const connections = [['north', 'Northbank'], ['maple', 'Maple Card']].map(([id, institution_name]) => ({
    id: 'demo-' + id, institution_name, status: 'connected', last_successful_sync_at: today + 'T12:00:00Z',
  }));
  const record = (id, reporting_date, merchant, category, cents, from, kind = 'purchase') => ({
    id, account_id: ids[from], reporting_date, merchant, category, amount_minor: cents,
    currency: 'CAD', pending: false, kind, source: 'plaid',
  });
  const newestFirst = (left, right) => right.reporting_date.localeCompare(left.reporting_date);
  let records = months.flatMap((key, index) => [
    ...monthly.map(([merchant, category, cents, day, from], row) => record(key + '-' + row,
      key + '-' + String(day).padStart(2, '0'), merchant, category,
      category === 'housing' ? cents : Math.round(cents * scale[5 - index]), from)),
    record(key + '-payment', key + '-15', 'Payment to Card one', 'other', 60000, 'chequing', 'payment'),
  ]).filter((entry) => entry.reporting_date <= today).sort(newestFirst);

  return async function demoApi(path, options = {}) {
    const [route, search = ''] = path.split('?');
    const filters = new URLSearchParams(search);
    const selected = filters.get('account') || null;
    const reportMonth = filters.get('month') || month;
    const inAccount = records.filter((entry) => !selected || entry.account_id === selected);
    if (route === 'overview') {
      const expenses = inAccount.filter((entry) => entry.kind === 'purchase' || entry.kind === 'refund');
      return {
        month: reportMonth, today, months, account: selected, wallet: { accounts, connections },
        available: balances(accounts), cardBalance: creditBalance(accounts),
        ...monthReport(expenses, reportMonth, months.at(-1), filters.get('trend') === '1'),
      };
    }
    if (route === 'transactions' && options.method === 'POST') {
      const { merchant, category, cents, date, accountId } = options.body;
      const added = { ...record('manual-' + records.length, date, merchant, category, cents, ''),
        account_id: accountId, source: 'manual' };
      records = [added, ...records].sort(newestFirst);
      return {};
    }
    if (route === 'transactions') {
      const query = (filters.get('query') || '').toLocaleLowerCase('en-CA');
      const category = filters.get('category');
      return { nextCursor: null, transactions: inAccount.filter((entry) => entry.reporting_date.startsWith(reportMonth) &&
        (!category || entry.category === category) && entry.merchant.toLocaleLowerCase('en-CA').includes(query)) };
    }
    throw new Error('This is demo data. Sign in to manage bank connections.');
  };
}
