import { setTimeout as sleep } from 'node:timers/promises';
import { RequestError, errorReply, jsonBody, reply } from '../http.mjs';
import { accountFilters, acceptsPublicToken, plaid, linkFields, plaidEnvironment, PlaidError } from './client.mjs';
import { decryptToken, encryptToken, pullSync } from './sync.mjs';

const MAX_ATTEMPTS = 6;

// Everything that needs the service role key and the token key. `db` is a service role client.
export function syncActions(db) {
  async function rpc(name, fields) {
    const { data, error } = await db.rpc(name, fields);
    if (error) throw error;
    return data;
  }

  async function processJob(job) {
    const lease = { p_job_id: job.job_id, p_lease_token: job.lease_token };
    // A run that was cut off (for example by a CPU limit) never reports failure, so stop reclaiming it.
    if (job.attempt_count > MAX_ATTEMPTS) {
      await rpc('fail_plaid_sync', { ...lease, p_retryable: false, p_reauth_required: false });
      return;
    }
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
      // A healthy bank opens update mode to share more accounts. One that needs a new sign-in only signs in.
      const addAccounts = item.status !== 'reauth_required';
      const { link_token } = await plaid('/link/token/create', {
        ...linkFields(body.owner), access_token: decryptToken(item.encrypted_access_token),
        ...(addAccounts ? { update: { account_selection_enabled: true } } : {}),
        ...(addAccounts && plaidEnvironment() === 'production' ? { account_filters: accountFilters } : {}),
      });
      return { linkToken: link_token };
    }
    throw new RequestError(404, 'Sync action unavailable.');
  }

  async function handle(request) {
    try {
      const action = new URL(request.url).pathname.slice(1);
      return reply(await serviceAction(action, await jsonBody(request)));
    } catch (error) {
      if (error instanceof PlaidError) {
        console.error('Plaid request failed', error.code);
        return errorReply(new RequestError(502, 'Plaid could not complete the request. Try again.'));
      }
      return errorReply(error);
    }
  }

  // Run one ready job. Returns false when the queue has nothing ready.
  async function runNext() {
    const [job] = await rpc('claim_plaid_sync', {});
    if (job) await processJob(job);
    return Boolean(job);
  }

  async function drain(limit = 3) {
    for (let count = 0; count < limit; count++) {
      if (!await runNext()) return;
    }
  }

  async function enqueueAll() {
    const { data, error } = await db.from('connection_statuses').select('id,owner_id,status');
    if (error) throw error;
    for (const { id, owner_id: owner, status } of data) {
      if (status === 'reauth_required' || status === 'disconnecting') continue;
      const [item] = await rpc('get_plaid_connection', { p_owner_id: owner, p_connection_id: id });
      if (item) await rpc('queue_plaid_sync', { p_provider_item_id: item.provider_item_id });
    }
  }

  return { handle, runNext, drain, enqueueAll };
}
