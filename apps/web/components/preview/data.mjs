import { categories, monthOffset, summarize } from '@expense/core/reporting.mjs';

export const accounts = [
  { id: 'rbc', institution: 'RBC', name: 'RBC Chequing', type: 'Chequing', mask: '4821', art: '0%' },
  { id: 'bmo', institution: 'BMO', name: 'BMO Mastercard', type: 'Credit card', mask: '7609', art: '50%' },
  { id: 'scotia', institution: 'Scotiabank', name: 'Scotia Visa', type: 'Credit card', mask: '3914', art: '100%' },
];

const colours = {
  housing: '#087af8', groceries: '#32c2ae', food: '#ff9d42', transport: '#6777d9',
  shopping: '#ff6575', subscriptions: '#69caff', other: '#8696a9',
};
export const spendingCategories = categories.map(category => ({ ...category, colour: colours[category.id] }));
export const activityTypes = [
  ...spendingCategories.filter(category => category.id !== 'other'),
  { id: 'income', name: 'Income', colour: '#108664' },
  { id: 'payment', name: 'Card payments', colour: '#68758a' },
];

export function monthName(month, style = 'long') {
  return new Date(month + '-01').toLocaleDateString('en-CA', {
    timeZone: 'UTC', month: style, year: style === 'long' ? 'numeric' : undefined,
  });
}

// Day, merchant, category, amount in cents, and the account charged.
const purchases = [
  [1, 'Rent', 'housing', 125000, 'rbc'],
  [1, 'FreshCo', 'groceries', 11295, 'bmo'],
  [2, 'PRESTO', 'transport', 10000, 'rbc'],
  [2, 'Spotify', 'subscriptions', 1299, 'scotia'],
  [3, 'Pilot Coffee', 'food', 945, 'scotia'],
  [4, 'Indigo', 'shopping', 6410, 'bmo'],
  [5, 'Freshii', 'food', 2410, 'scotia'],
  [6, 'Whole Foods Market', 'groceries', 12035, 'bmo'],
  [7, 'Bell Internet', 'housing', 6995, 'rbc'],
  [7, 'Shell', 'transport', 7820, 'scotia'],
  [8, 'Netflix', 'subscriptions', 2099, 'scotia'],
  [9, 'Uniqlo', 'shopping', 12590, 'bmo'],
  [10, 'Metro', 'groceries', 8592, 'bmo'],
  [11, 'Uber', 'transport', 2980, 'scotia'],
  [12, 'The Keg', 'food', 10682, 'bmo'],
  [13, 'Starbucks', 'food', 872, 'scotia'],
  [14, 'Apple Music', 'subscriptions', 1199, 'scotia'],
  [15, 'No Frills', 'groceries', 7280, 'bmo'],
  [16, 'Green P Parking', 'transport', 1620, 'rbc'],
  [17, 'Thai Room', 'food', 6220, 'bmo'],
  [18, 'Sport Chek', 'shopping', 9890, 'scotia'],
  [19, 'Tim Hortons', 'food', 865, 'scotia'],
  [20, 'Farm Boy', 'groceries', 7462, 'bmo'],
  [21, 'Bike Share Toronto', 'transport', 2390, 'rbc'],
  [22, 'Aritzia', 'shopping', 11574, 'bmo'],
  [23, 'Crave', 'subscriptions', 2199, 'scotia'],
  [24, 'Esso', 'transport', 7305, 'scotia'],
  [25, 'Cactus Club Cafe', 'food', 9495, 'bmo'],
  [26, 'Amazon', 'shopping', 6440, 'bmo'],
  [27, 'Uber Eats', 'food', 4412, 'scotia'],
  [28, 'Longo’s', 'groceries', 8943, 'bmo'],
];

// Include earlier months for previous-period comparisons at the oldest selectable date.
const monthlyFactors = [
  .79, .95, .62, .73, 1.04, .96, .82, .62, .83, 1.09, .72, 1.07,
  .58, .93, .61, .87, .66, .51, .98, .74, .86, .54, 1.13, .9,
  .72, 1.07, .85, 1.36, .99, 1.09, .78, 1.44, 1.27, 1.61, 1.14, 1.42,
];
export function buildHistory(today) {
  const current = today.slice(0, 7);
  const reports = {};
  let cash = 915024;
  const outstanding = { bmo: 0, scotia: 0 };
  for (const [index, factor] of monthlyFactors.entries()) {
    const month = monthOffset(current, index - monthlyFactors.length + 1);
    const end = new Date(monthOffset(month, 1) + '-01');
    end.setUTCDate(0);
    const lastDay = month === current ? Number(today.slice(-2)) : end.getUTCDate();
    const rows = [];
    function record(day, merchant, category, amount, account, kind = 'purchase') {
      if (day > lastDay) return;
      const date = month + '-' + String(day).padStart(2, '0');
      rows.push({ id: date + merchant, reporting_date: date, merchant, category, amount_minor: amount, account, kind });
      if (account === 'rbc') cash -= amount;
      else outstanding[account] += amount;
    }
    for (const card of accounts.slice(1)) {
      if (outstanding[card.id] && lastDay >= 5) {
        record(5, card.name + ' payment', 'payment', outstanding[card.id], 'rbc', 'payment');
        outstanding[card.id] = 0;
      }
    }
    record(1, 'Payroll deposit', 'income', -159420, 'rbc', 'income');
    record(15, 'Payroll deposit', 'income', -159420, 'rbc', 'income');
    for (const [day, merchant, category, amount, account] of purchases) {
      const fixed = category === 'housing' || category === 'subscriptions';
      const variation = 1 + Math.sin(index * 17 + day) * .22;
      record(day, merchant, category, fixed ? amount : Math.round(amount * factor * variation), account);
    }
    rows.sort((a, b) => b.reporting_date.localeCompare(a.reporting_date));
    const income = rows.reduce((total, row) => row.kind === 'income' ? total - row.amount_minor : total, 0);
    reports[month] = { month, lastDay, rows, income, balances: { rbc: cash, ...outstanding }, ...summarize(rows) };
  }
  return { reports, months: Object.keys(reports).slice(-13).reverse() };
}
