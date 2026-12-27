import Link from 'next/link';
import { animate, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { activityLabels, categories } from '@expense/core/reporting.mjs';
import { Icon } from './icon.jsx';

const dateLabel = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', month: 'short', day: 'numeric' });
const trendLabel = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', month: 'short', year: 'numeric' });
export const displayDate = (date) => dateLabel.format(new Date(date + 'T00:00:00Z'));
export function money(cents, currency = 'CAD') {
  if (cents == null || !currency) return 'Unavailable';
  const formatter = new Intl.NumberFormat('en-CA', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' });
  return formatter.format(cents / 10 ** formatter.resolvedOptions().maximumFractionDigits);
}

export function accountType(account) {
  if (account.subtype === 'checking') return 'Chequing';
  if (account.type === 'credit') return 'Credit card';
  if (account.subtype === 'savings') return 'Savings';
  return account.subtype || 'Account';
}

const art = (account) => account.type === 'credit' ? 'cobalt' : account.subtype === 'savings' ? 'silver' : 'graphite';
const longDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', weekday: 'long', month: 'short', day: 'numeric' });
const monthOnly = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', month: 'long' });
const isChequing = (account) => account.subtype === 'checking' && account.type === 'depository';
export const accountEnding = (account) => account.mask ? '••' + account.mask : 'Unmasked account';

export function CardArt({ account }) {
  const value = isChequing(account) ? account.available_balance_minor : account.current_balance_minor;
  return <span className={'card-art ' + art(account)}>
    <span className="card-top"><strong className="card-name">{account.name}</strong><b>{money(value, account.currency)}</b></span>
    <span className="card-bottom"><span>{accountType(account)} {accountEnding(account)}</span>
      <small>{isChequing(account) ? 'Available' : 'Current'} {account.currency}</small></span>
  </span>;
}

export function Wallet({ accounts, onDetails }) {
  if (!accounts.length) return <p className="panel empty">Connected accounts will appear here.</p>;
  return <ul className="wallet">{accounts.map((account) => <li key={account.id}>
    <button className="wallet-card" type="button" aria-haspopup="dialog" onClick={() => onDetails({ type: 'account', data: account })}>
      <CardArt account={account} />
    </button>
  </li>)}</ul>;
}

function EntryRow({ entry, account, showDate, onDetails }) {
  const category = categories.find(({ id }) => id === entry.category) ?? categories.at(-1);
  const movement = entry.kind === 'payment' || entry.kind === 'transfer';
  const status = entry.pending ? 'Pending' : entry.possibleDuplicate ? 'Possible duplicate' : entry.source === 'manual' ? 'Manual' : '';
  const context = showDate ? displayDate(entry.reporting_date)
    : !account ? 'Archived account' : account.type === 'credit' ? 'Card' : accountType(account);
  return <li>
    <button className="entry" type="button" aria-haspopup="dialog" onClick={() => onDetails({ type: 'transaction', data: entry })}>
      <span className={'row-icon' + (movement ? ' tinted' : '')}><Icon name={movement ? 'bank' : category.icon} /></span>
      <span className="entry-text"><strong translate="no">{entry.merchant}</strong>
        <small className={entry.pending ? 'pending' : undefined}>{status || activityLabels[entry.kind] || category.name} · {context}</small></span>
      <span className="entry-column">{activityLabels[entry.kind] || category.name}</span>
      <span className="entry-column">{account ? account.name : 'Archived account'}</span>
      <span className={'entry-amount' + (entry.amount_minor < 0 ? ' credit' : movement ? ' movement' : '')}>
        {money(entry.amount_minor, entry.currency)}</span>
    </button>
  </li>;
}

export function EntryList({ records, accounts, onDetails, grouped = false }) {
  if (!records.length) return <p className="panel empty">No activity for these filters.</p>;
  const days = grouped ? [...new Set(records.map((entry) => entry.reporting_date))] : [null];
  return days.map((day) => <div className="entry-group" key={day ?? 'all'}>
    {day && <h2 className="day">{longDay.format(new Date(day + 'T00:00:00Z'))}</h2>}
    <ul className="panel rows">{records.filter((entry) => !day || entry.reporting_date === day).map((entry) =>
      <EntryRow key={entry.id} entry={entry} showDate={!grouped} onDetails={onDetails}
        account={accounts.find(({ id }) => id === entry.account_id)} />)}</ul>
  </div>);
}

export function PanelHead({ title, subtitle, children }) {
  return <div className="panel-head"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{children}</div>;
}

// Counts to a headline figure, from zero at first and then from the figure already shown. The first frame already holds the real value when motion is reduced.
function Figure({ value, currency }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(0);
  useEffect(() => {
    if (reduced || value == null) {
      from.current = value ?? 0;
      setShown(value);
      return;
    }
    const controls = animate(from.current, value, { duration: .7, ease: [.22, .8, .2, 1], onUpdate: (next) => {
      from.current = Math.round(next);
      setShown(from.current);
    } });
    return () => controls.stop();
  }, [value, reduced]);
  return money(shown, currency);
}

function SpendingChart({ snapshot }) {
  const { daily, month, net } = snapshot;
  const [active, setActive] = useState(null);
  const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  const dates = Array.from({ length: lastDay }, (_, index) => month + '-' + String(index + 1).padStart(2, '0'));
  const positive = Math.max(0, ...Object.values(daily));
  const negative = Math.abs(Math.min(0, ...Object.values(daily)));
  const range = positive + negative || 1;
  const baseline = negative / range * 100;
  const change = snapshot.priorNet > 0 ? (net - snapshot.priorNet) / snapshot.priorNet : null;
  const previous = monthOnly.format(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 2, 1)));
  const comparison = change === null ? 'Prior month comparison unavailable' : change === 0 ? 'Same as ' + previous
    : Math.abs(change).toLocaleString('en-CA', { style: 'percent', maximumFractionDigits: 1 }) +
      (change < 0 ? ' less' : ' more') + ' than ' + previous;
  // The pointed-at day survives a month change, and the new month may be shorter.
  const selected = Math.min(active ?? lastDay - 1, lastDay - 1);
  const readout = displayDate(dates[selected]) + ' · ' + money(daily[dates[selected]] || 0);
  function onKeyDown(event) {
    const next = { ArrowLeft: selected - 1, ArrowRight: selected + 1, Home: 0, End: lastDay - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActive(Math.max(0, Math.min(lastDay - 1, next)));
  }
  return <section className="panel chart-panel rise">
    <p className="label">Net spending</p>
    <strong className="amount"><Figure value={net} /></strong>
    <p className={'comparison' + (change < 0 ? ' less' : change > 0 ? ' more' : '')}>
      {comparison}{snapshot.count > 0 && <span className="comparison-counts">{' · ' + snapshot.count + ' purchases · ' + money(snapshot.average) + ' avg'}</span>}</p>
    <p className="readout" aria-hidden="true">{active === null ? '\u00a0' : readout}</p>
    <div className="chart chart-bars">
      <div className="chart-columns" role="slider" tabIndex={0} aria-label="Daily net spending" aria-valuemin={1}
        aria-valuemax={lastDay} aria-valuenow={selected + 1} aria-valuetext={readout} data-active={active !== null}
        onKeyDown={onKeyDown} onFocus={() => setActive(lastDay - 1)} onBlur={() => setActive(null)}
        onPointerLeave={() => setActive(null)}>
        {dates.map((date, index) => {
          const amount = daily[date] || 0;
          return <div className={'chart-column' + (index === active ? ' active' : '')} key={index}
            onPointerEnter={() => setActive(index)} onPointerDown={() => setActive(index)}><span
              className={amount < 0 ? 'refund-bar' : amount ? '' : 'no-spend'} style={{
                '--i': index,
                height: Math.abs(amount) / range * 100 + '%',
                bottom: (amount < 0 ? baseline + amount / range * 100 : baseline) + '%',
              }} /></div>;
        })}
      </div>
      <div className="chart-labels" aria-hidden="true">{[dates[0], dates[Math.floor(lastDay / 2)], dates.at(-1)].map((date) =>
        <span key={date}>{displayDate(date)}</span>)}</div>
    </div>
    <details className="chart-data"><summary>View daily amounts</summary>
      <ul>{Object.entries(daily).sort().map(([date, cents]) => <li key={date}>{displayDate(date)} · {money(cents)}</li>)}</ul>
      {!Object.keys(daily).length && <p>No posted expenses this month.</p>}
    </details>
  </section>;
}

const shortMonth = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', month: 'short' });
const wholeMoney = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 });
// Five figures and up would run into the next month, so they are shortened under the chart.
const shortMoney = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', currencyDisplay: 'narrowSymbol', notation: 'compact', maximumFractionDigits: 1 });
const axisMoney = (cents) => (Math.abs(cents) < 1000000 ? wholeMoney : shortMoney).format(cents / 100);
const monthDate = (month) => new Date(month + '-01T00:00:00Z');

function SpendingTrend({ trend }) {
  if (!trend.length) return null;
  const values = trend.map(({ net }) => net);
  const top = Math.max(0, ...values);
  const range = top - Math.min(0, ...values) || 1;
  // Percentages of the plot: each month sits in the middle of an equal column, and zero is always in view.
  const x = (index) => (index + .5) / trend.length * 100;
  const y = (net) => (top - net) / range * 100;
  const line = trend.map(({ net }, index) => (index ? 'L' : 'M') + x(index) + ' ' + y(net)).join(' ');
  const area = line + ' L' + x(trend.length - 1) + ' ' + y(0) + ' L' + x(0) + ' ' + y(0) + ' Z';
  return <section className="panel trend-panel rise">
    <PanelHead title="Monthly spending trend" subtitle="Net spending for up to six months of this view" />
    <div className="trend-chart" aria-hidden="true">
      <div className="trend-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          <line className="trend-zero" x1="0" x2="100" y1={y(0)} y2={y(0)} />
          <path className="trend-area" d={area} style={{ d: `path("${area}")` }} />
          <path className="trend-line" d={line} style={{ d: `path("${line}")` }} />
        </svg>
        {trend.map(({ month, net }, index) => <span key={month} title={trendLabel.format(monthDate(month)) + ' · ' + money(net)}
          className={'trend-point' + (net < 0 ? ' trend-refund' : '')} style={{ left: x(index) + '%', top: y(net) + '%' }} />)}
      </div>
      <ul className="trend-labels" style={{ '--count': trend.length }}>
        {trend.map(({ month, net }) => <li key={month}>
          <span>{shortMonth.format(monthDate(month))}</span>
          <strong>{axisMoney(net)}</strong>
        </li>)}
      </ul>
    </div>
    <details className="chart-data"><summary>View monthly amounts</summary>
      <ul>{trend.map(({ month, net }) => <li key={month}>{trendLabel.format(monthDate(month))} · {money(net)}</li>)}</ul>
    </details>
  </section>;
}

export function Overview({ snapshot, accounts, onDetails }) {
  const selectedAccount = accounts.find(({ id }) => id === snapshot.account);
  const showCardBalance = selectedAccount?.type === 'credit';
  const balance = selectedAccount
    ? showCardBalance ? selectedAccount.current_balance_minor : selectedAccount.available_balance_minor
    : snapshot.account ? null : snapshot.available;
  const balanceLabel = showCardBalance ? 'Current card balance' : selectedAccount ? 'Available balance' : 'Available in chequing';
  const showCombinedCardBalance = !snapshot.account && accounts.some(({ type, currency }) => type === 'credit' && currency === 'CAD');
  const transactionsLink = '/transactions?' + new URLSearchParams({ month: snapshot.month,
    ...(snapshot.account ? { account: snapshot.account } : {}),
  });
  return <>
    <div className="stats">
      <section className="stat rise" aria-label={balanceLabel}>
        <p className="label">{balanceLabel}</p>
        <strong className="amount large"><Figure value={balance} currency={selectedAccount?.currency || 'CAD'} /></strong>
        <small>{selectedAccount?.name || 'Latest balance snapshot'}</small>
      </section>
      {showCombinedCardBalance && <section className="stat rise" aria-label="Card balance">
        <p className="label">Card balance</p>
        <strong className="amount"><Figure value={snapshot.cardBalance} /></strong>
        <small>Across your credit cards</small>
      </section>}
      <section className="stat wide-only rise" aria-label="Purchases">
        <p className="label">Purchases</p>
        <strong className="amount">{snapshot.count}</strong>
        <small>Posted this month</small>
      </section>
      <section className="stat wide-only rise" aria-label="Average purchase">
        <p className="label">Average purchase</p>
        <strong className="amount"><Figure value={snapshot.average} /></strong>
        <small>Refunds not included</small>
      </section>
    </div>
    <div className="overview-grid">
      <SpendingChart snapshot={snapshot} />
      <section className="panel top-categories wide-only rise" aria-label="Top categories">
        <PanelHead title="Top categories"><Link className="text-link" href={'/categories?' + new URLSearchParams({ month: snapshot.month,
          ...(snapshot.account ? { account: snapshot.account } : {}),
        })}>See all</Link></PanelHead>
        <CategoryRows snapshot={snapshot} limit={5} />
      </section>
      <section className="recent rise" aria-label="Recent expenses">
        <PanelHead title="Recent expenses"><Link className="text-link" href={transactionsLink}>See all</Link></PanelHead>
        <EntryList records={snapshot.recent} accounts={accounts} onDetails={onDetails} />
      </section>
      {!!accounts.length && <section className="linked-accounts wide-only rise" aria-label="Linked accounts">
        <PanelHead title="Linked accounts"><Link className="text-link" href="/accounts">View accounts</Link></PanelHead>
        <Wallet accounts={accounts.slice(0, 3)} onDetails={onDetails} />
      </section>}
      <SpendingTrend trend={snapshot.trend} />
    </div>
  </>;
}

const categoryColours = {
  housing: '#0091ff', groceries: '#00d2e0', food: '#ff9230', transport: '#6d7cff',
  shopping: '#ff375f', subscriptions: '#db34f2', other: '#8e8e93',
};

function categoryAmounts(snapshot) {
  return categories.map((category) => ({ ...category, amount: snapshot.breakdown[category.id] }))
    .filter(({ amount }) => amount !== 0).sort((left, right) => right.amount - left.amount);
}

// Each row opens the matching transactions.
function CategoryRows({ snapshot, limit, active, onActive }) {
  const amounts = categoryAmounts(snapshot).slice(0, limit);
  if (!amounts.length) return <p className="empty">No posted expenses this month.</p>;
  return <ul className="category-list">{amounts.map((category, index) => {
    const share = snapshot.net ? category.amount / snapshot.net * 100 : null;
    const href = '/transactions?' + new URLSearchParams({ month: snapshot.month, category: category.id,
      ...(snapshot.account ? { account: snapshot.account } : {}),
    });
    return <li key={category.id} className={active === category.id ? 'active' : undefined}
      style={{ '--colour': categoryColours[category.id], '--i': index }}>
      <Link href={href} onPointerEnter={() => onActive?.(category.id)} onPointerLeave={() => onActive?.(null)}
        onFocus={() => onActive?.(category.id)} onBlur={() => onActive?.(null)}>
        <span className="row-icon"><Icon name={category.icon} /></span>
        <span className="category-body">
          <span className="category-line"><span>{category.name}</span><span>{money(category.amount)}</span></span>
          <span className="category-bar" aria-hidden="true"><i style={{ width: Math.max(0, Math.min(100, share ?? 0)) + '%' }} /></span>
          {share !== null && <small>{share.toFixed(1)}%</small>}
        </span>
      </Link>
    </li>;
  })}</ul>;
}

function CategoryRing({ snapshot, active, onActive }) {
  const amounts = categoryAmounts(snapshot).filter(({ amount }) => amount > 0);
  const total = amounts.reduce((sum, { amount }) => sum + amount, 0);
  const current = amounts.find(({ id }) => id === active);
  let offset = 0;
  return <div className="ring wide-only" aria-hidden="true">
    <svg viewBox="0 0 120 120">{amounts.map(({ id, amount }) => {
      const share = amount / total * 100;
      const start = offset;
      offset += share;
      return <circle key={id} cx="60" cy="60" r="50" pathLength="100" stroke={categoryColours[id]}
        className={active && active !== id ? 'dim' : undefined} strokeDasharray={Math.max(.2, share - .6) + ' 100'}
        strokeDashoffset={-start} onPointerEnter={() => onActive(id)} onPointerLeave={() => onActive(null)} />;
    })}</svg>
    <div><small>{current?.name || 'Net spending'}</small><strong>{money(current ? current.amount : snapshot.net)}</strong></div>
  </div>;
}

export function CategoryView({ snapshot }) {
  const [active, setActive] = useState(null);
  return <section className="panel category-panel rise">
    <PanelHead title={money(snapshot.net) + ' in net spending'} />
    <div className="category-layout">
      {!!categoryAmounts(snapshot).length && <CategoryRing snapshot={snapshot} active={active} onActive={setActive} />}
      <CategoryRows snapshot={snapshot} active={active} onActive={setActive} />
    </div>
  </section>;
}

export const statuses = {
  syncing: 'Importing transactions', connected: 'Connected', error: 'Sync failed', reauth_required: 'Reconnect required', disconnecting: 'Disconnect in progress',
};

export function AccountsView({ accounts, connections, onDetails, onReconnect, onSync, syncing }) {
  return <div className="account-page">
    <Wallet accounts={accounts} onDetails={onDetails} />
    {!!connections.length && <ul className="connection-list">{connections.map((connection) => <li className="panel" key={connection.id}>
      <div><strong>{connection.institution_name}</strong><small className={connection.status}>{statuses[connection.status] || connection.status}
        {connection.last_successful_sync_at && ' · Last synced ' + new Date(connection.last_successful_sync_at).toLocaleString('en-CA')}</small></div>
      <div className="connection-actions">
        {connection.status === 'reauth_required' && <button className="button primary" type="button" onClick={() => onReconnect(connection.id)}>Reconnect</button>}
        {['connected', 'error'].includes(connection.status) && <button className="button tinted" type="button"
          disabled={!!syncing} onClick={() => onSync(connection)}>{syncing === connection.id ? 'Sync requested' : 'Sync now'}</button>}
        <button className="button destructive" type="button" onClick={() => onDetails({ type: 'disconnect', data: connection })}>Disconnect</button>
      </div>
    </li>)}</ul>}
  </div>;
}
