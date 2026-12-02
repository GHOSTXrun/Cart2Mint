export const sampleLabel = 'Sample Cartridge';
export const sampleCreator = 'CARTRIDGE LAB';
export const sampleStatus = 'Unreleased';

export const sampleCartridges = [
  ['relay-run', 'Relay Run', 'runner', 'crg-ca089fefd9e345320313dfb7'],
  ['cinder-signal', 'Cinder Signal', 'shooter', 'crg-af283d8f55e7411d5ae2c6e2'],
  ['orbit-defender', 'Orbit Defender', 'shooter', 'crg-7c06376a7ab4bec821ec726d'],
  ['pixel-frontier', 'Pixel Frontier', 'platformer', 'crg-462143d832686e6429573d5f'],
].map(([id, title, template, cartridgeId]) => ({
  id, title, template, cartridgeId, version: '1.0.0',
  thumbnail: new URL(`./samples/${id}.webp`, import.meta.url).href,
  packageUrl: new URL(`./samples/${id}.cartridge.json`, import.meta.url).href,
}));

export const findSample = (id) => sampleCartridges.find((sample) => sample.id === id);
export const samplePlayLink = (id) => '/arcade/?sample=' + encodeURIComponent(id);

export async function fetchSample(id) {
  const sample = findSample(id);
  if (!sample) throw new Error('This sample cartridge is unavailable.');
  const response = await fetch(sample.packageUrl, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error('This sample cartridge could not be loaded.');
  const record = await response.json();
  if (record?.manifest?.cartridgeId !== sample.cartridgeId) throw new Error('The sample cartridge could not be verified.');
  return record;
}
