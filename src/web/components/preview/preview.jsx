'use client';

import { useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ArrowDownLeft, ArrowUpRight, Bell, CalendarDays, Check, ChevronRight, Eye, EyeOff } from 'lucide-react';
import { motion, MotionConfig, useReducedMotion, useScroll, useTransform } from 'motion/react';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import { Theme } from '@astryxdesign/core/theme';
import { themes, defaultThemeSlug } from '../../astryx-themes.js';
import { money } from '../views.jsx';
import { accounts, buildHistory, monthName } from './data.mjs';
import { CategoryChart, SpendingTrend } from './charts.jsx';
import { ActivityList, Dialog, Picker, Transactions } from './activity.jsx';
import s from './preview.module.css';

const pages = { dashboard: 'Dashboard', transactions: 'Transactions', accounts: 'Accounts' };
const noFilters = { account: '', category: '', query: '' };
const ease = [.22, .8, .2, 1];

function Header({ page, navigate, latest }) {
  const [modal, setModal] = useState('');
  const [read, setRead] = useState(false);
  const { scrollY } = useScroll();
  const height = useTransform(scrollY, [0, 160], ['72px', '58px']);
  const reduced = useReducedMotion();
  function close() { setModal(''); }
  return <header className={s.header}>
    <motion.div className={s.bar} style={{ '--bar-height': reduced ? '72px' : height }}>
      <button className={s.logo} onClick={() => navigate('dashboard')} aria-label="Expense Tracking home">
        <span aria-hidden="true"><i /><i /><i /></span>Expense Tracking
      </button>
      <nav aria-label="Main navigation">
        {Object.entries(pages).map(([key, title]) => <button key={key}
          aria-current={key === page ? 'page' : undefined} onClick={() => navigate(key)}>
          {title}{page === key && <motion.span layoutId="navigation-underline" transition={{ duration: .28, ease }} />}
        </button>)}
      </nav>
      <div className={s.tools}>
        <button aria-label="Notifications" aria-haspopup="dialog" className={s.bell} onClick={() => { setRead(true); setModal('notices'); }}>
          <Bell size={21} />{!read && <i />}
        </button>
        <button aria-label="Profile" aria-haspopup="dialog" onClick={() => setModal('profile')}>
          <img src="/preview/profile.webp" alt="" width="36" height="36" />
        </button>
      </div>
    </motion.div>
    {modal === 'profile' && <Dialog title="Profile" close={close}>
      <dl className={s.facts}>
        <div><dt>Workspace</dt><dd>Demo account</dd></div>
        <div><dt>Currency</dt><dd>Canadian dollar (CAD)</dd></div>
      </dl>
      <a href="/overview" className={s.link}>Sign in to Expense Tracking <ChevronRight size={16} /></a>
    </Dialog>}
    {modal === 'notices' && <Dialog title="Notifications" close={close}>
      <p>All {accounts.length} demo accounts are connected. Your latest transaction is {latest.rows[0].merchant} for {money(Math.abs(latest.rows[0].amount_minor))}.</p>
      <button className={s.link} onClick={() => { close(); navigate('transactions', {}, latest.month); }}>View transactions <ChevronRight size={16} /></button>
    </Dialog>}
  </header>;
}

function Balance({ report, hidden, toggle }) {
  const { scrollY } = useScroll();
  const scale = useTransform(scrollY, [0, 440], [1, 1.17]);
  const y = useTransform(scrollY, [0, 440], ['0%', '7%']);
  const reduced = useReducedMotion();
  return <section className={s.hero} aria-label="Balance overview">
    <motion.img src="/preview/rockies.webp" alt="" fetchPriority="high" style={reduced ? {} : { scale, y }} />
    <div>
      <div className={s.balanceLabel}>
        <h2>Chequing balance · CAD</h2>
        <button onClick={toggle} aria-label={hidden ? 'Show balances' : 'Hide balances'}>
          {hidden ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      <motion.div key={report.month} initial={{ opacity: .7, y: 5 }} animate={{ opacity: 1, y: 0 }}
        className={s.balance}>{hidden ? '••••••' : money(report.balances.rbc)}
      </motion.div>
    </div>
    <div className={s.flows}>
      <div><i><ArrowDownLeft size={19} /></i>
        <span>Income<strong>{hidden ? '••••' : money(report.income)}</strong></span>
      </div>
      <div><i><ArrowUpRight size={19} /></i>
        <span>Expenses<strong>{hidden ? '••••' : money(report.net)}</strong></span>
      </div>
    </div>
  </section>;
}

function CardArt({ account, large }) {
  return <span className={large ? s.fullCard : s.miniCard} aria-hidden="true" style={{ backgroundPosition: 'center ' + account.art }}>
    {large && <><strong>{account.institution}</strong><span>•••• &nbsp; {account.mask}</span></>}
  </span>;
}

function Connections({ report, navigate, hidden }) {
  return <section className={s.panel + ' ' + s.connections}>
    <div className={s.sectionHead}>
      <h2>Connected accounts</h2>
      <button className={s.link} onClick={() => navigate('accounts')}>View all <ChevronRight size={15} /></button>
    </div>
    <ul className={s.rows}>{accounts.map(account => <li key={account.id}>
      <button className={s.account} onClick={() => navigate('accounts', { account: account.id })}>
        <CardArt account={account} />
        <span>{account.name}<small>{account.type} · •• {account.mask}</small></span>
        <strong>{hidden ? '••••' : money(report.balances[account.id])}</strong>
      </button>
    </li>)}</ul>
  </section>;
}

function Accounts({ report, selected, select, navigate, hidden, toggle }) {
  const account = accounts.find(account => account.id === selected) || accounts[0];
  const rows = report.rows.filter(row => row.account === account.id);
  return <div className={s.stack}>
    <div className={s.cards} role="group" aria-label="Connected accounts">
      {accounts.map((item, i) => <motion.button key={item.id} aria-pressed={account.id === item.id}
        onClick={() => select(item.id)} initial={{ y: 12 }} animate={{ y: 0 }} transition={{ duration: .4, delay: i * .06, ease }}>
        <CardArt account={item} large />
        <span className={s.cardInfo}>
          <span>{item.name}<small>{item.type} · •• {item.mask}</small></span>
          <span><strong>{hidden ? '••••' : money(report.balances[item.id])}</strong><small>{i ? 'Balance owed' : 'Available'}</small></span>
        </span>
      </motion.button>)}
    </div>
    <div className={s.connectionStatus}>
      <span><Check size={16} />{accounts.length} accounts connected</span>
      <button className={s.link} onClick={toggle}>{hidden ? 'Show balances' : 'Hide balances'}</button>
    </div>
    <ActivityList key={account.id} title={account.name + ' activity'} rows={rows.slice(0, 6)}
      onViewAll={() => navigate('transactions', { account: account.id })} />
  </div>;
}

export function Preview({ today }) {
  const { reports, months } = useMemo(() => buildHistory(today), [today]);
  const search = useSearchParams();
  const page = Object.hasOwn(pages, search.get('tab')) ? search.get('tab') : 'dashboard';
  const month = months.includes(search.get('period')) ? search.get('period') : months[0];
  const [hidden, setHidden] = useState(false);
  const [filters, setFilters] = useState(noFilters);
  const report = reports[month];
  const toggle = () => setHidden(value => !value);

  function navigate(target, nextFilters = {}, period = month) {
    const url = new URL(window.location.href);
    url.searchParams.set('tab', target);
    url.searchParams.set('period', period);
    window.history.pushState(null, '', url);
    setFilters({ ...noFilters, ...nextFilters });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  return <MotionConfig reducedMotion="user" transition={{ duration: .32, ease }}>
    <div className={s.preview}>
      <a className={s.skip} href="#main">Skip to content</a>
      <Header page={page} navigate={navigate} latest={reports[months[0]]} />
      <main id="main" tabIndex={-1}>
        <div className={s.heading}>
          <h1>{pages[page]}</h1>
          <Picker label="Reporting month" value={month} onChange={value => navigate(page, filters, value)}
            icon={<CalendarDays size={17} />} options={months.map(id => ({ id, name: monthName(id) }))} />
        </div>
        <motion.div key={page} initial={{ opacity: .85, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          {page === 'dashboard' && <div className={s.dashboard}>
            <Balance report={report} hidden={hidden} toggle={toggle} />
            <Connections report={report} navigate={navigate} hidden={hidden} />
            <SpendingTrend reports={reports} month={month} />
            <CategoryChart report={report} onChoose={category => navigate('transactions', { category })} />
            <ActivityList title="Recent transactions" rows={report.rows.slice(0, 5)} onViewAll={() => navigate('transactions')} />
          </div>}
          {page === 'transactions' && <Theme theme={themes[defaultThemeSlug]} mode="light">
            <Transactions key={month} report={report} filters={filters} change={setFilters} />
          </Theme>}
          {page === 'accounts' && <Accounts report={report} selected={filters.account} select={account => setFilters({ ...noFilters, account })}
            navigate={navigate} hidden={hidden} toggle={toggle} />}
        </motion.div>
        <footer><span>Demo workspace · CAD</span><a href="/overview">Sign in to your workspace <ChevronRight size={14} /></a></footer>
      </main>
    </div>
  </MotionConfig>;
}
