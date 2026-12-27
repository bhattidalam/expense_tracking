import { useId, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { monthOffset } from '@expense/core/reporting.mjs';
import { displayDate, money } from '../views.jsx';
import { monthName, spendingCategories } from './data.mjs';
import s from './preview.module.css';

const ranges = { '1M': 1, '3M': 3, '6M': 6, '1Y': 12 };

function series(reports, end, span) {
  const start = monthOffset(end, 1 - span);
  const periods = Array.from({ length: span }, (_, i) => reports[monthOffset(start, i)]);
  if (span === 1) {
    const { daily, lastDay } = periods[0];
    let total = 0;
    const points = Array.from({ length: lastDay }, (_, i) => {
      const date = end + '-' + String(i + 1).padStart(2, '0');
      total += daily[date] || 0;
      return { value: total, label: String(i + 1), title: displayDate(date) };
    });
    return { points, name: monthName(end) };
  }
  const points = periods.map(({ month, net }) => ({
    value: net, label: monthName(month, 'short'), title: monthName(month),
  }));
  const first = start.slice(0, 4) === end.slice(0, 4) ? points[0].label : points[0].label + ' ' + start.slice(0, 4);
  return { points, name: first + ' – ' + points.at(-1).label + ' ' + end.slice(0, 4) };
}

// Keep each curve between its endpoints, even across sharp changes in spending.
function linePath(points, y, count) {
  const step = 600 / Math.max(1, count - 1);
  let path = 'M0 ' + y(points[0].value);
  for (let i = 1; i < points.length; i++) {
    const mid = (i - .5) * step;
    path += ' C' + mid + ' ' + y(points[i - 1].value) + ' ' + mid + ' ' + y(points[i].value)
      + ' ' + i * step + ' ' + y(points[i].value);
  }
  return path;
}

function axisMoney(value) {
  return value >= 100000 ? '$' + value / 100000 + 'k' : '$' + value / 100;
}

export function SpendingTrend({ reports, month }) {
  const [range, setRange] = useState('1Y');
  const [index, setIndex] = useState(null);
  const id = useId();
  const reduced = useReducedMotion();
  const span = ranges[range];
  const current = series(reports, month, span);
  const previous = series(reports, monthOffset(month, -span), span);
  previous.points = previous.points.slice(0, current.points.length);
  const values = [...current.points, ...previous.points].map(point => point.value);
  const step = 50000;
  const min = Math.max(0, Math.floor(Math.min(...values) / step) * step);
  const interval = Math.max(step, Math.ceil((Math.max(...values) - min) / (5 * step)) * step);
  const y = value => 200 - 200 * (value - min) / (interval * 5);
  const path = linePath(current.points, y, current.points.length);
  const last = current.points.length - 1;
  const selected = Math.min(index ?? last, last);
  const x = selected / (last || 1) * 100;
  const point = current.points[selected];
  const comparison = previous.points[selected] ?? previous.points.at(-1);
  const summary = point.title + ' ' + money(point.value) + ', ' + comparison.title + ' ' + money(comparison.value);

  function inspect(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    setIndex(Math.max(0, Math.min(last, Math.round((event.clientX - rect.left) / rect.width * last))));
  }
  function onKeyDown(event) {
    const actions = { ArrowLeft: selected - 1, ArrowRight: selected + 1, Home: 0, End: last, Escape: null };
    if (!Object.hasOwn(actions, event.key)) return;
    event.preventDefault();
    setIndex(event.key === 'Escape' ? null : Math.min(last, Math.max(0, actions[event.key])));
  }

  return <section className={s.panel}>
    <div className={s.sectionHead}>
      <h2>{span === 1 ? 'Cumulative spending' : 'Spending overview'}</h2>
      <div className={s.ranges} role="group" aria-label="Spending period">
        {Object.keys(ranges).map(key => <button key={key} aria-pressed={range === key}
          onClick={() => { setRange(key); setIndex(null); }}>
          {range === key && <motion.span layoutId="active-period" transition={{ duration: .24 }} />}
          <b>{key}</b>
        </button>)}
      </div>
    </div>
    <div className={s.legend}><span>{current.name}</span><span>{previous.name}</span></div>
    <div className={s.plot} role="slider" tabIndex={0} aria-label="Compare spending over time"
      aria-valuemin={1} aria-valuemax={last + 1} aria-valuenow={selected + 1} aria-valuetext={summary}
      onKeyDown={onKeyDown} onFocus={() => setIndex(last)} onBlur={() => setIndex(null)}
      onPointerMove={inspect} onPointerDown={inspect}
      onPointerLeave={event => { if (event.pointerType === 'mouse') setIndex(null); }}>
      {[5, 4, 3, 2, 1, 0].map(tick => <div className={s.gridLine} key={tick} style={{ top: (5 - tick) * 20 + '%' }}>
        <span>{axisMoney(min + interval * tick)}</span>
      </div>)}
      <motion.svg key={month + range} initial={reduced ? false : { clipPath: 'inset(-8px 100% -8px -8px)' }}
        animate={{ clipPath: 'inset(-8px -8px -8px -8px)' }} transition={{ duration: reduced ? 0 : .72, ease: [.22, .7, .25, 1] }}
        viewBox="0 0 600 200" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0091ff" stopOpacity=".27" />
            <stop offset="100%" stopColor="#0091ff" stopOpacity=".015" />
          </linearGradient>
        </defs>
        {last > 0 && <path d={path + ' L600 200 H0 Z'} fill={'url(#' + id + ')'} />}
        <path d={linePath(previous.points, y, current.points.length)} stroke="#636366" strokeWidth="2" strokeDasharray="5 6"
          strokeLinecap="round" fill="none" vectorEffect="non-scaling-stroke" />
        <path d={path} stroke="#0091ff" strokeWidth="3" fill="none" vectorEffect="non-scaling-stroke" />
      </motion.svg>
      {current.points.map(({ label }, i) => {
        if (span === 1 && i !== last && (i % Math.ceil((last + 1) / 6) || last - i < 3)) return null;
        return <span key={label} className={s.axisLabel} data-compact={span === 12 && i % 2 === 1 && i !== last}
          style={{ left: i / (last || 1) * 100 + '%' }}>{label}</span>;
      })}
      <div className={s.marker} style={{ left: x + '%' }} data-open={index !== null}>
        <i style={{ top: y(point.value) / 2 + '%' }} />
      </div>
      {index !== null && <div className={s.tooltip} style={{ left: 'clamp(85px, ' + x + '%, 100% - 85px)' }}>
        <span>{point.title}<b>{money(point.value)}</b></span>
        <span>{comparison.title}<b>{money(comparison.value)}</b></span>
      </div>}
    </div>
  </section>;
}

export function CategoryChart({ report, onChoose }) {
  const [hover, setHover] = useState(null);
  const categories = spendingCategories.filter(item => report.breakdown[item.id] > 0)
    .sort((a, b) => report.breakdown[b.id] - report.breakdown[a.id]);
  const active = categories.find(item => item.id === hover);
  let offset = 0;
  return <section className={s.panel}>
    <div className={s.sectionHead}><h2>Spending by category</h2></div>
    <div className={s.breakdown}>
      <div className={s.ring}>
        <svg viewBox="0 0 120 120" aria-hidden="true" onPointerLeave={() => setHover(null)}>
          {categories.map(({ id, colour }) => {
            const share = report.breakdown[id] / report.net * 100;
            const start = offset;
            offset += share;
            return <motion.circle key={id} cx="60" cy="60" r="48" fill="none" stroke={colour}
              initial={false} animate={{ strokeWidth: hover === id ? 21 : 16, opacity: active && hover !== id ? .58 : 1 }}
              transition={{ duration: .18 }} pathLength="100" strokeDasharray={Math.max(.15, share - .68) + ' 100'}
              strokeDashoffset={-start} transform="rotate(-90 60 60)"
              onPointerEnter={() => setHover(id)} onClick={() => onChoose(id)} />;
          })}
        </svg>
        <div><span>{active?.name || 'Total spent'}</span><strong>{money(active ? report.breakdown[hover] : report.net)}</strong></div>
      </div>
      <ul>{categories.map(({ id, name, colour }) => <li key={id}>
        <button onClick={() => onChoose(id)} onPointerEnter={() => setHover(id)} onPointerLeave={() => setHover(null)}
          onFocus={() => setHover(id)} onBlur={() => setHover(null)} aria-label={name + ', ' + money(report.breakdown[id]) + ', view transactions'}>
          <i style={{ background: colour }} />{name}<b>{Math.round(report.breakdown[id] / report.net * 100)}%</b>
        </button>
      </li>)}</ul>
    </div>
  </section>;
}
