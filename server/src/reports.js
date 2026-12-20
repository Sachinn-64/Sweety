import { reportRanges, validateDate } from './dates.js';
import { readingFields, slotOrder } from './readings.js';
import { cachedReport } from './report-cache.js';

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

async function loadReport(pool, patientId, date) {
  const { daily, monthToDate, monthly } = reportRanges(date);
  const { rows } = await pool.query(
    `SELECT ${readingFields} FROM readings
     WHERE user_id = $1 AND date BETWEEN $2 AND $3 ORDER BY date, ${slotOrder}`,
    [patientId, monthly.start.startsWith('0000') ? monthToDate.start : monthly.start, date],
  );
  const dailyReadings = rows.filter((reading) => reading.date === date);
  const monthToDateReadings = rows.filter((reading) => reading.date >= monthToDate.start);
  const monthlyReadings = rows.filter((reading) => reading.date <= monthly.end);
  const trend = (readings) => readings.map(({ date, slot, value }) => ({ date, slot, value }));
  return {
    daily: { ...daily, ...summarize(dailyReadings), readings: dailyReadings },
    monthToDate: { ...monthToDate, ...summarize(monthToDateReadings) },
    monthly: { ...monthly, ...summarize(monthlyReadings) },
    trends: { monthToDate: trend(monthToDateReadings), monthly: trend(monthlyReadings) },
  };
}

export function createReportHandler(pool, today, cache, patientId = (request) => request.user.id) {
  return async (request, response) => {
    const currentDate = today();
    const date = validateDate(request.query.date ?? currentDate, currentDate);
    const id = patientId(request);
    const report = await cachedReport(cache, pool, id, date, () => loadReport(pool, id, date));
    response.json({ date, today: currentDate, ...report });
  };
}
