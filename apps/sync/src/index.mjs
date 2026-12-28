// Hosted sync Worker. It has no public address: the web Worker reaches it through a service binding.
import { syncActions } from '@expense/core/plaid/sync-actions.mjs';
import { supabase } from '@expense/core/supabase/client.mjs';

const FULL_CHECK = '0 */4 * * *';
const startsSync = new Set(['/webhook', '/exchange', '/sync', '/resume']);

const actionsFor = (env) => syncActions(supabase(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY));
const logFailure = (error) => console.error('Sync queue unavailable', error.code || error.name);

export default {
  async fetch(request, env, ctx) {
    const actions = actionsFor(env);
    const response = await actions.handle(request);
    if (response.ok && startsSync.has(new URL(request.url).pathname)) {
      ctx.waitUntil(actions.drain().catch(logFailure));
    }
    return response;
  },

  async scheduled(event, env) {
    const actions = actionsFor(env);
    if (event.cron === FULL_CHECK) await actions.enqueueAll();
    await actions.drain();
  },
};
