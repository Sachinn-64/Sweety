import Redis from 'ioredis';

const ttlSeconds = 300;

export function connectReportCache(url) {
  if (!url) return undefined;
  const redis = new Redis(url, { enableOfflineQueue: false, commandTimeout: 500, maxRetriesPerRequest: 0 });
  redis.on('error', () => {});
  return redis;
}

export async function cachedReport(cache, pool, userId, date, load) {
  if (!cache) return load();
  const { rows: [user] } = await pool.query('SELECT report_revision FROM users WHERE id = $1', [userId]);
  if (!user) return load();
  // The revision changes in the same transaction as a reading. An in-flight
  // report can only repopulate its old key, even when Redis misses a write.
  const key = `sweety:report:v1:${user.report_revision}:${date}`;
  try {
    const cached = await cache.get(key);
    if (cached !== null) return JSON.parse(cached);
  } catch {
    return load();
  }

  const report = await load();
  await cache.set(key, JSON.stringify(report), 'EX', ttlSeconds).catch(() => {});
  return report;
}
