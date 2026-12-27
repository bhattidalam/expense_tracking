import { createHash, createPublicKey, timingSafeEqual, verify } from 'node:crypto';
import { plaid } from './client.mjs';
import { RequestError } from '../http.mjs';

const invalid = () => new RequestError(401, 'Invalid Plaid webhook signature.');
const decoded = (value) => JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));

async function verificationKey(kid) {
  const { key } = await plaid('/webhook_verification_key/get', { key_id: kid });
  return key;
}

export async function verifiedWebhook(request, getKey = verificationKey) {
  const token = request.headers.get('Plaid-Verification');
  const parts = token?.split('.');
  if (!parts || parts.length !== 3 || token.length > 4096) throw invalid();
  let header;
  let claims;
  try {
    header = decoded(parts[0]);
    claims = decoded(parts[1]);
  } catch {
    throw invalid();
  }
  const now = Math.floor(Date.now() / 1000);
  if (header?.alg !== 'ES256' || typeof header.kid !== 'string' ||
      !Number.isInteger(claims?.iat) || claims.iat < now - 300 || claims.iat > now + 30 ||
      typeof claims.request_body_sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(claims.request_body_sha256)) throw invalid();

  const payload = Buffer.from(await request.arrayBuffer());
  if (payload.length > 64 * 1024) throw new RequestError(413, 'Webhook body is too large.');
  const hash = createHash('sha256').update(payload).digest();
  if (!timingSafeEqual(hash, Buffer.from(claims.request_body_sha256, 'hex'))) throw invalid();

  const key = await getKey(header.kid);
  if (key.alg !== 'ES256' || key.crv !== 'P-256' || key.kty !== 'EC' ||
      key.kid !== header.kid || (key.expired_at != null && key.expired_at <= now)) throw invalid();
  const publicKey = createPublicKey({ key, format: 'jwk' });
  if (!verify('sha256', Buffer.from(parts.slice(0, 2).join('.')),
    { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(parts[2], 'base64url'))) throw invalid();

  try {
    return JSON.parse(payload.toString('utf8'));
  } catch {
    throw new RequestError(400, 'Invalid webhook body.');
  }
}
