export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function requireValue(condition, status, message) {
  if (!condition) throw new HttpError(status, message);
}

export function json(res, value, status = 200, cache = 'no-store') {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cache,
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(value));
}

export async function body(req, maxBytes = 1_455_000) {
  requireValue(req.headers['content-type']?.split(';')[0] === 'application/json', 415, 'Send JSON data.');
  requireValue(!req.headers['content-length'] || Number(req.headers['content-length']) <= maxBytes, 413, 'The upload is too large.');
  const parts = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    requireValue(size <= maxBytes, 413, 'The upload is too large.');
    parts.push(chunk);
  }
  let value;
  try { value = JSON.parse(Buffer.concat(parts).toString('utf8')); }
  catch { throw new HttpError(400, 'The request is not valid JSON.'); }
  requireValue(value && typeof value === 'object' && !Array.isArray(value), 400, 'Send a JSON object.');
  return value;
}

export function bytes(value, maxLength, message) {
  requireValue(typeof value === 'string' && value.length <= Math.ceil(maxLength / 3) * 4
    && /^[A-Za-z0-9+/]+={0,2}$/.test(value), 400, message);
  const decoded = Buffer.from(value, 'base64');
  requireValue(decoded.length <= maxLength && decoded.toString('base64') === value, 400, message);
  return decoded;
}

export const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
