import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';

export const mainnet = 'solana:mainnet';
export const mainnetGenesis = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
export const defaultRpc = 'https://solana-rpc.publicnode.com';

function origin(value, secure = true) {
  if (!value) return null;
  const parsed = new URL(value);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
  if ((parsed.protocol !== 'https:' && (!loopback || secure || parsed.protocol !== 'http:'))
    || value.replace(/\/$/, '') !== parsed.origin) throw new Error('Use a trusted application or storage origin.');
  return parsed.origin;
}

export function getSettings(env = process.env, root = process.cwd()) {
  const appOrigin = origin(env.CARTRIDGE_APP_ORIGIN, false);
  const supabaseUrl = origin(env.CARTRIDGE_SUPABASE_URL);
  const supabaseKey = env.CARTRIDGE_SUPABASE_SECRET_KEY;
  if (Boolean(supabaseUrl) !== Boolean(supabaseKey)) throw new Error('Set both CARTRIDGE Supabase settings.');
  const online = !!supabaseUrl;
  const sessionSecret = env.CARTRIDGE_SESSION_SECRET || (!online ? randomBytes(32).toString('hex') : '');
  if (sessionSecret.length < 32) throw new Error('Set a CARTRIDGE session secret of at least 32 characters.');
  if (online && !appOrigin) throw new Error('Set CARTRIDGE_APP_ORIGIN for the online wallet session.');
  const enableMainnet = env.CARTRIDGE_ENABLE_MAINNET_LAUNCH?.trim() === '1';
  const rpcUrl = env.CARTRIDGE_SOLANA_RPC_URL || defaultRpc;
  if (new URL(rpcUrl).protocol !== 'https:') throw new Error('Mainnet RPC must use HTTPS.');
  return {
    appOrigin, supabaseUrl, supabaseKey, sessionSecret, rpcUrl,
    storage: online ? 'supabase' : 'local',
    launchEnabled: online && enableMainnet,
    databaseFile: resolve(root, env.CARTRIDGE_DATA_PATH || '.cartridge-data/releases.sqlite'),
  };
}
