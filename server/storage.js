import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

export const assetBucket = 'crg-assets';

const releaseColumns = 'id,creator,cartridge_id,content_hash,status,revision,mint,signature,published_at,data';
const publicColumns = 'id,creator,cartridge_id,mint,published_at';
const manifestPath = 'data->package->manifest->>';
const templatePath = 'data->package->game->>template';
const shellPath = 'data->package->game->>shell';
const confirmedPublic = {
  status: 'eq.published',
  mint: 'not.is.null',
  signature: 'not.is.null',
  published_at: 'not.is.null',
  'data->chain->>network': 'eq.solana:mainnet',
  'data->chain->>status': 'eq.confirmed',
};

function searchFilter(search) {
  const literal = search.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&');
  const quoted = '"' + literal.replace(/["\\]/g, '\\$&') + '"';
  return '(' + [manifestPath + 'gameName', 'data->tokenSummary->>symbol', 'cartridge_id', 'creator', 'mint']
    .map((column) => column + '.imatch.' + quoted).join(',') + ')';
}

function asLocal(row) {
  return row ? { ...row, data: JSON.parse(row.data) } : null;
}

async function openLocal(filename) {
  const { DatabaseSync } = await import('node:sqlite');
  if (filename !== ':memory:') await mkdir(dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS cartridge_releases (
      id TEXT PRIMARY KEY, creator TEXT NOT NULL, cartridge_id TEXT NOT NULL, content_hash TEXT NOT NULL,
      status TEXT NOT NULL, revision INTEGER NOT NULL, mint TEXT UNIQUE, signature TEXT UNIQUE,
      published_at TEXT, data TEXT NOT NULL CHECK (json_valid(data)),
      UNIQUE (creator, cartridge_id), CHECK (
        status <> 'published' OR (mint IS NOT NULL AND signature IS NOT NULL AND published_at IS NOT NULL)
      )
    );
    CREATE TABLE IF NOT EXISTS cartridge_challenges (
      id TEXT PRIMARY KEY, creator TEXT NOT NULL, message TEXT NOT NULL, expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS cartridge_challenges_expiry ON cartridge_challenges (expires_at);
  `);
  const get = db.prepare('SELECT * FROM cartridge_releases WHERE id = ?');
  const forPackage = db.prepare('SELECT * FROM cartridge_releases WHERE creator = ? AND cartridge_id = ?');
  const put = db.prepare(`INSERT INTO cartridge_releases (${releaseColumns}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(creator, cartridge_id) DO NOTHING`);
  const set = db.prepare(`UPDATE cartridge_releases SET status=?, revision=?, mint=?, signature=?, published_at=?, data=?
    WHERE id=? AND creator=? AND revision=?`);
  const confirmed = "status = 'published' AND mint IS NOT NULL AND signature IS NOT NULL AND published_at IS NOT NULL"
    + " AND json_extract(data, '$.chain.network') = 'solana:mainnet' AND json_extract(data, '$.chain.status') = 'confirmed'";
  const publicCover = db.prepare(`SELECT json_extract(data, '$.package.manifest.coverImage') AS cover
    FROM cartridge_releases WHERE id = ? AND ${confirmed}`);
  db.function('catalog_lower', (value) => typeof value === 'string' ? value.toLowerCase() : '');
  const catalog = (order) => db.prepare(`WITH available AS (
    SELECT ${publicColumns},
      json_extract(data, '$.package.manifest.gameName') AS game_name,
      json_extract(data, '$.package.manifest.gameVersion') AS version,
      json_extract(data, '$.package.game.template') AS template,
      json_extract(data, '$.package.game.shell') AS shell,
      json_extract(data, '$.tokenSummary.symbol') AS symbol
    FROM cartridge_releases WHERE ${confirmed}
  )
  SELECT * FROM available
  WHERE (:template IS NULL OR template = :template)
    AND (:since IS NULL OR published_at >= :since)
    AND (:search = '' OR instr(catalog_lower(game_name), :search) > 0
      OR instr(catalog_lower(symbol), :search) > 0 OR instr(catalog_lower(creator), :search) > 0
      OR instr(catalog_lower(mint), :search) > 0 OR instr(cartridge_id, :search) > 0)
  ORDER BY published_at ${order}, id ${order} LIMIT :limit OFFSET :offset`);
  const newest = catalog('DESC');
  const oldest = catalog('ASC');
  return {
    get: async (id) => asLocal(get.get(id)),
    find: async (creator, cartridgeId) => asLocal(forPackage.get(creator, cartridgeId)),
    list: async (creator) => db.prepare(`SELECT id,creator,cartridge_id,content_hash,status,revision,mint,signature,published_at,
      json_object('gameName', json_extract(data,'$.package.manifest.gameName'), 'token', json_extract(data,'$.tokenSummary')) AS data
      FROM cartridge_releases WHERE creator=? ORDER BY rowid DESC LIMIT 60`).all(creator).map(asLocal),
    listPublished({ template, search, since = null, ascending, limit, offset }) {
      return (ascending ? oldest : newest).all({ template, search: search.toLowerCase(), since, limit, offset });
    },
    publishedCover: async (id) => publicCover.get(id)?.cover,
    async stage(row) {
      put.run(row.id, row.creator, row.cartridge_id, row.content_hash, row.status, row.revision, row.mint,
        row.signature, row.published_at, JSON.stringify(row.data));
      return asLocal(forPackage.get(row.creator, row.cartridge_id));
    },
    async update(previous, next) {
      const result = set.run(next.status, previous.revision + 1, next.mint, next.signature, next.published_at,
        JSON.stringify(next.data), previous.id, previous.creator, previous.revision);
      return result.changes ? asLocal(get.get(previous.id)) : null;
    },
    async addChallenge(challenge) {
      db.prepare('DELETE FROM cartridge_challenges WHERE expires_at <= ?').run(Date.now());
      db.prepare('INSERT INTO cartridge_challenges VALUES (?, ?, ?, ?)').run(challenge.id, challenge.creator, challenge.message, challenge.expires_at);
    },
    challenge: async (id) => db.prepare('SELECT * FROM cartridge_challenges WHERE id=?').get(id),
    consume: async (id, now) => !!db.prepare('DELETE FROM cartridge_challenges WHERE id=? AND expires_at>? RETURNING id').get(id, now),
    close: () => db.close(),
  };
}

function openSupabase({ supabaseUrl, supabaseKey }) {
  const headers = { apikey: supabaseKey, 'Content-Type': 'application/json' };
  if (supabaseKey.startsWith('eyJ')) headers.Authorization = 'Bearer ' + supabaseKey;
  const urlFor = (path) => supabaseUrl + '/' + path;
  async function request(path, { method, json, prefer, body, type, allow } = {}) {
    const response = await fetch(urlFor(path), {
      method, body: body ?? (json === undefined ? undefined : JSON.stringify(json)),
      headers: { ...headers, ...(prefer && { Prefer: prefer }), ...(type && { 'Content-Type': type }) },
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok && !allow?.includes(response.status)) {
      const resource = path.split('?')[0].split('/').slice(0, 3).join('/');
      console.warn('Supabase storage request failed', { resource, status: response.status });
      throw new Error('CARTRIDGE storage could not complete the request.');
    }
    return response;
  }
  function rest(table, query) {
    const queryString = new URLSearchParams(query).toString();
    return 'rest/v1/' + table + (queryString ? '?' + queryString : '');
  }
  const table = 'cartridge_releases';
  const nonces = 'cartridge_challenges';
  const one = async (path, options) => {
    const response = await request(path, options);
    return (await response.json())[0] ?? null;
  };
  const find = (creator, cartridgeId) => one(rest(table, { creator: 'eq.' + creator, cartridge_id: 'eq.' + cartridgeId, limit: 1 }));
  return {
    async check() {
      const [,, bucket] = await Promise.all([
        request(rest(table, { select: 'id', limit: 1 })),
        request(rest(nonces, { select: 'id', limit: 1 })),
        request('storage/v1/bucket/' + assetBucket).then((response) => response.json()),
      ]);
      if (bucket.id !== assetBucket || !bucket.public) throw new Error('The token metadata bucket is unavailable.');
    },
    get: (id) => one(rest(table, { id: 'eq.' + id, limit: 1 })),
    find,
    async list(creator) {
      const query = { creator: 'eq.' + creator, limit: 60, order: 'created_at.desc',
        select: 'id,creator,cartridge_id,content_hash,status,revision,mint,signature,published_at,gameName:data->package->manifest->>gameName,token:data->tokenSummary' };
      const rows = await (await request(rest(table, query))).json();
      return rows.map(({ gameName, token, ...row }) => ({ ...row, data: { gameName, token } }));
    },
    async listPublished({ template, search, since, ascending, limit, offset }) {
      const order = ascending ? 'asc' : 'desc';
      const query = {
        ...confirmedPublic, limit, offset, order: 'published_at.' + order + ',id.' + order,
        select: publicColumns + ',game_name:' + manifestPath + 'gameName,version:' + manifestPath + 'gameVersion,template:'
          + templatePath + ',shell:' + shellPath + ',symbol:data->tokenSummary->>symbol',
        ...(template && { [templatePath]: 'eq.' + template }),
        ...(since && { published_at: 'gte.' + since }),
        ...(search && { or: searchFilter(search) }),
      };
      return (await request(rest(table, query))).json();
    },
    async publishedCover(id) {
      const row = await one(rest(table, { ...confirmedPublic, id: 'eq.' + id, limit: 1, select: 'cover:' + manifestPath + 'coverImage' }));
      return row?.cover;
    },
    async stage(row) {
      const created = await one(rest(table, { on_conflict: 'creator,cartridge_id' }), {
        method: 'POST', prefer: 'resolution=ignore-duplicates,return=representation', json: row,
      });
      return created ?? find(row.creator, row.cartridge_id);
    },
    update(previous, next) {
      return one(rest(table, { id: 'eq.' + previous.id, creator: 'eq.' + previous.creator, revision: 'eq.' + previous.revision }), {
        method: 'PATCH', prefer: 'return=representation',
        json: { status: next.status, revision: previous.revision + 1, mint: next.mint, signature: next.signature,
          published_at: next.published_at, data: next.data },
      });
    },
    async addChallenge(challenge) {
      await request(rest(nonces, { expires_at: 'lte.' + Date.now() }), { method: 'DELETE' });
      await request(rest(nonces, {}), { method: 'POST', json: challenge });
    },
    challenge: (id) => one(rest(nonces, { id: 'eq.' + id, limit: 1 })),
    async consume(id, now) {
      return !!await one(rest(nonces, { id: 'eq.' + id, expires_at: 'gt.' + now }), {
        method: 'DELETE', prefer: 'return=representation',
      });
    },
    publicAsset: (path) => urlFor('storage/v1/object/public/' + assetBucket + '/' + path),
    async putAsset(path, body, type) {
      await request('storage/v1/object/' + assetBucket + '/' + path, { method: 'POST', body, type, allow: [409, 400] });
    },
    close() {},
  };
}

export function openStorage(settings) {
  return settings.storage === 'supabase' ? openSupabase(settings) : openLocal(settings.databaseFile);
}
