import { detailSlug } from '../cartridges/catalog.js';
import { findOfficial, officialPlayLink } from '../cartridges/official.js';
import { openCartridge } from '../cartridges/library.js';
import { addressLink, detailLink, fetchPublished, playLink, transactionLink } from '../cartridges/releases.js';
import { fetchSample, findSample, sampleCreator, sampleLabel, samplePlayLink, sampleStatus } from '../cartridges/samples.js';
import { shells, templates } from '../cartridges/spec.js';
import { showCatalogModel } from '../catalog/preview.js';
import { project } from '../project.js';

const find = (id) => document.getElementById(id);
const stage = find('detail-model');
const play = find('play-inline');
const player = find('game-player');
const playerScreen = find('player-screen');
const id = detailSlug(location.pathname) ?? new URLSearchParams(location.search).get('release')?.toLowerCase();
const sample = findSample(id);
const official = findOfficial(id);
const dates = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });
document.querySelector('.skip-link').href = location.pathname + location.search + '#page-content';

function external(label, href) {
  let url;
  try { url = new URL(href); } catch { return label; }
  if (url.protocol !== 'https:' || url.username || url.password) return label;
  const link = document.createElement('a');
  link.href = url.href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = label;
  return link;
}

function facts(target, values) {
  for (const [label, value] of Object.entries(values)) {
    const row = document.createElement('div');
    const key = document.createElement('dt');
    const data = document.createElement('dd');
    key.textContent = label;
    data.append(value);
    row.append(key, data);
    find(target).append(row);
  }
}

function addVersion(version, publishedAt, edition = 'Original Arcade edition') {
  const row = document.createElement('li');
  const label = document.createElement('strong');
  const date = document.createElement(publishedAt ? 'time' : 'small');
  label.textContent = 'v' + version;
  date.textContent = publishedAt ? 'Published ' + dates.format(new Date(publishedAt)) : edition;
  if (publishedAt) date.dateTime = publishedAt;
  row.append(label, date);
  find('version-history').append(row);
}

function actions(title, href, mint) {
  find('play-arcade').href = href;
  play.addEventListener('click', () => {
    if (!playerScreen.firstChild) {
      const frame = document.createElement('iframe');
      const src = new URL(href, location.origin);
      src.searchParams.set('view', 'player');
      frame.src = src;
      frame.title = 'Play ' + title;
      playerScreen.append(frame);
    }
    player.hidden = false;
    play.setAttribute('aria-expanded', 'true');
    player.focus();
  });
  find('close-player').addEventListener('click', () => {
    playerScreen.replaceChildren();
    player.hidden = true;
    play.setAttribute('aria-expanded', 'false');
    play.focus();
  });
  const share = new URL('https://x.com/intent/tweet');
  share.searchParams.set('url', new URL(detailLink(id), location.origin).href);
  share.searchParams.set('text', 'Play ' + title + ' on Cart2Mint.');
  find('share-game').href = share;

  const copy = find('copy-ca');
  copy.hidden = !mint;
  if (!mint) return;
  copy.addEventListener('click', async () => {
    const status = find('copy-status');
    try {
      await navigator.clipboard.writeText(mint);
      status.textContent = 'CA copied.';
    } catch {
      status.textContent = mint;
    }
    status.hidden = false;
  });
}

function heading({ title, description, label }) {
  find('detail-title').textContent = title;
  find('detail-intro').textContent = description;
  find('detail-label').textContent = label;
  find('detail-label').hidden = false;
  document.title = title + ' — Cart2Mint';
}

function renderOfficial() {
  const { title, description, serial, template, creator, version, finish } = official;
  const mint = id === 'genesis' ? project.mint : '';
  if (id !== 'genesis') find('token-heading').textContent = 'Release status';
  heading({ title, description, label: 'Official cartridge' });
  facts('cartridge-facts', {
    Cartridge: serial, 'Game type': templates[template].name, Creator: creator, Version: version, Finish: shells[finish].name,
  });
  facts('token-facts', {
    ...(id === 'genesis' && { Token: project.ticker }),
    ...(mint ? { 'Project mint': external(mint, addressLink(mint)) } : { Status: 'Unreleased' }),
  });
  find('association-note').textContent = mint
    ? 'This address is configured for the CARTRIDGE project. GENESIS runs as a built-in Arcade game.'
    : 'An official Cart2Mint game available to play in the Arcade.';
  addVersion(version);
  actions(title, officialPlayLink(id), mint);
  find('detail-content').hidden = false;
  showCatalogModel(stage, null, official);
}

async function renderSample() {
  const packet = await openCartridge(await fetchSample(id));
  const { manifest, game } = packet.record;
  heading({ title: manifest.gameName, description: game.description, label: sampleLabel });
  facts('cartridge-facts', {
    Cartridge: manifest.cartridgeId,
    'Game type': templates[game.template].name,
    Creator: sampleCreator,
    Version: manifest.gameVersion,
    Finish: shells[game.shell].name,
  });
  find('token-heading').textContent = 'Release status';
  facts('token-facts', { Status: sampleStatus });
  find('association-note').textContent = 'A CARTRIDGE LAB example made with the Studio game templates.';
  addVersion(manifest.gameVersion, null, 'Studio sample');
  actions(manifest.gameName, samplePlayLink(id));
  find('detail-content').hidden = false;
  showCatalogModel(stage, packet);
}

async function renderRelease() {
  const release = await fetchPublished(id);
  const packet = await openCartridge(release.package);
  const { record } = packet;
  const { manifest, game } = record;
  if (release.contentHash !== manifest.contentHash || release.cartridgeId !== manifest.cartridgeId || !release.token) {
    throw new Error('The release record could not be verified.');
  }
  heading({ title: manifest.gameName, description: game.description, label: 'Published cartridge' });
  facts('cartridge-facts', {
    Cartridge: manifest.cartridgeId,
    'Game type': templates[game.template].name,
    Creator: external(release.creator, addressLink(release.creator)),
    Version: manifest.gameVersion,
    Finish: shells[game.shell].name,
    Published: dates.format(new Date(release.publishedAt)),
    'SHA-256': manifest.contentHash,
  });
  const { token } = release;
  facts('token-facts', {
    Token: token.name + ' / ' + token.symbol,
    ...(token.description && { 'Token description': token.description }),
    ...(token.imageUrl && { 'Token image': external('View token image ↗', token.imageUrl) }),
    'Mint address': external(release.mint, addressLink(release.mint)),
    Transaction: external(release.signature, transactionLink(release.signature)),
    Network: 'Solana Mainnet',
    Protocol: 'Pump',
    Status: 'Mint finalized · Cartridge published',
    ...(token.website && { Website: external('Token website ↗', token.website) }),
    ...(token.twitter && { X: external('Token profile ↗', token.twitter) }),
  });
  find('association-note').textContent = 'The Solana transaction identifies the mint and creator. CARTRIDGE records the association of that mint with this game package and its SHA-256.';
  addVersion(manifest.gameVersion, release.publishedAt);
  actions(manifest.gameName, playLink(id), release.mint);
  find('detail-content').hidden = false;
  showCatalogModel(stage, packet);
}

try {
  if (official) renderOfficial();
  else if (sample) await renderSample();
  else await renderRelease();
} catch (error) {
  find('detail-title').textContent = 'Cartridge unavailable';
  find('detail-intro').textContent = error.message;
}
