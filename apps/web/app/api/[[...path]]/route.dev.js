// Used only by `next dev`. Production builds are static, and the API runs in worker.mjs or server.mjs.
import { localSyncService } from '@expense/core/plaid/service.mjs';
import { handleApi } from '../../../api/handler.mjs';

const route = (request) => handleApi(request, { syncService: localSyncService });

export { route as GET, route as POST, route as DELETE };
