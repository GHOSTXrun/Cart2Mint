import { randomUUID } from 'node:crypto';
import { catalogPageSize } from '../cartridges/catalog.js';
import { packageId, verifyPackage } from '../cartridges/package.js';
import { templates } from '../cartridges/spec.js';
import { authorize, beginChallenge, clearSession, requestOrigin, sessionAddress, walletAddress } from './auth.js';
import { body, HttpError, json, requireValue, uuid } from './http.js';
import { metadataAssets, raster, saveMetadata, tokenDetails } from './metadata.js';
import { openPump, pumpProgram, readSigned } from './pump.js';
import { mainnet } from './settings.js';
import { openStorage } from './storage.js';

const apiPath = '/api/phase5/';
const active = new Set(['prepared', 'signed', 'submitted']);
const replaceable = new Set(['staged', 'expired', 'failed']);

function isPublished(row) {
  return row?.status === 'published' && !!row.mint && !!row.signature && !!row.published_at
    && row.data.chain?.status === 'confirmed' && row.data.chain?.network === mainnet;
}

function catalogOptions(params) {
  const template = params.get('type') || null;
  const search = (params.get('q') ?? '').trim();
  const sort = params.get('sort') ?? 'newest';
  const page = params.get('page') ?? '1';
  const days = params.get('days') || '';
  requireValue(!template || Object.hasOwn(templates, template), 400, 'Choose a supported game type.');
  requireValue(search.length <= 80 && !/\p{Cc}/u.test(search), 400, 'Use up to 80 characters for search.');
  requireValue(sort === 'newest' || sort === 'oldest', 400, 'Choose a supported sort order.');
  requireValue(/^[1-9]\d{0,4}$/.test(page), 400, 'This catalog page is invalid.');
  requireValue(!days || ['7', '30', '90'].includes(days), 400, 'Choose a supported publication period.');
  const since = days ? new Date(Date.now() - Number(days) * 86_400_000).toISOString() : null;
  return { template, search, since, ascending: sort === 'oldest', limit: catalogPageSize + 1, offset: (Number(page) - 1) * catalogPageSize };
}

function catalogItem(row) {
  return {
    id: row.id, creator: row.creator, cartridgeId: row.cartridge_id, title: row.game_name,
    version: row.version, template: row.template, shell: row.shell,
    symbol: row.symbol, mint: row.mint, publishedAt: row.published_at,
  };
}

function publicView(row, detail = false) {
  const { data } = row;
  return {
    id: row.id, creator: row.creator, cartridgeId: row.cartridge_id, contentHash: row.content_hash,
    gameName: data.package?.manifest.gameName ?? data.gameName,
    version: data.package?.manifest.gameVersion, runtime: data.package?.manifest.runtimeId,
    status: row.status, mint: row.mint, signature: row.signature, publishedAt: row.published_at,
    token: data.tokenSummary ?? data.token ?? null, chain: data.chain ?? null,
    ...(detail && { package: data.package }),
  };
}

function ownerView(row) {
  return {
    ...publicView(row, true),
    tokenFields: row.data.token ?? null,
    quote: row.data.attempt?.quote ?? null,
    lastValidBlockHeight: row.data.attempt?.lastValidBlockHeight ?? null,
  };
}

export async function createApi(settings) {
  const store = await openStorage(settings);
  const pump = openPump(settings);
  let storageReadyUntil = 0;

  async function enabled() {
    requireValue(settings.launchEnabled, 503, 'Mainnet launch requires configured online storage and a server launch setting.');
    await verifyOnlineStorage();
  }

  async function change(previous, additions) {
    const updated = await store.update(previous, { ...previous, ...additions });
    requireValue(updated, 409, 'This release changed in another session. Refresh its status.');
    return updated;
  }

  async function owned(id, address) {
    const row = await store.get(id);
    requireValue(row?.creator === address, 404, 'This release is unavailable for this wallet.');
    return row;
  }

  async function verifyOnlineStorage() {
    if (settings.storage !== 'supabase') return false;
    if (storageReadyUntil > Date.now()) return true;
    await store.check();
    storageReadyUntil = Date.now() + 30_000;
    return true;
  }

  async function stage(address, inputs) {
    let record;
    try { record = await verifyPackage(inputs.package); }
    catch (error) { throw new HttpError(400, error.message); }
    raster(record.manifest.coverImage);
    if (record.game.background) raster(record.game.background);
    const row = await store.stage({
      id: randomUUID(), creator: address, cartridge_id: record.manifest.cartridgeId,
      content_hash: record.manifest.contentHash, status: 'staged', revision: 0,
      mint: null, signature: null, published_at: null, data: { package: record },
    });
    requireValue(row?.content_hash === record.manifest.contentHash, 409, 'The saved cartridge ID has different content.');
    return ownerView(row);
  }

  async function reconcile(row) {
    if (!active.has(row.status)) return row;
    const observation = await pump.observe(row);
    if (!['confirmed', 'expired', 'failed'].includes(observation.status)) return row;
    const { signed, ...attempt } = row.data.attempt;
    const data = { ...row.data, attempt, chain: { ...observation, network: mainnet, protocol: 'Pump', program: pumpProgram } };
    const next = await store.update(row, { ...row, status: observation.status, data });
    return next ?? await store.get(row.id);
  }

  async function prepare(row, input) {
    await enabled();
    row = await reconcile(row);
    requireValue(replaceable.has(row.status), 409, 'Resume the recorded attempt before preparing another transaction.');
    const mint = walletAddress(input.mint).toBase58();
    requireValue(mint !== row.creator && mint !== row.mint, 400, 'Generate a new mint address for this transaction.');
    const token = tokenDetails(input.token, row.data.package.manifest.coverImage);
    const assets = metadataAssets(store, token);
    const { unsigned, ...attempt } = await pump.prepare({ creator: row.creator, mint, uri: assets.uri, token });
    const { image, ...tokenPublic } = token;
    const updated = await change(row, {
      status: 'prepared', mint, signature: null,
      data: {
        package: row.data.package, token, attempt,
        tokenSummary: { ...tokenPublic, imageUrl: assets.imageUrl, metadataUri: assets.uri },
      },
    });
    return { release: ownerView(updated), unsigned };
  }

  async function send(row) {
    await enabled();
    row = await reconcile(row);
    if (row.status !== 'signed' && row.status !== 'submitted') return { release: ownerView(row) };
    const assets = metadataAssets(store, row.data.token);
    requireValue(assets.uri === row.data.tokenSummary.metadataUri, 409, 'The token metadata location changed. Check the recorded transaction.');
    try {
      await saveMetadata(store, assets);
      await pump.broadcast(row.data.attempt.signed, row.signature);
    } catch {
      return { release: ownerView(row), warning: 'The signature is saved. Check Mainnet status before resending this transaction.' };
    }
    const next = await store.update(row, { ...row, status: 'submitted' });
    return { release: ownerView(next ?? await store.get(row.id)) };
  }

  async function signed(row, input) {
    await enabled();
    if (row.status !== 'prepared') return { release: ownerView(row) };
    const proof = readSigned(input.transaction, row);
    row = await change(row, {
      status: 'signed', signature: proof.signature, data: { ...row.data, attempt: { ...row.data.attempt, signed: proof.signed } },
    });
    return send(row);
  }

  async function publish(row) {
    if (row.status === 'published') return ownerView(row);
    if (row.status !== 'confirmed') row = await reconcile(row);
    requireValue(row.status === 'confirmed' && row.signature && row.mint && row.data.chain?.status === 'confirmed', 409,
      'Wait for the recorded mint transaction to finalize before publishing.');
    const updated = await store.update(row, { ...row, status: 'published', published_at: new Date().toISOString() });
    const current = updated ?? await store.get(row.id);
    requireValue(current.status === 'published', 409, 'Refresh the release and retry publishing.');
    return ownerView(current);
  }

  async function handler(req, res) {
    try {
      const origin = requestOrigin(req, settings);
      const url = new URL(req.url, origin);
      const [section, id, action, extra] = url.pathname.slice(apiPath.length).split('/');
      const get = req.method === 'GET';
      if (!get) {
        requireValue(req.method === 'POST', 405, 'This method is unavailable.');
        requireValue(req.headers.origin === origin && (!req.headers['sec-fetch-site'] || req.headers['sec-fetch-site'] === 'same-origin'),
          403, 'Open this action from the CARTRIDGE site.');
      }
      requireValue(!extra, 404, 'This action does not exist.');
      const address = sessionAddress(req, origin, settings);
      if (section === 'config' && get && !id) {
        const [rpc, storage] = await Promise.allSettled([pump.verifyNetwork(), verifyOnlineStorage()]);
        return json(res, {
          chain: mainnet, rpcVerified: rpc.status === 'fulfilled', storage: settings.storage,
          storageReady: storage.status === 'fulfilled' && storage.value,
          launchEnabled: settings.launchEnabled && rpc.status === 'fulfilled' && storage.status === 'fulfilled' && storage.value,
          pump: { program: pumpProgram, sdk: pump.sdkVersion },
        });
      }
      if (section === 'session' && !action) {
        if (get && !id) return json(res, { address });
        if (!get && id === 'challenge') return json(res, await beginChallenge(store, await body(req, 2048), origin));
        if (!get && id === 'verify') return json(res, await authorize(store, await body(req, 2048), origin, res, settings));
        if (!get && id === 'logout') {
          clearSession(res, origin);
          return json(res, { address: null });
        }
      }
      if (get && section === 'library' && !id) {
        const rows = await store.listPublished(catalogOptions(url.searchParams));
        return json(res, {
          cartridges: rows.slice(0, catalogPageSize).map(catalogItem),
          hasMore: rows.length > catalogPageSize,
        }, 200, 'public, max-age=30');
      }
      if (get && section === 'public' && uuid.test(id ?? '')) {
        if (action === 'cover') {
          const cover = await store.publishedCover(id);
          requireValue(cover, 404, 'This cartridge has no published cover.');
          const { buffer, type } = raster(cover);
          res.writeHead(200, {
            'Content-Type': type, 'Content-Length': buffer.length,
            'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff',
          });
          return res.end(buffer);
        }
        requireValue(!action, 404, 'This action does not exist.');
        const row = await store.get(id);
        requireValue(isPublished(row), 404, 'This cartridge has not been published.');
        return json(res, publicView(row, true), 200, 'public, max-age=60');
      }
      requireValue(section === 'releases', 404, 'This action does not exist.');
      requireValue(address, 401, 'Authorize your wallet to manage this release.');
      if (!id) {
        if (!get) return json(res, await stage(address, await body(req)));
        const cartridgeId = url.searchParams.get('cartridge');
        if (cartridgeId) {
          requireValue(packageId.test(cartridgeId), 400, 'This cartridge ID is invalid.');
          const row = await store.find(address, cartridgeId);
          return json(res, { release: row ? ownerView(row) : null });
        }
        return json(res, { releases: (await store.list(address)).map((row) => publicView(row)) });
      }
      requireValue(uuid.test(id), 404, 'This release does not exist.');
      let row = await owned(id, address);
      if (get && !action) return json(res, ownerView(row));
      if (get) throw new HttpError(404, 'This action does not exist.');
      if (action === 'prepare') return json(res, await prepare(row, await body(req, 445_000)));
      if (action === 'sign') return json(res, await signed(row, await body(req, 4096)));
      if (action === 'broadcast') return json(res, await send(row));
      if (action === 'check') return json(res, ownerView(await reconcile(row)));
      if (action === 'discard') {
        requireValue(row.status === 'prepared' && !row.signature, 409, 'The signed attempt must be resolved on Mainnet.');
        row = await change(row, { status: 'staged', mint: null, data: { package: row.data.package } });
        return json(res, ownerView(row));
      }
      if (action === 'publish') return json(res, await publish(row));
      throw new HttpError(404, 'This action does not exist.');
    } catch (error) {
      if (error instanceof HttpError) return json(res, { error: error.message }, error.status);
      console.error('CARTRIDGE API request failed', error.name);
      return json(res, { error: 'The release service could not complete the request. Try again or check release status.' }, 503);
    }
  }

  return { handler, close: () => store.close() };
}

export function isApiPath(url) {
  return url?.startsWith(apiPath);
}
