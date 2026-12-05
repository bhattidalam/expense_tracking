import { categories, initialAccounts, demoAccounts, availableChequing, transactions, money, shortDate, forMonth, total, previousMonth } from './data.js';

const icons = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  bank: '<path d="m3 9 9-6 9 6H3Zm2 12h14M6 11v7m6-7v7m6-7v7"/>',
  pie: '<path d="M11 3a9 9 0 1 0 10 10H11V3Z"/><path d="M15 3v6h6a8 8 0 0 0-6-6Z"/>',
  shield: '<path d="M12 22s7-3 7-10V5l-7-3-7 3v7c0 7 7 10 7 10Z"/><path d="m9 12 2 2 4-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4m-8-4v4M3 10h18"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  trend: '<path d="m4 7 6 6 4-4 6 6m-6 0h6V9"/>',
  wallet: '<path d="M4 6h15v14H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h13m2 7h-5a2 2 0 0 0 0 4h5m-4-2h.01"/>',
  receipt: '<path d="M5 3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2-3 2V3Zm4 6h6m-6 4h6"/>',
  card: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20m-16 5h4"/>',
  home: '<path d="m3 10 9-7 9 7v10H3zM10 20v-6h4v6"/>',
  basket: '<path d="m3 10 2 9h14l2-9H3Zm5 0 4-6 4 6m-7 3v3m6-3v3"/>',
  coffee: '<path d="M4 8h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8Zm12 1h2a3 3 0 0 1 0 6h-2M7 3v2m6-2v2M3 22h17"/>',
  car: '<path d="m5 10 2-5h10l2 5M3 12l2-2h14l2 2v6H3zm3 6v2m12-2v2M7 14h.01m10 0h.01"/>',
  bag: '<path d="M5 7h14l1 14H4L5 7Zm4 2V6a3 3 0 1 1 6 0v3"/>',
  play: '<circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4z"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
};

const icon = (name) => '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
const pages = {
  overview: ['Overview', 'Overview', 'See your available chequing balance and monthly spending.', 'grid'],
  transactions: ['Transactions', 'Transactions', 'Search and review purchases by merchant or category.', 'list'],
  accounts: ['Accounts', 'Accounts', 'View chequing and credit card accounts connected to this workspace.', 'bank'],
  categories: ['Categories', 'Spending by category', 'See where your money went during the selected month.', 'pie'],
};

let accounts = [...initialAccounts];
let month;
let currentPage;
let categoryFilter = 'all';
let query = '';
let dialogTrigger;
let resizeObserver;
let noticeTimer;

const get = (id) => document.getElementById(id);
const safeText = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function fillIcons() {
  document.querySelectorAll('[data-icon]').forEach((node) => { node.innerHTML = icon(node.dataset.icon); });
}

function overview(entries) {
  const spending = total(entries);
  const previous = forMonth(previousMonth(month));
  const change = previous.length ? (spending - total(previous)) / total(previous) : null;
  const trend = change === null ? 'Prior month unavailable' : change === 0 ? 'Same as previous month' :
    Math.abs(change).toLocaleString('en-CA', { style: 'percent', maximumFractionDigits: 1 }) + ' ' +
    (change < 0 ? 'less' : 'more') + ' than previous month';

  const available = availableChequing(accounts);
  const average = money(entries.length ? Math.round(spending / entries.length) : 0);
  const daily = dailySpending(entries);

  return `<section class="metrics" aria-label="Balances and spending">
    <article class="metric available-metric">
      <div class="metric-label">Available in chequing <span class="metric-icon">${icon('bank')}</span></div>
      <strong>${available === null ? 'Unavailable' : money(available)}</strong>
      <small>Latest balance snapshot <span class="metric-currency">CAD</span></small>
    </article>
    <article class="metric spending-metric">
      <div class="metric-label">Spent this month <span class="metric-icon">${icon('wallet')}</span></div>
      <strong>${money(spending)}</strong>
      <small class="${change !== null && change < 0 ? 'positive' : ''}">
        ${change !== null && change < 0 ? icon('trend') : ''}${trend}
      </small>
      <div class="metric-stats"><span><b>${entries.length}</b> transactions</span><span><b>${average}</b> average</span></div>
    </article>
  </section>
  <div class="dashboard-grid">
    <section class="panel chart-panel">
      <div class="panel-head"><div><h2>Spending activity</h2><p>Daily purchases across all accounts</p></div><span class="legend"><i></i> Daily spend</span></div>
      <div class="chart" id="chart"><canvas role="img" aria-label="Daily spending chart. ${money(spending)} total for the month."></canvas></div>
      <details class="chart-data"><summary>View daily amounts</summary>
        <ul>${[...daily].map(([date, cents]) => `<li>${shortDate(date)} · ${money(cents)}</li>`).join('')}</ul>
      </details>
    </section>
    <section class="panel accounts-panel">
      <div class="panel-head"><div><h2>Linked accounts</h2><p>${accounts.length} connected</p></div><a class="text-link" href="#accounts">View accounts ${icon('arrow')}</a></div>
      ${accountWallet(accounts.slice(-2))}
    </section>
  </div>
  <section class="panel table-panel">
    <div class="panel-head"><div><h2>Recent transactions</h2><p>Latest purchases this month</p></div>
      <a class="text-link" href="#transactions">View all ${icon('arrow')}</a></div>
    ${transactionTable(entries.slice(0, 5))}
  </section>`;
}

function cardArt(account) {
  return `<span class="card-art ${account.art}" aria-hidden="true">
    <span class="card-issuer">${account.institution}</span>
    <span class="card-type">${account.type}</span>
    <span class="card-chip"></span>
    <span class="card-mask">•••• ${account.mask}</span>
  </span>`;
}

function accountBalance(account) {
  return account.type === 'Chequing'
    ? ['Available', Number.isInteger(account.available) ? money(account.available) : 'Unavailable']
    : ['Amount owed', money(account.balance)];
}

function accountWallet(list) {
  return `<ul class="account-wallet">${list.map((account) => {
    const [label, value] = accountBalance(account);
    return `<li><button class="wallet-card" type="button" data-account="${account.id}" aria-haspopup="dialog">
      ${cardArt(account)}
      <span class="wallet-heading">
        <span class="wallet-account"><strong>${account.name}</strong><small>${account.institution} · ••${account.mask}</small></span>
        <span class="wallet-balance"><strong>${value}</strong><small>${label}</small></span>
        ${icon('arrow')}
      </span>
    </button></li>`;
  }).join('')}</ul>`;
}

function transactionsView(entries) {
  return '<section class="panel table-panel"><div class="panel-head"><div><h2>All transactions</h2><p id="result-count" role="status"></p></div>' +
    '<button class="button secondary" id="new-transaction" type="button">' + icon('plus') + ' Add transaction</button></div>' +
    '<div class="filters"><label for="search">Search transactions<span class="search-control">' + icon('search') + '<input id="search" type="search" placeholder="Search by merchant…" name="merchant-search"></span></label>' +
    '<label for="category">Category<select id="category"><option value="all">All categories</option>' +
    categories.map((category) => '<option value="' + category.id + '">' + category.name + '</option>').join('') + '</select></label></div>' +
    '<div id="transaction-results">' + transactionTable(entries) + '</div></section>';
}

function transactionTable(entries) {
  if (!entries.length) return '<p class="empty">No transactions match these filters.</p>';

  return '<table><thead><tr><th scope="col">Merchant</th><th scope="col">Category</th><th scope="col">Account</th><th scope="col">Date</th><th scope="col">Amount</th></tr></thead><tbody>' +
    entries.map((entry) => {
      const category = categories.find((item) => item.id === entry.category);
      const account = accounts.find((item) => item.id === entry.account);
      return '<tr><td><button class="merchant" data-transaction="' + entry.id + '" type="button"><span class="merchant-icon ' + category.id + '">' + icon(category.icon) +
        '</span><span><strong>' + safeText(entry.merchant) + '</strong><small>' + category.name + ' · ' + shortDate(entry.date) + '</small></span></button></td>' +
        '<td><span class="category-tag">' + category.name + '</span></td><td><span class="table-account"><i class="card-swatch ' + account.art +
        '" aria-hidden="true"></i>' + account.type + '</span></td><td>' + shortDate(entry.date) + '</td><td>' + money(entry.cents) + '</td></tr>';
    }).join('') + '</tbody></table>';
}

function categoryView(entries) {
  const amount = total(entries);
  const rows = categories.map((category) => ({ ...category, amount: total(entries.filter((entry) => entry.category === category.id)) }))
    .sort((a, b) => b.amount - a.amount);
  return '<section class="panel category-panel"><div class="panel-head"><div><h2>Category breakdown</h2><p>' + money(amount) + ' in total spending</p></div></div><ul class="category-list">' +
    rows.map((row) => {
      const share = amount ? (row.amount / amount) * 100 : 0;
      return '<li><span class="merchant-icon ' + row.id + '">' + icon(row.icon) + '</span><div><strong>' + row.name +
        '</strong><div class="category-bar" aria-hidden="true"><i style="width:' + share + '%;background:' + row.color + '"></i></div></div><div class="category-amount"><strong>' + money(row.amount) +
        '</strong><small>' + share.toLocaleString('en-CA', { maximumFractionDigits: 1 }) + '%</small></div></li>';
    }).join('') + '</ul></section>';
}

function dailySpending(entries) {
  const daily = new Map();
  for (const entry of entries) daily.set(entry.date, (daily.get(entry.date) ?? 0) + entry.cents);
  return daily;
}

function drawChart(entries) {
  const chart = get('chart');
  const canvas = chart.querySelector('canvas');
  const daily = dailySpending(entries);

  function draw() {
    const { width, height } = chart.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.floor(width * ratio);
    canvas.height = Math.floor(height * ratio);
    const context = canvas.getContext('2d');
    context.scale(ratio, ratio);
    const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
    const data = Array.from({ length: days }, (_, index) => daily.get(month + '-' + String(index + 1).padStart(2, '0')) ?? 0);
    const highest = Math.max(4000, ...data);
    const magnitude = 10 ** Math.floor(Math.log10(highest / 4));
    const interval = ([1, 2, 2.5, 5, 10].find((step) => (step * magnitude * 4) >= highest)) * magnitude;
    const maximum = interval * 4;
    const axisLabel = new Intl.NumberFormat('en-CA', { notation: 'compact', maximumFractionDigits: 1 });
    const padding = { left: 43, top: 12, bottom: 26, right: 5 };
    const areaWidth = width - padding.left - padding.right;
    const areaHeight = height - padding.top - padding.bottom;
    const bottom = height - padding.bottom;
    const dayWidth = areaWidth / days;

    context.font = '11px system-ui';
    context.fillStyle = '#b0b0ba';
    context.strokeStyle = '#303035';
    context.textBaseline = 'middle';
    for (let tick = 0; tick <= 4; tick++) {
      const y = padding.top + (areaHeight * tick / 4);
      context.beginPath();
      context.moveTo(padding.left, y);
      context.lineTo(width - padding.right, y);
      context.stroke();
      context.fillText('$' + axisLabel.format(maximum * (1 - tick / 4) / 100), 0, y);
    }

    context.fillStyle = getComputedStyle(canvas).getPropertyValue('--chart-bar').trim();
    data.forEach((amount, index) => {
      if (!amount) return;
      const barHeight = Math.max(4, (amount / maximum) * areaHeight);
      const x = padding.left + index * dayWidth + dayWidth * 0.1;
      const barWidth = dayWidth * 0.8;
      context.beginPath();
      context.roundRect(x, bottom - barHeight, barWidth, barHeight, [2, 2, 0, 0]);
      context.fill();
    });

    context.fillStyle = '#b0b0ba';
    context.textAlign = 'center';
    const ticks = width > 460 ? [1, 5, 10, 15, 20, 25, days] : [1, 10, 20, days];
    ticks.forEach((day) => {
      const x = padding.left + (day - 0.5) * dayWidth;
      const date = month + '-' + String(day).padStart(2, '0');
      const label = shortDate(date);
      const half = context.measureText(label).width / 2;
      context.fillText(label, Math.min(width - half, x), height - 9);
    });
  }

  draw();
  resizeObserver = new ResizeObserver(draw);
  resizeObserver.observe(chart);
}

function setQueryParam(name, value) {
  const url = new URL(location.href);
  if (value) url.searchParams.set(name, value);
  else url.searchParams.delete(name);
  history.replaceState(null, '', url);
}

function updateResults() {
  const entries = forMonth(month).filter((entry) =>
    (categoryFilter === 'all' || entry.category === categoryFilter) &&
    entry.merchant.toLocaleLowerCase('en-CA').includes(query.trim().toLocaleLowerCase('en-CA')),
  );
  get('transaction-results').innerHTML = transactionTable(entries);
  get('result-count').textContent = entries.length + (entries.length === 1 ? ' transaction' : ' transactions');
}

function render() {
  resizeObserver?.disconnect();
  const hash = location.hash.slice(1);
  currentPage = Object.hasOwn(pages, hash) ? hash : (hash === 'main' ? currentPage : null) || 'overview';
  const [page, title, subtitle] = pages[currentPage];
  get('breadcrumb').textContent = page;
  get('title').textContent = title;
  get('subtitle').textContent = subtitle;
  document.title = page + ' | Expense Tracking';
  get('month').closest('.date-control').hidden = currentPage === 'accounts';
  get('navigation').querySelectorAll('a').forEach((link) => {
    if (link.getAttribute('href') === '#' + currentPage) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });

  const entries = forMonth(month);
  const view = get('view');
  if (currentPage === 'overview') {
    view.innerHTML = overview(entries);
    drawChart(entries);
  }
  if (currentPage === 'accounts') {
    view.innerHTML = '<section class="panel account-page"><div class="panel-head"><div><h2>Linked accounts</h2><p>' +
      accounts.length + ' connected · CAD</p></div></div>' + accountWallet(accounts) + '</section>';
  }
  if (currentPage === 'categories') view.innerHTML = categoryView(entries);
  if (currentPage === 'transactions') {
    view.innerHTML = transactionsView(entries);
    const search = get('search');
    const category = get('category');
    search.value = query;
    category.value = categoryFilter;
    search.addEventListener('input', () => {
      query = search.value;
      setQueryParam('q', query.trim());
      updateResults();
    });
    category.addEventListener('change', () => {
      categoryFilter = category.value;
      setQueryParam('category', categoryFilter === 'all' ? '' : categoryFilter);
      updateResults();
    });
    updateResults();
  }
}

function openDialog(title, body, trigger) {
  dialogTrigger = trigger;
  get('dialog-title').textContent = title;
  get('dialog-content').innerHTML = body;
  get('dialog').showModal();
}

function connectDialog() {
  const options = demoAccounts.map((account) => {
    const connected = accounts.some((item) => item.id === account.id);
    return `<div class="connect-choice">
      ${cardArt(account)}
      <div><strong>${account.type}</strong><small>Maple Demo Bank · ••${account.mask}</small>
        ${connected ? `<span class="connected">${icon('check')} Connected</span>` :
          `<button class="button secondary" type="button" data-connect="${account.id}">Connect ${account.type.toLowerCase()}</button>`}
      </div>
    </div>`;
  }).join('');
  openDialog('Connect an account', '<p>Try linking a demo account. No bank credentials are needed.</p>' + options, get('connect'));
}

function transactionDialog(trigger) {
  const dateMin = month + '-01';
  const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  const dateMax = month + '-' + lastDay;
  openDialog('Add a transaction', `<p>Record a purchase for the selected month.</p>
    <form id="transaction-form" class="transaction-form">
      <label for="expense-merchant">Merchant<input id="expense-merchant" name="merchant" maxlength="80" autocomplete="off" required></label>
      <div class="form-pair">
        <label for="expense-amount">Amount (CAD)<input id="expense-amount" name="amount" type="number" inputmode="decimal" step="0.01" min="0.01" max="999999.99" required></label>
        <label for="expense-date">Date<input id="expense-date" name="date" type="date" min="${dateMin}" max="${dateMax}" value="${dateMax}" required></label>
      </div>
      <label for="expense-category">Category<select id="expense-category" name="category" required>
        ${categories.map((category) => `<option value="${category.id}">${category.name}</option>`).join('')}</select></label>
      <label for="expense-account">Account<select id="expense-account" name="account" required>
        ${accounts.map((account) => `<option value="${account.id}">${account.name} · ••${account.mask}</option>`).join('')}</select></label>
      <div id="expense-card" class="form-card"></div>
      <button class="button primary" type="submit">Save transaction</button>
    </form>`, trigger);

  const form = get('transaction-form');
  const merchant = get('expense-merchant');
  const accountSelect = get('expense-account');
  const updateCard = () => {
    get('expense-card').innerHTML = cardArt(accounts.find((account) => account.id === accountSelect.value));
  };
  updateCard();
  accountSelect.addEventListener('change', updateCard);
  merchant.addEventListener('input', () => merchant.setCustomValidity(''));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const fields = new FormData(form);
    const name = fields.get('merchant').trim();
    if (!name) {
      merchant.setCustomValidity('Enter a merchant name.');
      merchant.reportValidity();
      return;
    }
    const date = fields.get('date');
    transactions.unshift({
      id: 'manual-' + crypto.randomUUID(),
      merchant: name,
      cents: Math.round(Number(fields.get('amount')) * 100),
      date,
      category: fields.get('category'),
      account: fields.get('account'),
    });
    query = '';
    categoryFilter = 'all';
    setQueryParam('q', '');
    setQueryParam('category', '');
    refreshAfterDialog('#new-transaction', 'Transaction added');
  });
}

function refreshAfterDialog(focusSelector, message) {
  get('dialog').close();
  render();
  dialogTrigger = document.querySelector(focusSelector);
  const notice = get('notice');
  notice.textContent = message;
  notice.classList.add('visible');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    notice.classList.remove('visible');
    notice.textContent = '';
  }, 3500);
}

function detailList(fields) {
  return '<dl class="details">' + fields.map(([label, value]) => '<div><dt>' + label + '</dt><dd>' + value + '</dd></div>').join('') + '</dl>';
}

function restoreFilters() {
  const params = new URLSearchParams(location.search);
  const picker = get('month');
  const options = Array.from(picker.options);
  month = (options.find((option) => option.value === params.get('month')) ?? options[0]).value;
  picker.value = month;
  query = params.get('q') ?? '';
  const category = params.get('category');
  categoryFilter = categories.some((item) => item.id === category) ? category : 'all';
}

function boot() {
  restoreFilters();
  get('navigation').innerHTML = Object.entries(pages).map(([key, [label, , , symbol]]) => '<a href="#' + key + '">' + icon(symbol) + '<span>' + label + '</span></a>').join('');
  fillIcons();
  render();

  addEventListener('popstate', () => {
    restoreFilters();
    render();
    if (location.hash === '#main') return;
    get('main').focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  });

  get('month').addEventListener('change', (event) => {
    month = event.target.value;
    setQueryParam('month', month);
    render();
  });

  get('connect').addEventListener('click', connectDialog);
  get('dialog').addEventListener('close', () => dialogTrigger?.focus());
  document.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.id === 'new-transaction') transactionDialog(button);
    if (button.dataset.connect) {
      const chosen = demoAccounts.find((account) => account.id === button.dataset.connect);
      if (!chosen || accounts.some((account) => account.id === chosen.id)) return;
      accounts = [...accounts, chosen];
      refreshAfterDialog('#connect', chosen.type + ' connected');
    }
    if (button.dataset.account) {
      const account = accounts.find((item) => item.id === button.dataset.account);
      const balances = account.type === 'Chequing'
        ? [accountBalance(account), ['Current balance', money(account.balance)]]
        : [accountBalance(account)];
      openDialog(account.name, '<div class="detail-card">' + cardArt(account) + '</div>' +
        detailList([['Institution', account.institution], ['Type', account.type], ['Account ending', account.mask],
          ...balances, ['Status', 'Connected · Demo']]), button);
    }
    if (button.dataset.transaction) {
      const entry = forMonth(month).find((item) => item.id === button.dataset.transaction);
      const category = categories.find((item) => item.id === entry.category);
      const account = accounts.find((item) => item.id === entry.account);
      openDialog(entry.merchant, '<div class="detail-card">' + cardArt(account) + '</div>' +
        detailList([['Date', shortDate(entry.date)], ['Category', category.name],
          ['Account', account.name + ' · ••' + account.mask], ['Amount', money(entry.cents)]]), button);
    }
  });
}

boot();
