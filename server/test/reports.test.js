import assert from 'node:assert/strict';
import test from 'node:test';
import { reportRanges, validateDate } from '../src/dates.js';
import { summarize } from '../src/reports.js';

test('validates actual calendar days and rejects future dates', () => {
  assert.equal(validateDate('2024-02-29', '2024-03-01'), '2024-02-29');
  for (const date of ['2025-02-29', '2024-04-31', '2024-3-01', '2024-03-01T00:00:00Z', null]) {
    assert.throws(() => validateDate(date, '2024-03-01'), { field: 'date', status: 400 });
  }
  assert.throws(() => validateDate('2024-03-02', '2024-03-01'), { message: 'Date cannot be in the future.' });
});

test('anchors each report to the selected day and handles year and leap-month changes', () => {
  assert.deepEqual(reportRanges('2026-10-15'), {
    daily: { start: '2026-10-15', end: '2026-10-15' },
    monthToDate: { start: '2026-10-01', end: '2026-10-15' },
    monthly: { start: '2026-09-01', end: '2026-09-30' },
  });
  assert.equal(reportRanges('2024-03-01').monthly.end, '2024-02-29');
  assert.deepEqual(reportRanges('2026-01-01').monthly, { start: '2025-12-01', end: '2025-12-31' });
});

test('calculates extrema and a one-decimal average and handles empty reports', () => {
  assert.deepEqual(summarize([{ value: 112 }, { value: 101 }, { value: 101 }]), {
    highest: 112, lowest: 101, average: 104.7, count: 3,
  });
  assert.deepEqual(summarize([]), { highest: null, lowest: null, average: null, count: 0 });
});
