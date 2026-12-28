import { RequestError } from '../http.mjs';

// `send` delivers one action to the sync service, over loopback or a Cloudflare service binding.
export function syncClient(send) {
  return async (action, fields) => {
    let response;
    try {
      response = await send(action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
      });
    } catch (error) {
      if (error instanceof RequestError) throw error;
      throw new RequestError(503, 'The sync service is unavailable. Try again shortly.');
    }
    const result = await response.json();
    if (!response.ok) throw new RequestError(response.status, result.error);
    return result;
  };
}

export const localSyncService = syncClient((action, init) => {
  const key = process.env.SYNC_SERVICE_KEY;
  if (!key) throw new RequestError(503, 'The local sync service is not configured.');
  const port = process.env.SYNC_SERVICE_PORT || '4174';
  return fetch('http://127.0.0.1:' + port + '/' + action, {
    ...init,
    headers: { ...init.headers, Authorization: 'Bearer ' + key },
    cache: 'no-store',
    signal: AbortSignal.timeout(40000),
  });
});
