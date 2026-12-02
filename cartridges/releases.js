const base = '/api/phase5/';

export async function releaseApi(path, { wallet, data, signal } = {}) {
  const timeout = AbortSignal.timeout(45_000);
  const response = await fetch(base + path, {
    method: data === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    headers: { ...(wallet && { 'X-Cartridge-Wallet': wallet }), ...(data !== undefined && { 'Content-Type': 'application/json' }) },
    body: data === undefined ? undefined : JSON.stringify(data),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  let result;
  try { result = await response.json(); } catch {}
  if (!response.ok || !result) {
    const error = new Error(result?.error || 'The CARTRIDGE release service is unavailable.');
    error.status = response.status;
    throw error;
  }
  return result;
}

export const releaseIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

export async function fetchPublished(id) {
  if (typeof id !== 'string' || !releaseIdPattern.test(id)) throw new Error('This cartridge link is invalid.');
  const release = await releaseApi('public/' + id);
  if (release.status !== 'published' || release.chain?.network !== 'solana:mainnet' || release.chain?.status !== 'confirmed'
    || !release.mint || !release.signature || !release.publishedAt || !release.package) {
    throw new Error('This cartridge has not been published.');
  }
  return release;
}

export const launchLink = (cartridge) => '/launch/?cartridge=' + encodeURIComponent(cartridge);
export const detailLink = (release) => '/cartridge/' + encodeURIComponent(release);
export const playLink = (release) => '/arcade/?release=' + encodeURIComponent(release);
export const genesisLink = '/arcade/?program=genesis';
export const coverLink = (release) => base + 'public/' + encodeURIComponent(release) + '/cover';
export const successLink = (release) => '/launch/success/?release=' + encodeURIComponent(release);
export const transactionLink = (signature) => 'https://explorer.solana.com/tx/' + encodeURIComponent(signature);
export const addressLink = (address) => 'https://explorer.solana.com/address/' + encodeURIComponent(address);
