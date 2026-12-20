import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import { Router } from 'express';
import { HttpError } from './errors.js';

const cookieName = 'sweety_session';
const lifetime = 7 * 24 * 60 * 60 * 1000;
const bcryptRounds = 12;
const missingUserHash = '$2b$12$FPuoeZkh4C/SvNhHT3lwq.Nr0dB58KfuRMG4MREfGw5EHRNMQe2Tu';

const tokenHash = (token) => createHash('sha256').update(token).digest('hex');

function readToken(request) {
  return /(?:^|;\s*)sweety_session=([a-f0-9]{64})(?:;|$)/.exec(request.get('cookie'))?.[1];
}

function credentials(body) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'Please enter a valid email address.', 'email');
  }
  const { password } = body;
  if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
    throw new HttpError(400, 'Use at least 8 characters and at most 72 bytes for your password.', 'password');
  }
  return { email, password };
}

export function createAuth(pool, secureCookies) {
  const routes = Router();
  const cookie = { httpOnly: true, sameSite: 'lax', secure: secureCookies, path: '/' };

  async function requireUser(request, _response, next) {
    const token = readToken(request);
    if (!token) throw new HttpError(401, 'Please log in to continue.');
    const { rows } = await pool.query(
      `SELECT users.id, users.name, users.email, users.role FROM sessions
       JOIN users ON users.id = sessions.user_id
       WHERE sessions.token_hash = $1 AND sessions.expires_at > now()`,
      [tokenHash(token)],
    );
    if (!rows[0]) throw new HttpError(401, 'Please log in to continue.');
    request.user = rows[0];
    next();
  }

  routes.post('/register', async (request, response) => {
    const name = typeof request.body?.name === 'string' ? request.body.name.trim() : '';
    if (name.length < 1 || name.length > 80) {
      throw new HttpError(400, 'Please enter a name of up to 80 characters.', 'name');
    }
    const { email, password } = credentials(request.body);
    const hash = await bcrypt.hash(password, bcryptRounds);
    const { rows } = await pool.query(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING RETURNING id, name, email, role`,
      [name, email, hash],
    );
    if (!rows[0]) throw new HttpError(409, 'An account already exists for this email.', 'email');
    response.status(201).json({ user: rows[0] });
  });

  routes.post('/login', async (request, response) => {
    const { email, password } = credentials(request.body);
    const { rows } = await pool.query('SELECT id, name, email, role, password_hash FROM users WHERE email = $1', [email]);
    const user = rows[0];
    const matches = await bcrypt.compare(password, user?.password_hash ?? missingUserHash);
    if (!user || !matches) throw new HttpError(401, 'Email or password is incorrect.');

    const token = randomBytes(32).toString('hex');
    const previousToken = readToken(request);
    if (previousToken) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash(previousToken)]);
    await pool.query(
      'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
      [tokenHash(token), user.id, new Date(Date.now() + lifetime)],
    );
    response.cookie(cookieName, token, { ...cookie, maxAge: lifetime });
    response.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
  });

  routes.get('/me', requireUser, (request, response) => response.json({ user: request.user }));

  routes.post('/logout', async (request, response) => {
    const token = readToken(request);
    if (token) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash(token)]);
    response.clearCookie(cookieName, cookie).sendStatus(204);
  });

  return { routes, requireUser };
}

export function requireRole(role) {
  return (request, _response, next) => {
    if (request.user.role !== role) throw new HttpError(403, 'This account cannot access that feature.');
    next();
  };
}
