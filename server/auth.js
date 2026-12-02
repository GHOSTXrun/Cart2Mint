import { createHmac, createPublicKey, randomUUID, timingSafeEqual, verify } from 'node:crypto';
import { PublicKey } from '@solana/web3.js';
import { bytes, requireValue, uuid } from './http.js';
import { mainnet } from './settings.js';

const cookieName = 'cartridge_session';
const ed25519Prefix = Buffer.from('302a300506032b6570032100', 'hex');
const sessionMs = 30 * 60_000;

export function walletAddress(value) {
  try {
    const key = new PublicKey(value);
    if (typeof value === 'string' && key.toBase58() === value && PublicKey.isOnCurve(key.toBytes())) return key;
  } catch {}
  requireValue(false, 400, 'Enter a valid Solana wallet address.');
}

export function requestOrigin(req, settings) {
  if (settings.appOrigin) return settings.appOrigin;
  const host = req.headers.host || '';
  requireValue(/^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(host), 403, 'Open the configured CARTRIDGE site.');
  return 'http://' + host;
}

function signatureFor(secret, value) {
  return createHmac('sha256', secret).update(value).digest('base64url');
}

function equalText(a, b) {
  return a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

function cookie(req) {
  return (req.headers.cookie ?? '').split(';').map((item) => item.trim()).find((item) => item.startsWith(cookieName + '='))
    ?.slice(cookieName.length + 1);
}

export function sessionAddress(req, origin, settings) {
  const token = cookie(req);
  if (!token || token.length > 600 || !/^[a-zA-Z0-9_.-]+$/.test(token)) return null;
  const [payload, proof, extra] = token.split('.');
  if (!proof || extra || !equalText(proof, signatureFor(settings.sessionSecret, payload))) return null;
  try {
    const value = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return value.origin === origin && value.expiresAt > Date.now() && value.creator === req.headers['x-cartridge-wallet'] ? value.creator : null;
  } catch { return null; }
}

export function clearSession(res, origin) {
  res.setHeader('Set-Cookie', `${cookieName}=; Path=/api/; HttpOnly; SameSite=Strict; Max-Age=0${origin.startsWith('https:') ? '; Secure' : ''}`);
}

export async function beginChallenge(store, { address }, origin) {
  const creator = walletAddress(address).toBase58();
  const id = randomUUID();
  const now = Date.now();
  const expires_at = now + 5 * 60_000;
  const message = [
    'CARTRIDGE publishing sign-in',
    '',
    'Authorize access to your game releases. This message has no transaction fee.',
    'Site ' + origin,
    'Wallet ' + creator,
    'Network ' + mainnet,
    'Challenge ' + id,
    'Issued ' + new Date(now).toISOString(),
    'Expires ' + new Date(expires_at).toISOString(),
  ].join('\n');
  await store.addChallenge({ id, creator, message, expires_at });
  return { id, message };
}

export async function authorize(store, { id, address, signature }, origin, res, settings) {
  const pubkey = walletAddress(address);
  const creator = pubkey.toBase58();
  requireValue(typeof id === 'string' && uuid.test(id), 400, 'Restart the wallet sign-in.');
  const challenge = await store.challenge(id);
  requireValue(challenge?.creator === creator && challenge.expires_at > Date.now()
    && challenge.message.split('\n').includes('Site ' + origin), 401, 'The wallet challenge expired or was used.');
  const signed = bytes(signature, 64, 'The wallet signature is invalid.');
  const publicKey = createPublicKey({ key: Buffer.concat([ed25519Prefix, pubkey.toBuffer()]), format: 'der', type: 'spki' });
  requireValue(signed.length === 64 && verify(null, Buffer.from(challenge.message), publicKey, signed), 401, 'The wallet signature is invalid.');
  requireValue(await store.consume(id, Date.now()), 401, 'The wallet challenge was already used.');
  const payload = Buffer.from(JSON.stringify({ creator, origin, expiresAt: Date.now() + sessionMs })).toString('base64url');
  const proof = signatureFor(settings.sessionSecret, payload);
  res.setHeader('Set-Cookie', `${cookieName}=${payload}.${proof}; Path=/api/; HttpOnly; SameSite=Strict; Max-Age=${sessionMs / 1000}${origin.startsWith('https:') ? '; Secure' : ''}`);
  return { address: creator };
}
