import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';

const cream = '#efe8d5';
const orange = '#e76639';
const cartridgeMark = 'M0 6 6 0h29v7H9l-2 2v15l2 2h26v7H6l-6-6zM16 13h19v7H16z';

function makeTexture(width, height, draw, color = true) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'));
  const texture = new CanvasTexture(canvas);
  if (color) texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function createPlasticGrain() {
  const size = 128;
  const texture = makeTexture(size, size, (ctx) => {
    const pixels = ctx.createImageData(size, size);
    let seed = 314159;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const value = 76 + (seed >>> 25);
      pixels.data.set([value, value, value, 255], i);
    }
    ctx.putImageData(pixels, 0, 0);
  }, false);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(3, 3);
  return texture;
}

function drawMark(ctx, x, y, scale, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  ctx.fill(new Path2D(cartridgeMark));
  ctx.restore();
}

export function createFrontPrint() {
  return makeTexture(1120, 780, (ctx) => {
    const lacquer = ctx.createLinearGradient(0, 0, 1120, 780);
    lacquer.addColorStop(0, '#262622');
    lacquer.addColorStop(1, '#171b19');
    ctx.fillStyle = lacquer;
    ctx.fillRect(0, 0, 1120, 780);

    ctx.strokeStyle = '#596052';
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 27, 1064, 726);
    ctx.beginPath();
    ctx.moveTo(58, 632);
    ctx.lineTo(1062, 632);
    ctx.stroke();

    drawMark(ctx, 60, 73, 1.65, orange);
    ctx.fillStyle = cream;
    ctx.font = 'bold 42px monospace';
    ctx.fillText('CARTRIDGE', 141, 122);
    ctx.font = '800 154px Arial, sans-serif';
    ctx.fillText('GENESIS', 53, 388, 730);

    ctx.fillStyle = orange;
    ctx.font = 'bold 118px monospace';
    ctx.fillText('0000', 55, 556);

    // A square-pixel graphic drawn for the GENESIS print.
    const pixels = [
      '000000010000000',
      '000000111000000',
      '000001101100000',
      '000011000110000',
      '000110010011000',
      '001100111001100',
      '011001111100110',
      '110001101100011',
      '011000101000110',
      '001100010001100',
      '000110000011000',
      '000011000110000',
      '000001101100000',
      '000000111000000',
      '000000010000000',
    ];
    pixels.forEach((row, y) => {
      [...row].forEach((pixel, x) => {
        if (pixel === '0') return;
        ctx.fillStyle = y < 7 ? '#c3bb9a' : '#777e67';
        ctx.fillRect(787 + x * 18, 241 + y * 18, 16, 16);
      });
    });
    ctx.fillStyle = orange;
    ctx.fillRect(787 + 7 * 18, 241 + 7 * 18, 16, 16);

    ctx.fillStyle = '#b8b6a5';
    ctx.font = 'bold 25px monospace';
    ctx.fillText('PROGRAM CARTRIDGE', 59, 700);
    ctx.textAlign = 'right';
    ctx.fillText('G / 0000', 1058, 700);
  });
}

export function createEditionPrint({ cover, serial, genre }) {
  return makeTexture(1120, 780, (ctx) => {
    if (cover.image) {
      ctx.drawImage(cover.image, 0, 0, 1120, 780);
      return;
    }
    ctx.fillStyle = cover.ground;
    ctx.fillRect(0, 0, 1120, 780);
    ctx.lineWidth = 2;
    ctx.strokeStyle = cover.accent;
    ctx.globalAlpha = 0.5;
    ctx.strokeRect(28, 27, 1064, 726);
    ctx.beginPath();
    ctx.moveTo(58, 632);
    ctx.lineTo(1062, 632);
    ctx.stroke();
    ctx.globalAlpha = 1;

    drawMark(ctx, 58, 73, 1.65, cover.accent);
    ctx.fillStyle = cover.ink;
    ctx.font = 'bold 42px monospace';
    ctx.fillText('CARTRIDGE', 141, 122);
    ctx.font = '800 138px Arial, sans-serif';
    ctx.fillText(cover.lines[0], 51, 320, 695);
    ctx.fillText(cover.lines[1], 51, 454, 695);
    ctx.fillStyle = cover.accent;
    ctx.font = 'bold 98px monospace';
    ctx.fillText(serial, 54, 583);

    if (cover.pattern === 'ridge') {
      const columns = [2, 3, 3, 5, 6, 8, 6, 5, 5, 4, 6, 8, 10, 8, 7, 5];
      columns.forEach((rows, x) => {
        for (let y = 0; y < rows; y += 1) {
          ctx.fillStyle = y === rows - 1 || (x + y) % 7 === 0 ? cover.ink : cover.accent;
          ctx.globalAlpha = 0.44 + y * 0.047;
          ctx.fillRect(788 + x * 16, 535 - y * 16, 15, 15);
        }
      });
      ctx.fillStyle = cover.accent;
      ctx.globalAlpha = 1;
      ctx.fillRect(826, 331, 48, 48);
    } else if (cover.pattern === 'race') {
      for (let y = 0; y < 11; y++) {
        const span = 25 + y * 8;
        ctx.fillStyle = cover.accent;
        ctx.fillRect(921 - span, 310 + y * 19, 14, 17);
        ctx.fillRect(921 + span, 310 + y * 19, 14, 17);
        if (y % 3 === 0) ctx.fillRect(916, 310 + y * 19, 10, 19);
      }
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = cover.ink;
        ctx.fillRect(847 + i * 19, 466 + i % 2 * 19, 19, 19);
      }
    } else if (cover.pattern === 'vault') {
      ctx.strokeStyle = cover.accent;
      ctx.lineWidth = 10;
      ctx.strokeRect(812, 318, 204, 172);
      ctx.beginPath();
      ctx.moveTo(846, 459);
      ctx.lineTo(846, 361);
      ctx.lineTo(931, 361);
      ctx.lineTo(931, 445);
      ctx.lineTo(979, 445);
      ctx.lineTo(979, 358);
      ctx.stroke();
      ctx.fillStyle = cover.ink;
      ctx.fillRect(900, 393, 19, 19);
    } else if (cover.pattern === 'matrix') {
      for (let row = 0; row < 4; row++) {
        for (let column = row % 2; column < 5; column++) {
          ctx.fillStyle = row < 2 ? cover.ink : cover.accent;
          ctx.fillRect(808 + column * 43, 310 + row * 28, 36, 18);
        }
      }
      ctx.fillStyle = cover.ink;
      ctx.fillRect(916, 454, 14, 14);
      ctx.fillStyle = cover.accent;
      ctx.fillRect(867, 497, 110, 12);
    } else {
      for (let x = -7; x <= 7; x += 1) {
        for (let y = -7; y <= 7; y += 1) {
          const radius = Math.hypot(x, y);
          if (Math.abs(radius - 6.55) > 0.52 && (Math.abs(x + y) > 1 || radius > 4.8)) continue;
          ctx.fillStyle = radius > 5 ? cover.accent : cover.ink;
          ctx.globalAlpha = radius > 5 ? 0.76 : 1;
          ctx.fillRect(910 + x * 17, 414 + y * 17, 14, 14);
        }
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = cover.ink;
      ctx.fillRect(1030, 336, 15, 15);
    }

    ctx.fillStyle = cover.ink;
    ctx.font = 'bold 25px monospace';
    ctx.fillText(genre.toUpperCase(), 58, 700);
    ctx.textAlign = 'right';
    ctx.fillText(serial, 1060, 700);
  });
}

export function createRearPrint(edition) {
  return makeTexture(768, 370, (ctx) => {
    ctx.fillStyle = '#383b34';
    ctx.fillRect(0, 0, 768, 370);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#666b5e';
    ctx.strokeRect(13, 13, 742, 344);

    drawMark(ctx, 39, 50, 1.25, '#d0c8b5');
    ctx.fillStyle = '#d0c8b5';
    ctx.font = 'bold 32px monospace';
    ctx.fillText('CARTRIDGE', 98, 83);
    ctx.font = 'bold 70px Arial, sans-serif';
    ctx.fillText(edition ? `${edition.title.toUpperCase()} / ${edition.serial}` : 'GENESIS / 0000', 39, 161, 690);
    ctx.font = '25px monospace';
    ctx.fillText(edition?.version ? 'PROGRAM CARTRIDGE / V' + edition.version : 'PROGRAM CARTRIDGE', 42, 227);
    ctx.fillText('KEEP CONTACTS CLEAN', 42, 272);

    let x = 485;
    for (const width of [3, 5, 4, 8, 4, 3, 8, 7, 3, 4, 8, 3, 5, 3, 7, 5, 8, 4, 7, 3]) {
      ctx.fillRect(x, 212, width, 63);
      x += width + 5;
    }
    ctx.fillStyle = edition?.cover?.accent ?? orange;
    ctx.fillRect(42, 310, 77, 6);
  });
}

export const boardPrintSize = [3.90, 2.76];

export function createBoardPrint(reverse = false) {
  return makeTexture(1024, 724, (ctx) => {
    const [width, height] = boardPrintSize;
    const px = (x) => 1024 * (x / width + 0.5);
    const py = (y) => 724 * (0.5 - y / height);
    const traces = ctx.createLinearGradient(0, 0, 1024, 724);
    traces.addColorStop(0, '#b3ae73');
    traces.addColorStop(1, '#75754e');

    const route = (points, thickness = 2.6) => {
      ctx.strokeStyle = traces;
      ctx.lineWidth = thickness;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      points.forEach(([x, y], i) => {
        if (i === 0) ctx.moveTo(px(x), py(y));
        else ctx.lineTo(px(x), py(y));
      });
      ctx.stroke();
    };

    const via = (x, y, radius = 3.5) => {
      ctx.beginPath();
      ctx.arc(px(x), py(y), radius, 0, Math.PI * 2);
      ctx.fillStyle = '#b4a578';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px(x), py(y), radius * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = '#18271e';
      ctx.fill();
    };

    if (reverse) {
      for (let i = 0; i < 12; i += 1) {
        const shift = i * 0.092;
        route([[-1.42 + shift, -1.10], [-1.42 + shift, -0.83], [-1.04 + shift, -0.44], [-1.04 + shift, 0.34], [-0.62 + shift, 0.76], [0.62 + shift, 0.76]]);
        via(0.62 + shift, 0.76);
      }
    } else {
      for (let i = 0; i < 10; i += 1) {
        const from = -1.34 + i * 0.112;
        const to = -1.15 + i * 0.107;
        route([[from, -1.25], [from, -0.92 + i * 0.025], [to, -0.68 + i * 0.025], [to, 0.02]]);
        via(from, -1.25);
      }
      for (let i = 0; i < 9; i += 1) {
        const from = 0.18 + i * 0.118;
        const to = 0.76 + i * 0.096;
        route([[from, -1.25], [from, -0.80 + i * 0.025], [to, -0.22 + i * 0.025], [to, 0.94 - i * 0.051]]);
        via(to, 0.94 - i * 0.051);
      }
      for (let i = 0; i < 7; i += 1) {
        const x = -1.16 + i * 0.153;
        route([[x, 0.64], [x, 0.84], [x + 0.22, 1.06], [0.41 - i * 0.094, 1.06]]);
        via(0.41 - i * 0.094, 1.06);
      }
      route([[-1.65, -0.82], [-1.65, 0.73], [-1.24, 1.15], [-0.94, 1.15]], 5);
      route([[1.45, -1.17], [1.68, -0.94], [1.68, 0.52], [1.43, 0.76]], 4);
      via(-0.94, 1.15, 5);
      via(1.43, 0.76, 5);
    }

    const screen = reverse ? [
      [-1.36, 0.31, 'GENESIS'], [-1.36, 0.13, 'G / 0000'], [0.31, -0.56, 'CARTRIDGE'],
    ] : [
      [-1.49, 1.02, 'GENESIS'], [0.94, 1.12, 'G / 0000'], [0.83, 0.23, 'U2'],
      [-1.39, 0.75, 'U1'], [1.31, -0.65, 'C08'], [-1.44, -0.91, 'J1'],
    ];
    ctx.font = reverse ? 'bold 30px monospace' : 'bold 21px monospace';
    ctx.fillStyle = '#cfcbab';
    screen.forEach(([x, y, value]) => ctx.fillText(value, px(x), py(y)));
  });
}

export function createChipPrint() {
  return makeTexture(640, 334, (ctx) => {
    ctx.fillStyle = '#262726';
    ctx.fillRect(0, 0, 640, 334);
    ctx.fillStyle = '#cbcab9';
    ctx.font = 'bold 57px monospace';
    ctx.fillText('PRG ROM', 117, 151);
    ctx.font = '34px monospace';
    ctx.fillText('G-0000', 121, 216);
    ctx.beginPath();
    ctx.arc(48, 272, 13, 0, Math.PI * 2);
    ctx.fill();
  });
}

export function createInsertionPrint() {
  return makeTexture(384, 88, (ctx) => {
    ctx.fillStyle = '#635b4d';
    ctx.font = 'bold 54px monospace';
    ctx.fillText('INSERT', 8, 62);
    ctx.fillStyle = '#b74624';
    ctx.beginPath();
    ctx.moveTo(244, 24);
    ctx.lineTo(286, 24);
    ctx.lineTo(265, 62);
    ctx.closePath();
    ctx.fill();
  });
}
