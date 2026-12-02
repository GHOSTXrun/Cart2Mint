import { height, ink, rect, text, width } from './art.js';
import { createBrickBreaker } from './brick.js';
import { createDungeon } from './dungeon.js';
import { createRacing } from './racing.js';
import { createRunner, createPlatformer } from './side-games.js';
import { createShooter } from './shooter.js';
import { templates } from './spec.js';

const runtimes = {
  runner: createRunner, platformer: createPlatformer, shooter: createShooter,
  racing: createRacing, dungeon: createDungeon, brick: createBrickBreaker,
};
const progressLabels = { shooter: 'CLEARED', racing: 'PASSED', dungeon: 'CORES', brick: 'BRICKS' };
export const physicsTime = 1 / 120;

export function createRuntime(config, background = null) {
  const runtime = runtimes[config.template](config, background);
  return { ...runtime, config, template: templates[config.template] };
}

function banner(ctx, title, detail, instruction) {
  rect(ctx, '#191e19ed', 21, 42, width - 42, 94);
  ctx.strokeStyle = '#877553';
  ctx.strokeRect(21.5, 42.5, width - 43, 93);
  let size = 23;
  ctx.font = 'bold 23px Consolas, monospace';
  const pixels = ctx.measureText(title).width;
  if (pixels > 242) size = Math.max(11, Math.floor(size * 242 / pixels));
  text(ctx, title, 160, 59, size, ink, 'center');
  text(ctx, detail, 160, 88, 9, '#bcb792', 'center');
  text(ctx, instruction, 160, 108, 9, '#f2ae72', 'center');
}

export function drawRuntime(ctx, game, mode = 'running', boot = 0, { scanlines = true } = {}) {
  ctx.imageSmoothingEnabled = false;
  game.draw(ctx);
  const { state, config, template } = game;
  rect(ctx, '#1d211de6', 0, 0, width, 19);
  text(ctx, 'SCORE ' + String(state.score).padStart(5, '0'), 8, 6);
  const progress = game.target ? state.collected + '/' + game.target : state.collected;
  text(ctx, (progressLabels[config.template] ?? 'CELLS') + ' ' + progress, 160, 6, 8, ink, 'center');
  text(ctx, state.lives != null ? 'LIVES ' + state.lives : ('PACE ' + config.pace), 312, 6, 8, ink, 'right');

  if (mode === 'boot') {
    banner(ctx, 'CARTRIDGE', config.title, 'READING PROGRAM');
    rect(ctx, '#665945', 106, 125, 108, 2);
    rect(ctx, '#f1b77d', 106, 125, Math.round(108 * boot), 2);
  } else if (mode === 'title') {
    banner(ctx, config.title.toUpperCase(), template.name.toUpperCase(), 'PRESS START');
  } else if (mode === 'paused') {
    banner(ctx, 'PAUSED', config.title, 'START TO RESUME');
  } else if (mode === 'ended') {
    banner(ctx, state.won ? 'COMPLETE' : 'RUN ENDED', state.reason + ' / ' + state.score, 'START TO RETRY');
  }
  if (scanlines) {
    ctx.fillStyle = '#10171314';
    for (let y = 1; y < height; y += 3) ctx.fillRect(0, y, width, 1);
  }
}
