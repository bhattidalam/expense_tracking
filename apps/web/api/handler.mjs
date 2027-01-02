import { errorReply, jsonBody, reply, RequestError } from '@expense/core/http.mjs';
import { acceptsPublicToken, initialLink, plaidEnvironment, PlaidError } from '@expense/core/plaid/client.mjs';
import { verifiedWebhook } from '@expense/core/plaid/verify-webhook.mjs';
import { isUuid } from '@expense/core/reporting.mjs';
import { publicConfig, supabase } from '@expense/core/supabase/client.mjs';
import { alreadyConnected, listAccounts, listTransactions, manualPurchase, overview } from '@expense/core/supabase/dashboard.mjs';

async function authenticate(request) {
  const match = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i);
  if (!match) throw new RequestError(401, 'Sign in to continue.');
  const { url, key } = publicConfig();
  if (!url || !key) throw new RequestError(503, 'Supabase is not configured.');
  const token = match[1];
  const { data, error } = await supabase(url, key).auth.getUser(token);
  if (error || !data.user) throw new RequestError(401, 'Your session expired. Sign in again.');
  return { owner: data.user.id, db: supabase(url, key, token) };
}

// Plain Request/Response so the same routes run in the Cloudflare Worker, the local server and next dev.
export async function handleApi(request, { syncService }) {
  try {
    const path = new URL(request.url).pathname.replace(/^\/api\/?/, '').replace(/\/$/, '');
    const method = request.method;
    // Browser-safe settings for the static pages.
    if (method === 'GET' && path === 'config') {
      return reply({ ...publicConfig(), live: process.env.PLAID_ENV === 'production' });
    }
    if (method === 'POST' && path === 'webhooks/plaid') {
      const body = await verifiedWebhook(request);
      if (body?.environment && body.environment !== plaidEnvironment()) return reply({ received: true });
      const transactionsUpdated = body?.webhook_type === 'TRANSACTIONS' && body.webhook_code === 'SYNC_UPDATES_AVAILABLE';
      const itemError = body?.webhook_type === 'ITEM' && body.webhook_code === 'ERROR' && body.error?.error_code === 'ITEM_LOGIN_REQUIRED';
      if ((transactionsUpdated || itemError) &&
          typeof body.item_id === 'string' && body.item_id.length <= 240) {
        await syncService('webhook', { itemId: body.item_id });
      }
      return reply({ received: true });
    }

    const { owner, db } = await authenticate(request);
    const search = new URL(request.url).searchParams;
    if (method === 'GET' && path === 'accounts') return reply(await listAccounts(db));
    if (method === 'GET' && path === 'overview') return reply(await overview(db, search));
    if (method === 'GET' && path === 'transactions') return reply(await listTransactions(db, search));
    if (method === 'POST' && path === 'transactions') return reply(await manualPurchase(db, owner, await jsonBody(request)), 201);
    if (method === 'POST' && path === 'connections/link-token') return reply(await initialLink(owner));
    if (method === 'POST' && path === 'connections/exchange') {
      const { publicToken, institution, accounts } = await jsonBody(request);
      if (!acceptsPublicToken(publicToken)) throw new RequestError(400, 'The Link token does not match this Plaid environment.');
      const institutionName = (typeof institution === 'string' && institution.trim().slice(0, 120)) || 'Connected institution';
      if (alreadyConnected(await listAccounts(db), institutionName, Array.isArray(accounts) ? accounts : [])) {
        throw new RequestError(409, 'This bank is already connected. To share another of its accounts, use Add accounts on the Accounts page.');
      }
      return reply(await syncService('exchange', { owner, publicToken, institutionName }), 202);
    }

    const [, id, action] = path.match(/^connections\/([^/]+)(?:\/(update|resume|sync))?$/) || [];
    if (isUuid(id)) {
      if (method === 'DELETE' && !action) return reply(await syncService('disconnect', { owner, id }));
      if (method === 'POST' && action) return reply(await syncService(action, { owner, id }));
    }
    throw new RequestError(404, 'This endpoint is unavailable.');
  } catch (error) {
    if (error instanceof PlaidError) {
      if (error.code === 'PLAID_NOT_CONFIGURED') return errorReply(new RequestError(503, 'Plaid is not configured.'));
      if (error.code === 'PLAID_CALLBACK_INVALID') return errorReply(new RequestError(503, 'The Plaid callback URL is invalid.'));
      console.error('Plaid request failed', error.code);
      return errorReply(new RequestError(502, 'Plaid could not complete the request. Try again.'));
    }
    return errorReply(error);
  }
}
