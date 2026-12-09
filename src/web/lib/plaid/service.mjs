import { RequestError } from '../http.mjs';

export async function syncService(action, fields) {
  const key = process.env.SYNC_SERVICE_KEY;
  if (!key) throw new RequestError(503, 'The local sync service is not configured.');
  const port = process.env.SYNC_SERVICE_PORT || '4174';
  let response;
  try {
    response = await fetch('http://127.0.0.1:' + port + '/' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(fields),
      cache: 'no-store',
      signal: AbortSignal.timeout(40000),
    });
  } catch {
    throw new RequestError(503, 'The local sync service is unavailable. Try again shortly.');
  }
  const result = await response.json();
  if (!response.ok) throw new RequestError(response.status, result.error);
  return result;
}
