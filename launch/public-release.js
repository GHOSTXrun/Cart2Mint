import { openCartridge } from '../cartridges/library.js';
import { addressLink, detailLink, fetchPublished, playLink, transactionLink } from '../cartridges/releases.js';
import { createCartridgePreview } from './preview.js';

const find = (id) => document.getElementById(id);
const id = new URLSearchParams(location.search).get('release');

function link(label, href) {
  const element = document.createElement('a');
  element.href = href;
  element.textContent = label;
  element.target = '_blank';
  element.rel = 'noopener noreferrer';
  return element;
}

function facts(rows) {
  const list = Object.entries(rows).map(([label, value]) => {
    const row = document.createElement('div');
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    term.textContent = label;
    description.append(String(value) === 'undefined' ? '—' : value);
    row.append(term, description);
    return row;
  });
  find('release-facts').replaceChildren(...list);
}

try {
  const release = await fetchPublished(id);
  const packet = await openCartridge(release.package);
  const { record } = packet;
  if (release.contentHash !== record.manifest.contentHash || release.cartridgeId !== record.manifest.cartridgeId
    || release.chain?.network !== 'solana:mainnet' || release.chain?.status !== 'confirmed' || !release.token) {
    throw new Error('The release record could not be verified.');
  }
  find('release-title-main').textContent = 'YOUR CARTRIDGE';
  find('release-title-emphasis').textContent = 'IS LIVE.';
  document.title = 'YOUR CARTRIDGE IS LIVE. — CARTRIDGE';
  find('release-intro').textContent = release.gameName + (record.game.description ? ' · ' + record.game.description : '');
  const share = new URL('https://x.com/intent/tweet');
  share.searchParams.set('url', new URL(detailLink(id), location.origin).href);
  share.searchParams.set('text', `${release.gameName} is live on CARTRIDGE. Play the game · $${release.token.symbol}`);
  find('share-game').href = share;
  find('play-game').href = playLink(id);
  find('view-cartridge').href = detailLink(id);
  facts({
    Cartridge: release.cartridgeId,
    Game: release.gameName,
    Version: release.version,
    Token: release.token.name + ' / ' + release.token.symbol,
    ...(release.token.description && { 'Token description': release.token.description }),
    ...(release.token.imageUrl && { 'Token image': link('View image ↗', release.token.imageUrl) }),
    CA: link(release.mint, addressLink(release.mint)),
    Creator: link(release.creator, addressLink(release.creator)),
    Network: 'Solana Mainnet',
    Protocol: 'Pump',
    Transaction: link(release.signature, transactionLink(release.signature)),
    Status: 'Mint finalized · Cartridge published',
    Published: new Date(release.publishedAt).toLocaleString(),
    'SHA-256': release.contentHash,
    ...(release.token.website && { Website: link('Token website ↗', release.token.website) }),
    ...(release.token.twitter && { X: link('Token profile ↗', release.token.twitter) }),
  });
  find('copy-ca').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(release.mint);
      find('copy-status').textContent = 'CA copied.';
    } catch {
      find('copy-status').textContent = release.mint;
    }
  });
  find('released').hidden = false;
  find('publication-steps').hidden = false;
  find('publication-actions').hidden = false;
  createCartridgePreview(find('release-art'), { assemble: true }).show(packet);
} catch (error) {
  find('release-intro').textContent = error.message;
}
