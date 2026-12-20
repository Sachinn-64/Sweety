import { useEffect, useRef, useState } from 'react';
import { SLOTS } from '../../shared/slots.js';
import { api } from './api.js';
import { ReadingForm } from './Forms.jsx';

import { formatDate, ReadingTrend, ReportDate, ReportSummaries } from './Reports.jsx';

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
        {data && <ReportDate date={selectedDate} today={data.today} disabled={pendingDelete} onSelect={selectDate} />}
      </div>
      {loadError && <p className="error" role="alert">{loadError} <button className="text-button" onClick={reload}>Retry</button></p>}
      {!showingSelectedDate && !loadError && <p role="status">Loading your readings…</p>}
      {showingSelectedDate && (
        <>
          <ReportSummaries data={data} />
          <div className="journal-grid">
            <section className="panel daily-log" aria-labelledby="log-heading">
              <div className="log-heading">
                <div>
                  <h2 id="log-heading">Daily readings</h2>
                  <p className="range">{formatDate(selectedDate)}</p>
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
          <ReadingTrend data={data} />
        </>
      )}
    </main>
  );
}
