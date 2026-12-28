// Deploys both production Workers, loading their secrets from the local live env files.
// Run it yourself from a clean checkout of main: npm run deploy:production
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

const stop = (message) => {
  console.error(`\nStopped: ${message}`);
  process.exit(1);
};
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

if (git('branch', '--show-current') !== 'main') stop('switch to the main branch first.');
if (git('status', '--porcelain')) stop('the checkout has uncommitted changes.');

// The local live worker and the hosted one must never sync the same bank together.
const localWorkerRunning = await new Promise((resolve) => {
  const socket = connect({ host: '127.0.0.1', port: 4184 });
  socket.once('connect', () => { socket.destroy(); resolve(true); });
  socket.once('error', () => resolve(false));
});
if (localWorkerRunning) stop('the local live worker is still running on port 4184. Stop it, then run this again.');

const env = {};
for (const file of ['.env.plaid-live', '.env.plaid-live.worker']) {
  Object.assign(env, parseEnv(readFileSync(file, 'utf8')));
}
const workers = [
  { config: 'apps/sync/wrangler.jsonc', names: ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'PLAID_TOKEN_KEY', 'PLAID_CLIENT_ID', 'PLAID_SECRET'] },
  { config: 'apps/web/wrangler.jsonc', names: ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'PLAID_CLIENT_ID', 'PLAID_SECRET'] },
];
const missing = [...new Set(workers.flatMap((worker) => worker.names))].filter((name) => !env[name]);
if (missing.length) stop(`missing from the live env files: ${missing.join(', ')}`);

const settings = await fetch(`${env.SUPABASE_URL}/auth/v1/settings`, {
  headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY },
}).then((response) => (response.ok ? response.json() : stop('could not read the Supabase sign-up setting.')));
if (!settings.disable_signup) {
  stop('new sign-ups are still allowed in the production Supabase project. Turn them off first.');
}

// Values from the live files must not reach the build or override the uploaded secrets.
const childEnv = { ...process.env };
for (const name of Object.keys(env)) delete childEnv[name];

const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, { env: childEnv, encoding: 'utf8', stdio: 'inherit', ...options });
  if (result.status !== 0) throw new Error(`${args.join(' ')} failed`);
  return result;
};
const wrangler = (args, options) => run(process.execPath, ['node_modules/wrangler/bin/wrangler.js', ...args], options);

const directory = mkdtempSync(join(tmpdir(), 'expense-deploy-'));
try {
  run('npm', ['run', 'build']);
  let output = '';
  for (const { config, names } of workers) {
    const file = join(directory, 'secrets.json');
    writeFileSync(file, JSON.stringify(Object.fromEntries(names.map((name) => [name, env[name]]))), { mode: 0o600 });
    const result = wrangler(['deploy', '-c', config, '--env=', '--secrets-file', file], { stdio: ['inherit', 'pipe', 'inherit'] });
    process.stdout.write(result.stdout);
    output = result.stdout;
  }

  // Bank update notices need the site's own address, which is known only after the first deploy.
  const address = output.match(/https:\/\/expense-web\.[a-z0-9-]+\.workers\.dev/)?.[0];
  if (address) {
    wrangler(['deploy', '-c', 'apps/web/wrangler.jsonc', '--env=', '--var', `PLAID_WEBHOOK_URL:${address}/api/webhooks/plaid`]);
    console.log(`\nDone. Your app is at ${address}`);
  } else {
    console.log('\nDeployed. Could not read the site address, so PLAID_WEBHOOK_URL was not set.');
  }
} catch (error) {
  console.error(`\nStopped: ${error.message}`);
  process.exitCode = 1;
} finally {
  rmSync(directory, { recursive: true, force: true });
}
