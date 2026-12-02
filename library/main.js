import { addressLink, coverLink, detailLink, playLink, releaseApi } from '../cartridges/releases.js';
import { officialPlayLink, officialPrograms } from '../cartridges/official.js';
import { sampleCartridges, sampleCreator, sampleLabel, samplePlayLink, sampleStatus } from '../cartridges/samples.js';
import { shells, templates } from '../cartridges/spec.js';
import { showCatalogModel } from '../catalog/preview.js';
import { project } from '../project.js';

const find = (id) => document.getElementById(id);
const search = find('catalog-search');
const type = find('catalog-type');
const days = find('catalog-days');
const sort = find('catalog-sort');
const sampleResults = find('sample-results');
const results = find('catalog-results');
const status = find('catalog-status');
const template = find('cartridge-item');
const pagination = find('catalog-pagination');
const previous = find('prev-page');
const next = find('next-page');
const retry = find('catalog-retry');
const empty = find('catalog-empty');
const dates = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });
const params = new URLSearchParams(location.search);
search.value = (params.get('q') ?? '').slice(0, 80);
type.value = Object.hasOwn(templates, params.get('type')) ? params.get('type') : '';
sort.value = params.get('sort') === 'oldest' ? 'oldest' : 'newest';
days.value = ['7', '30', '90'].includes(params.get('days')) ? params.get('days') : '';

let page = /^[1-9]\d{0,4}$/.test(params.get('page')) ? Number(params.get('page')) : 1;
let pending;
let debounce;
let thumbnails;

const officialThumbnail = (id) => new URL(`../cartridges/official/${id}.webp`, import.meta.url).href;

function renderOfficial() {
  showCatalogModel(find('genesis-model'));
  const editions = Object.values(officialPrograms).filter((item) => item.id !== 'genesis');
  find('official-lineup').replaceChildren(...editions.map((item) => buildCard(item, 'official')));
  if (project.mint) {
    const link = document.createElement('a');
    link.href = addressLink(project.mint);
    link.textContent = project.mint;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    find('genesis-token').replaceChildren(link);
  }
}

function loadCover(image, item) {
  image.alt = item.title + ' cartridge cover';
  if (Object.hasOwn(shells, item.shell)) image.addEventListener('load', async () => {
    if (!image.isConnected) return;
    thumbnails ??= import('../catalog/thumbnails.js')
      .then(({ createThumbnailRenderer }) => createThumbnailRenderer()).catch(() => null);
    try {
      const renderer = await thumbnails;
      if (!renderer || !image.isConnected) return;
      const thumbnail = renderer.capture(item, image);
      if (!thumbnail) return;
      image.src = thumbnail;
      image.alt = item.title + ' 3D cartridge preview';
      image.dataset.modelPreview = 'true';
    } catch {
      // Keep the published cover if the device cannot render its model.
    }
  }, { once: true });
  image.src = coverLink(item.id);
}

function setAddress(link, address) {
  link.href = addressLink(address);
  link.textContent = address.slice(0, 4) + '…' + address.slice(-4);
  link.title = address;
  link.setAttribute('aria-label', address);
}

function buildCard(item, collection = 'published') {
  const card = template.content.cloneNode(true);
  const get = (field) => card.querySelector('[data-item="' + field + '"]');
  const detail = detailLink(item.id);
  const date = get('date');
  const creator = get('creator');
  const mint = get('mint');
  const cover = get('coverLink');
  const image = cover.querySelector('img');
  get('title').textContent = item.title;
  get('serial').textContent = item.serial ?? item.cartridgeId;
  get('type').textContent = templates[item.template]?.name ?? 'Arcade game';
  get('version').textContent = item.version;
  cover.href = detail;
  cover.setAttribute('aria-label', 'View ' + item.title + ' cartridge');
  get('view').href = detail;
  if (collection !== 'published') {
    const official = collection === 'official';
    get('label').textContent = official ? 'Official Cartridge' : sampleLabel;
    get('release-label').textContent = 'Release Status';
    date.hidden = true;
    creator.replaceWith(official ? item.creator : sampleCreator);
    mint.replaceWith(sampleStatus);
    image.alt = item.title + ' 3D cartridge preview';
    image.src = official ? officialThumbnail(item.id) : item.thumbnail;
    image.dataset.modelPreview = 'true';
    get('play').href = official ? officialPlayLink(item.id) : samplePlayLink(item.id);
  } else {
    date.dateTime = item.publishedAt;
    date.textContent = dates.format(new Date(item.publishedAt));
    setAddress(creator, item.creator);
    setAddress(mint, item.mint);
    if (item.symbol) mint.before(document.createTextNode(item.symbol + ' · '));
    loadCover(image, item);
    get('play').href = playLink(item.id);
  }
  return card;
}

function filterSamples(query, filters) {
  if (page > 1 || filters.has('days')) return [];
  const term = query.toLowerCase();
  const gameType = filters.get('type');
  return sampleCartridges.filter((item) =>
    (!gameType || item.template === gameType) &&
    [item.title, sampleCreator, item.cartridgeId].some((value) => value.toLowerCase().includes(term)));
}

async function load(pageNumber = page) {
  clearTimeout(debounce);
  pending?.abort();
  const fetcher = new AbortController();
  pending = fetcher;
  page = Math.max(1, pageNumber);
  const query = search.value.trim();
  const filters = new URLSearchParams();
  if (query) filters.set('q', query);
  if (type.value) filters.set('type', type.value);
  if (days.value) filters.set('days', days.value);
  if (sort.value !== 'newest') filters.set('sort', sort.value);
  if (page > 1) filters.set('page', String(page));
  const path = filters.size ? '?' + filters : '';
  history.replaceState(null, '', location.pathname + path);
  const samples = filterSamples(query, filters);
  sampleResults.replaceChildren(...samples.map((item) => buildCard(item, 'sample')));
  results.setAttribute('aria-busy', 'true');
  results.replaceChildren();
  retry.hidden = empty.hidden = pagination.hidden = true;
  status.textContent = 'Loading published cartridges…';
  try {
    const { cartridges, hasMore } = await releaseApi('library' + path, { signal: fetcher.signal });
    if (fetcher.signal.aborted) return;
    results.replaceChildren(...cartridges.map(buildCard));
    const filtered = Boolean(query || type.value || days.value);
    status.textContent = cartridges.length || samples.length ? '' : filtered ? 'No cartridges match these filters.'
      : page === 1 ? '' : 'No cartridges on this page.';
    pagination.hidden = page === 1 && !hasMore;
    previous.disabled = page === 1;
    next.disabled = !hasMore;
    find('page-label').textContent = 'Page ' + page;
    empty.hidden = cartridges.length > 0 || filtered || page > 1;
  } catch (error) {
    if (fetcher.signal.aborted) return;
    status.textContent = error.status === 400 ? error.message : 'Could not load published cartridges.';
    retry.hidden = false;
  } finally {
    if (pending === fetcher) results.setAttribute('aria-busy', 'false');
  }
}

find('catalog-filters').addEventListener('submit', (event) => {
  event.preventDefault();
  load(1);
});
search.addEventListener('input', () => {
  clearTimeout(debounce);
  debounce = setTimeout(() => load(1), 240);
});
type.addEventListener('change', () => load(1));
days.addEventListener('change', () => load(1));
sort.addEventListener('change', () => load(1));
retry.addEventListener('click', () => load());
previous.addEventListener('click', () => load(page - 1));
next.addEventListener('click', () => load(page + 1));
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) thumbnails?.then(renderer => renderer?.dispose());
});
renderOfficial();
load();
