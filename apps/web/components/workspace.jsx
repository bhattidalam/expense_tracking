'use client';

import { createClient } from '@supabase/supabase-js';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { activityLabels, categories, isMonth, isUuid } from '@expense/core/reporting.mjs';
import { Icon } from './icon.jsx';
import { AccountsView, accountEnding, accountType, CardArt, CategoryView, displayDate, EntryList, money, Overview, statuses } from './views.jsx';

const pages = {
  overview: ['Overview', 'grid'],
  transactions: ['Activity', 'list'],
  accounts: ['Accounts', 'bank'],
  categories: ['Categories', 'pie'],
};
const monthFormat = new Intl.DateTimeFormat('en-CA', { month: 'long', timeZone: 'UTC' });

function ReportFilters({ month, months, account, accounts, onChange }) {
  const year = month.slice(0, 4);
  const years = [...new Set(months.map((value) => value.slice(0, 4)))];
  const position = months.indexOf(month);
  const older = months[position + 1];
  const newer = months[position - 1];
  return <section className="report-filters" aria-label="Reporting filters">
    <div className="report-period">
      <button className="step previous" type="button" aria-label="Previous month" disabled={!older}
        onClick={() => onChange({ month: older })}><Icon name="down" /></button>
      <label className="chip"><span className="sr-only" id="report-month-label">Month</span><select name="month" aria-labelledby="report-month-label" value={month} onChange={(event) => onChange({ month: event.target.value })}>
        {months.filter((value) => value.startsWith(year + '-')).map((value) => <option key={value} value={value}>
          {monthFormat.format(new Date(value + '-01T00:00:00Z'))}</option>)}
      </select></label>
      <label className="chip"><span className="sr-only" id="report-year-label">Year</span><select name="year" aria-labelledby="report-year-label" value={year} onChange={(event) => {
        const nextYear = event.target.value;
        const sameMonth = nextYear + month.slice(4);
        onChange({ month: months.includes(sameMonth) ? sameMonth : months.find((value) => value.startsWith(nextYear + '-')) });
      }}>
        {years.map((value) => <option key={value} value={value}>{value}</option>)}
      </select></label>
      <button className="step next" type="button" aria-label="Next month" disabled={!newer}
        onClick={() => onChange({ month: newer })}><Icon name="down" /></button>
    </div>
    <label className="chip"><span className="sr-only" id="report-account-label">Account</span><select name="account" aria-labelledby="report-account-label" value={account}
      onChange={(event) => onChange({ account: event.target.value })}>
      <option value="">All accounts</option>
      {account && !accounts.some(({ id }) => id === account) && <option value={account}>Unavailable account</option>}
      {accounts.map((entry) => <option key={entry.id} value={entry.id}>
        {entry.name} · {accountType(entry)}{entry.mask && ' · ' + accountEnding(entry)}
      </option>)}
    </select></label>
  </section>;
}
const linkStorage = 'expense-tracking.plaid-link';
let scriptPromise;
let browserClient;
let lastSession;

function linkErrorDetails(code, metadata) {
  return {
    code: typeof code === 'string' && /^[A-Z0-9_]{1,80}$/.test(code) ? code : null,
    session: typeof metadata?.link_session_id === 'string' && /^[a-z0-9-]{8,80}$/i.test(metadata.link_session_id)
      ? metadata.link_session_id : null,
    request: typeof metadata?.request_id === 'string' && /^[a-z0-9_-]{4,80}$/i.test(metadata.request_id)
      ? metadata.request_id : null,
  };
}

function browserSupabase({ url, key }) {
  if (typeof window === 'undefined' || !url || !key) return null;
  if (!browserClient) browserClient = createClient(url, key);
  return browserClient;
}

function loadPlaid() {
  if (window.Plaid) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.plaid.com/link/v2/stable/link-initialize.js';
      script.onload = resolve;
      script.onerror = () => {
        script.remove();
        reject(new Error('Plaid Link could not load. Try again.'));
      };
      document.head.append(script);
    }).catch((error) => {
      scriptPromise = null;
      throw error;
    });
  }
  return scriptPromise;
}

function Brand() {
  return <Link className="brand" href="/" translate="no"><span className="brand-mark" aria-hidden="true"><i /><i /><i /></span> Expense Tracking</Link>;
}

function SignIn({ client, live }) {
  const [state, setState] = useState({ message: '', busy: false });
  async function signIn(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setState({ message: '', busy: true });
    try {
      const { error } = await client.auth.signInWithPassword({
        email: fields.get('email').trim(), password: fields.get('password'),
      });
      setState({ message: error ? 'Sign-in failed. Check your email and password.' : '', busy: false });
    } catch {
      setState({ message: 'Could not reach Supabase. Try again.', busy: false });
    }
  }
  return <main className="signin" id="main">
    <span className="brand-mark large" aria-hidden="true"><i /><i /><i /></span>
    <section data-enter>
      <h1>Expense Tracking</h1>
      <p>{live ? 'Sign in to review your connected accounts and expenses.' : 'Connect simulated accounts and review your expenses in Plaid Sandbox.'}</p>
      {client ? <form className="transaction-form" onSubmit={signIn}>
        <div className="field-group">
          <label><span className="sr-only">Email</span><input name="email" type="email" placeholder="Email" spellCheck={false} autoComplete="username" required /></label>
          <label><span className="sr-only">Password</span><input name="password" type="password" placeholder="Password" autoComplete="current-password" required /></label>
        </div>
        {state.message && <p className="error-text" role="alert">{state.message}</p>}
        <button className="button primary" disabled={state.busy}>{state.busy ? 'Signing in…' : 'Sign in'}</button>
      </form> : <p role="status">Configure Supabase to sign in to this workspace.</p>}
      {!live && <a className="text-link" href="/demo">Explore the demo <Icon name="arrow" /></a>}
    </section>
  </main>;
}

function Modal({ title, onClose, busy, alert, side, children }) {
  const element = useRef(null);
  useEffect(() => {
    const dialog = element.current;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  return <dialog ref={element} className={alert ? 'alert' : side ? 'sheet inspector' : 'sheet'} aria-labelledby="workspace-dialog-title" onCancel={(event) => {
    event.preventDefault();
    if (!busy) onClose();
  }}>
    <div className="dialog-head">
      {!alert && <button className="icon-button" aria-label="Close dialog" type="button" onClick={onClose} disabled={busy}><Icon name="close" /></button>}
      <h2 id="workspace-dialog-title">{title}</h2>
    </div>
    {children}
  </dialog>;
}

function ManualForm({ accounts, snapshot, onSubmit, busy, error }) {
  const [accountId, setAccountId] = useState(accounts[0]?.id || '');
  const idempotencyKey = useRef(null);
  function save(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    idempotencyKey.current ??= crypto.randomUUID();
    onSubmit({
      merchant: fields.get('merchant'), category: fields.get('category'), accountId,
      date: fields.get('date'), cents: Math.round(Number(fields.get('amount')) * 100),
      idempotencyKey: idempotencyKey.current,
    });
  }
  const account = accounts.find(({ id }) => id === accountId);
  const end = new Date(Date.UTC(Number(snapshot.month.slice(0, 4)), Number(snapshot.month.slice(5)), 0)).toISOString().slice(0, 10);
  const latest = snapshot.today < end ? snapshot.today : end;
  return <form className="transaction-form" onSubmit={save}>
    <div className="field-group">
      <label>Merchant<input name="merchant" maxLength={80} autoComplete="off" required /></label>
      <label>Amount (CAD)<input name="amount" type="number" inputMode="decimal" autoComplete="off" min="0.01" max="999999.99" step="0.01" required /></label>
      <label>Date<input name="date" type="date" defaultValue={latest} max={snapshot.today} required /></label>
    </div>
    <div className="field-group">
      <label>Category<select name="category" required>{categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label>Account<select name="account" value={accountId} onChange={(event) => setAccountId(event.target.value)} required>
        {accounts.map((item) => <option key={item.id} value={item.id}>{item.name} · {accountEnding(item)}</option>)}
      </select></label>
    </div>
    {account && <CardArt account={account} />}
    {error && <p className="error-text" role="alert">{error}</p>}
    <button className="button primary block" disabled={busy || !account}>{busy ? 'Saving…' : 'Save transaction'}</button>
  </form>;
}

function Details({ rows, account }) {
  return <>
    {account && <CardArt account={account} />}
    <dl className="details">{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
  </>;
}

export function Workspace({ config, page, live }) {
  const client = useMemo(() => browserSupabase(config), [config]);
  // Kept between pages, so moving around does not blank the screen while the session is read again.
  const [session, setSession] = useState(config.url && config.key ? lastSession : null);
  const [wallet, setWallet] = useState({ accounts: [], connections: [] });
  const [snapshot, setSnapshot] = useState(null);
  const [transactions, setTransactions] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [linkError, setLinkError] = useState(null);
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState(null);
  const [modalError, setModalError] = useState('');
  const [busy, setBusy] = useState(false);
  const [linkBusy, setLinkBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [requestedSync, setRequestedSync] = useState(null);
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const requestedMonth = isMonth(search.get('month')) ? search.get('month') : '';
  const requestedAccount = isUuid(search.get('account')) ? search.get('account') : '';
  const category = search.get('category') || '';
  const query = search.get('query') || '';
  const ledgerKey = JSON.stringify([requestedMonth, requestedAccount, category, query]);
  const [merchant, setMerchant] = useState(query);
  const auth = session?.access_token;
  const owner = session?.user.id;
  const refresh = useCallback(() => setRevision((current) => current + 1), []);

  useEffect(() => {
    if (!client) return;
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, nextSession) => {
      lastSession = nextSession;
      setSession(nextSession);
    });
    return () => subscription.unsubscribe();
  }, [client]);

  useEffect(() => {
    setSnapshot(null);
    setTransactions(null);
    setWallet({ accounts: [], connections: [] });
    setError('');
    setLinkError(null);
    setNotice('');
    setDialog(null);
    setRequestedSync(null);
  }, [owner]);

  const api = useCallback(async (path, options = {}) => {
    const { body, headers, ...rest } = options;
    const response = await fetch('/api/' + path, {
      ...rest,
      headers: { ...headers, Authorization: 'Bearer ' + auth, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'The request failed.');
    return result;
  }, [auth]);

  useEffect(() => {
    if (!auth) return;
    const controller = new AbortController();
    const signal = controller.signal;
    setLoading(true);
    setError('');
    async function load() {
      try {
        const filters = new URLSearchParams();
        if (requestedMonth) filters.set('month', requestedMonth);
        if (requestedAccount && page !== 'accounts') filters.set('account', requestedAccount);
        if (page === 'overview') filters.set('trend', '1');
        const overview = await api('overview?' + filters, { signal });
        if (signal.aborted) return;
        setWallet(overview.wallet);
        setSnapshot(overview);
        if (page === 'transactions') {
          filters.set('month', overview.month);
          if (query) filters.set('query', query);
          if (category) filters.set('category', category);
          const entries = await api('transactions?' + filters, { signal });
          if (!signal.aborted) setTransactions({ ...entries, key: ledgerKey });
        }
      } catch (problem) {
        if (!signal.aborted) setError(problem.message);
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, [api, auth, category, ledgerKey, page, query, requestedAccount, requestedMonth, revision]);

  const importing = wallet.connections.some(({ status }) => status === 'syncing');
  const needsAttention = wallet.connections.some(({ status }) => ['error', 'reauth_required'].includes(status));
  useEffect(() => {
    if (!importing && !requestedSync) return;
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [importing, refresh, requestedSync]);

  useEffect(() => {
    if (!requestedSync) return;
    const connection = wallet.connections.find(({ id }) => id === requestedSync.id);
    if (!connection || connection.status === 'reauth_required' ||
        connection.last_successful_sync_at !== requestedSync.lastSuccessful) {
      setRequestedSync(null);
      return;
    }
    const timer = setTimeout(() => setRequestedSync(null), Math.max(0, requestedSync.deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [requestedSync, wallet.connections]);

  async function syncNow(connection) {
    setRequestedSync({ id: connection.id, lastSuccessful: connection.last_successful_sync_at, deadline: Date.now() + 60000 });
    try {
      await api('connections/' + connection.id + '/sync', { method: 'POST' });
      setNotice('Sync requested.');
      refresh();
    } catch (problem) {
      setRequestedSync(null);
      setError(problem.message);
    }
  }

  useEffect(() => setMerchant(query), [query]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const showLink = useCallback(async (token, connectionId, redirect) => {
    setLinkError(null);
    await loadPlaid();
    let succeeded = false;
    if (!redirect) sessionStorage.setItem(linkStorage, JSON.stringify({ token, connectionId }));
    const cleanUp = () => {
      sessionStorage.removeItem(linkStorage);
      if (redirect) window.history.replaceState(null, '', pathname);
      setLinkBusy(false);
      handler.destroy();
    };
    const handler = window.Plaid.create({
      token,
      ...(redirect ? { receivedRedirectUri: redirect } : {}),
      onSuccess: async (publicToken, metadata) => {
        succeeded = true;
        setLinkError(null);
        try {
          if (connectionId) await api('connections/' + connectionId + '/resume', { method: 'POST' });
          else await api('connections/exchange', {
            method: 'POST', body: { publicToken, institution: metadata?.institution?.name },
          });
          cleanUp();
          setNotice('Connection saved. Importing transactions.');
          refresh();
        } catch (problem) {
          cleanUp();
          setError(problem.message);
        }
      },
      onEvent: (name, metadata) => {
        if (!succeeded && name === 'ERROR' && metadata?.error_code) {
          setLinkError(linkErrorDetails(metadata.error_code, metadata));
        }
      },
      onExit: (problem, metadata) => {
        if (!succeeded) {
          const details = linkErrorDetails(problem?.error_code, metadata);
          setLinkError((previous) => {
            if (!problem && !previous) return null;
            return {
              code: details.code ?? previous?.code,
              session: details.session ?? previous?.session,
              request: details.request ?? previous?.request,
            };
          });
        }
        cleanUp();
      },
    });
    handler.open();
  }, [api, pathname, refresh]);

  const resumedLink = useRef(false);
  useEffect(() => {
    if (!auth || resumedLink.current || !search.has('oauth_state_id')) return;
    resumedLink.current = true;
    const stored = sessionStorage.getItem(linkStorage);
    if (!stored) {
      setError('Your Plaid Link session expired. Connect the account again.');
      return;
    }
    const { token, connectionId } = JSON.parse(stored);
    setLinkBusy(true);
    showLink(token, connectionId, window.location.href).catch((problem) => {
      setLinkBusy(false);
      setError(problem.message);
    });
  }, [auth, search, showLink]);

  async function openLink(connectionId) {
    setLinkBusy(true);
    setError('');
    setLinkError(null);
    try {
      const path = connectionId ? 'connections/' + connectionId + '/update' : 'connections/link-token';
      const { linkToken } = await api(path, { method: 'POST' });
      await showLink(linkToken, connectionId);
    } catch (problem) {
      setLinkBusy(false);
      setError(problem.message);
    }
  }

  function changeFilters(values) {
    const filters = new URLSearchParams(search);
    for (const [key, value] of Object.entries(values)) {
      if (value) filters.set(key, value);
      else filters.delete(key);
    }
    router.replace(pathname + (filters.size ? '?' + filters : ''), { scroll: false });
  }

  async function loadMore() {
    const cursor = transactions?.nextCursor;
    if (!cursor || transactions.key !== ledgerKey) return;
    setBusy(true);
    try {
      const filters = new URLSearchParams({ month: snapshot.month, category, query, cursor });
      if (requestedAccount) filters.set('account', requestedAccount);
      const next = await api('transactions?' + filters);
      setTransactions((current) => current === transactions
        ? { ...next, key: ledgerKey, transactions: [...current.transactions, ...next.transactions] }
        : current);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  function openDialog(value) {
    setModalError('');
    setDialog(value);
  }
  const closeDialog = () => setDialog(null);

  async function changeData(path, options, message, targetMonth) {
    setBusy(true);
    setModalError('');
    try {
      await api(path, options);
      if (targetMonth) changeFilters({ month: targetMonth, account: options.body.accountId, category: '', query: '' });
      closeDialog();
      setNotice(message);
      refresh();
    } catch (problem) {
      setModalError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  if (session === undefined) return <main className="signin"><Brand /><p role="status">Loading your workspace…</p></main>;
  if (!session) return <SignIn client={client} live={live} />;

  const [title] = pages[page];
  const { accounts, connections } = wallet;
  const cadAccounts = accounts.filter(({ currency }) => currency === 'CAD');
  const selectedMonth = requestedMonth || snapshot?.month;
  const reportReady = snapshot && snapshot.month === selectedMonth && (snapshot.account || '') === requestedAccount;
  // While new filters load, the last figures stay on screen. A failed load hides them, so old
  // numbers never sit under a newly selected month or account.
  const report = reportReady || !error ? snapshot : null;
  const reportStale = !!report && !reportReady;
  const months = snapshot ? [...new Set([selectedMonth, ...snapshot.months])].sort().reverse() : [];
  const reportQuery = new URLSearchParams();
  if (requestedMonth) reportQuery.set('month', requestedMonth);
  if (requestedAccount) reportQuery.set('account', requestedAccount);
  const visibleTransactions = transactions?.key === ledgerKey || !error ? transactions : null;
  const ledgerStale = !!visibleTransactions && visibleTransactions.key !== ledgerKey;
  const updating = !error && (page === 'transactions' ? ledgerStale : reportStale && ['overview', 'categories'].includes(page));
  const detail = dialog?.data;
  const detailAccount = dialog?.type === 'transaction' ? accounts.find(({ id }) => id === detail.account_id) : detail;
  const detailConnection = detailAccount && connections.find(({ id }) => id === detailAccount.connection_id);

  const signOut = async () => {
    const result = await client.auth.signOut({ scope: 'local' });
    if (result.error) setError('Could not sign out. Try again.');
  };
  const connectLabel = linkBusy ? 'Opening Plaid…' : 'Connect account';
  const environment = live ? 'Plaid Production' : 'Plaid Sandbox';
  const environmentNote = live ? 'Bank connections · CAD' : 'Simulated accounts · CAD';
  const noAccounts = !!report && !accounts.length;

  return <>
    <a className="skip" href="#main">Skip to content</a>
    <aside className="sidebar">
      <Brand />
      <nav aria-label="Main navigation">{Object.entries(pages).map(([key, [label, icon]]) => <Link key={key}
        href={'/' + key + (reportQuery.size ? '?' + reportQuery : '')}
        aria-current={key === page ? 'page' : undefined}><Icon name={icon} /><span>{label}</span></Link>)}</nav>
      <div className="sidebar-footer">
        <div><strong>{environment}</strong><small>{environmentNote}</small></div>
        <button className="button gray" type="button" onClick={signOut}>Sign out</button>
      </div>
    </aside>
    <div className="shell">
      <main id="main" tabIndex={-1} className={'page-' + page}>
        <div className="toolbar">
        <header className="page-heading">
          <h1>{title}</h1>
          {page === 'accounts' && <button className="add-button" type="button" disabled={linkBusy} onClick={() => openLink()}>
            <Icon name="plus" /><span>{connectLabel}</span></button>}
          {['overview', 'transactions'].includes(page) && snapshot && !!cadAccounts.length && <button className="add-button" type="button"
            onClick={() => openDialog({ type: 'manual' })}><Icon name="plus" /><span>Add transaction</span></button>}
        </header>
        {page !== 'accounts' && snapshot && <ReportFilters month={selectedMonth} months={months} account={requestedAccount}
          accounts={accounts} onChange={changeFilters} />}
        </div>
        {error && <div className="feedback danger" role="alert"><span>{error}</span><button className="button tinted" onClick={refresh}>Retry dashboard</button></div>}
        {linkError && <div className="feedback danger" role="alert">
          <div>
            <strong>Plaid couldn’t connect this account.</strong>
            {(linkError.code || linkError.session || linkError.request) && <dl className="details">
              {linkError.code && <div><dt>Error code</dt><dd><code>{linkError.code}</code></dd></div>}
              {linkError.session && <div><dt>Link session ID</dt><dd><code>{linkError.session}</code></dd></div>}
              {linkError.request && <div><dt>Request ID</dt><dd><code>{linkError.request}</code></dd></div>}
            </dl>}
          </div>
        </div>}
        {importing && <div className="feedback info" role="status">Importing transactions. Accounts may appear before their history is ready.</div>}
        {needsAttention && page !== 'accounts' && <div className="feedback warning" role="status">
          Some connections could not sync. <Link className="text-link" href="/accounts">Review accounts <Icon name="arrow" /></Link>
        </div>}
        <p className="sr-only" role="status">{updating ? 'Updating…' : ''}</p>
        {loading && !snapshot && <div className="loading" role="status">
          <span className="skeleton" /><span className="skeleton" /><span className="skeleton" />Loading your workspace…
        </div>}
        {noAccounts && page === 'overview' && <section className="panel welcome">
          <span className="row-icon tinted"><Icon name="bank" /></span>
          <h2>No accounts yet</h2>
          <p>Connect a bank to see your balances and spending here.</p>
          <button className="button primary" type="button" disabled={linkBusy} onClick={() => openLink()}>{connectLabel}</button>
        </section>}
        {report && page === 'overview' && (!!accounts.length || !!report.recent.length) &&
          <div className="report" aria-busy={reportStale}><Overview snapshot={report} {...wallet} onDetails={openDialog} /></div>}
        {snapshot && page === 'accounts' && <AccountsView {...wallet} onDetails={openDialog} onReconnect={openLink} onSync={syncNow} syncing={requestedSync?.id} />}
        {page === 'accounts' && <div className="account-footer">
          <button className="panel sign-out" type="button" onClick={signOut}>Sign out</button>
          <p className="footnote">{environment} · {environmentNote}</p>
        </div>}
        {report && page === 'categories' && <div className="report" aria-busy={reportStale}><CategoryView snapshot={report} /></div>}
        {snapshot && page === 'transactions' && <section className="ledger" aria-label="Activity">
          <form className="filters" onSubmit={(event) => { event.preventDefault(); changeFilters({ query: merchant.trim() }); }}>
            <label className="search-control"><span className="sr-only">Search transactions</span><Icon name="search" />
              <input type="search" name="query" autoComplete="off" maxLength={160} value={merchant}
                onChange={(event) => { setMerchant(event.target.value); if (!event.target.value && query) changeFilters({ query: '' }); }}
                placeholder="Search by merchant…" /></label>
            <label className="chip"><span className="sr-only">Category</span><select name="category" value={category} onChange={(event) => changeFilters({ category: event.target.value })}>
              <option value="">All categories</option>{categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select></label>
            <button className="sr-only">Search</button>
            {(query || category) && <button className="button gray" type="button"
              onClick={() => changeFilters({ query: '', category: '' })}>Clear search and category</button>}
          </form>
          {!cadAccounts.length && <p className="footnote">Connect a CAD account to record a purchase.</p>}
          <div className="report" aria-busy={ledgerStale}>
            {!visibleTransactions ? loading && <p role="status" className="empty">Loading transactions…</p> :
              <EntryList grouped records={visibleTransactions.transactions} accounts={accounts} onDetails={openDialog} />}
          </div>
          {visibleTransactions?.nextCursor && <button type="button" className="button tinted block" disabled={busy || loading || ledgerStale} onClick={loadMore}>Load more</button>}
          <p className="footnote">Card payments and transfers are excluded from spending.</p>
        </section>}
      </main>
    </div>
    {dialog?.type === 'manual' && <Modal title="Add a transaction" onClose={closeDialog} busy={busy}>
      <ManualForm accounts={cadAccounts} snapshot={snapshot} busy={busy} error={modalError}
        onSubmit={(body) => changeData('transactions', { method: 'POST', body }, 'Purchase saved.', body.date.slice(0, 7))} />
    </Modal>}
    {dialog?.type === 'account' && <Modal title={detail.name} onClose={closeDialog} side>
      <Details account={detail} rows={[
        ['Institution', detailConnection?.institution_name || 'Local fixture'],
        ['Type', accountType(detail)], ['Account ending', accountEnding(detail)],
        ['Available balance', money(detail.available_balance_minor, detail.currency)],
        ['Current balance', money(detail.current_balance_minor, detail.currency)],
        ['Status', statuses[detailConnection?.status] || 'Available'],
        ['Balance timestamp', detail.balance_at ? new Date(detail.balance_at).toLocaleString('en-CA') : 'Unavailable'],
      ]} />
    </Modal>}
    {dialog?.type === 'transaction' && <Modal title={detail.merchant} onClose={closeDialog} side>
      <Details account={detailAccount} rows={[
        ['Date', displayDate(detail.reporting_date)],
        ['Activity', activityLabels[detail.kind] || 'Purchase'],
        ...(['purchase', 'refund'].includes(detail.kind) ? [['Category', categories.find(({ id }) => id === detail.category)?.name || 'Other']] : []),
        ['Account', detailAccount?.name || 'Archived account'],
        ['Amount', money(detail.amount_minor, detail.currency)],
        ['Status', detail.pending ? 'Pending' : 'Posted'],
        ['Source', detail.source === 'manual' ? 'Manual purchase' : live ? 'Plaid' : 'Plaid Sandbox'],
        ...(detail.possibleDuplicate ? [['Review', 'A similar imported transaction may already be present.']] : []),
      ]} />
    </Modal>}
    {dialog?.type === 'disconnect' && <Modal title={'Disconnect ' + detail.institution_name + '?'} onClose={closeDialog} busy={busy} alert>
      <p>This removes the connection, its accounts, and imported transactions. Manual purchases stay in your history.</p>
      {modalError && <p className="error-text" role="alert">{modalError}</p>}
      <button className="button gray block danger-text" type="button" disabled={busy}
        onClick={() => changeData('connections/' + detail.id, { method: 'DELETE' }, 'Institution disconnected.')}>{busy ? 'Disconnecting…' : 'Disconnect institution'}</button>
      <button className="button gray block" type="button" disabled={busy} onClick={closeDialog}>Cancel</button>
    </Modal>}
    <div className={'notice' + (notice ? ' visible' : '')} role="status" aria-atomic="true">{notice}</div>
  </>;
}
