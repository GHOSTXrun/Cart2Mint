import { getWallets } from '@wallet-standard/app';
import { Transaction } from '@solana/web3.js';

const chain = 'solana:mainnet';
const required = ['standard:connect', 'solana:signMessage', 'solana:signTransaction'];
const registry = getWallets();

export const base64 = (bytes) => btoa(String.fromCharCode(...bytes));
export const unbase64 = (value) => Uint8Array.from(atob(value), (byte) => byte.charCodeAt(0));

function supports(account) {
  return account?.chains.includes(chain) && required.slice(1).every((key) => account.features.includes(key));
}

function legacyWallet(provider, name) {
  const account = () => provider.publicKey ? {
    address: provider.publicKey.toBase58(), chains: [chain], features: required.slice(1),
  } : null;
  return {
    name, chains: [chain],
    get accounts() { return account() ? [account()] : []; },
    features: {
      'standard:connect': { async connect() { await provider.connect(); return { accounts: account() ? [account()] : [] }; } },
      'standard:disconnect': { disconnect: () => provider.disconnect() },
      'standard:events': { on(_, change) {
        const changed = () => { const next = account(); change({ accounts: next ? [next] : [] }); };
        const disconnected = () => change({ accounts: [] });
        provider.on?.('accountChanged', changed);
        provider.on?.('disconnect', disconnected);
        return () => { provider.removeListener?.('accountChanged', changed); provider.removeListener?.('disconnect', disconnected); };
      } },
      'solana:signMessage': { async signMessage({ message }) {
        const output = await provider.signMessage(message, 'utf8');
        return [{ signedMessage: message, signature: output.signature }];
      } },
      'solana:signTransaction': { async signTransaction({ transaction }) {
        const output = await provider.signTransaction(Transaction.from(transaction));
        return [{ signedTransaction: output.serialize() }];
      } },
    },
  };
}

export function createWalletState(onChange, onRegistry) {
  let selected;
  let account;
  let unsubscribe;
  let connection = 0;
  registry.on('register', onRegistry);
  registry.on('unregister', onRegistry);

  function list() {
    const standard = registry.get().filter((wallet) => wallet.chains.includes(chain)
      && required.every((key) => wallet.features[key]));
    const vendors = [
      [window.phantom?.solana || (window.solana?.isPhantom && window.solana), 'Phantom'],
      [window.solflare, 'Solflare'],
    ];
    for (const [provider, name] of vendors) {
      if (provider?.connect && provider.signMessage && provider.signTransaction
        && !standard.some((wallet) => wallet.name.toLowerCase() === name.toLowerCase())) standard.push(legacyWallet(provider, name));
    }
    return standard;
  }

  function update(accounts) {
    const next = accounts?.find(supports);
    if (next?.address === account?.address) return;
    account = next;
    onChange(account);
  }

  return {
    list,
    get account() { return account; },
    get name() { return selected?.name; },
    async connect(wallet) {
      const attempt = ++connection;
      const result = await wallet.features['standard:connect'].connect();
      if (attempt !== connection) return;
      const accounts = result?.accounts || wallet.accounts;
      if (!accounts.some(supports)) throw new Error('Select an account that signs Solana Mainnet messages and transactions.');
      unsubscribe?.();
      selected = wallet;
      unsubscribe = wallet.features['standard:events']?.on('change', ({ accounts }) => {
        if (accounts) update(accounts);
      });
      update(accounts);
    },
    async disconnect() {
      connection++;
      const wallet = selected;
      unsubscribe?.();
      unsubscribe = null;
      selected = null;
      update([]);
      await wallet?.features['standard:disconnect']?.disconnect();
    },
    async signMessage(text, expected) {
      if (account !== expected) throw new Error('The selected wallet changed.');
      const message = new TextEncoder().encode(text);
      const [result] = await selected.features['solana:signMessage'].signMessage({ account, message });
      if (account !== expected || result?.signature?.length !== 64 || base64(result.signedMessage) !== base64(message)) {
        throw new Error('The wallet signature does not match the publishing challenge.');
      }
      return base64(result.signature);
    },
    async signTransaction(bytes, expected) {
      if (account !== expected) throw new Error('The selected wallet changed.');
      const [result] = await selected.features['solana:signTransaction'].signTransaction({ account, chain, transaction: bytes });
      if (account !== expected || !result?.signedTransaction?.length) throw new Error('The wallet did not approve this transaction.');
      return base64(result.signedTransaction);
    },
  };
}
