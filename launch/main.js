import { Keypair, Transaction } from '@solana/web3.js';
import { getCartridge, openCartridge } from '../cartridges/library.js';
import { readImageFile } from '../cartridges/images.js';
import { packageId } from '../cartridges/package.js';
import { detailLink, releaseApi, releaseIdPattern, successLink, transactionLink } from '../cartridges/releases.js';
import { createCartridgePreview } from './preview.js';
import { createWalletState, unbase64 } from './wallet.js';

const find = (id) => document.getElementById(id);
const form = find('token-form');
const dialog = find('wallet-dialog');
const walletEntry = document.querySelector('[data-site-wallet]');
const preview = createCartridgePreview(find('launch-art'));
const query = new URLSearchParams(location.search);
const requestedCartridge = query.get('cartridge');
const requestedRelease = query.get('release');
const statusNames = {
  staged: 'File saved', prepared: 'Ready for approval', signed: 'Signature saved',
  submitted: 'Awaiting Mainnet finality', confirmed: 'Mint finalized',
  published: 'Published', failed: 'Transaction failed', expired: 'Quote expired',
};
const pending = new Set(['prepared', 'signed', 'submitted']);
const editable = new Set(['staged', 'expired', 'failed']);
const encoder = new TextEncoder();

let record;
let localRecord;
let ownRelease;
let config;
let mintKey;
let unsigned;
let pickedImage;
let busy = false;
let pollTimer;
let polls = 0;
let walletChanged = 0;
const wallet = createWalletState(onWalletChange, renderPicker);

function message(text, error = false) {
  const output = find('release-message');
  output.textContent = text;
  output.dataset.error = String(error);
}

function control(id, visible, enabled = true) {
  const node = find(id);
  node.hidden = !visible;
  if (node instanceof HTMLButtonElement) node.disabled = busy || !enabled;
}

function sol(value) {
  if (value == null) return 'Awaiting quote';
  const amount = BigInt(value);
  const fractions = String(amount % 1_000_000_000n).padStart(9, '0').replace(/0+$/, '');
  return `${amount / 1_000_000_000n}${fractions ? '.' + fractions : ''} SOL`;
}

function buyFromForm() {
  const value = form.elements.initialBuy.value.trim() || '0';
  return /^(?:0|[1-9]\d{0,6})(?:\.\d{1,9})?$/.test(value) ? value + ' SOL' : 'Enter a SOL amount';
}

function cacheKey(release) { return 'cartridge-approved:' + release.id; }

function savedApproval() {
  if (ownRelease?.status !== 'prepared' || !wallet.account) return null;
  try {
    const saved = JSON.parse(localStorage.getItem(cacheKey(ownRelease)));
    return saved?.address === wallet.account.address && saved?.mint === ownRelease.mint ? saved.transaction : null;
  } catch { return null; }
}

function updateControls() {
  const account = wallet.account;
  const status = ownRelease?.status;
  const quote = editable.has(status) ? null : ownRelease?.quote;
  const canEdit = !status || editable.has(status);
  const cached = savedApproval();
  const inProgress = pending.has(status);
  const walletLabel = account ? 'Disconnect ' + wallet.name : 'Connect wallet';
  walletEntry.setAttribute('aria-label', walletLabel);
  walletEntry.title = walletLabel;
  walletEntry.setAttribute('aria-disabled', String(busy));
  control('wallet-button', !account && status !== 'published');
  find('wallet-status').textContent = account ? account.address : 'Disconnected';
  find('release-state').textContent = statusNames[status] ?? (record ? 'Pressed and verified' : 'No release selected');
  find('token-fields').disabled = busy || !canEdit;
  form.hidden = !record;
  find('empty-art').hidden = !!record;
  find('packet-message').hidden = !!record;
  find('file-status').textContent = ownRelease ? (config?.storage === 'supabase' ? 'Saved online' : 'Saved on this server')
    : record ? 'SHA-256 verified' : 'No cartridge loaded';
  find('network-status').textContent = config ? (config.rpcVerified ? 'Solana Mainnet · verified' : 'Solana Mainnet · unavailable') : 'Checking Solana Mainnet…';
  find('storage-status').textContent = !config ? 'Checking storage…' : config.storageReady ? 'Supabase online'
    : config.storage === 'supabase' ? 'Supabase setup incomplete' : 'Local server';
  find('platform-fee').textContent = sol(quote?.platformLamports);
  find('network-fee').textContent = sol(quote?.networkLamports);
  find('deposit-fee').textContent = sol(quote?.accountLamports);
  find('buy-fee').textContent = quote ? sol(quote.buyLamports) : record ? buyFromForm() : '0 SOL';
  find('total-fee').textContent = sol(quote?.expectedDebitLamports);
  find('quote-note').textContent = quote ? ('Mainnet quote at ' + new Date(quote.quotedAt).toLocaleTimeString() + '. Any trade fees are included in the buy budget.')
    : 'Connect a wallet and review the transaction for a quote.';
  control('save-online', Boolean(record && account && !status), Boolean(config));
  control('prepare-token', Boolean(record && account && canEdit), Boolean(config?.launchEnabled));
  control('sign-token', status === 'prepared' && (!!unsigned || !!cached), Boolean(account && config?.launchEnabled));
  find('sign-token').querySelector('span').textContent = cached ? 'Submit saved approval' : 'Confirm & launch';
  control('discard-quote', status === 'prepared' && !cached, !!account);
  control('check-chain', inProgress, !!account);
  control('resend-token', status === 'signed' || status === 'submitted', Boolean(account && config?.launchEnabled));
  control('publish-token', status === 'confirmed', !!account);
  control('view-success', status === 'published');
  find('find-releases').disabled = busy;
  find('issue-confirm').hidden = !(status === 'prepared' && quote);
  if (status === 'prepared' && quote) {
    const buy = BigInt(quote.buyLamports) ? (' with an initial buy budget of ' + sol(quote.buyLamports)) : '';
    find('confirm-text').textContent = `Confirm creation of ${ownRelease.token.name} (${ownRelease.token.symbol}) on Solana Mainnet${buy}. Estimated wallet debit ${sol(quote.expectedDebitLamports)}.`;
  }
  const transaction = find('transaction-link');
  transaction.hidden = !ownRelease?.signature;
  if (ownRelease?.signature) transaction.href = transactionLink(ownRelease.signature);
  if (status === 'published') find('view-success').href = detailLink(ownRelease.id);
  const publishStep = status === 'confirmed' || status === 'published';
  for (const step of document.querySelectorAll('.workflow li:nth-child(-n+3)')) step.dataset.ready = String(!!record);
  find('launch-step').dataset.ready = String(publishStep);
  find('launch-step').toggleAttribute('aria-current', !publishStep);
  if (!publishStep) find('launch-step').setAttribute('aria-current', 'step');
  if (publishStep) find('publish-step').setAttribute('aria-current', 'step');
  else find('publish-step').removeAttribute('aria-current');
}

function renderPicker() {
  if (!dialog.open) return;
  const list = find('wallet-list');
  const wallets = wallet.list();
  if (!wallets.length) {
    const hint = document.createElement('p');
    hint.className = 'plain-note';
    hint.textContent = 'Open CARTRIDGE in a wallet browser or enable a compatible wallet extension.';
    list.replaceChildren(hint);
    return;
  }
  list.replaceChildren(...wallets.map((provider) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'replay';
    button.textContent = provider.name;
    button.addEventListener('click', async () => {
      for (const item of list.querySelectorAll('button')) item.disabled = true;
      try {
        await wallet.connect(provider);
        dialog.close();
        message('Wallet connected. Verify ownership when you save or resume a release.');
      } catch {
        find('wallet-message').textContent = 'The wallet connection was cancelled or did not provide a Mainnet account.';
      } finally {
        for (const item of list.querySelectorAll('button')) item.disabled = false;
      }
    });
    return button;
  }));
}

function openPicker() {
  find('wallet-message').textContent = '';
  if (!dialog.open) dialog.showModal();
  renderPicker();
}

function onWalletChange() {
  walletChanged++;
  clearTimeout(pollTimer);
  ownRelease = null;
  unsigned = mintKey = null;
  if (record && record !== localRecord?.record) {
    record = localRecord?.record;
    if (record) reveal(localRecord, null, true).catch((error) => message(error.message, true));
    else preview.hide();
  }
  find('saved-releases').replaceChildren();
  updateControls();
}

function newName(name) {
  let shortened = name;
  while (encoder.encode(shortened).length > 32) shortened = [...shortened].slice(0, -1).join('');
  return shortened;
}

async function reveal(input, token, verified = false) {
  const packet = verified ? input : await openCartridge(input);
  record = packet.record;
  const { manifest, game } = record;
  const fields = form.elements;
  fields.name.value = token?.name ?? newName(manifest.gameName);
  fields.symbol.value = token?.symbol ?? (manifest.gameName.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'CART');
  fields.description.value = token?.description ?? game.description;
  fields.website.value = token?.website ?? '';
  fields.twitter.value = token?.twitter ?? '';
  fields.initialBuy.value = token ? sol(token.buyLamports).replace(' SOL', '') : '0';
  pickedImage = token?.image ?? null;
  updateImage();
  preview.show(packet);
  updateControls();
}

async function adopt(release, hydrate = false) {
  if (!release) return;
  if (hydrate && release.package) await reveal(release.package, release.tokenFields);
  ownRelease = release;
  if (release.status !== 'prepared') {
    mintKey = unsigned = null;
    try { localStorage.removeItem(cacheKey(release)); } catch {}
  }
  updateControls();
}

async function authenticate(account) {
  const address = account.address;
  const previous = await releaseApi('session', { wallet: address });
  if (previous.address === address) return;
  const proof = await releaseApi('session/challenge', { data: { address } });
  const signature = await wallet.signMessage(proof.message, account);
  if (wallet.account !== account) throw new Error('The selected wallet changed.');
  await releaseApi('session/verify', { data: { address, id: proof.id, signature } });
}

async function action(run) {
  if (busy) return;
  if (!wallet.account) { openPicker(); return; }
  const account = wallet.account;
  const revision = walletChanged;
  clearTimeout(pollTimer);
  busy = true;
  message('Working…');
  updateControls();
  try {
    await authenticate(account);
    const request = async (path, data) => {
      if (revision !== walletChanged) throw new Error('The selected wallet changed. Reopen your saved release.');
      const result = await releaseApi(path, { wallet: account.address, data });
      if (revision !== walletChanged) throw new Error('The selected wallet changed. Reopen your saved release.');
      return result;
    };
    await run(request, account);
  } catch (error) {
    message(error?.message || 'The wallet or release service did not complete the request.', true);
  } finally {
    busy = false;
    updateControls();
  }
}

async function saveFile(request) {
  if (ownRelease) return ownRelease;
  const saved = await request('releases', { package: record });
  await adopt(saved, saved.status !== 'staged');
  return saved;
}

function pathFor(command) {
  return 'releases/' + ownRelease.id + '/' + command;
}

function updateImage() {
  find('token-image').src = pickedImage || record.manifest.coverImage;
  find('reset-image').hidden = !pickedImage || pickedImage === record.manifest.coverImage;
}

async function openOwnerRelease(request, id) {
  unsigned = mintKey = null;
  await adopt(await request('releases/' + id), true);
  history.replaceState(null, '', '/launch/?release=' + ownRelease.id);
  message('Saved release loaded.');
  if (ownRelease.status === 'signed' || ownRelease.status === 'submitted') startTracking();
}

function showSaved(releases) {
  const list = find('saved-releases');
  if (!releases.length) {
    const label = document.createElement('p');
    label.className = 'plain-note';
    label.textContent = 'This wallet has no saved releases.';
    list.replaceChildren(label);
    return;
  }
  list.replaceChildren(...releases.map((release) => {
    const row = document.createElement('div');
    row.className = 'recovery-item';
    const heading = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = release.gameName;
    const state = document.createElement('small');
    state.textContent = statusNames[release.status];
    heading.append(name, state);
    const open = document.createElement('button');
    open.className = 'replay';
    open.type = 'button';
    open.textContent = 'Open release';
    open.addEventListener('click', () => action((request) => openOwnerRelease(request, release.id)));
    row.append(heading, open);
    return row;
  }));
}

function startTracking() {
  polls = 0;
  clearTimeout(pollTimer);
  const address = wallet.account?.address;
  const id = ownRelease.id;
  pollTimer = setTimeout(async function track() {
    if (document.hidden || wallet.account?.address !== address || ownRelease?.id !== id || busy) return;
    try {
      const next = await releaseApi('releases/' + id + '/check', { wallet: address, data: {} });
      if (wallet.account?.address !== address || ownRelease?.id !== id) return;
      if (next.status !== ownRelease.status) {
        await adopt(next);
        message(statusNames[next.status] + '.');
      }
      if ((next.status === 'signed' || next.status === 'submitted') && ++polls < 24) pollTimer = setTimeout(track, 4000);
    } catch (error) { message(error.message, true); }
  }, 2500);
}

async function toggleWallet() {
  if (busy) return;
  if (!wallet.account) { openPicker(); return; }
  try {
    await wallet.disconnect().finally(() => releaseApi('session/logout', { data: {} }));
    message('Wallet disconnected.');
  } catch (error) { message(error.message, true); }
}
find('wallet-button').addEventListener('click', toggleWallet);
walletEntry.addEventListener('click', (event) => {
  event.preventDefault();
  toggleWallet();
});

find('save-online').addEventListener('click', () => action(async (request) => {
  await saveFile(request);
  message(config.storage === 'supabase' ? 'Verified cartridge saved online.' : 'Verified cartridge saved on this preview server.');
}));

find('prepare-token').addEventListener('click', () => {
  if (!form.reportValidity()) return;
  const token = { ...Object.fromEntries(new FormData(form)), image: pickedImage };
  action(async (request, account) => {
    await saveFile(request);
    if (!editable.has(ownRelease.status)) {
      message('This cartridge already has a release. Resume the recorded attempt.');
      return;
    }
    const candidate = Keypair.generate();
    const prepared = await request(pathFor('prepare'), { token, mint: candidate.publicKey.toBase58() });
    if (wallet.account !== account) return;
    mintKey = candidate;
    unsigned = prepared.unsigned;
    await adopt(prepared.release, true);
    message('Review the quoted costs, then approve the transaction in your wallet.');
  });
});

find('sign-token').addEventListener('click', () => action(async (request, account) => {
  let approval = savedApproval();
  if (!approval) {
    if (!unsigned || !mintKey) throw new Error('Reset this unsigned quote and prepare again.');
    const tx = Transaction.from(unbase64(unsigned));
    if (tx.feePayer?.toBase58() !== account.address || mintKey.publicKey.toBase58() !== ownRelease.mint) throw new Error('The wallet and mint do not match this quote.');
    tx.partialSign(mintKey);
    const bytes = tx.serialize({ requireAllSignatures: false, verifySignatures: false });
    approval = await wallet.signTransaction(bytes, account);
    try { localStorage.setItem(cacheKey(ownRelease), JSON.stringify({ transaction: approval, address: account.address, mint: ownRelease.mint })); } catch {}
  }
  const result = await request(pathFor('sign'), { transaction: approval });
  await adopt(result.release);
  message(result.warning ?? statusNames[result.release.status] + '.');
  if (result.release.status === 'signed' || result.release.status === 'submitted') startTracking();
}));

find('discard-quote').addEventListener('click', () => action(async (request) => {
  await adopt(await request(pathFor('discard'), {}));
  message('Ready to review an updated transaction.');
}));

find('check-chain').addEventListener('click', () => action(async (request) => {
  const current = await request(pathFor('check'), {});
  await adopt(current);
  message(statusNames[current.status] + '.');
  if (current.status === 'signed' || current.status === 'submitted') startTracking();
}));

find('resend-token').addEventListener('click', () => action(async (request) => {
  const result = await request(pathFor('broadcast'), {});
  await adopt(result.release);
  message(result.warning ?? statusNames[result.release.status] + '.');
  if (result.release.status === 'signed' || result.release.status === 'submitted') startTracking();
}));

find('publish-token').addEventListener('click', () => action(async (request) => {
  const release = await request(pathFor('publish'), {});
  if (release.status === 'published') location.assign(successLink(release.id));
}));

find('find-releases').addEventListener('click', () => action(async (request) => {
  if (!ownRelease && requestedRelease && releaseIdPattern.test(requestedRelease)) await openOwnerRelease(request, requestedRelease);
  else if (record && !ownRelease) {
    const match = await request('releases?cartridge=' + encodeURIComponent(record.manifest.cartridgeId));
    if (match.release) await adopt(match.release, true);
  }
  showSaved((await request('releases')).releases);
  message('Wallet ownership verified.');
}));

find('choose-image').addEventListener('click', () => find('image-file').click());
find('reset-image').addEventListener('click', () => { pickedImage = null; updateImage(); });
find('image-file').addEventListener('change', async ({ target }) => {
  const file = target.files[0];
  target.value = '';
  if (!file) return;
  try { pickedImage = await readImageFile(file, 'cover'); updateImage(); }
  catch (error) { message(error.message, true); }
});
form.addEventListener('input', updateControls);
form.addEventListener('submit', (event) => event.preventDefault());
window.addEventListener('pagehide', () => clearTimeout(pollTimer));

updateControls();
const loadConfig = releaseApi('config').then((value) => {
  config = value;
  if (!value.launchEnabled) message('Mainnet signing unlocks when online storage and the launch environment are ready.');
}).catch((error) => message(error.message, true)).finally(updateControls);
if (requestedCartridge && packageId.test(requestedCartridge)) {
  try {
    const local = await getCartridge(requestedCartridge);
    if (local) {
      localRecord = await openCartridge(local);
      await reveal(localRecord, null, true);
    }
    else find('packet-message').querySelector('p').textContent = 'This file is not in the local library. Connect a wallet to reopen a saved release.';
  } catch (error) { message(error.message, true); }
}
await loadConfig;
