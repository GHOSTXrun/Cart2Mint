import { findOfficial } from './official.js';
import { findSample } from './samples.js';

export const catalogPageSize = 12;

export function detailSlug(pathname) {
  const id = /^\/cartridge\/([^/]+)\/?$/i.exec(pathname)?.[1]?.toLowerCase();
  return id && (findOfficial(id) || /^[a-f0-9-]{36}$/.test(id) || findSample(id)) ? id : null;
}
