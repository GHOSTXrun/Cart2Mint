import { maxImageData, validateDraft } from './spec.js';
import { loadRaster } from './images.js';
import { buildPackage, packageId, verifyPackage } from './package.js';

const databaseName = 'cartridge-studio';
let opening;

function database() {
  if (opening) return opening;
  opening = new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('drafts', { keyPath: 'template' });
      request.result.createObjectStore('cartridges', { keyPath: 'manifest.cartridgeId' });
    };
    request.onerror = () => reject(new Error('Browser storage is unavailable.'));
    request.onblocked = () => reject(new Error('Close the other Studio tabs and try again.'));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        opening = null;
      };
      resolve(db);
    };
  }).catch((error) => {
    opening = null;
    throw error;
  });
  return opening;
}

async function transaction(table, mode, work) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(table, mode);
    let result;
    const finish = (value) => { result = value; };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(new Error(tx.error?.name === 'QuotaExceededError'
      ? 'Browser storage is full. Free some space and try again.' : 'The browser could not save or read the cartridge.'));
    work(tx.objectStore(table), finish);
  });
}

function read(table, key) {
  return transaction(table, 'readonly', (store, finish) => {
    const request = key === undefined ? store.getAll() : store.get(key);
    request.onsuccess = () => finish(request.result);
  });
}

export async function saveDraft(config) {
  const data = validateDraft(config);
  return transaction('drafts', 'readwrite', (store) => store.put({ ...data, savedAt: new Date().toISOString() }));
}

export function listDrafts() { return read('drafts'); }

export async function listCartridges() {
  return (await read('cartridges')).sort((a, b) => b.manifest.createdAt.localeCompare(a.manifest.createdAt));
}

export function getCartridge(id) {
  if (typeof id !== 'string' || !packageId.test(id)) return Promise.resolve(null);
  return read('cartridges', id);
}

function writeCartridge(record) {
  return transaction('cartridges', 'readwrite', (store, finish) => {
    const request = store.get(record.manifest.cartridgeId);
    request.onsuccess = () => {
      const existing = request.result;
      finish(existing ?? record);
      if (!existing) store.add(record);
    };
  });
}

export async function pressCartridge(config, coverImage) {
  if (!crypto.subtle) throw new Error('Open Studio on localhost or HTTPS to press a cartridge.');
  const record = await buildPackage(config, coverImage, new Date().toISOString());
  return writeCartridge(record);
}

export async function openCartridge(record) {
  const verified = await verifyPackage(record);
  const [background, coverImage] = await Promise.all([
    loadRaster(verified.game.background),
    loadRaster(verified.manifest.coverImage),
  ]);
  return { record: verified, background, coverImage };
}

export async function importCartridge(file) {
  if (!file || file.size > maxImageData * 2 + 12_000) throw new Error('Choose a CARTRIDGE package under 850 KB.');
  let parsed;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error('The file is not readable CARTRIDGE JSON.');
  }
  const { record } = await openCartridge(parsed);
  return writeCartridge(record);
}

export function arcadeUrl(cartridgeId) {
  return '../arcade/?cartridge=' + encodeURIComponent(cartridgeId);
}

export function downloadCartridge(record) {
  const blob = new Blob([JSON.stringify(record, null, 2) + '\n'], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  const name = record.manifest.gameName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'cartridge';
  link.download = `${name}-${record.manifest.gameVersion}.cartridge.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
