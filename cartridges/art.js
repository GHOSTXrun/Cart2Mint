export const width = 320;
export const height = 180;
export const ink = '#f3ddaa';
const dark = '#181d1b';

const scout = [
  '....xxxx....', '...xccccx...', '...xccvvx...', '...xccvvx...', '....cccc....',
  '...xccccx...', '..xccclccx..', '..xccllccx..', '..xccccccx..', '...x..x.x...',
  '...x..x.x...', '..xx...xx...',
];
const courier = [
  '....xxxx....', '...xxcccx...', '...xccvvxx..', '...xccvvx...', '....ccc.....',
  '..xxllllcx..', '.xxccllccx..', '.xxcccccxx..', '...ccxccc...', '....x.x.....',
  '...xx..x....', '..xx...xx...',
];
const warden = [
  '...xxxxxx...', '...xccccx...', '...xcvvxx...', '...xcccxx...', '..xxxxxxx...',
  '.xccccccccx.', '.xcccllcccx.', '.xxcccccxxx.', '..xcccccx...', '...xx.xx....',
  '...xx.xx....', '..xxx.xxx...',
];
const ships = {
  scout: ['......c......', '.....ccc.....', '....xcccx....', '....xcvcx....', '..xxxcccxxx..', '.xccxcccxcxx.', 'xcccxcccxcccx', 'xxxxxclxxxxxx', '.....l.l.....'],
  courier: ['......c......', '.....ccc.....', '....ccvcc....', '...xccvccx...', '..xxccccxxx..', '.xcxccccxcxx.', 'ccxccccccxccc', 'xxxccclcccxxx', '...l.....l...'],
  warden: ['.....ccc.....', '....xcccx....', '....xcvcx....', '..xxxcccxxx..', '.xccxcccxccx.', 'xxccxcccxcxxx', 'xcccxcccxcccx', 'xxxxxclxxxxxx', '..l...l...l..'],
};
const suits = { scout, courier, warden };

export function mix(color, toward, amount) {
  const first = Number.parseInt(color.slice(1), 16);
  const second = Number.parseInt(toward.slice(1), 16);
  const channels = [16, 8, 0].map((shift) => {
    const source = (first >> shift) & 255;
    return Math.round(source + (((second >> shift) & 255) - source) * amount);
  });
  return 'rgb(' + channels.join(',') + ')';
}

export function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function rect(ctx, color, x, y, w, h) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.floor(x), Math.floor(y), w, h);
}

export function text(ctx, value, x, y, size = 8, color = ink, align = 'left') {
  ctx.font = `bold ${size}px Consolas, monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

export function hero(ctx, variant, color, x, y, { scale = 1, ship = false, face = 1, tick = 0, duck = false } = {}) {
  const rows = ship ? ships[variant] : suits[variant];
  const palette = { c: color, x: '#292a24', v: '#f4f0d8', l: '#d77a4d' };
  const left = Math.round(x - (ship ? 6.5 : 6) * scale);
  const top = Math.round(y - rows.length * scale);
  rows.forEach((row, yy) => {
    if (duck && yy < 3) return;
    [...row].forEach((pixel, xx) => {
      if (!palette[pixel]) return;
      if (ship && pixel === 'l' && Math.floor(tick * 18) % 2) return;
      const dx = face < 0 ? row.length - xx - 1 : xx;
      const step = !ship && yy === 11 ? (Math.floor(tick * 12) % 2) : 0;
      rect(ctx, palette[pixel], left + (dx + step) * scale, top + yy * scale, scale, scale);
    });
  });
}

export function car(ctx, variant, color, x, y, scale = 1) {
  const w = ({ scout: 12, courier: 10, warden: 14 })[variant];
  const left = x - w * scale / 2;
  rect(ctx, '#211f20', left - scale, y - 15 * scale, (w + 2) * scale, 14 * scale);
  rect(ctx, color, left + scale, y - 18 * scale, (w - 2) * scale, 17 * scale);
  rect(ctx, '#303b3b', left + 3 * scale, y - 13 * scale, (w - 6) * scale, 5 * scale);
  rect(ctx, '#b8c4af', left + 3 * scale, y - 13 * scale, (w - 6) * scale, scale);
  rect(ctx, mix(color, '#faf0cf', 0.55), x - scale / 2, y - 17 * scale, scale, 3 * scale);
  rect(ctx, '#e8b97c', left, y - 4 * scale, 2 * scale, scale);
  rect(ctx, '#e8b97c', left + (w - 2) * scale, y - 4 * scale, 2 * scale, scale);
}

export function paddleArt(ctx, variant, color, x, y, span, scale = 1) {
  const left = x - span / 2;
  rect(ctx, '#1b241f', left - 1, y - 1, span + 2, 6 * scale);
  rect(ctx, color, left, y, span, 4 * scale);
  rect(ctx, mix(color, '#f9e6bb', 0.45), left + scale, y, span - 2 * scale, scale);
  const mark = ({ scout: 4, courier: 8, warden: 12 })[variant] * scale;
  rect(ctx, '#383d35', x - mark / 2, y + 2 * scale, mark, scale);
}

export function drawProgramSprite(ctx, config, x, y, scale = 1) {
  if (config.template === 'racing') car(ctx, config.hero, config.heroColor, x, y, scale);
  else if (config.template === 'brick') paddleArt(ctx, config.hero, config.heroColor, x, y - 10 * scale, 17 * scale, scale);
  else hero(ctx, config.hero, config.heroColor, x, y, { scale, ship: config.template === 'shooter' });
}

function yard(ctx, color, travel) {
  const shift = (travel * 0.2) % 106;
  for (let index = -1; index < 5; index++) {
    const x = index * 106 - shift;
    const y = index % 2 ? 78 : 64;
    rect(ctx, mix(color, dark, 0.3), x + 12, y, 32, 81);
    rect(ctx, mix(color, dark, 0.42), x + 45, y + 14, 37, 72);
    rect(ctx, mix(color, dark, 0.55), x + 18, y - 3, 20, 6);
    rect(ctx, mix(color, '#eebc83', 0.32), x + 20, y + 9, 2, 61);
    rect(ctx, mix(color, dark, 0.52), x + 27, y - 15, 3, 14);
    rect(ctx, mix(color, dark, 0.56), x + 53, y + 21, 23, 5);
    for (let cell = 0; cell < 4; cell++) {
      rect(ctx, mix(color, '#f5bf77', 0.54), x + 53 + cell * 6, y + 28, 3, 2);
    }
  }
  rect(ctx, mix(color, dark, 0.46), 0, 136, width, 24);
  rect(ctx, mix(color, '#e3a669', 0.38), 0, 139, width, 1);
  rect(ctx, mix(color, '#211d16', 0.47), 0, 145, width, 2);
}

function mesa(ctx, color, travel) {
  for (let layer = 0; layer < 2; layer++) {
    const offset = (travel * (0.13 + layer * 0.13)) % 144;
    ctx.fillStyle = mix(color, dark, 0.24 + layer * 0.27);
    ctx.beginPath();
    ctx.moveTo(-144, 180);
    for (let i = -1; i < 4; i++) {
      const x = i * 144 - offset + layer * 30;
      ctx.lineTo(x, 120 + layer * 9);
      ctx.lineTo(x + 35, 87 + layer * 19);
      ctx.lineTo(x + 65, 87 + layer * 19);
      ctx.lineTo(x + 91, 113 + layer * 10);
      ctx.lineTo(x + 117, 108 + layer * 10);
    }
    ctx.lineTo(width + 144, 180);
    ctx.closePath();
    ctx.fill();
  }
}

function orbit(ctx, color, time) {
  const rng = random(6013);
  for (let index = 0; index < 65; index++) {
    const x = Math.round(rng() * width);
    const y = (rng() * height + time * (index % 3 + 1) * 5) % height;
    rect(ctx, index % 6 ? mix(color, '#e8e4bb', 0.3) : '#c5c9a8', x, y, index % 9 ? 1 : 2, 1);
  }
  ctx.fillStyle = mix(color, '#192323', 0.42);
  ctx.beginPath();
  ctx.ellipse(240, 103, 62, 50, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = mix(color, '#dce5bc', 0.5);
  ctx.beginPath();
  ctx.ellipse(238, 111, 87, 15, -0.27, 0, Math.PI * 2);
  ctx.stroke();
}

function saltFlats(ctx, color, travel) {
  rect(ctx, mix(color, '#c8b691', 0.52), 0, 98, width, height - 98);
  const shift = (travel * 0.31) % 88;
  mesa(ctx, color, travel);
  for (let i = -1; i <= 4; i++) {
    const x = i * 88 - shift;
    rect(ctx, '#67534c', x + 19, 112, 3, 30);
    rect(ctx, '#a58a65', x + 17, 112, 7, 3);
    rect(ctx, '#d9bc8c', x + 20, 146, 18, 2);
  }
}

function iceVault(ctx, color) {
  for (let x = 0; x < width; x += 37) {
    const mid = x + 15 + (x % 7);
    ctx.fillStyle = mix(color, '#d3e4d4', 0.24 + (x % 4) / 15);
    ctx.beginPath();
    ctx.moveTo(x, 30);
    ctx.lineTo(mid, 104 - x % 18);
    ctx.lineTo(x + 33, 30);
    ctx.fill();
    rect(ctx, mix(color, '#243631', 0.54), x + 4, 150 - x % 17, 28, 26);
    rect(ctx, '#8da79a', x + 8, 152 - x % 17, 15, 1);
  }
}

function circuitChamber(ctx, color, travel) {
  const trace = mix(color, '#b3ae72', 0.42);
  for (let x = -18; x < width; x += 23) {
    const y = 32 + x * x % 101;
    rect(ctx, trace, x, y, 1, 65);
    rect(ctx, trace, x, y + 19, 16, 1);
    rect(ctx, '#a4875b', x + 14, y + 18, 3, 3);
    rect(ctx, '#e0b277', x, y + Math.floor(travel + x + 300) % 54, 2, 4);
  }
}

const hardwareBackdrops = { road: saltFlats, vault: iceVault, chamber: circuitChamber };

export function drawBackdrop(ctx, spec, asset, travel = 0, time = 0) {
  ctx.imageSmoothingEnabled = false;
  const color = spec.sceneColor;
  if (asset) {
    ctx.drawImage(asset, 0, 0, width, height);
    ctx.globalAlpha = 0.22;
    rect(ctx, color, 0, 0, width, height);
    ctx.globalAlpha = 1;
    return;
  }
  for (let y = 0; y < height; y += 3) rect(ctx, mix(color, dark, spec.backdrop === 'orbit' ? 0.73 - y / 960 : 0.54 - y / 560), 0, y, width, 3);
  if (Object.hasOwn(hardwareBackdrops, spec.backdrop)) {
    hardwareBackdrops[spec.backdrop](ctx, color, travel);
    return;
  }
  if (spec.backdrop === 'orbit') {
    orbit(ctx, color, time);
    return;
  }
  const sun = spec.backdrop === 'mesa' ? [235, 63] : [244, 74];
  for (let dy = -21; dy <= 21; dy++) {
    const half = Math.floor(Math.sqrt(22 * 22 - dy * dy));
    if (dy > 3 && dy % 4 === 0) continue;
    rect(ctx, mix(color, '#ffd79b', 0.68 - (dy + 21) / 190), sun[0] - half, sun[1] + dy, half * 2, 1);
  }
  if (spec.backdrop === 'yard') yard(ctx, color, travel);
  else mesa(ctx, color, travel);
}

export function ground(ctx, x, y, w, palette) {
  if (w <= 0 || x > width || x + w < 0) return;
  rect(ctx, mix(palette, '#1e2924', 0.79), x, y, w, 33);
  rect(ctx, mix(palette, '#efe3b7', 0.37), x, y, w, 2);
  rect(ctx, mix(palette, '#25251c', 0.24), x, y + 3, w, 3);
  for (let px = Math.max(x, 0); px < Math.min(x + w, width); px += 13) {
    rect(ctx, mix(palette, '#353b2b', 0.45), px, y + 9, 1, 17);
    rect(ctx, mix(palette, '#575647', 0.37), px + 2, y + 12, 7, 2);
  }
}

export function cell(ctx, x, y) {
  rect(ctx, '#553e2c', x - 4, y - 4, 9, 9);
  rect(ctx, '#eab875', x - 3, y - 2, 7, 5);
  rect(ctx, '#f7db9c', x - 1, y - 4, 3, 9);
  rect(ctx, '#fff0b5', x - 1, y - 1, 2, 2);
}
