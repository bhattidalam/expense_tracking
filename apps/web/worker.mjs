import { syncClient } from '@expense/core/plaid/service.mjs';
import { handleApi } from './api/handler.mjs';

export default {
  fetch(request, env) {
    if (!new URL(request.url).pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    const syncService = syncClient((action, init) => env.SYNC.fetch('https://sync/' + action, init));
    return handleApi(request, { syncService });
  },
};
