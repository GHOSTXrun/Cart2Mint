import { floorY, lcdHeight, lcdWidth } from './genesis-game.js';

const colors = {
  off: '#1b211c', dark: '#151f19', low: '#25362d', mid: '#4e6550',
  ink: '#d4dfb3', highlight: '#aabd87', gold: '#e6b775', orange: '#cb7950',
};

const standing = [
  '...hhh....',
  '..hhhhh...',
  '..hvvvh...',
  '..hhhhh...',
  '...hhh....',
  '..aaaww...',
  '.aaawwww..',
  '.aawwwww..',
  '...wwww...',
  '...www....',
  '..dd.dd...',
  '..dd..dd..',
  '..dd...dd.',
  '.ddd...ddd',
];
const running = [
  '...hhh....',
  '..hhhhh...',
  '..hvvvh...',
  '..hhhhh...',
  '...hhh....',
  '..aaaww...',
  '.aaawww...',
  '.aawwwww..',
  '...wwww...',
  '..wwww....',
  '..d..dd...',
  '.dd.dd....',
  '.dd.ddd...',
  '..ddd.....',
];
const crouched = ['...hhhh...', '..hhvvh...', '..hhhhh...', '.aawwww...', 'aawwwww...', '..wwwww...', '..ddd.dd..', '..ddd.ddd.'];
const spriteColors = { h: '#c6d4a6', v: '#43594b', a: '#c98152', w: '#9cab82', d: '#627959' };
const clear = { scroll: 0, time: 0, ground: [{ from: -80, to: lcdWidth }], obstacles: [], pickups: [] };

function text(ctx, value, x, y, { size = 10, color = colors.ink, align = 'left', weight = 700 } = {}) {
  ctx.font = weight + ' ' + size + 'px "Courier New", monospace';
  ctx.textBaseline = 'top';
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

function backdrop(ctx, scroll) {
  ctx.fillStyle = colors.dark;
  ctx.fillRect(0, 0, lcdWidth, lcdHeight);
  ctx.fillStyle = '#1e2c24';
  ctx.fillRect(0, 47, lcdWidth, 92);
  const slow = Math.floor(scroll * 0.27);
  const medium = Math.floor(scroll * 0.53);
  for (let i = -1; i < 7; i += 1) {
    const x = i * 73 - slow % 73;
    ctx.fillStyle = '#273a2e';
    ctx.fillRect(x, 23, 4, 120);
    ctx.fillRect(x + 4, 26, 12, 2);
    ctx.fillRect(x + 4, 123, 17, 3);
    ctx.fillRect(x + 46, 72, 20, 24);
    ctx.fillStyle = '#324739';
    ctx.fillRect(x + 48, 74, 16, 2);
    ctx.fillStyle = '#171f1a';
    ctx.fillRect(x + 50, 80, 5, 1);
    ctx.fillRect(x + 57, 80, 5, 1);
  }
  ctx.fillStyle = '#2c3a30';
  for (const y of [57, 60, 106, 110, 126]) ctx.fillRect(0, y, lcdWidth, 1);
  for (let i = -1; i < 7; i += 1) {
    const x = i * 61 - medium % 61;
    ctx.fillStyle = '#36493a';
    ctx.fillRect(x, 37, 39, 3);
    ctx.fillRect(x + 10, 40, 2, 11);
    ctx.fillStyle = '#716d48';
    ctx.fillRect(x + 18, 37, 7, 2);
    ctx.fillStyle = '#19271f';
    ctx.fillRect(x + 7, 112, 32, 11);
    ctx.fillStyle = '#4c6248';
    ctx.fillRect(x + 35, 116, 3, 2);
  }
}

function drawLevel(ctx, state) {
  const offset = Math.floor(state.scroll);
  backdrop(ctx, offset);
  ctx.fillStyle = '#101914';
  ctx.fillRect(0, floorY, lcdWidth, lcdHeight - floorY);
  for (const { from, to } of state.ground) {
    const x = Math.floor(from - offset);
    const width = to - from;
    ctx.fillStyle = '#303e30';
    ctx.fillRect(x, floorY, width, lcdHeight - floorY);
    ctx.fillStyle = '#819775';
    ctx.fillRect(x, floorY, width, 2);
    ctx.fillStyle = '#50634a';
    ctx.fillRect(x, floorY + 4, width, 3);
    for (let step = Math.max(x + 4, (x + 4) % 18); step < Math.min(x + width - 4, lcdWidth + 14); step += 18) {
      ctx.fillStyle = '#556b4f';
      ctx.fillRect(step, floorY + 10, 10, 2);
      ctx.fillStyle = '#253129';
      ctx.fillRect(step + 2, floorY + 14, 2, 24);
    }
    ctx.fillStyle = '#d0a46f';
    ctx.fillRect(x, floorY, 2, 3);
    ctx.fillRect(x + width - 2, floorY, 2, 3);
  }
  for (const obstacle of state.obstacles) {
    const x = Math.floor(obstacle.x - offset);
    const { y, w, h } = obstacle;
    ctx.fillStyle = '#433c2b';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = colors.orange;
    ctx.fillRect(x, y, w, 2);
    ctx.fillStyle = '#8e6745';
    for (let col = 2; col < w - 1; col += 4) ctx.fillRect(x + col, y + 5, 2, h - 8);
    ctx.fillStyle = colors.gold;
    ctx.fillRect(x + w - 5, y + h - 5, 3, 2);
    if (obstacle.kind === 'beam') {
      ctx.fillStyle = '#52644f';
      ctx.fillRect(x + 2, y - 16, 1, 16);
      ctx.fillRect(x + w - 3, y - 16, 1, 16);
    }
  }
  for (const item of state.pickups) {
    const x = Math.floor(item.x - offset);
    const y = Math.round(item.y + Math.sin(state.time * 8 + item.x) * 1.15);
    ctx.fillStyle = '#735e38';
    ctx.fillRect(x - 4, y - 4, 9, 9);
    ctx.fillStyle = colors.gold;
    ctx.fillRect(x - 2, y - 5, 5, 11);
    ctx.fillRect(x - 5, y - 2, 11, 5);
    ctx.fillStyle = '#f1d79b';
    ctx.fillRect(x - 1, y - 2, 3, 3);
  }
}

function drawRunner(ctx, player, time, burst, scale = 1) {
  const rows = player.duck ? crouched : player.grounded && Math.floor(time * 13) % 2 ? running : standing;
  const top = Math.round(player.y - rows.length * scale);
  const left = Math.round(player.x - 5 * scale);
  if (burst) {
    ctx.fillStyle = '#856844';
    ctx.fillRect(left - 17, top + 6, 13, 2);
    ctx.fillStyle = colors.gold;
    ctx.fillRect(left - 9, top + 10, 9, 1);
  }
  rows.forEach((row, y) => {
    [...row].forEach((pixel, x) => {
      if (pixel === '.') return;
      ctx.fillStyle = spriteColors[pixel];
      ctx.fillRect(left + x * scale, top + y * scale, scale, scale);
    });
  });
}

function screenMessage(ctx, title, instruction, subtitle, size = 24) {
  ctx.fillStyle = '#151f19e8';
  ctx.fillRect(22, 33, lcdWidth - 44, 111);
  ctx.strokeStyle = '#697957';
  ctx.strokeRect(22.5, 33.5, lcdWidth - 45, 110);
  text(ctx, title, 160, 51, { size, align: 'center' });
  text(ctx, subtitle, 160, 85, { size: 10, color: colors.highlight, align: 'center' });
  text(ctx, instruction, 160, 109, { size: 11, color: colors.gold, align: 'center' });
}

export function drawLCD(ctx, mode, game, bootProgress) {
  ctx.imageSmoothingEnabled = false;
  if (mode === 'off') {
    ctx.fillStyle = colors.off;
    ctx.fillRect(0, 0, lcdWidth, lcdHeight);
    return;
  }
  if (mode === 'boot') {
    backdrop(ctx, 0);
    text(ctx, 'CARTRIDGE', 160, 59, { size: 26, align: 'center' });
    text(ctx, 'GENESIS / 0000', 160, 95, { size: 11, color: colors.highlight, align: 'center' });
    ctx.fillStyle = colors.mid;
    ctx.fillRect(91, 118, 138, 3);
    ctx.fillStyle = colors.gold;
    ctx.fillRect(91, 118, Math.round(138 * bootProgress), 3);
  } else if (mode === 'no-cart') {
    backdrop(ctx, 0);
    screenMessage(ctx, 'NO CARTRIDGE', 'SELECT A CARTRIDGE', 'CARTRIDGE SYSTEM', 19);
  } else if (mode === 'title') {
    drawLevel(ctx, clear);
    screenMessage(ctx, 'GENESIS', 'PRESS START', '0000 / SERVICE TUNNELS', 30);
    drawRunner(ctx, { x: 39, y: floorY, grounded: true }, 0, false, 2);
    text(ctx, 'A  JUMP     B  BOOST', 160, 154, { color: colors.highlight, align: 'center' });
  } else {
    const { state } = game;
    drawLevel(ctx, state);
    drawRunner(ctx, state.player, state.time, state.burst > 0);
    ctx.fillStyle = '#141c18ed';
    ctx.fillRect(0, 0, lcdWidth, 25);
    text(ctx, 'SCORE ' + String(state.score).padStart(5, '0'), 10, 8);
    text(ctx, 'CELLS ' + String(state.cells).padStart(2, '0'), 309, 8, { align: 'right' });
    ctx.fillStyle = '#485647';
    ctx.fillRect(132, 12, 55, 3);
    ctx.fillStyle = colors.gold;
    ctx.fillRect(132, 12, Math.round(55 * (1 - state.cooldown / 2.5)), 3);
    if (mode === 'paused') screenMessage(ctx, 'PAUSED', 'START TO RESUME', 'SELECT TO EXIT');
    if (mode === 'ended') screenMessage(ctx, 'LINK LOST', 'START TO RETRY', state.reason.toUpperCase() + ' / ' + state.score);
  }
  ctx.fillStyle = '#08110d17';
  for (let y = 1; y < lcdHeight; y += 3) ctx.fillRect(0, y, lcdWidth, 1);
}
