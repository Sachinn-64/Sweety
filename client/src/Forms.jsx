import { useState } from 'react';
import { SLOTS } from '../../shared/slots.js';
import { api } from './api.js';

function ErrorMessage({ error, id }) {
  return error && <p className="error" id={id} role="alert">{error.message}</p>;
}

function fieldError(error, field, id) {
  return error?.field === field ? { 'aria-invalid': true, 'aria-describedby': id } : {};
}

export function AuthForm({ onLogin }) {
  const [register, setRegister] = useState(false);
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const [email, setEmail] = useState('');

  async function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError(null);
    setNotice('');
    try {
      if (register) {
        await api('/auth/register', { method: 'POST', body });
        setRegister(false);
        setNotice('Your account is ready. Log in to open your journal.');
      } else {
        const { user } = await api('/auth/login', { method: 'POST', body });
        onLogin(user);
      }
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="auth-layout">
      <section className="auth-intro">
        <h1>Blood glucose journal</h1>
        <p>Record your readings throughout the day and review your daily and monthly summaries.</p>
        <ul className="auth-slots" aria-label="Daily reading slots">
          {SLOTS.map(({ id, label }) => <li key={id}>{label}</li>)}
        </ul>
      </section>
      <section className="panel auth-panel">
        <h2>{register ? 'Create your account' : 'Log in to Sweety'}</h2>
        <form key={String(register)} onSubmit={submit}>
          {register && (
            <label>Name
              <input name="name" autoComplete="name" required maxLength={80} {...fieldError(error, 'name', 'auth-error')} />
            </label>
          )}
          <label>Email
            <input name="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required {...fieldError(error, 'email', 'auth-error')} />
          </label>
          <label>Password
            <input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'} required minLength={register ? 8 : undefined} {...fieldError(error, 'password', 'auth-error')} />
          </label>
          {notice && <p role="status" className="notice">{notice}</p>}
          <ErrorMessage error={error} id="auth-error" />
          <button className="primary" disabled={pending}>
            {pending ? 'Please wait…' : register ? 'Create account' : 'Log in'}
          </button>
        </form>
        <p className="auth-switch">
          {register ? 'Already have an account?' : 'New to Sweety?'}{' '}
          <button type="button" className="text-button" disabled={pending} onClick={() => {
            setRegister(!register);
            setError(null);
            setNotice('');
          }}>{register ? 'Log in' : 'Create an account'}</button>
        </p>
      </section>
    </main>
  );
}

export function ReadingForm({ reading, date, today, slot, valueRef, onSave, onCancel, onExpired }) {
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);
  const [value, setValue] = useState(reading?.value ?? '');

  async function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setError(null);
    setPending(true);
    try {
      const result = await api(reading ? `/readings/${reading.id}` : '/readings', {
        method: reading ? 'PUT' : 'POST',
        body,
      });
      setValue('');
      onSave(result.reading, Boolean(reading));
    } catch (failure) {
      if (failure.status === 401) onExpired();
      else setError(failure);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel entry-panel" aria-labelledby="entry-heading">
      <h2 id="entry-heading">{reading ? 'Edit reading' : 'Add a reading'}</h2>
      <form onSubmit={submit} noValidate>
        <div className="form-field">
          <label htmlFor="reading-date">Date</label>
          <input id="reading-date" name="date" type="date" defaultValue={reading?.date ?? date} max={today} {...fieldError(error, 'date', 'reading-error')} />
        </div>
        <div className="form-field">
          <label htmlFor="reading-slot">Time slot</label>
          <select id="reading-slot" name="slot" defaultValue={reading?.slot ?? slot} {...fieldError(error, 'slot', 'reading-error')}>
            <option value="" disabled>Select a time slot</option>
            {SLOTS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </div>
        <div className="form-field">
          <label htmlFor="reading-value">Glucose value</label>
          <span className="value-input">
            <input
              ref={valueRef}
              id="reading-value"
              name="value"
              type="text"
              inputMode="numeric"
              placeholder="e.g. 105"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              aria-invalid={error?.field === 'value' || undefined}
              aria-describedby={error?.field === 'value' ? 'reading-unit reading-error' : 'reading-unit'}
            />
            <span id="reading-unit">mg/dl</span>
          </span>
        </div>
        <ErrorMessage error={error} id="reading-error" />
        <button className="primary" disabled={pending}>{pending ? 'Saving…' : reading ? 'Save changes' : 'Save reading'}</button>
        {reading && <button type="button" className="secondary" disabled={pending} onClick={onCancel}>Cancel edit</button>}
      </form>
    </section>
  );
}
