export const categories = [
  { id: 'housing', name: 'Housing', icon: 'home', color: '#f2f2f5' },
  { id: 'groceries', name: 'Groceries', icon: 'basket', color: '#c1c5d1' },
  { id: 'food', name: 'Food & drink', icon: 'coffee', color: '#b8c9d7' },
  { id: 'transport', name: 'Transport', icon: 'car', color: '#939cad' },
  { id: 'shopping', name: 'Shopping', icon: 'bag', color: '#9ea8c4' },
  { id: 'subscriptions', name: 'Subscriptions', icon: 'play', color: '#808a9b' },
];

export const initialAccounts = [
  { id: 'chequing', name: 'Everyday Chequing', institution: 'Harbour Bank', mask: '4821', balance: 604245, available: 584245, type: 'Chequing', art: 'graphite' },
  { id: 'credit', name: 'Rewards Mastercard', institution: 'Harbour Bank', mask: '7609', balance: 124018, type: 'Credit card', art: 'cobalt' },
];

export const demoAccounts = [
  { id: 'maple', name: 'Everyday Mastercard', institution: 'Maple Demo Bank', mask: '3927', balance: 0, type: 'Credit card', art: 'cobalt' },
  { id: 'maple-chequing', name: 'Everyday Chequing', institution: 'Maple Demo Bank', mask: '6154', balance: 132500, available: 125000, type: 'Chequing', art: 'silver' },
];

export function availableChequing(accounts) {
  const chequing = accounts.filter((account) => account.type === 'Chequing');
  return chequing.length && chequing.every((account) => Number.isInteger(account.available))
    ? chequing.reduce((sum, account) => sum + account.available, 0)
    : null;
}

const expenses = [
  [1, 'Rent', 'housing', 135000, 'chequing'],
  [2, 'Metro Grocery', 'groceries', 8575, 'credit'],
  [3, 'Pilot Coffee', 'food', 1275, 'credit'],
  [5, 'Presto', 'transport', 5000, 'credit'],
  [6, 'Crave', 'subscriptions', 2200, 'credit'],
  [7, 'Longo’s', 'groceries', 11280, 'credit'],
  [8, 'Freshii', 'food', 1925, 'credit'],
  [10, 'Indigo', 'shopping', 6875, 'credit'],
  [11, 'Shell', 'transport', 6935, 'credit'],
  [12, 'Farm Boy', 'groceries', 5845, 'credit'],
  [14, 'Thai Room', 'food', 7320, 'credit'],
  [15, 'Internet', 'housing', 6400, 'chequing'],
  [16, 'Spotify', 'subscriptions', 1239, 'credit'],
  [17, 'No Frills', 'groceries', 8227, 'credit'],
  [19, 'Green P Parking', 'transport', 2450, 'credit'],
  [20, 'Uniqlo', 'shopping', 8990, 'credit'],
  [21, 'Bike Share', 'transport', 2490, 'credit'],
  [22, 'Farm Boy', 'groceries', 7420, 'credit'],
  [23, 'The Keg', 'food', 8490, 'credit'],
  [25, 'Dollarama', 'shopping', 2356, 'credit'],
  [26, 'Netflix', 'subscriptions', 1899, 'credit'],
  [27, 'Shell', 'transport', 5275, 'credit'],
  [28, 'Pilot Coffee', 'food', 1825, 'credit'],
  [29, 'Whole Foods Market', 'groceries', 8654, 'credit'],
];

export const transactions = ['2026-09', '2026-10', '2026-11'].flatMap((month, index) =>
  expenses.map(([day, merchant, category, cents, account], row) => ({
    id: month + '-' + row,
    date: month + '-' + String(day).padStart(2, '0'),
    merchant,
    category,
    cents: category === 'housing' ? cents : Math.round(cents * [0.89, 1.24, 1][index]),
    account,
  })),
).reverse();

const cad = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
const dates = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', month: 'short', day: 'numeric' });
export const money = (cents) => cad.format(cents / 100);
export const shortDate = (date) => dates.format(new Date(date + 'T00:00:00Z'));
export const forMonth = (month) => transactions
  .filter((transaction) => transaction.date.startsWith(month + '-'))
  .sort((a, b) => b.date.localeCompare(a.date));
export const total = (entries) => entries.reduce((sum, transaction) => sum + transaction.cents, 0);

export function previousMonth(month) {
  const date = new Date(month + '-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth() - 1);
  return date.toISOString().slice(0, 7);
}
