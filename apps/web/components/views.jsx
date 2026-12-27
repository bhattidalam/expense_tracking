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
export const accountEnding = (account) => account.mask ? '••' + account.mask : 'Unmasked account';

export function CardArt({ account }) {
  return <span className={'card-art ' + art(account)} aria-hidden="true">
    <span className="card-issuer">{account.name}</span>
    <span className="card-type">{accountType(account)}</span>
    <span className="card-chip" />
    <span className="card-mask">{accountEnding(account)}</span>
  </span>;
}

export function Wallet({ accounts, connections, onDetails }) {
  if (!accounts.length) return <p className="empty">Connected accounts will appear here.</p>;
  return <ul className="account-wallet live-wallet">{accounts.map((account) => {
    const checking = account.subtype === 'checking' && account.type === 'depository';
    const value = checking ? account.available_balance_minor : account.current_balance_minor;
    const institution = connections.find(({ id }) => id === account.connection_id)?.institution_name;
    return <li key={account.id}>
      <CardArt account={account} />
      <button className="wallet-card" type="button" aria-haspopup="dialog" onClick={() => onDetails({ type: 'account', data: account })}>
        <span className="wallet-heading">
          <span className="wallet-account"><strong>{account.name}</strong><small>{institution && institution + ' · '}{accountEnding(account)}</small></span>
          <span className="wallet-balance"><strong>{money(value, account.currency)}</strong><small>{checking ? 'Available' : 'Current'} {account.currency}</small></span>
          <Icon name="arrow" />
        </span>
      </button>
    </li>;
  })}</ul>;
}

export function TransactionTable({ records, accounts, onDetails }) {
  if (!records.length) return <p className="empty ledger-empty">No activity for these filters.</p>;
  return <table>
    <thead><tr>{['Transaction', 'Activity', 'Account', 'Date', 'Amount'].map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
    <tbody>{records.map((entry) => {
      const category = categories.find(({ id }) => id === entry.category) ?? categories.at(-1);
      const account = accounts.find(({ id }) => id === entry.account_id);
      const status = entry.pending ? 'Pending' : entry.possibleDuplicate ? 'Possible duplicate' : entry.source === 'manual' ? 'Manual' : '';
      const movement = entry.kind === 'payment' || entry.kind === 'transfer';
      const activity = activityLabels[entry.kind] || category.name;
      return <tr key={entry.id}>
        <td><button className="merchant" type="button" aria-haspopup="dialog" onClick={() => onDetails({ type: 'transaction', data: entry })}>
          <span className={'merchant-icon ' + (movement ? 'movement-icon' : category.id)}><Icon name={movement ? 'bank' : category.icon} /></span>
          <span><strong>{entry.merchant}</strong><small className="ledger-row-context">{activity} · {displayDate(entry.reporting_date)}
            {account && ' · ' + accountType(account)}{status && ' · ' + status}</small>
            {status && <small className="ledger-row-status">{status}</small>}</span>
        </button></td>
        <td><span className={'category-tag' + (movement ? ' movement-tag' : '')}>{activity}</span></td>
        <td><span className="ledger-account">{account ? account.name : 'Archived account'}
          {account && <small>{accountType(account)}{account.mask && ' · ' + accountEnding(account)}</small>}</span></td>
        <td>{displayDate(entry.reporting_date)}</td>
        <td className={movement ? 'movement-amount' : undefined}>{money(entry.amount_minor, entry.currency)}</td>
      </tr>;
    })}</tbody>
  </table>;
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
  return <section className="panel chart-panel">
    <PanelHead title="Spending activity" subtitle="Daily net spending" />
    <div className="chart chart-bars" role="img" aria-label={'Daily net spending, ' + money(net) + ' this month'}>
      <div className="chart-columns">
        <i className="chart-baseline" style={{ bottom: baseline + '%' }} />
        {dates.map((date) => {
          const amount = daily[date] || 0;
          return <div className="chart-column" key={date}><span title={displayDate(date) + ' · ' + money(amount)}
            className={amount < 0 ? 'refund-bar' : ''} style={{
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

export function Overview({ snapshot, accounts, connections, onDetails }) {
  const selectedAccount = accounts.find(({ id }) => id === snapshot.account);
  const showCardBalance = selectedAccount?.type === 'credit';
  const balance = selectedAccount
    ? showCardBalance ? selectedAccount.current_balance_minor : selectedAccount.available_balance_minor
    : snapshot.account ? null : snapshot.available;
  const balanceLabel = showCardBalance ? 'Current card balance' : selectedAccount ? 'Available balance' : 'Available in chequing';
  const showCombinedCardBalance = !snapshot.account && accounts.some(({ type, currency }) => type === 'credit' && currency === 'CAD');
  const change = snapshot.priorNet > 0 ? (snapshot.net - snapshot.priorNet) / snapshot.priorNet : null;
  const comparison = change === null ? 'Prior month comparison unavailable' : change === 0 ? 'Same as previous month'
    : Math.abs(change).toLocaleString('en-CA', { style: 'percent', maximumFractionDigits: 1 }) +
      (change < 0 ? ' less' : ' more') + ' than previous month';
  return <>
    <section className={'metrics' + (showCombinedCardBalance ? ' three-metrics' : '')} aria-label="Balances and spending">
      <article className="metric available-metric">
        <div className="metric-label">{balanceLabel} <span className="metric-icon"><Icon name="bank" /></span></div>
        <strong>{money(balance, selectedAccount?.currency || 'CAD')}</strong><small>{selectedAccount?.name || 'Latest balance snapshot'}</small>
      </article>
      {showCombinedCardBalance && <article className="metric card-balance-metric">
        <div className="metric-label">Total card balance <span className="metric-icon"><Icon name="bank" /></span></div>
        <strong>{money(snapshot.cardBalance)}</strong><small>Latest balance snapshot</small>
      </article>}
      <article className="metric spending-metric">
        <div className="metric-label">Net spending <span className="metric-icon"><Icon name="wallet" /></span></div>
        <strong>{money(snapshot.net)}</strong><small>{comparison}</small>
        <div className="metric-stats"><span><b>{snapshot.count}</b> purchases</span><span><b>{money(snapshot.average)}</b> average purchase</span></div>
      </article>
    </section>
    <div className="dashboard-grid">
      <SpendingChart snapshot={snapshot} />
      <section className="panel accounts-panel">
        <PanelHead title="Linked accounts" subtitle={accounts.length + ' connected'}><Link className="text-link" href="/accounts">View accounts <Icon name="arrow" /></Link></PanelHead>
        <Wallet accounts={accounts.slice(0, 2)} connections={connections} onDetails={onDetails} />
      </section>
    </div>
    <SpendingTrend trend={snapshot.trend} />
    <section className="panel table-panel">
      <PanelHead title="Recent expenses"><Link className="text-link" href={'/transactions?' + new URLSearchParams({ month: snapshot.month,
        ...(snapshot.account ? { account: snapshot.account } : {}),
      })}>View transactions <Icon name="arrow" /></Link></PanelHead>
      <TransactionTable records={snapshot.recent} accounts={accounts} onDetails={onDetails} />
    </section>
  </>;
}

export function CategoryView({ snapshot }) {
  const amounts = categories.map((category) => ({ ...category, amount: snapshot.breakdown[category.id] })).filter(({ amount }) => amount !== 0);
  amounts.sort((left, right) => right.amount - left.amount);
  return <section className="panel category-panel">
    <PanelHead title="Category breakdown" subtitle={money(snapshot.net) + ' in net spending'} />
    {!amounts.length && <p className="empty">No posted expenses this month.</p>}
    <ul className="category-list">{amounts.map((category) => {
      const share = snapshot.net ? category.amount / snapshot.net * 100 : null;
      return <li key={category.id}><span className={'merchant-icon ' + category.id}><Icon name={category.icon} /></span>
        <div><strong>{category.name}</strong><div className="category-bar" aria-hidden="true">
          <i style={{ width: Math.max(0, Math.min(100, share ?? 0)) + '%', background: category.color }} />
        </div></div>
        <div className="category-amount"><strong>{money(category.amount)}</strong>{share !== null && <small>{share.toFixed(1)}%</small>}</div>
      </li>;
    })}</ul>
  </section>;
}

export const statuses = {
  syncing: 'Importing transactions', connected: 'Connected', error: 'Sync failed', reauth_required: 'Reconnect required', disconnecting: 'Disconnect in progress',
};

export function AccountsView({ accounts, connections, onDetails, onReconnect, onSync, syncing }) {
  return <section className="panel account-page">
    <PanelHead title="Linked accounts" subtitle={accounts.length + ' connected'} />
    <Wallet accounts={accounts} connections={connections} onDetails={onDetails} />
    {!!connections.length && <ul className="connection-list">{connections.map((connection) => <li key={connection.id}>
      <div><strong>{connection.institution_name}</strong><small>{statuses[connection.status] || connection.status}
        {connection.last_successful_sync_at && ' · Last synced ' + new Date(connection.last_successful_sync_at).toLocaleString('en-CA')}</small></div>
      <div className="connection-actions">
        {connection.status === 'reauth_required' && <button className="button secondary" type="button" onClick={() => onReconnect(connection.id)}>Reconnect</button>}
        {['connected', 'error'].includes(connection.status) && <button className="button secondary" type="button"
          disabled={!!syncing} onClick={() => onSync(connection)}>{syncing === connection.id ? 'Sync requested' : 'Sync now'}</button>}
        <button className="button secondary" type="button" onClick={() => onDetails({ type: 'disconnect', data: connection })}>Disconnect</button>
      </div>
    </li>)}</ul>}
  </section>;
}
