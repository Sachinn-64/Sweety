import { Router } from 'express';
import { SLOTS } from '../../shared/slots.js';
import { validateDate } from './dates.js';
import { HttpError } from './errors.js';

export const readingFields = "id, to_char(date, 'YYYY-MM-DD') AS date, slot, value";
export const slotOrder = "array_position(ARRAY['morning', 'after_breakfast', 'after_lunch', 'after_dinner'], slot)";

function validateReading(body, today) {
  const date = validateDate(body?.date, today);
  const slot = SLOTS.find(({ id }) => id === body?.slot);
  if (!slot) throw new HttpError(400, 'Please select a time slot.', 'slot');
  const raw = body?.value;
  if (raw == null || (typeof raw === 'string' && !raw.trim())) {
    throw new HttpError(400, 'Please enter a glucose value.', 'value');
  }
  const value = typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw) : raw;
  if (!Number.isInteger(value) || value < 40 || value > 600) {
    throw new HttpError(400, 'Value must be a whole number between 40 and 600 mg/dl.', 'value');
  }
  return { date, slot, value };
}

function readingId(raw) {
  if (!/^\d+$/.test(raw) || Number(raw) < 1 || Number(raw) > 2147483647) {
    throw new HttpError(404, 'Reading not found.');
  }
  return Number(raw);
}

async function saveReading(pool, userId, { date, slot, value }, id) {
  try {
    const result = id === undefined
      ? await pool.query(
        `INSERT INTO readings (user_id, date, slot, value) VALUES ($1, $2, $3, $4)
         RETURNING ${readingFields}`,
        [userId, date, slot.id, value],
      )
      : await pool.query(
        `UPDATE readings SET date = $2, slot = $3, value = $4 WHERE user_id = $1 AND id = $5
         RETURNING ${readingFields}`,
        [userId, date, slot.id, value, id],
      );
    if (!result.rows[0]) throw new HttpError(404, 'Reading not found.');
    return result.rows[0];
  } catch (error) {
    if (error.code === '23514' && error.constraint === 'readings_patient_role_check') {
      throw new HttpError(403, 'This account cannot access that feature.');
    }
    if (error.code !== '23505' || error.constraint !== 'readings_user_date_slot_key') throw error;
    if (id === undefined) {
      const { rows } = await pool.query(
        'SELECT count(*)::int AS count FROM readings WHERE user_id = $1 AND date = $2',
        [userId, date],
      );
      if (rows[0].count >= SLOTS.length) throw new HttpError(409, 'You can add only 4 readings per day.');
    }
    const article = slot.id === 'morning' ? 'a' : 'an';
    throw new HttpError(409, `You already have ${article} ${slot.label} reading for this date.`, 'slot');
  }
}

function pageNumber(value, field, maximum) {
  if (typeof value !== 'string' || !/^\d+$/.test(value) || Number(value) < 1 || Number(value) > maximum) {
    throw new HttpError(400, `Use a whole number from 1 to ${maximum} for ${field}.`, field);
  }
  return Number(value);
}

export function createReadingsRouter(pool, today) {
  const routes = Router();

  routes.get('/', async (request, response) => {
    const date = request.query.date === undefined ? null : validateDate(request.query.date, today());
    const paginate = request.query.page !== undefined || request.query.limit !== undefined;
    const params = [request.user.id, date];
    const page = paginate ? pageNumber(request.query.page ?? '1', 'page', 2147483647) : 1;
    const limit = paginate ? pageNumber(request.query.limit ?? '20', 'limit', 100) : 0;
    if (paginate) params.push(limit + 1, (page - 1) * limit);
    const { rows } = await pool.query(
      `SELECT ${readingFields} FROM readings WHERE user_id = $1
       AND ($2::date IS NULL OR date = $2) ORDER BY date DESC, ${slotOrder}
       ${paginate ? 'LIMIT $3 OFFSET $4' : ''}`,
      params,
    );
    response.json(paginate
      ? { readings: rows.slice(0, limit), pagination: { page, limit, hasNext: rows.length > limit } }
      : { readings: rows });
  });

  routes.post('/', async (request, response) => {
    const reading = validateReading(request.body, today());
    response.status(201).json({ reading: await saveReading(pool, request.user.id, reading) });
  });

  routes.put('/:id', async (request, response) => {
    const id = readingId(request.params.id);
    const reading = validateReading(request.body, today());
    response.json({ reading: await saveReading(pool, request.user.id, reading, id) });
  });

  routes.delete('/:id', async (request, response) => {
    const id = readingId(request.params.id);
    const { rowCount } = await pool.query('DELETE FROM readings WHERE user_id = $1 AND id = $2', [request.user.id, id]);
    if (!rowCount) throw new HttpError(404, 'Reading not found.');
    response.sendStatus(204);
  });

  return routes;
}
