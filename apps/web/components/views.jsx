import Link from 'next/link';
import { animate, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { activityLabels, categories, monthOffset, savingsBalance } from '@expense/core/reporting.mjs';

const utc = (options) => new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', ...options });
const dayLabel = utc({ month: 'short', day: 'numeric' });
const shortMonth = utc({ month: 'short' });
const longMonth = utc({ month: 'long' });
export const monthYear = utc({ month: 'long', year: 'numeric' });
export const monthDate = (month) => new Date(month + '-01T00:00:00Z');
export const displayDate = (date) => dayLabel.format(new Date(date + 'T00:00:00Z'));
const timeFormat = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const displayTime = (value) => timeFormat.format(new Date(value));

export function money(cents, currency = 'CAD', options) {
  if (cents == null || !currency) return 'Unavailable';
  const style = { style: 'currency', currency };
  const digits = new Intl.NumberFormat('en-CA', style).resolvedOptions().maximumFractionDigits;
  return new Intl.NumberFormat('en-CA', { ...style, currencyDisplay: 'narrowSymbol', ...options }).format(cents / 10 ** digits);
}
const wholeMoney = (cents) => money(cents, 'CAD', { maximumFractionDigits: 0 });
// Six figures and up would crowd the chart, so they are shortened there.
const chartMoney = (cents) => Math.abs(cents) < 10_000_000 ? wholeMoney(cents)
  : money(cents, 'CAD', { notation: 'compact', maximumFractionDigits: 1 });

const isSavings = (account) => account.type === 'depository' && account.subtype === 'savings';
const isChequing = (account) => account.type === 'depository' && account.subtype === 'checking';
export function accountType(account) {
  if (isChequing(account)) return 'Chequing';
  if (account.type === 'credit') return 'Credit card';
  if (isSavings(account)) return 'Savings';
  return account.subtype || 'Account';
}
export const accountEnding = (account) => account.mask ? '••' + account.mask : 'Unmasked account';
const accountRank = (account) => isChequing(account) ? 0 : isSavings(account) ? 1 : account.type === 'credit' ? 3 : 2;
export const sortAccounts = (accounts) => [...accounts].sort((left, right) => accountRank(left) - accountRank(right));
const accountBalance = (account) => isChequing(account) ? account.available_balance_minor : account.current_balance_minor;
const balanceKind = (account) => isChequing(account) ? 'Available' : account.type === 'credit' ? 'Owed' : 'Current';

function AccountFigures({ account }) {
  return <>
    <span className="account-name"><strong translate="no">{account.name}</strong><small>{account.mask && accountEnding(account)}</small></span>
    <b>{money(accountBalance(account), account.currency)}</b>
    <small>{balanceKind(account)} · {account.currency}</small>
  </>;
}
export function AccountCard({ account }) {
  return <span className="account-card"><AccountFigures account={account} /></span>;
}

// Counts to a headline figure, from zero at first and then from the figure already shown.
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

function Change({ snapshot }) {
  const { priorNet, net, month } = snapshot;
  const previous = longMonth.format(monthDate(monthOffset(month, -1)));
  if (!(priorNet > 0)) return <>No {previous} spending to compare</>;
  const change = (net - priorNet) / priorNet;
  if (!change) return <>Same as {previous}</>;
  return <><span className={'badge ' + (change < 0 ? 'down' : 'up')}>{change < 0 ? '↓ ' : '↑ '}
    {Math.abs(change).toLocaleString('en-CA', { style: 'percent', maximumFractionDigits: 1 })}</span> vs {previous}</>;
}

function Stat({ tone, label, value, currency, note, children }) {
  return <section className={'stat rise ' + tone} aria-label={label}>
    <h2>{label}</h2>
    <strong>{children ?? <Figure value={value} currency={currency} />}</strong>
    <p>{note}</p>
  </section>;
}

function Stats({ snapshot, accounts }) {
  const spent = <Stat tone="ink" label={'Spent in ' + longMonth.format(monthDate(snapshot.month))} value={snapshot.net}
    note={<Change snapshot={snapshot} />} />;
  if (snapshot.account) {
    const selected = accounts.find(({ id }) => id === snapshot.account);
    return <div className="stats">
      {spent}
      <Stat tone="paper" label={!selected ? 'Balance' : selected.type === 'credit' ? 'Card balance' : balanceKind(selected) + ' balance'}
        value={selected ? accountBalance(selected) : null} currency={selected?.currency || 'CAD'} note={selected?.name || 'Unavailable account'} />
      <Stat tone="mist" label="Purchases" note="Posted this month">{snapshot.count}</Stat>
      <Stat tone="stone" label="Average purchase" value={snapshot.average} note="Refunds not included" />
    </div>;
  }
  const cad = accounts.filter(({ currency }) => currency === 'CAD');
  const cards = cad.filter(({ type }) => type === 'credit');
  const hasSavings = cad.some(isSavings);
  const savings = savingsBalance(accounts);
  const chequing = snapshot.available;
  const deposits = !hasSavings ? chequing : chequing == null || savings == null ? null : chequing + savings;
  const owed = cards.length ? snapshot.cardBalance : 0;
  const depositName = hasSavings ? 'Chequing and savings' : 'Chequing';
  return <div className="stats totals">
    {spent}
    <Stat tone="paper" label="Cash after card balances" value={deposits == null || owed == null ? null : deposits - owed}
      note={depositName + ', less cards'} />
    <Stat tone="mist" label={depositName} value={deposits}
      note={hasSavings ? 'Chequing ' + money(chequing) + ' · Savings ' + money(savings) : 'Available balance'} />
    <Stat tone="stone" label="Cards owed" value={owed}
      note={!cards.length ? 'No cards connected' : cards.length > 2 ? 'Across ' + cards.length + ' cards'
        : cards.map((card) => card.name + ' ' + money(card.current_balance_minor)).join(' · ')} />
  </div>;
}

// A round step that keeps the axis to a few lines.
function axisStep(span) {
  const rough = span / 2.5;
  const power = 10 ** Math.floor(Math.log10(rough));
  return [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((step) => step >= rough);
}

function SpendingTrend({ trend }) {
  if (!trend.length) return null;
  const values = trend.map(({ net }) => net);
  const highest = Math.max(0, ...values);
  const lowest = Math.min(0, ...values);
  const step = axisStep(highest - lowest || 100_000);
  const top = Math.max(step, Math.ceil(highest / step) * step);
  const bottom = Math.floor(lowest / step) * step;
  const ticks = Array.from({ length: Math.round((top - bottom) / step) + 1 }, (_, index) => bottom + index * step);
  // Percentages of the plot: each month sits in the middle of an equal column.
  const x = (index) => (index + .5) / trend.length * 100;
  const y = (net) => (top - net) / (top - bottom) * 100;
  const line = trend.map(({ net }, index) => (index ? 'L' : 'M') + x(index) + ' ' + y(net)).join(' ');
  return <section className="panel trend rise">
    <div className="panel-head"><h2>Monthly spending</h2><p>Last six months</p></div>
    <div className="trend-chart" aria-hidden="true">
      <div className="trend-plot">
        {ticks.map((tick) => <span className="trend-tick" key={tick} style={{ top: y(tick) + '%' }}><i>{chartMoney(tick)}</i></span>)}
        <div className="trend-area">
          {trend.map(({ month, net }, index) => <span key={month} className={'trend-bar' + (index === trend.length - 1 ? ' last' : '')}
            style={{ left: x(index) + '%', top: y(Math.max(0, net)) + '%', height: Math.abs(y(net) - y(0)) + '%' }} />)}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d={line} style={{ d: `path("${line}")` }} /></svg>
          {trend.map(({ month, net }, index) => <span key={month} className={'trend-point' + (index === trend.length - 1 ? ' last' : '')}
            style={{ left: x(index) + '%', top: y(net) + '%' }}><i>{chartMoney(net)}</i></span>)}
        </div>
      </div>
      <ul className="trend-months">{trend.map(({ month }) => <li key={month}>{shortMonth.format(monthDate(month))}</li>)}</ul>
    </div>
    <ul className="sr-only">{trend.map(({ month, net }) => <li key={month}>{monthYear.format(monthDate(month))}: {money(net)}</li>)}</ul>
  </section>;
}

// Darkest for the largest amount.
const shades = ['#121212', '#3f3f3c', '#636360', '#85857f', '#a6a6a1', '#c2c2bd', '#d9d9d4'];
const categoryAmounts = (snapshot) => categories
  .map((category) => ({ ...category, amount: snapshot.breakdown[category.id], prior: snapshot.priorBreakdown?.[category.id] ?? null }))
  .sort((left, right) => right.amount - left.amount);

function Categories({ snapshot, href }) {
  const amounts = categoryAmounts(snapshot).filter(({ amount }) => amount > 0);
  const total = amounts.reduce((sum, { amount }) => sum + amount, 0);
  const [active, setActive] = useState(null);
  const current = amounts.find(({ id }) => id === active) ?? amounts[0];
  let offset = 0;
  return <section className="panel donut rise" aria-label="Categories">
    <div className="panel-head"><h2>Categories</h2><Link href={href('categories', snapshot)}>See all →</Link></div>
    {!amounts.length ? <p className="empty">No posted expenses this month.</p> : <div className="donut-body">
      <div className="ring" aria-hidden="true">
        <svg viewBox="0 0 140 140">{amounts.map(({ id, amount }, index) => {
          const share = amount / total * 100;
          const start = offset;
          offset += share;
          return <circle key={id} cx="70" cy="70" r="54" pathLength="100" stroke={shades[index]}
            strokeDasharray={Math.max(.2, share - .8) + ' 100'} strokeDashoffset={-start} />;
        })}</svg>
        <div><strong>{Math.round(current.amount / total * 100)}%</strong><small>{current.name}</small></div>
      </div>
      <ul>{amounts.map(({ id, name, amount }, index) => <li key={id}>
        <Link href={href('transactions', snapshot, id)} onPointerEnter={() => setActive(id)} onPointerLeave={() => setActive(null)}
          onFocus={() => setActive(id)} onBlur={() => setActive(null)}>
          <i style={{ background: shades[index] }} /><span>{name}</span><b>{wholeMoney(amount)}</b>
        </Link>
      </li>)}</ul>
    </div>}
  </section>;
}

export function CategoryView({ snapshot, href }) {
  const amounts = categoryAmounts(snapshot).filter(({ amount, prior }) => amount !== 0 || prior);
  const largest = Math.max(1, ...amounts.map(({ amount }) => amount));
  const compared = snapshot.priorBreakdown && longMonth.format(monthDate(monthOffset(snapshot.month, -1)));
  return <section className="panel category-table rise">
    <div className="panel-head"><h2>{money(snapshot.net)} in net spending</h2>
      <p>{compared ? 'Compared with ' + compared + ' · ' : ''}select a category to see its activity</p></div>
    {!amounts.length && <p className="empty">No posted expenses this month.</p>}
    <ul>{amounts.map(({ id, name, amount, prior }, index) => {
      const change = prior === null ? null : amount - prior;
      return <li key={id}><Link href={href('transactions', snapshot, id)}>
        <strong>{name}</strong>
        <span className="bar" aria-hidden="true"><i style={{ width: Math.max(0, amount) / largest * 100 + '%', background: shades[index] }} /></span>
        <span className="share">{snapshot.net > 0 ? (amount / snapshot.net * 100).toFixed(1) + '%' : ''}</span>
        <b>{money(amount)}</b>
        <span className={'change' + (change < 0 ? ' down' : change > 0 ? ' up' : '')}>
          {change === null ? '' : change === 0 ? 'no change' : (change < 0 ? '−' : '+') + money(Math.abs(change))}</span>
      </Link></li>;
    })}</ul>
  </section>;
}

// Money out reads as negative and money in as positive; moves between your own accounts carry no sign.
function signedAmount(entry) {
  const amount = money(Math.abs(entry.amount_minor), entry.currency);
  if (entry.kind === 'payment' || entry.kind === 'transfer' || !entry.amount_minor) return amount;
  return (entry.amount_minor > 0 ? '−' : '+') + amount;
}

export function EntryList({ records, accounts, onDetails }) {
  return <ul className="entries">{records.map((entry) => {
    const account = accounts.find(({ id }) => id === entry.account_id);
    const movement = entry.kind === 'payment' || entry.kind === 'transfer';
    const label = entry.kind === 'payment' ? 'Card payment' : activityLabels[entry.kind]
      || categories.find(({ id }) => id === entry.category)?.name || 'Other';
    const flag = entry.pending ? 'Pending' : entry.possibleDuplicate ? 'Possible duplicate' : entry.source === 'manual' ? 'Manual' : '';
    return <li key={entry.id}>
      <button type="button" aria-haspopup="dialog" onClick={() => onDetails({ type: 'transaction', data: entry })}>
        <span className="entry-date">{displayDate(entry.reporting_date)}</span>
        <span className="entry-merchant"><strong translate="no">{entry.merchant}</strong>{flag && <small>{flag}</small>}</span>
        <span className="entry-category">{label}</span>
        <span className="entry-account">{account?.name || 'Archived account'}</span>
        <b className={movement ? 'movement' : entry.amount_minor < 0 ? 'money-in' : undefined}>{signedAmount(entry)}</b>
      </button>
    </li>;
  })}</ul>;
}

export function Overview({ snapshot, accounts, onDetails, href }) {
  return <>
    <Stats snapshot={snapshot} accounts={accounts} />
    <div className="charts">
      <SpendingTrend trend={snapshot.trend} />
      <Categories snapshot={snapshot} href={href} />
    </div>
    <section className="panel recent rise" aria-label="Recent expenses">
      <div className="panel-head"><h2>Recent expenses</h2><Link href={href('transactions', snapshot)}>See all →</Link></div>
      {snapshot.recent.length ? <EntryList records={snapshot.recent} accounts={accounts} onDetails={onDetails} />
        : <p className="empty">No posted expenses this month.</p>}
    </section>
  </>;
}

export const statuses = {
  syncing: 'Importing transactions', connected: 'Connected', error: 'Sync failed', reauth_required: 'Reconnect required', disconnecting: 'Disconnect in progress',
};

export function AccountsView({ accounts, connections, onDetails, onReconnect, onAddAccounts, onSync, syncing }) {
  return <>
    {!!accounts.length && <ul className="account-grid">{sortAccounts(accounts).map((account) => <li key={account.id} className="rise">
      <button className="panel account-card" type="button" aria-haspopup="dialog" onClick={() => onDetails({ type: 'account', data: account })}>
        <AccountFigures account={account} />
      </button>
    </li>)}</ul>}
    {!!connections.length && <section className="panel connections rise">
      <div className="panel-head"><h2>Bank connections</h2></div>
      <ul>{connections.map((connection) => <li key={connection.id}>
        <div><strong translate="no">{connection.institution_name}</strong>
          <small className={connection.status}>{statuses[connection.status] || connection.status}
            {connection.last_successful_sync_at && ' · Last synced ' + displayTime(connection.last_successful_sync_at)}</small></div>
        <div className="actions">
          {connection.status === 'reauth_required' && <button className="button solid" type="button" onClick={() => onReconnect(connection.id)}>Reconnect</button>}
          {['connected', 'error'].includes(connection.status) && <button className="button" type="button"
            disabled={!!syncing} onClick={() => onSync(connection)}>{syncing === connection.id ? 'Sync requested' : 'Sync now'}</button>}
          {onAddAccounts && ['connected', 'error'].includes(connection.status) && <button className="button" type="button"
            onClick={() => onAddAccounts(connection.id)}>Add accounts</button>}
          <button className="button danger" type="button" onClick={() => onDetails({ type: 'disconnect', data: connection })}>Disconnect</button>
        </div>
      </li>)}</ul>
    </section>}
  </>;
}
