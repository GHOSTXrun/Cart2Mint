import { officialPlayLink, officialPrograms } from '../cartridges/official.js';
import { templates } from '../cartridges/spec.js';

const screenshots = {
  genesis: 'The runner jumping through a GENESIS service tunnel.',
  frontier: 'Raised platforms and signal cells in PIXEL FRONTIER.',
  orbit: 'An interceptor firing into the incoming wave in ORBIT DEFENDER.',
  overdrive: 'An OVERDRIVE race with canyon traffic, speed, and a timer.',
  'below-zero': 'Lit corridors and the surrounding darkness in BELOW ZERO.',
  breakpoint: 'The signal ball and surviving blocks in a BREAKPOINT run.',
};

const games = document.getElementById('official-games');
const gameTemplate = document.getElementById('official-game');
for (const game of Object.values(officialPrograms)) {
  const card = gameTemplate.content.cloneNode(true);
  const image = card.querySelector('img');
  image.src = new URL(`./media/${game.id}.png`, import.meta.url).href;
  image.alt = screenshots[game.id];
  card.querySelector('.doc-label').textContent = game.serial + ' / ' + game.genre;
  card.querySelector('h3').textContent = game.title;
  card.querySelector('p').textContent = game.description;
  const { a, b } = game.config ? templates[game.template].controls : { a: 'Jump', b: 'Boost' };
  card.querySelector('.game-actions').textContent = 'A ' + a + ' · B ' + b;
  const action = card.querySelector('a');
  action.href = officialPlayLink(game.id);
  action.firstElementChild.textContent = 'Play ' + game.title;
  games.append(card);
}

const sampleURL = new URL('../cartridges/samples/relay-run.cartridge.json', import.meta.url);
const example = document.getElementById('package-example');
const copy = document.getElementById('copy-package');
const copyStatus = document.getElementById('copy-status');
const download = document.getElementById('download-sample');

function highlightJSON(json) {
  const tokenPattern = /("(?:\\.|[^"\\])*")(?=\s*:)|"(?:\\.|[^"\\])*"|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?/g;
  let offset = 0;
  const content = document.createDocumentFragment();
  for (const match of json.matchAll(tokenPattern)) {
    const token = document.createElement('span');
    token.className = match[1] ? 'json-key' : match[0].startsWith('"') ? 'json-string' : 'json-value';
    token.textContent = match[0];
    content.append(json.slice(offset, match.index), token);
    offset = match.index + match[0].length;
  }
  content.append(json.slice(offset));
  example.replaceChildren(content);
}

async function showPackageExample() {
  try {
    const response = await fetch(sampleURL);
    if (!response.ok) throw new Error('Sample unavailable');
    const file = await response.blob();
    const { format, formatVersion, manifest, game } = JSON.parse(await file.text());
    const { cartridgeId, gameName, gameVersion, runtimeId, contentHash, gameAssetUri, creatorWallet } = manifest;
    const { template, title, version, hero, backdrop, pace, shell } = game;
    const excerpt = {
      format, formatVersion,
      manifest: { cartridgeId, gameName, gameVersion, runtimeId, contentHash, gameAssetUri, creatorWallet },
      game: { template, title, version, hero, backdrop, pace, shell },
    };
    highlightJSON(JSON.stringify(excerpt, null, 2));
    copy.hidden = false;
    download.href = URL.createObjectURL(file);
    download.hidden = false;
  } catch {
    example.textContent = 'Sample JSON is temporarily unavailable.';
  }
}

let copiedTimeout;
copy.addEventListener('click', async () => {
  clearTimeout(copiedTimeout);
  try {
    await navigator.clipboard.writeText(example.textContent);
    copy.textContent = 'Copied';
    copyStatus.textContent = 'Cartridge example copied.';
    copiedTimeout = setTimeout(() => { copy.textContent = 'Copy example'; }, 1800);
  } catch {
    const selection = getSelection();
    const range = document.createRange();
    range.selectNodeContents(example);
    selection?.removeAllRanges();
    selection?.addRange(range);
    copyStatus.textContent = 'Example selected. Press Control+C or Command+C to copy.';
  }
});
showPackageExample();

const navList = document.querySelector('.docs-nav-list');
const chapters = document.querySelector('.docs-content');
const navigation = [...navList.querySelectorAll('a')].map((link) => ({
  link, section: document.getElementById(link.hash.slice(1)),
}));
const compact = matchMedia('(max-width: 800px)');
let current = navigation[0];
let frame = 0;

function updateChapter() {
  frame = 0;
  const anchorOffset = Number.parseFloat(getComputedStyle(chapters).getPropertyValue('--chapter-offset'));
  const threshold = compact.matches
    ? Math.max(anchorOffset + 8, navList.offsetHeight + 39)
    : Math.min(170, window.innerHeight * 0.24);
  let next = navigation[0];
  for (const entry of navigation) {
    if (entry.section.getBoundingClientRect().top > threshold) break;
    next = entry;
  }
  const root = document.documentElement;
  if (window.scrollY + window.innerHeight >= root.scrollHeight - 3) next = navigation.at(-1);
  if (next === current) return;
  current.link.removeAttribute('aria-current');
  next.link.setAttribute('aria-current', 'location');
  current = next;

  if (compact.matches) {
    const active = next.link.getBoundingClientRect();
    const rail = navList.getBoundingClientRect();
    if (active.right > rail.right) navList.scrollLeft += active.right - rail.right;
    else if (active.left < rail.left) navList.scrollLeft += active.left - rail.left;
  }
}

function trackChapter() {
  if (!frame) frame = requestAnimationFrame(updateChapter);
}

window.addEventListener('scroll', trackChapter, { passive: true });
window.addEventListener('resize', trackChapter);
window.addEventListener('hashchange', trackChapter);
window.addEventListener('pageshow', trackChapter);
new ResizeObserver(trackChapter).observe(chapters);
trackChapter();
