import { useId, useState } from 'react';
import { SLOTS } from '../../shared/slots.js';

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});
const tickFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const asDate = (value) => new Date(value + 'T00:00:00Z');
export const formatDate = (value) => dateFormat.format(asDate(value));
const periods = [
  ['daily', 'Daily'],
  ['monthToDate', 'Month to date'],
  ['monthly', 'Previous month'],
];

function offsetDate(date, days) {
  const next = asDate(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next.getUTCFullYear() >= 1 ? next.toISOString().slice(0, 10) : date;
}

export function ReportDate({ date, today, onSelect, disabled }) {
  return (
    <div className="date-tools">
      <label htmlFor="report-date">Report date</label>
      <div className="date-controls">
        <button className="secondary date-step" aria-label="Previous day" disabled={disabled || date === '0001-01-01'} onClick={() => onSelect(offsetDate(date, -1))}>‹</button>
        <input id="report-date" type="date" value={date} min="0001-01-01" max={today} disabled={disabled} onChange={(event) => {
          const value = event.target.value;
          if (value >= '0001-01-01' && value <= today) onSelect(value);
        }} />
        <button className="secondary date-step" aria-label="Next day" disabled={disabled || date >= today} onClick={() => onSelect(offsetDate(date, 1))}>›</button>
        <button className="secondary today-button" disabled={disabled || date === today} onClick={() => onSelect(today)}>Today</button>
      </div>
    </div>
  );
}

function Summary({ title, report }) {
  const range = report.start === report.end
    ? formatDate(report.start)
    : dateFormat.formatRange(asDate(report.start), asDate(report.end));
  return (
    <section className="panel summary">
      <h2>{title}</h2>
      <p className="range">{range}</p>
      {report.count ? (
        <dl className="stats">
          <div className="average"><dt>Average</dt><dd>{report.average.toFixed(1)} <small>mg/dl</small></dd></div>
          <div><dt>Low</dt><dd>{report.lowest}</dd></div>
          <div><dt>High</dt><dd>{report.highest}</dd></div>
          <div><dt>Readings</dt><dd>{report.count}</dd></div>
        </dl>
      ) : <p className="empty-summary">No readings in this period yet.</p>}
    </section>
  );
}

export function ReportSummaries({ data }) {
  return (
    <div className="summary-grid">
      {periods.map(([key, title]) => <Summary key={key} title={title} report={data[key]} />)}
    </div>
  );
}

const dayMs = 86400000;
const slotIndices = new Map(SLOTS.map(({ id }, index) => [id, index]));
const slotLabels = new Map(SLOTS.map(({ id, label }) => [id, label]));

function TrendPlot({ readings, start, end }) {
  const values = readings.map(({ value }) => value);
  const low = Math.floor((Math.min(...values) - 1) / 20) * 20;
  const high = Math.ceil((Math.max(...values) + 1) / 20) * 20;
  const startTime = +asDate(start);
  const days = (+asDate(end) - startTime) / dayMs + 1;
  const points = readings.map(({ date, slot, value }) => {
    const day = (+asDate(date) - startTime) / dayMs;
    const x = 44 + 542 * (day + (slotIndices.get(slot) + 0.5) / SLOTS.length) / days;
    const y = 12 + 120 * (high - value) / (high - low);
    return [x, y];
  });
  return (
    <>
      <p className="range">Glucose (mg/dl)</p>
      <svg className="trend-plot" viewBox="0 0 600 145" role="img" aria-label="Line chart of glucose readings in date and time-slot order">
        {[high, (high + low) / 2, low].map((tick, index) => (
          <g key={tick}>
            <line x1="44" x2="586" y1={12 + index * 60} y2={12 + index * 60} />
            <text x="36" y={17 + index * 60} textAnchor="end">{tick}</text>
          </g>
        ))}
        <polyline points={points.map(([x, y]) => `${x},${y}`).join(' ')} />
        {points.map(([x, y], index) => <circle key={`${readings[index].date}:${readings[index].slot}`} cx={x} cy={y} r="3" />)}
      </svg>
      <div className="trend-dates">
        <span>{tickFormat.format(asDate(start))}</span>
        {end !== start && <span>{tickFormat.format(asDate(end))}</span>}
      </div>
      <details className="trend-data">
        <summary>View chart readings</summary>
        <table>
          <caption className="visually-hidden">Glucose readings shown on the chart</caption>
          <thead><tr><th scope="col">Date</th><th scope="col">Time slot</th><th scope="col">Glucose (mg/dl)</th></tr></thead>
          <tbody>{readings.map(({ date, slot, value }) => (
            <tr key={`${date}:${slot}`}><td>{formatDate(date)}</td><td>{slotLabels.get(slot)}</td><td>{value}</td></tr>
          ))}</tbody>
        </table>
      </details>
    </>
  );
}

export function ReadingTrend({ data }) {
  const [period, setPeriod] = useState('monthToDate');
  const headingId = useId();
  const periodId = useId();
  const { start, end } = data[period];
  const readings = data.trends[period];
  return (
    <section className="panel reading-trend" aria-labelledby={headingId}>
      <div className="log-heading">
        <h2 id={headingId}>Glucose trend</h2>
        <div className="chart-period">
          <label htmlFor={periodId}>Chart period</label>
          <select id={periodId} value={period} onChange={(event) => setPeriod(event.target.value)}>
            {periods.slice(1).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
      </div>
      {readings.length ? <TrendPlot readings={readings} start={start} end={end} />
        : <p className="empty-log">No readings to chart in this period yet.</p>}
    </section>
  );
}
