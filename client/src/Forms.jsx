import { useState } from 'react';
import { SLOTS } from '../../shared/slots.js';
import { api } from './api.js';

function ErrorMessage({ error }) {
  return error && <p className="error" role="alert">{error.message}</p>;
}

function fieldError(error, field) {
  return error?.field === field || undefined;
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
        <p className="eyebrow">Your glucose journal</p>
        <h1>Make a habit of checking in.</h1>
        <p>Log up to four readings a day and see how they add up over the month.</p>
        <div className="auth-slots">
          {SLOTS.map(({ id, label }) => <span key={id}>{label}</span>)}
        </div>
      </section>
      <section className="panel auth-panel">
        <h2>{register ? 'Create your account' : 'Log in to Sweety'}</h2>
        <form key={String(register)} onSubmit={submit}>
          {register && (
            <label>Name
              <input name="name" autoComplete="name" required maxLength={80} aria-invalid={fieldError(error, 'name')} />
            </label>
          )}
          <label>Email
            <input name="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required aria-invalid={fieldError(error, 'email')} />
          </label>
          <label>Password
            <input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'} required minLength={8} aria-invalid={fieldError(error, 'password')} />
          </label>
          {notice && <p role="status" className="notice">{notice}</p>}
          <ErrorMessage error={error} />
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

export function ReadingForm({ reading, date, today, onSave, onCancel, onExpired }) {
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
      <p className="eyebrow">Journal entry</p>
      <h2 id="entry-heading">{reading ? 'Edit reading' : 'Add a reading'}</h2>
      <form onSubmit={submit} noValidate>
        <label>Date
          <input name="date" type="date" defaultValue={reading?.date ?? date} max={today} aria-invalid={fieldError(error, 'date')} />
        </label>
        <label>Time slot
          <select name="slot" defaultValue={reading?.slot ?? ''} aria-invalid={fieldError(error, 'slot')}>
            <option value="" disabled>Select a time slot</option>
            {SLOTS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label>Glucose value
          <span className="value-input">
            <input name="value" type="text" inputMode="numeric" placeholder="e.g. 105" value={value} onChange={(event) => setValue(event.target.value)} aria-invalid={fieldError(error, 'value')} />
            <span>mg/dl</span>
          </span>
        </label>
        <ErrorMessage error={error} />
        <button className="primary" disabled={pending}>{pending ? 'Saving…' : reading ? 'Save changes' : 'Save reading'}</button>
        {reading && <button type="button" className="secondary" disabled={pending} onClick={onCancel}>Cancel edit</button>}
      </form>
    </section>
  );
}
