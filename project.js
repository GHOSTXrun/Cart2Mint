export const project = {
  ticker: import.meta.env?.VITE_CART2MINT_TICKER?.trim() || 'Cart2Mint',
  mint: import.meta.env?.VITE_CART2MINT_MINT?.trim() || '',
  xUrl: import.meta.env?.VITE_CART2MINT_X_URL?.trim() || '',
};

export const editions = {
  genesis: {
    title: 'Genesis Runner',
    serial: '0000',
    genre: 'Endless runner',
    description: 'Run through the service tunnels of a dormant machine and jump across broken circuits.',
  },
  frontier: {
    title: 'Pixel Frontier',
    serial: '0001',
    genre: 'Platformer',
    description: 'Climb a sun-baked relay outpost, moving between towers to recover its missing signal cores.',
    shell: 0x9c5237,
    rear: 0x3e3932,
    accent: 0xe6a368,
    cover: { lines: ['PIXEL', 'FRONTIER'], ground: '#29251f', ink: '#f0deba', accent: '#dea277', pattern: 'ridge' },
  },
  orbit: {
    title: 'Orbit Defender',
    serial: '0002',
    genre: 'Space shooter',
    description: 'Pilot an interceptor around a remote station and hold the line as each wave closes in.',
    shell: 0x476374,
    rear: 0x313e48,
    accent: 0x9bd0cf,
    cover: { lines: ['ORBIT', 'DEFENDER'], ground: '#17282e', ink: '#dde9e1', accent: '#a2ceca', pattern: 'orbit' },
  },
};
