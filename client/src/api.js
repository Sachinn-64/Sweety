export async function api(path, { method = 'GET', body, signal } = {}) {
  const options = { method, signal };
  if (method !== 'GET') {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(body ?? {});
  }
  let response;
  try {
    response = await fetch(`/api${path}`, options);
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error('Could not connect. Check your connection and try again.');
  }
  if (response.status === 204) return undefined;
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    const error = new Error(data?.message ?? 'Something went wrong. Please try again.');
    error.status = response.status;
    error.field = data?.field;
    throw error;
  }
  return data;
}
