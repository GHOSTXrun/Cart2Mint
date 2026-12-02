import { createApi, isApiPath } from '../server/api.js';
import { json } from '../server/http.js';
import { getSettings } from '../server/settings.js';

let service;

function phase5Url(requestUrl) {
  const url = new URL(requestUrl, 'http://localhost');
  const path = url.searchParams.get('phase5Route') ?? '';
  url.searchParams.delete('phase5Route');
  if (isApiPath(url.pathname)) return url.pathname + url.search;
  if (url.pathname === '/api/cartridge-release' && /^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/i.test(path)) {
    return '/api/phase5/' + path + url.search;
  }
  return null;
}

export default async function handler(req, res) {
  const url = phase5Url(req.url);
  if (!url) return json(res, { error: 'This release action does not exist.' }, 404);
  if (!service) {
    try {
      const settings = getSettings();
      if (settings.storage !== 'supabase') return json(res, { error: 'Online release storage is not configured.' }, 503);
      service = createApi(settings).catch((error) => {
        service = undefined;
        throw error;
      });
    } catch {
      return json(res, { error: 'Online release storage is not configured.' }, 503);
    }
  }
  let api;
  try {
    api = await service;
  } catch {
    return json(res, { error: 'The release service could not start.' }, 503);
  }
  req.url = url;
  return api.handler(req, res);
}
