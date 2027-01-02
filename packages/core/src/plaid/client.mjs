const hosts = new Map([
  ['sandbox', 'https://sandbox.plaid.com'],
  ['production', 'https://production.plaid.com'],
]);

export class PlaidError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export function plaidEnvironment() {
  const mode = process.env.PLAID_ENV;
  if (!hosts.has(mode)) throw new PlaidError('PLAID_NOT_CONFIGURED');
  return mode;
}

export function acceptsPublicToken(token) {
  const environment = plaidEnvironment();
  return typeof token === 'string' && token.length <= 250 &&
    token.startsWith('public-' + environment + '-') && /^public-[a-z]+-[a-zA-Z0-9-]+$/.test(token);
}

// The accounts the app imports, in the shape Link's account filters take.
const accountSubtypes = { depository: ['checking', 'savings'], credit: ['credit card'] };
export const accountFilters = Object.fromEntries(
  Object.entries(accountSubtypes).map(([type, subtypes]) => [type, { account_subtypes: subtypes }]));

export function supportsAccount(account) {
  return Boolean(accountSubtypes[account.type]?.includes(account.subtype));
}

function callbackUrl(value, { allowHttp = false } = {}) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if ((url.protocol === 'https:' || (allowHttp && url.protocol === 'http:')) &&
        !url.username && !url.password && !url.hash) return value;
  } catch {
    // Invalid URLs are reported alongside other Plaid configuration errors.
  }
  throw new PlaidError('PLAID_CALLBACK_INVALID');
}

export async function plaid(path, fields = {}) {
  const environment = plaidEnvironment();
  const { PLAID_CLIENT_ID, PLAID_SECRET } = process.env;
  if (!PLAID_CLIENT_ID || !PLAID_SECRET) throw new PlaidError('PLAID_NOT_CONFIGURED');
  const response = await fetch(hosts.get(environment) + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'PLAID-CLIENT-ID': PLAID_CLIENT_ID,
      'PLAID-SECRET': PLAID_SECRET,
      'Plaid-Version': '2020-09-14',
    },
    body: JSON.stringify(fields),
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json();
  if (!response.ok) throw new PlaidError(result.error_code || 'UPSTREAM_FAILURE');
  return result;
}

export function linkFields(owner) {
  const environment = plaidEnvironment();
  const redirectUri = callbackUrl(process.env.PLAID_REDIRECT_URI, { allowHttp: environment === 'sandbox' });
  const customization = process.env.PLAID_LINK_CUSTOMIZATION_NAME;
  return {
    user: { client_user_id: owner },
    client_name: 'Expense Tracking',
    language: 'en',
    country_codes: ['CA'],
    ...(redirectUri ? { redirect_uri: redirectUri } : {}),
    ...(customization ? { link_customization_name: customization } : {}),
  };
}

export async function initialLink(owner) {
  const environment = plaidEnvironment();
  const webhook = callbackUrl(process.env.PLAID_WEBHOOK_URL);
  const { link_token } = await plaid('/link/token/create', {
    ...linkFields(owner),
    products: ['transactions'],
    transactions: { days_requested: 730 },
    ...(environment === 'production' ? { account_filters: accountFilters } : {}),
    ...(webhook ? { webhook } : {}),
  });
  return { linkToken: link_token };
}
