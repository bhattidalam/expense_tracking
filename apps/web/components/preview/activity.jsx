import { useEffect, useRef, useState } from 'react';
import { ArrowDownLeft, CarFront, ChevronDown, ChevronRight, Coffee, CreditCard, House, Play, ShoppingBag, ShoppingBasket, X } from 'lucide-react';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Button } from '@astryxdesign/core/Button';
import { motion } from 'motion/react';
import { displayDate, money } from '../views.jsx';
import { accounts, activityTypes, monthName } from './data.mjs';
import s from './preview.module.css';

const icons = {
  housing: House, transport: CarFront, food: Coffee, groceries: ShoppingBasket,
  shopping: ShoppingBag, subscriptions: Play, income: ArrowDownLeft, payment: CreditCard,
};

export function Picker({ label, value, onChange, icon, options }) {
  return <label className={s.picker}>
    {icon}<span>{options.find(option => option.id === value)?.name}</span><ChevronDown size={15} />
    <select aria-label={label} value={value} onChange={event => onChange(event.target.value)}>
      {options.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
    </select>
  </label>;
}

export function Dialog({ title, close, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className={s.dialog} aria-labelledby="preview-dialog-title"
    onCancel={close} onClick={event => { if (event.target === ref.current) close(); }}>
    <div>
      <div className={s.sectionHead}>
        <h2 id="preview-dialog-title">{title}</h2>
        <button className={s.circle} aria-label="Close" onClick={close}><X size={18} /></button>
      </div>
      {children}
    </div>
  </dialog>;
}

function amountText(amount) {
  return (amount < 0 ? '+' : '−') + money(Math.abs(amount));
}

export function ActivityList({ title, rows, onViewAll }) {
  const [detail, setDetail] = useState(null);
  return <section className={s.panel}>
    <div className={s.sectionHead}><h2>{title}</h2>
      {onViewAll && <button className={s.link} onClick={onViewAll}>View all <ChevronRight size={16} /></button>}
    </div>
    <ul className={s.rows}>
      {rows.map(row => {
        const type = activityTypes.find(item => item.id === row.category);
        const account = accounts.find(item => item.id === row.account);
        const Symbol = icons[row.category];
        return <li key={row.id}>
          <button onClick={() => setDetail({ row, account, type })} className={s.transaction} aria-haspopup="dialog">
            <span className={s.symbol} style={{ color: type.colour }}><Symbol size={19} /></span>
            <span className={s.merchant}>{row.merchant}<small>{type.name} · {displayDate(row.reporting_date)}</small></span>
            <span>{type.name}</span>
            <span>{account.name} · {account.mask}</span>
            <span>{displayDate(row.reporting_date)}</span>
            <strong data-income={row.kind === 'income'}>{amountText(row.amount_minor)}</strong>
          </button>
        </li>;
      })}
    </ul>
    {!rows.length && <p className={s.empty}>No transactions match these filters.</p>}
    {detail && <Dialog title={detail.row.merchant} close={() => setDetail(null)}>
      <dl className={s.facts}>
        <div><dt>Amount</dt><dd>{amountText(detail.row.amount_minor)} CAD</dd></div>
        <div><dt>Date</dt><dd>{displayDate(detail.row.reporting_date)}, {detail.row.reporting_date.slice(0, 4)}</dd></div>
        <div><dt>Category</dt><dd>{detail.type.name}</dd></div>
        <div><dt>Account</dt><dd>{detail.account.name} · {detail.account.mask}</dd></div>
      </dl>
    </Dialog>}
  </section>;
}

function DailyChart({ rows, visible, report, selected, onSelect }) {
  const totals = Array(report.lastDay).fill(0);
  for (const row of rows) totals[Number(row.reporting_date.slice(-2)) - 1] += Math.abs(row.amount_minor);
  const max = Math.max(...totals, 1);
  const [hover, setHover] = useState(null);
  const active = hover ?? selected;
  const dayName = day => displayDate(report.month + '-' + String(day).padStart(2, '0'));
  return <section className={s.panel}>
    <div className={s.sectionHead}>
      <h2>Daily activity</h2>
      <span aria-live="polite" className={s.readout}>{active ? dayName(active) + ' · ' + money(totals[active - 1]) : monthName(report.month)}</span>
    </div>
    <div className={s.daily} onPointerLeave={() => setHover(null)}>
      {totals.map((amount, i) => <button key={i} aria-label={dayName(i + 1) + ', ' + money(amount)}
        aria-pressed={selected === i + 1} onPointerEnter={() => setHover(i + 1)} onFocus={() => setHover(i + 1)}
        onBlur={() => setHover(null)} onClick={() => onSelect(i + 1 === selected ? null : i + 1)}>
        <motion.i initial={false} animate={{ scaleY: amount / max }} transition={{ duration: .32 }}
          style={{ background: amount ? undefined : 'transparent' }} />
        {(i === 0 || (i + 1) % 5 === 0) && <span>{i + 1}</span>}
      </button>)}
    </div>
    <div className={s.activityTotals}>
      {['purchase', 'income', 'payment'].map((kind, i) => {
        const total = visible.filter(row => row.kind === kind).reduce((sum, row) => sum + Math.abs(row.amount_minor), 0);
        return <div key={kind}><span>{['Expenses', 'Income', 'Card payments'][i]}</span><strong>{money(total)}</strong></div>;
      })}
    </div>
  </section>;
}

export function Transactions({ report, filters, change }) {
  const [day, setDay] = useState(null);
  function update(patch) {
    setDay(null);
    change({ ...filters, ...patch });
  }
  const { account, category, query } = filters;
  const rows = report.rows.filter(row => (!category || category === row.category)
    && (!account || account === row.account)
    && row.merchant.toLowerCase().includes(query.trim().toLowerCase()));
  const visible = day ? rows.filter(row => Number(row.reporting_date.slice(-2)) === day) : rows;

  return <div className={s.stack}>
    <div className={s.filters}>
      <div className={s.search}>
        <TextInput type="search" size="lg" label="Search transactions" isLabelHidden placeholder="Search transactions"
          startIcon="search" hasClear value={query} onChange={query => update({ query })} />
      </div>
      <Picker label="Category" value={category} onChange={category => update({ category })}
        options={[{ id: '', name: 'All categories' }, ...activityTypes]} />
      <Picker label="Account" value={account} onChange={account => update({ account })}
        options={[{ id: '', name: 'All accounts' }, ...accounts]} />
      {(category || account || query || day) && <Button label="Clear filters" variant="ghost"
        onClick={() => update({ category: '', account: '', query: '' })} />}
    </div>
    <DailyChart rows={rows} visible={visible} report={report} selected={day} onSelect={setDay} />
    <ActivityList title={day ? displayDate(report.month + '-' + String(day).padStart(2, '0')) + ' transactions' : 'All transactions'}
      rows={visible} />
  </div>;
}
