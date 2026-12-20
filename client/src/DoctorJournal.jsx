import { useEffect, useState } from 'react';
import { SLOTS } from '../../shared/slots.js';
import { api } from './api.js';
import { formatDate, ReadingTrend, ReportDate, ReportSummaries } from './Reports.jsx';

function PatientReports({ patient, onExpired }) {
  const [date, setDate] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const query = date ? `?date=${encodeURIComponent(date)}` : '';
    api(`/doctor/patients/${patient.id}/reports${query}`, { signal: controller.signal })
      .then(setData).catch((failure) => {
        if (controller.signal.aborted) return;
        if (failure.status === 401) onExpired();
        else {
          setData(null);
          setError(failure.message);
        }
      });
    return () => controller.abort();
  }, [patient.id, date, attempt, onExpired]);

  const selectedDate = date || data?.date;
  return (
    <>
      <div className="journal-heading patient-heading">
        <h2>{patient.name}</h2>
        {data && <ReportDate date={selectedDate} today={data.today} onSelect={(value) => {
          setError('');
          setDate(value);
        }} />}
      </div>
      {error && <p className="error" role="alert">{error} <button className="text-button" onClick={() => {
        setError('');
        setAttempt((current) => current + 1);
      }}>Retry</button></p>}
      {!error && (!data || data.date !== selectedDate) && <p role="status">Loading patient reports…</p>}
      {data && data.date === selectedDate && (
        <>
          <ReportSummaries data={data} />
          <section className="panel patient-log" aria-labelledby="patient-log-heading">
            <h2 id="patient-log-heading">Daily readings</h2>
            <p className="range">{formatDate(data.date)}</p>
            {data.daily.count ? (
              <ul className="slot-list">
                {data.daily.readings.map(({ id, slot, value }) => (
                  <li key={id}>
                    <strong className="slot-label">{SLOTS.find((item) => item.id === slot).label}</strong>
                    <span className="slot-value">{value} <small>mg/dl</small></span>
                  </li>
                ))}
              </ul>
            ) : <p className="empty-log">No readings for this day yet.</p>}
          </section>
          <ReadingTrend data={data} />
        </>
      )}
    </>
  );
}

export function DoctorJournal({ onExpired }) {
  const [patients, setPatients] = useState(null);
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api('/doctor/patients', { signal: controller.signal }).then(({ patients }) => {
      setPatients(patients);
      setSelected(patients[0]?.id);
    }).catch((failure) => {
      if (controller.signal.aborted) return;
      if (failure.status === 401) onExpired();
      else setError(failure.message);
    });
    return () => controller.abort();
  }, [attempt, onExpired]);

  const patient = patients?.find(({ id }) => id === selected);
  return (
    <main className="journal">
      <div className="journal-heading">
        <h1>Patient reports</h1>
        {patient && <div className="patient-picker">
          <label htmlFor="assigned-patient">Patient</label>
          <select id="assigned-patient" value={selected} onChange={(event) => setSelected(Number(event.target.value))}>
            {patients.map(({ id, name, email }) => <option key={id} value={id}>{name} ({email})</option>)}
          </select>
        </div>}
      </div>
      {error && <p className="error" role="alert">{error} <button className="text-button" onClick={() => {
        setError('');
        setAttempt((current) => current + 1);
      }}>Retry</button></p>}
      {!patients && !error && <p role="status">Loading assigned patients…</p>}
      {patients?.length === 0 && <p className="panel">No patients have been assigned to this account yet.</p>}
      {patient && <PatientReports key={patient.id} patient={patient} onExpired={onExpired} />}
    </main>
  );
}
