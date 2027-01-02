'use client';

import { createClient } from '@supabase/supabase-js';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { activityLabels, categories, isMonth, isUuid } from '@expense/core/reporting.mjs';
import { AccountCard, AccountsView, accountEnding, accountType, CategoryView, displayDate, displayTime, EntryList, money,
  monthDate, monthYear, Overview, sortAccounts, statuses } from './views.jsx';

const pages = { overview: 'Overview', transactions: 'Activity', accounts: 'Accounts', categories: 'Categories' };
// Shown in the bottom tab bar on phones, matching the iPhone app.
const tabIcons = {
  overview: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  transactions: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  accounts: 'M3 7h18v12H3zM3 11h18',
  categories: 'M12 3a9 9 0 1 0 9 9h-9zM15 3.5A9 9 0 0 1 20.5 9H15z',
};

function ReportFilters({ month, months, account, accounts, onChange }) {
  return <>
    <label className="select pill"><span className="sr-only">Account</span><select name="account" value={account}
      onChange={(event) => onChange({ account: event.target.value })}>
      <option value="">All accounts</option>
      {account && !accounts.some(({ id }) => id === account) && <option value={account}>Unavailable account</option>}
      {sortAccounts(accounts).map((entry) => <option key={entry.id} value={entry.id}>
        {entry.name} · {accountType(entry)}{entry.mask && ' · ' + accountEnding(entry)}
      </option>)}
    </select></label>
    <label className="select pill month-filter"><span className="sr-only">Month</span><select name="month" value={month}
      onChange={(event) => onChange({ month: event.target.value })}>
      {months.map((value) => <option key={value} value={value}>{monthYear.format(monthDate(value))}</option>)}
    </select></label>
  </>;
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
    <section className="panel rise">
      <h1>Expense Tracking</h1>
      <p>{live ? 'Sign in to review your connected accounts and expenses.' : 'Sign in to review accounts connected through Plaid Sandbox.'}</p>
      {client ? <form className="form" onSubmit={signIn}>
        <label>Email<input name="email" type="email" spellCheck={false} autoComplete="username" required /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
        {state.message && <p className="error-text" role="alert">{state.message}</p>}
        <button className="button solid block" disabled={state.busy}>{state.busy ? 'Signing in…' : 'Sign in'}</button>
      </form> : <p role="status">Configure Supabase to sign in to this workspace.</p>}
      {!live && <a className="demo-link" href="/demo">Explore the demo →</a>}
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
  return <dialog ref={element} className={alert ? 'alert' : side ? 'side' : undefined} aria-labelledby="workspace-dialog-title" onCancel={(event) => {
    event.preventDefault();
    if (!busy) onClose();
  }}>
    <div className="dialog-head">
      <h2 id="workspace-dialog-title">{title}</h2>
      {!alert && <button className="close" aria-label="Close dialog" type="button" onClick={onClose} disabled={busy}>✕</button>}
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
  return <form className="form" onSubmit={save}>
    <label>Merchant<input name="merchant" maxLength={80} autoComplete="off" required /></label>
    <div className="pair">
      <label>Amount (CAD)<input name="amount" type="number" inputMode="decimal" autoComplete="off" min="0.01" max="999999.99" step="0.01" required /></label>
      <label>Date<input name="date" type="date" defaultValue={latest} max={snapshot.today} required /></label>
      <label>Category<select name="category" required>{categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label>Account<select name="account" value={accountId} onChange={(event) => setAccountId(event.target.value)} required>
        {accounts.map((item) => <option key={item.id} value={item.id}>{item.name} · {accountEnding(item)}</option>)}
      </select></label>
    </div>
    {account && <AccountCard account={account} />}
    {error && <p className="error-text" role="alert">{error}</p>}
    <button className="button solid block" disabled={busy || !account}>{busy ? 'Saving…' : 'Save transaction'}</button>
  </form>;
}

function Details({ rows, account }) {
  return <>
    {account && <AccountCard account={account} />}
    <dl className="details">{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
  </>;
}

function Message({ title, text, children }) {
  return <section className="panel message">
    <h2>{title}</h2>
    <p>{text}</p>
    {children}
  </section>;
}

const demoSession = { access_token: 'demo', user: { id: 'demo' } };

export function Workspace({ config, page, live, demo }) {
  const client = useMemo(() => demo ? null : browserSupabase(config), [config, demo]);
  // Kept between pages, so moving around does not blank the screen while the session is read again.
  const [session, setSession] = useState(demo ? demoSession : config.url && config.key ? lastSession : null);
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
    if (demo) return demo(path, options);
    const { body, headers, ...rest } = options;
    const response = await fetch('/api/' + path, {
      ...rest,
      headers: { ...headers, Authorization: 'Bearer ' + auth, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'The request failed.');
    return result;
  }, [auth, demo]);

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
            method: 'POST', body: {
              publicToken, institution: metadata?.institution?.name,
              accounts: (metadata?.accounts || []).map(({ name, mask, subtype }) => ({ name, mask, subtype })),
            },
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
          setLinkError({ ...linkErrorDetails(metadata.error_code, metadata), connectionId });
        }
      },
      onExit: (problem, metadata) => {
        if (!succeeded) {
          const details = linkErrorDetails(problem?.error_code, metadata);
          setLinkError((previous) => {
            if (!problem && !previous) return null;
            return {
              connectionId,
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
    router.replace((demo ? '/demo' : pathname) + (filters.size ? '?' + filters : ''), { scroll: false });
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

  if (session === undefined) return <main className="signin"><p role="status">Loading your workspace…</p></main>;
  if (!session) return <SignIn client={client} live={live} />;

  const title = pages[page];
  const { accounts, connections } = wallet;
  const cadAccounts = sortAccounts(accounts.filter(({ currency }) => currency === 'CAD'));
  const selectedMonth = requestedMonth || snapshot?.month;
  const reportReady = snapshot && snapshot.month === selectedMonth && (snapshot.account || '') === requestedAccount;
  // While new filters load, the last figures stay on screen. A failed load hides them, so old
  // numbers never sit under a newly selected month or account.
  const report = reportReady || !error ? snapshot : null;
  const reportStale = !!report && !reportReady;
  const months = snapshot ? [...new Set([selectedMonth, ...snapshot.months])].sort().reverse() : [];
  const visibleTransactions = transactions?.key === ledgerKey || !error ? transactions : null;
  const ledgerStale = !!visibleTransactions && visibleTransactions.key !== ledgerKey;
  const updating = !error && (page === 'transactions' ? ledgerStale : reportStale && ['overview', 'categories'].includes(page));
  const detail = dialog?.data;
  const detailAccount = dialog?.type === 'transaction' ? accounts.find(({ id }) => id === detail.account_id) : detail;
  const detailConnection = detailAccount && connections.find(({ id }) => id === detailAccount.connection_id);

  // The demo lives on one page, so its screens are a query setting instead of a path.
  const pageLink = (key, filters) => {
    const params = new URLSearchParams(demo ? { view: key } : {});
    for (const [name, value] of Object.entries(filters)) if (value) params.set(name, value);
    return (demo ? '/demo' : '/' + key) + (params.size ? '?' + params : '');
  };
  const reportLink = (key, { month, account }, categoryId) => pageLink(key, { month, account, category: categoryId });

  const signOut = async () => {
    const result = await client.auth.signOut({ scope: 'local' });
    if (result.error) setError('Could not sign out. Try again.');
  };
  const connectLabel = linkBusy ? 'Opening Plaid…' : 'Connect account';
  const environment = demo ? 'Demo data' : live ? 'Plaid Production' : 'Plaid Sandbox';
  const noAccounts = !!snapshot && !accounts.length && !snapshot.recent.length;
  const signOutControl = demo ? <Link className="button" href="/overview">Sign in</Link>
    : <button className="button" type="button" onClick={signOut}>Sign out</button>;
  const reauth = connections.filter(({ status }) => status === 'reauth_required');

  return <>
    <a className="skip" href="#main">Skip to content</a>
    <header className="topbar">
      <Link className="brand" href="/" translate="no">
        <span aria-hidden="true">$</span>
        <span><b>Expense Tracking</b><small>{environment} · CAD</small></span>
      </Link>
      <nav aria-label="Main">{Object.entries(pages).map(([key, label]) => <Link key={key}
        href={pageLink(key, { month: requestedMonth, account: requestedAccount })}
        aria-current={key === page ? 'page' : undefined}>
        <svg className="tab-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={tabIcons[key]} /></svg>{label}</Link>)}</nav>
      {signOutControl}
    </header>
    <main id="main" tabIndex={-1}>
      <div className="page-heading">
        <h1>{title}</h1>
        {page !== 'accounts' && snapshot && !noAccounts && <ReportFilters month={selectedMonth} months={months}
          account={requestedAccount} accounts={accounts} onChange={changeFilters} />}
        {page === 'accounts' && <button className="button solid large" type="button" disabled={linkBusy} onClick={() => openLink()}>
          + {connectLabel}</button>}
        {['overview', 'transactions'].includes(page) && snapshot && !!cadAccounts.length && <button className="button solid large add" type="button"
          onClick={() => openDialog({ type: 'manual' })}><span aria-hidden="true">+</span><span className="add-label">Add transaction</span></button>}
      </div>
      {error && !!snapshot && <div className="banner danger" role="alert"><p>{error}</p><button className="button" type="button" onClick={refresh}>Retry</button></div>}
      {linkError && <div className="banner danger" role="alert">
        <p><strong>Plaid couldn’t connect this account.</strong> {[
          linkError.code && 'Error code ' + linkError.code,
          linkError.session && 'Link session ID ' + linkError.session,
          linkError.request && 'Request ID ' + linkError.request,
        ].filter(Boolean).join(' · ')}</p>
        <button className="button" type="button" disabled={linkBusy} onClick={() => openLink(linkError.connectionId)}>Try again</button>
      </div>}
      {importing && <div className="banner" role="status"><p><strong>Importing transactions.</strong> Accounts may appear before their history is ready.</p></div>}
      {needsAttention && page !== 'accounts' && <div className="banner warning" role="status">
        <p><strong>Some connections could not sync.</strong> Balances may be out of date.</p>
        <Link className="button" href={pageLink('accounts', {})}>Review accounts</Link>
      </div>}
      {page === 'accounts' && reauth.map((connection) => <div className="banner warning" role="status" key={connection.id}>
        <p><strong>{connection.institution_name} needs you to sign in again.</strong> Its balances stop updating until you do.</p>
      </div>)}
      <p className="sr-only" role="status">{updating ? 'Updating…' : ''}</p>
      {loading && !snapshot && <div className="loading" role="status">
        <span className="panel skeleton" /><span className="panel skeleton" /><span className="panel skeleton" />
        <p className="panel">Loading your workspace…</p>
      </div>}
      {!loading && error && !snapshot && <div role="alert"><Message title="Could not load your workspace" text={error}>
        <button className="button solid" type="button" onClick={refresh}>Retry</button>
        {signOutControl}
      </Message></div>}
      {noAccounts && ['overview', 'accounts'].includes(page) &&
        <Message title="No accounts yet" text="Connect a bank to see your balances and spending here.">
          <button className="button solid" type="button" disabled={linkBusy} onClick={() => openLink()}>{connectLabel}</button>
        </Message>}
      {report && !noAccounts && page === 'overview' &&
        <div className="report" aria-busy={reportStale}><Overview snapshot={report} accounts={accounts} onDetails={openDialog} href={reportLink} /></div>}
      {snapshot && page === 'accounts' && <AccountsView {...wallet} onDetails={openDialog} onReconnect={openLink} onAddAccounts={demo ? undefined : openLink} onSync={syncNow} syncing={requestedSync?.id} />}
      {report && page === 'categories' && <div className="report" aria-busy={reportStale}><CategoryView snapshot={report} href={reportLink} /></div>}
      {snapshot && page === 'transactions' && <section className="ledger" aria-label="Activity">
        <form className="panel filters" onSubmit={(event) => { event.preventDefault(); changeFilters({ query: merchant.trim() }); }}>
          <label className="search"><span className="sr-only">Search transactions</span>
            <input type="search" name="query" autoComplete="off" maxLength={160} value={merchant}
              onChange={(event) => { setMerchant(event.target.value); if (!event.target.value && query) changeFilters({ query: '' }); }}
              placeholder="Search by merchant…" /></label>
          <label className="select pill"><span className="sr-only">Category</span><select name="category" value={category} onChange={(event) => changeFilters({ category: event.target.value })}>
            <option value="">All categories</option>{categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select></label>
          <button className="sr-only">Search</button>
        </form>
        {!cadAccounts.length && <p className="footnote">Connect a CAD account to record a purchase.</p>}
        <div className="report" aria-busy={ledgerStale}>
          {!visibleTransactions ? loading && <p role="status" className="panel empty">Loading transactions…</p>
            : !visibleTransactions.transactions.length
              ? <Message title="No activity for these filters" text="Try another merchant, category or month.">
                {(query || category) && <button className="button solid" type="button"
                  onClick={() => changeFilters({ query: '', category: '' })}>Clear search and category</button>}
              </Message>
              : <div className="panel table">
                <EntryList records={visibleTransactions.transactions} accounts={accounts} onDetails={openDialog} />
                <div className="table-foot">
                  <p>Card payments and transfers are excluded from spending.</p>
                  {visibleTransactions.nextCursor && <button type="button" className="button" disabled={busy || loading || ledgerStale} onClick={loadMore}>Load more</button>}
                </div>
              </div>}
        </div>
      </section>}
    </main>
    {dialog?.type === 'manual' && <Modal title="Add a transaction" onClose={closeDialog} busy={busy}>
      <ManualForm accounts={cadAccounts} snapshot={snapshot} busy={busy} error={modalError}
        onSubmit={(body) => changeData('transactions', { method: 'POST', body }, 'Purchase saved.', body.date.slice(0, 7))} />
    </Modal>}
    {dialog?.type === 'account' && <Modal title={detail.name} onClose={closeDialog} side>
      <Details rows={[
        ['Institution', detailConnection?.institution_name || 'Local fixture'],
        ['Type', accountType(detail)], ['Account ending', accountEnding(detail)],
        ['Available balance', money(detail.available_balance_minor, detail.currency)],
        ['Current balance', money(detail.current_balance_minor, detail.currency)],
        ['Status', statuses[detailConnection?.status] || 'Available'],
        ['Balance as of', detail.balance_at ? displayTime(detail.balance_at) : 'Unavailable'],
      ]} />
    </Modal>}
    {dialog?.type === 'transaction' && <Modal title={detail.merchant} onClose={closeDialog} side>
      <Details account={detailAccount} rows={[
        ['Date', displayDate(detail.reporting_date)],
        ['Activity', activityLabels[detail.kind] || 'Purchase'],
        ...(['purchase', 'refund'].includes(detail.kind) ? [['Category', categories.find(({ id }) => id === detail.category)?.name || 'Other']] : []),
        ['Account', detailAccount ? detailAccount.name + ' ' + accountEnding(detailAccount) : 'Archived account'],
        ['Amount', money(detail.amount_minor, detail.currency)],
        ['Status', detail.pending ? 'Pending' : 'Posted'],
        ['Source', detail.source === 'manual' ? 'Manual purchase' : environment],
        ...(detail.possibleDuplicate ? [['Review', 'A similar imported transaction may already be present.']] : []),
      ]} />
    </Modal>}
    {dialog?.type === 'disconnect' && <Modal title={'Disconnect ' + detail.institution_name + '?'} onClose={closeDialog} busy={busy} alert>
      <p>This removes the connection, its accounts, and imported transactions. Manual purchases stay in your history.</p>
      {modalError && <p className="error-text" role="alert">{modalError}</p>}
      <button className="button danger block" type="button" disabled={busy}
        onClick={() => changeData('connections/' + detail.id, { method: 'DELETE' }, 'Institution disconnected.')}>{busy ? 'Disconnecting…' : 'Disconnect institution'}</button>
      <button className="button block" type="button" disabled={busy} onClick={closeDialog}>Cancel</button>
    </Modal>}
    <div className={'notice' + (notice ? ' visible' : '')} role="status" aria-atomic="true">{notice}</div>
  </>;
}
