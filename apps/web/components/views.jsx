import Link from 'next/link';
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
      <span className="entry-text"><strong>{entry.merchant}</strong>
        <small className={entry.pending ? 'pending' : undefined}>{status || activityLabels[entry.kind] || category.name} · {context}</small></span>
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

function SpendingChart({ snapshot }) {
  const { daily, month, net } = snapshot;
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
  return <section className="panel chart-panel">
    <p className="label">Net spending</p>
    <strong className="amount">{money(net)}</strong>
    <p className={'comparison' + (change < 0 ? ' less' : change > 0 ? ' more' : '')}>
      {comparison}{snapshot.count > 0 && ' · ' + snapshot.count + ' purchases · ' + money(snapshot.average) + ' avg'}</p>
    <div className="chart chart-bars" role="img" aria-label={'Daily net spending, ' + money(net) + ' this month'}>
      <div className="chart-columns">
        {dates.map((date) => {
          const amount = daily[date] || 0;
          return <div className="chart-column" key={date}><span title={displayDate(date) + ' · ' + money(amount)}
            className={amount < 0 ? 'refund-bar' : amount ? '' : 'no-spend'} style={{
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

function SpendingTrend({ trend }) {
  if (trend.length < 2) return null;
  const max = Math.max(1, ...trend.map(({ net }) => Math.abs(net)));
  return <section className="panel trend-panel">
    <PanelHead title="Monthly spending trend" subtitle="Net spending across the last six months of this view" />
    <ul className="spending-trend">
      {trend.map(({ month, net }) => <li key={month}>
        <span>{trendLabel.format(new Date(month + '-01T00:00:00Z'))}</span>
        <span className="trend-track" aria-hidden="true"><span className={net < 0 ? 'trend-refund' : undefined}
          style={{ width: Math.abs(net) / max * 100 + '%' }} /></span>
        <strong>{money(net)}</strong>
      </li>)}
    </ul>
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
  return <>
    <div className="dashboard-grid">
      <div className="column">
        <section className="panel balance-panel" aria-label="Balances">
          <p className="label">{balanceLabel}</p>
          <strong className="amount large">{money(balance, selectedAccount?.currency || 'CAD')}</strong>
          <small>{selectedAccount?.name || 'Latest balance snapshot'}</small>
          {showCombinedCardBalance && <div className="figure"><small>Card balance</small><strong>{money(snapshot.cardBalance)}</strong></div>}
        </section>
        <SpendingChart snapshot={snapshot} />
      </div>
      <div className="column">
        <section aria-label="Recent expenses">
          <PanelHead title="Recent expenses"><Link className="text-link" href={'/transactions?' + new URLSearchParams({ month: snapshot.month,
            ...(snapshot.account ? { account: snapshot.account } : {}),
          })}>See all</Link></PanelHead>
          <EntryList records={snapshot.recent} accounts={accounts} onDetails={onDetails} />
        </section>
        {!!accounts.length && <section className="linked-accounts" aria-label="Linked accounts">
          <PanelHead title="Linked accounts"><Link className="text-link" href="/accounts">View accounts</Link></PanelHead>
          <Wallet accounts={accounts.slice(0, 2)} onDetails={onDetails} />
        </section>}
      </div>
    </div>
    <SpendingTrend trend={snapshot.trend} />
  </>;
}

export function CategoryView({ snapshot }) {
  const amounts = categories.map((category) => ({ ...category, amount: snapshot.breakdown[category.id] })).filter(({ amount }) => amount !== 0);
  amounts.sort((left, right) => right.amount - left.amount);
  return <section className="panel category-panel">
    <PanelHead title={money(snapshot.net) + ' in net spending'} />
    {!amounts.length && <p className="empty">No posted expenses this month.</p>}
    <ul className="category-list">{amounts.map((category) => {
      const share = snapshot.net ? category.amount / snapshot.net * 100 : null;
      return <li key={category.id}><span className="row-icon"><Icon name={category.icon} /></span>
        <div>
          <p className="category-line"><span>{category.name}</span><span>{money(category.amount)}</span></p>
          <div className="category-bar" aria-hidden="true"><i style={{ width: Math.max(0, Math.min(100, share ?? 0)) + '%' }} /></div>
          {share !== null && <small>{share.toFixed(1)}%</small>}
        </div>
      </li>;
    })}</ul>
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
