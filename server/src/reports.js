import { Router } from 'express';
import { reportRanges, validateDate } from './dates.js';
import { readingFields, slotOrder } from './readings.js';

export function summarize(readings) {
  if (!readings.length) return { highest: null, lowest: null, average: null, count: 0 };
  const values = readings.map(({ value }) => value);
  return {
    highest: Math.max(...values),
    lowest: Math.min(...values),
    average: Math.round(values.reduce((sum, value) => sum + value, 0) * 10 / values.length) / 10,
    count: values.length,
  };
}

export function createReportsRouter(pool, today) {
  const routes = Router();

  routes.get('/', async (request, response) => {
    const currentDate = today();
    const date = validateDate(request.query.date ?? currentDate, currentDate);
    const { daily, monthToDate, monthly } = reportRanges(date);
    const { rows } = await pool.query(
      `SELECT ${readingFields} FROM readings
       WHERE user_id = $1 AND date >= $2 AND date <= $3 ORDER BY date, ${slotOrder}`,
      [request.user.id, monthly.start.startsWith('0000') ? monthToDate.start : monthly.start, date],
    );
    const dailyReadings = rows.filter((reading) => reading.date === date);

    response.json({
      date,
      today: currentDate,
      daily: { ...daily, ...summarize(dailyReadings), readings: dailyReadings },
      monthToDate: { ...monthToDate, ...summarize(rows.filter((reading) => reading.date >= monthToDate.start)) },
      monthly: { ...monthly, ...summarize(rows.filter((reading) => reading.date <= monthly.end)) },
    });
  });

  return routes;
}
