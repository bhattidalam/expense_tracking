// Local sync service, for running against a Supabase project from your own machine.
// The hosted version is src/index.mjs.
import { timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { RequestError, errorReply } from '@expense/core/http.mjs';
import { syncActions } from '@expense/core/plaid/sync-actions.mjs';
import { supabase } from '@expense/core/supabase/client.mjs';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SYNC_SERVICE_KEY, PLAID_TOKEN_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !SYNC_SERVICE_KEY || SYNC_SERVICE_KEY.length < 32 ||
    !/^[0-9a-f]{64}$/i.test(PLAID_TOKEN_KEY || '')) {
  throw new Error('Configure the local worker with a Supabase service key, sync service key, and 32-byte hex Plaid token key.');
}
const actions = syncActions(supabase(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY));
const expected = Buffer.from('Bearer ' + SYNC_SERVICE_KEY);

async function handle(incoming) {
  const actual = Buffer.from(incoming.headers.authorization || '');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return errorReply(new RequestError(401, 'Invalid sync service authorization.'));
  }
  if (incoming.method !== 'POST') return errorReply(new RequestError(405, 'Use POST.'));
  try {
    const request = new Request('http://127.0.0.1' + incoming.url, {
      method: 'POST', body: incoming, duplex: 'half',
    });
    return await actions.handle(request);
  } catch (error) {
    return errorReply(error);
  }
}

const server = createServer(async (incoming, outgoing) => {
  const response = await handle(incoming).catch(errorReply);
  outgoing.writeHead(response.status, Object.fromEntries(response.headers));
  outgoing.end(await response.text());
});
const port = Number(process.env.SYNC_SERVICE_PORT || 4174);
server.listen(port, '127.0.0.1', () => console.log('Local Plaid sync service ready on port', port));

let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
  stopping = true;
  server.close();
});
while (!stopping) {
  try {
    if (!await actions.runNext()) await sleep(2000);
  } catch (error) {
    console.error('Sync queue unavailable', error.code || error.name);
    await sleep(5000);
  }
}
