import { useEffect, useRef, useState } from 'react';
import { SLOTS } from '../../shared/slots.js';
import { api } from './api.js';
import { ReadingForm } from './Forms.jsx';

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});
const asDate = (value) => new Date(value + 'T00:00:00Z');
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

function Summary({ title, report }) {
  const range = report.start === report.end
    ? dateFormat.format(asDate(report.start))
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

export function Journal({ onExpired }) {
  const [date, setDate] = useState('');
  const [data, setData] = useState(null);
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [quickAdd, setQuickAdd] = useState(null);
  const valueRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    const query = date ? `?date=${encodeURIComponent(date)}` : '';
    api('/reports' + query, { signal: controller.signal }).then(setData).catch((error) => {
      if (controller.signal.aborted) return;
      if (error.status === 401) onExpired();
      else setLoadError(error.message);
    });
    return () => controller.abort();
  }, [date, version, onExpired]);

  const selectedDate = date || data?.date || '';

  function reload() {
    setLoadError('');
    setVersion((current) => current + 1);
  }

  function selectDate(value) {
    if (!value || value > data.today || value === selectedDate) return;
    setDate(value);
    setEditing(null);
    setQuickAdd(null);
    setDeleting(null);
    setLoadError('');
    setActionError('');
    setNotice('');
  }

  function save(reading, wasEditing) {
    setEditing(null);
    setQuickAdd(null);
    setDeleting(null);
    setActionError('');
    setDate(reading.date);
    reload();
    setNotice(wasEditing ? 'Reading updated.' : 'Reading saved.');
  }

  async function deleteReading() {
    setPendingDelete(true);
    setActionError('');
    setNotice('');
    try {
      await api(`/readings/${deleting.id}`, { method: 'DELETE' });
      if (editing?.id === deleting.id) setEditing(null);
      setDeleting(null);
      reload();
      setNotice('Reading deleted.');
    } catch (error) {
      if (error.status === 401) onExpired();
      else setActionError(error.message);
    } finally {
      setPendingDelete(false);
    }
  }

  function openEntry(reading, slot) {
    setEditing(reading);
    setQuickAdd((current) => slot ? { slot, version: (current?.version ?? 0) + 1 } : null);
    setDeleting(null);
    setActionError('');
    setNotice('');
    requestAnimationFrame(() => valueRef.current?.focus());
  }

  const showingSelectedDate = data?.date === selectedDate;

  return (
    <main className="journal">
      <div className="journal-heading">
        <h1>Glucose journal</h1>
        {data && (
          <div className="date-tools">
            <label htmlFor="report-date">Report date</label>
            <div className="date-controls">
              <button className="secondary date-step" aria-label="Previous day" disabled={pendingDelete || selectedDate === '0001-01-01'} onClick={() => selectDate(offsetDate(selectedDate, -1))}>‹</button>
              <input id="report-date" type="date" value={selectedDate} min="0001-01-01" max={data.today} disabled={pendingDelete} onChange={(event) => selectDate(event.target.value)} />
              <button className="secondary date-step" aria-label="Next day" disabled={pendingDelete || selectedDate >= data.today} onClick={() => selectDate(offsetDate(selectedDate, 1))}>›</button>
              <button className="secondary today-button" disabled={pendingDelete || selectedDate === data.today} onClick={() => selectDate(data.today)}>Today</button>
            </div>
          </div>
        )}
      </div>
      {loadError && <p className="error" role="alert">{loadError} <button className="text-button" onClick={reload}>Retry</button></p>}
      {!showingSelectedDate && !loadError && <p role="status">Loading your readings…</p>}
      {showingSelectedDate && (
        <>
          <div className="summary-grid">
            {periods.map(([key, title]) => <Summary key={key} title={title} report={data[key]} />)}
          </div>
          <div className="journal-grid">
            <section className="panel daily-log" aria-labelledby="log-heading">
              <div className="log-heading">
                <div>
                  <h2 id="log-heading">Daily readings</h2>
                  <p className="range">{dateFormat.format(asDate(selectedDate))}</p>
                </div>
                <p className="slot-count">{data.daily.count} of 4 recorded</p>
              </div>
              {data.daily.count === 0 && <p className="empty-log">No readings for this day yet. Add your first reading to get started.</p>}
              <ul className="slot-list">
                {SLOTS.map(({ id, label }) => {
                  const reading = data.daily.readings.find((item) => item.slot === id);
                  return (
                    <li key={id}>
                      <strong className="slot-label">{label}</strong>
                      <span className={reading ? 'slot-value' : 'slot-value unrecorded'}>{reading ? <>{reading.value} <small>mg/dl</small></> : 'No reading'}</span>
                      {reading ? <div className="row-actions">
                        <button className="text-button" disabled={pendingDelete} aria-label={`Edit ${label} reading`} onClick={() => openEntry(reading)}>Edit</button>
                        <button className="text-button danger" disabled={pendingDelete} aria-label={`Delete ${label} reading`} onClick={() => {
                          setDeleting({ ...reading, label });
                          setActionError('');
                          setNotice('');
                        }}>Delete</button>
                      </div> : (
                        <div className="row-actions">
                          <button className="text-button" disabled={pendingDelete} aria-label={`Add ${label} reading`} onClick={() => openEntry(null, id)}>Add</button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              {deleting && (
                <div className="delete-confirm">
                  <p>Delete the {deleting.label} reading ({deleting.value} mg/dl)?</p>
                  <button className="destructive" disabled={pendingDelete} onClick={deleteReading}>{pendingDelete ? 'Deleting…' : 'Delete reading'}</button>
                  <button className="secondary" disabled={pendingDelete} onClick={() => { setDeleting(null); setActionError(''); }}>Cancel</button>
                </div>
              )}
              {actionError && <p className="error" role="alert">{actionError}</p>}
              {notice && <p className="notice" role="status">{notice}</p>}
            </section>
            <ReadingForm
              key={editing?.id ?? (quickAdd ? `${selectedDate}:${quickAdd.version}` : selectedDate)}
              reading={editing}
              date={selectedDate}
              today={data.today}
              slot={quickAdd?.slot ?? ''}
              valueRef={valueRef}
              onSave={save}
              onCancel={() => setEditing(null)}
              onExpired={onExpired}
            />
          </div>
        </>
      )}
    </main>
  );
}
