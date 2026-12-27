import { timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { RequestError, errorReply, jsonBody, reply } from '@expense/core/http.mjs';
import { acceptsPublicToken, plaid, linkFields, PlaidError } from '@expense/core/plaid/client.mjs';
import { decryptToken, encryptToken, pullSync } from '@expense/core/plaid/sync.mjs';
import { supabase } from '@expense/core/supabase/client.mjs';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SYNC_SERVICE_KEY, PLAID_TOKEN_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !SYNC_SERVICE_KEY || SYNC_SERVICE_KEY.length < 32 ||
    !/^[0-9a-f]{64}$/i.test(PLAID_TOKEN_KEY || '')) {
  throw new Error('Configure the local worker with a Supabase service key, sync service key, and 32-byte hex Plaid token key.');
}
const db = supabase(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
const expected = Buffer.from('Bearer ' + SYNC_SERVICE_KEY);

async function rpc(name, fields) {
  const { data, error } = await db.rpc(name, fields);
  if (error) throw error;
  return data;
}

async function processJob(job) {
  const lease = { p_job_id: job.job_id, p_lease_token: job.lease_token };
  try {
    const token = decryptToken(job.encrypted_access_token);
    const batch = await pullSync(token, job.sync_cursor);
    await rpc('apply_plaid_sync', { ...lease, p_expected_cursor: job.sync_cursor, ...batch });
  } catch (error) {
    const reauth = error.code === 'ITEM_LOGIN_REQUIRED';
    const permanent = ['INVALID_ACCESS_TOKEN', 'ITEM_NOT_FOUND', 'INVALID_API_KEYS', 'PLAID_NOT_CONFIGURED'];
    await rpc('fail_plaid_sync', {
      ...lease, p_retryable: !reauth && !permanent.includes(error.code), p_reauth_required: reauth,
    });
    console.error('Sync attempt failed', error.code || error.name);
  }
}

async function disconnect(scope) {
  const [item] = await rpc('begin_plaid_disconnect', scope);
  if (!item) throw new RequestError(404, 'That connection is unavailable.');
  try {
    await plaid('/item/remove', { access_token: decryptToken(item.encrypted_access_token) });
  } catch (error) {
    if (!['ITEM_NOT_FOUND', 'INVALID_ACCESS_TOKEN'].includes(error.code)) {
      await rpc('cancel_plaid_disconnect', scope);
      throw error;
    }
  }
  await rpc('finish_plaid_disconnect', scope);
  return { disconnected: true };
}

async function serviceAction(action, body) {
  if (action === 'webhook') {
    await rpc('queue_plaid_sync', { p_provider_item_id: body.itemId });
    return { received: true };
  }

  if (action === 'exchange') {
    if (!acceptsPublicToken(body.publicToken)) throw new RequestError(400, 'The Link token does not match this Plaid environment.');
    const { item_id, access_token } = await plaid('/item/public_token/exchange', { public_token: body.publicToken });
    const fields = {
      p_owner_id: body.owner, p_provider_item_id: item_id, p_institution_name: body.institutionName,
      p_encrypted_access_token: encryptToken(access_token),
    };
    let connectionId;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        connectionId = await rpc('store_plaid_connection', fields);
        break;
      } catch (error) {
        if (attempt === 2 || /^2[238]/.test(error.code || '')) throw error;
        await sleep(300 * (attempt + 1));
      }
    }
    return { connectionId };
  }

  const scope = { p_owner_id: body.owner, p_connection_id: body.id };
  if (action === 'disconnect') return disconnect(scope);
  if (action === 'sync') {
    const [item] = await rpc('get_plaid_connection', scope);
    if (!item || item.status === 'disconnecting') throw new RequestError(404, 'That connection is unavailable.');
    if (item.status === 'reauth_required') throw new RequestError(409, 'Reconnect this institution to sync again.');
    if (!await rpc('queue_plaid_sync', { p_provider_item_id: item.provider_item_id })) {
      throw new RequestError(409, 'This connection cannot sync right now.');
    }
    return { queued: true };
  }
  if (action === 'resume') {
    const [item] = await rpc('get_plaid_connection', scope);
    if (!item || item.status === 'disconnecting') throw new RequestError(404, 'That connection is unavailable.');
    const { item: providerItem } = await plaid('/item/get', { access_token: decryptToken(item.encrypted_access_token) });
    if (providerItem?.error) throw new RequestError(409, 'Plaid still requires you to reconnect this institution.');
    if (!await rpc('resume_plaid_connection', scope)) throw new RequestError(404, 'That connection is unavailable.');
    return { queued: true };
  }
  if (action === 'update') {
    const [item] = await rpc('get_plaid_connection', scope);
    if (!item || item.status === 'disconnecting') throw new RequestError(404, 'That connection is unavailable.');
    const { link_token } = await plaid('/link/token/create', {
      ...linkFields(body.owner), access_token: decryptToken(item.encrypted_access_token),
    });
    return { linkToken: link_token };
  }
  throw new RequestError(404, 'Sync action unavailable.');
}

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
    return reply(await serviceAction(new URL(request.url).pathname.slice(1), await jsonBody(request)));
  } catch (error) {
    if (error instanceof PlaidError) {
      console.error('Plaid request failed', error.code);
      return errorReply(new RequestError(502, 'Plaid could not complete the request. Try again.'));
    }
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
    const [job] = await rpc('claim_plaid_sync', {});
    if (job) await processJob(job);
    else await sleep(2000);
  } catch (error) {
    console.error('Sync queue unavailable', error.code || error.name);
    await sleep(5000);
  }
}
