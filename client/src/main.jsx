import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './api.js';
import { DoctorJournal } from './DoctorJournal.jsx';
import { AuthForm } from './Forms.jsx';
import { Journal } from './Journal.jsx';
import './styles.css';

function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState('');
  const clearUser = useCallback(() => setUser(null), []);

  useEffect(() => {
    api('/auth/me').then(({ user }) => setUser(user)).catch((failure) => {
      if (failure.status !== 401) setError(failure.message);
    }).finally(() => setLoading(false));
  }, []);

  async function logout() {
    setLoggingOut(true);
    setError('');
    try {
      await api('/auth/logout', { method: 'POST' });
      clearUser();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <div className="brand"><span className="brand-mark" aria-hidden="true" />Sweety</div>
          {user && (
            <div className="account">
              <span className="account-name">{user.name}</span>
              <button className="secondary" onClick={logout} disabled={loggingOut}>{loggingOut ? 'Logging out…' : 'Log out'}</button>
            </div>
          )}
        </div>
      </header>
      {error && <p className="global-error error" role="alert">{error}</p>}
      {loading ? <p className="global-error" role="status">Opening Sweety…</p> : user
        ? (user.role === 'doctor' ? <DoctorJournal onExpired={clearUser} /> : <Journal onExpired={clearUser} />)
        : <AuthForm onLogin={(account) => { setError(''); setUser(account); }} />}
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
