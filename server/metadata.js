import { createHash } from 'node:crypto';
import { imageData } from '../cartridges/spec.js';
import { bytes, requireValue } from './http.js';

const fileTypes = { png: 'png', jpeg: 'jpg', webp: 'webp' };
const billion = 1_000_000_000n;

function text(value, label, max, required = true) {
  const result = typeof value === 'string' ? value.replace(/[\r\n\t]+/g, ' ').trim() : '';
  requireValue((result || !required) && Buffer.byteLength(result, 'utf8') <= max
    && !/[\x00-\x1f\x7f]/.test(result), 400, `${label} must fit within ${max} UTF‑8 bytes.`);
  return result;
}

function externalLink(value, social) {
  if (value == null || (typeof value === 'string' && !value.trim())) return '';
  let link;
  try { link = new URL(text(value, 'Link', 250)); } catch {}
  requireValue(link?.protocol === 'https:' && !link.username && !link.password
    && (!social || ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'].includes(link.hostname)), 400,
  social ? 'Enter an HTTPS link to an X profile.' : 'Enter an HTTPS website link.');
  return link.href;
}

export function parseBuy(value) {
  requireValue(typeof value === 'string' && /^(?:0|[1-9]\d{0,6})(?:\.\d{1,9})?$/.test(value), 400, 'Enter the optional buy in SOL, with up to 9 decimal places.');
  const [integer, fraction = ''] = value.split('.');
  const result = BigInt(integer) * billion + BigInt(fraction.padEnd(9, '0'));
  requireValue(result <= BigInt(Number.MAX_SAFE_INTEGER), 400, 'The optional buy amount is too large.');
  return String(result);
}

export function raster(value) {
  try { imageData(value, false); } catch { requireValue(false, 400, 'Choose a valid PNG, JPEG, or WebP image.'); }
  const match = /^data:image\/(png|jpeg|webp);base64,(.*)$/.exec(value);
  requireValue(match, 400, 'Choose a valid PNG, JPEG, or WebP image.');
  const [, kind, encoded] = match;
  const buffer = bytes(encoded, 320_000, 'The image is invalid or too large.');
  const png = buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  const jpeg = buffer.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'));
  const webp = buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WEBP';
  requireValue({ png, jpeg, webp }[kind], 400, 'The image data does not match its format.');
  return { buffer, type: 'image/' + kind, extension: fileTypes[kind] };
}

export function tokenDetails(input, cover) {
  requireValue(input && typeof input === 'object', 400, 'Fill in the token details.');
  const name = text(input.name, 'Token name', 32);
  const symbol = text(input.symbol, 'Token symbol', 10).toUpperCase();
  requireValue(/^[A-Z0-9]{1,10}$/.test(symbol), 400, 'Use 1–10 letters or digits for the token symbol.');
  const description = text(input.description, 'Description', 500, false);
  const website = externalLink(input.website);
  const twitter = externalLink(input.twitter, true);
  const buyLamports = parseBuy(typeof input.initialBuy === 'string' && input.initialBuy.trim() ? input.initialBuy.trim() : '0');
  const image = input.image || cover;
  raster(image);
  return { name, symbol, description, website, twitter, buyLamports, image };
}

export function hash(value) {
  return createHash('sha256').update(value).digest('hex');
}

function assetKey(value) {
  // Compact content keys leave room for both instructions in Solana's packet limit.
  return createHash('sha256').update(value).digest('base64url').slice(0, 22);
}

export function metadataAssets(store, token) {
  const image = raster(token.image);
  const imagePath = `${assetKey(image.buffer)}.${image.extension}`;
  const fields = {
    name: token.name, symbol: token.symbol, description: token.description, image: store.publicAsset(imagePath),
    ...(token.website && { website: token.website, external_url: token.website }),
    ...(token.twitter && { twitter: token.twitter }),
  };
  const metadata = JSON.stringify(fields);
  const metadataPath = `${assetKey(metadata)}.json`;
  return { image, imagePath, imageUrl: fields.image, metadata, metadataPath, uri: store.publicAsset(metadataPath) };
}

export async function saveMetadata(store, assets) {
  await store.putAsset(assets.imagePath, assets.image.buffer, assets.image.type);
  await store.putAsset(assets.metadataPath, assets.metadata, 'application/json');
  const [image, json] = await Promise.all([
    fetch(assets.imageUrl, { signal: AbortSignal.timeout(12000) }),
    fetch(assets.uri, { signal: AbortSignal.timeout(12000) }),
  ]);
  requireValue(image.ok && image.headers.get('content-type')?.includes(assets.image.type) && json.ok, 503, 'The token image and metadata must be reachable before sending.');
  const [imageBytes, contents] = await Promise.all([image.arrayBuffer(), json.text()]);
  requireValue(hash(Buffer.from(imageBytes)) === hash(assets.image.buffer) && contents === assets.metadata, 503,
    'The hosted metadata does not match the prepared mint.');
}
