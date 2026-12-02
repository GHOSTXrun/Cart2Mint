import { formatId, imageData, runtimeId, validateDraft } from './spec.js';

export const packageId = /^crg-[0-9a-f]{24}$/;
const formatVersion = 1;

export async function buildPackage(config, coverImage, createdAt) {
  const game = validateDraft({ ...config, cover: null });
  imageData(coverImage, false);
  const bytes = new TextEncoder().encode(JSON.stringify({ runtimeId, game, coverImage }));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const contentHash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  const cartridgeId = 'crg-' + contentHash.slice(0, 24);
  return {
    format: formatId, formatVersion,
    manifest: {
      cartridgeId, gameName: game.title, coverImage, creatorWallet: null, gameVersion: game.version, runtimeId,
      contentHash, gameAssetUri: `cartridge://${cartridgeId}/game.json`, createdAt,
    },
    game,
  };
}

export async function verifyPackage(record) {
  const manifest = record?.manifest;
  if (record?.format !== formatId || record.formatVersion !== formatVersion || manifest?.runtimeId !== runtimeId
    || typeof manifest.cartridgeId !== 'string' || !packageId.test(manifest.cartridgeId)
    || typeof manifest.createdAt !== 'string' || !Number.isFinite(Date.parse(manifest.createdAt))) {
    throw new Error('This cartridge format or runtime is unsupported.');
  }
  const verified = await buildPackage(record.game, manifest.coverImage, new Date(manifest.createdAt).toISOString());
  if (['contentHash', 'cartridgeId', 'gameName', 'gameVersion', 'gameAssetUri', 'creatorWallet']
    .some((key) => verified.manifest[key] !== manifest[key])) {
    throw new Error('The cartridge content does not match its manifest.');
  }
  return verified;
}
