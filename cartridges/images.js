import { drawBackdrop, drawProgramSprite, height, width } from './art.js';
import { imageData, maxImageData, templates } from './spec.js';

const blankCanvas = (width, height) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

export async function loadRaster(source) {
  if (!source) return null;
  const image = new Image();
  image.src = imageData(source, false);
  try {
    await image.decode();
  } catch {
    throw new Error('The image could not be decoded.');
  }
  if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth > 1280 || image.naturalHeight > 1280) {
    throw new Error('The cartridge image is too large.');
  }
  return image;
}

export async function readImageFile(file, kind) {
  if (!file || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
    throw new Error('Select a PNG, JPG, or WebP image up to 5 MB.');
  }
  const target = kind === 'cover' ? blankCanvas(560, 390) : blankCanvas(640, 360);
  const ctx = target.getContext('2d');
  let raster;
  try {
    raster = await createImageBitmap(file);
    if (raster.width * raster.height > 30_000_000) throw new Error('Image resolution is too large.');
    const scale = Math.max(target.width / raster.width, target.height / raster.height);
    const w = raster.width * scale;
    const h = raster.height * scale;
    ctx.fillStyle = '#302d25';
    ctx.fillRect(0, 0, target.width, target.height);
    ctx.drawImage(raster, (target.width - w) / 2, (target.height - h) / 2, w, h);
    return imageData(target.toDataURL('image/webp', 0.86), false);
  } catch {
    throw new Error('Choose an image with a supported resolution and file format.');
  } finally {
    raster?.close();
  }
}

function wrappedLines(ctx, title, maxWidth) {
  const lines = [];
  let current = '';
  for (const character of title.toUpperCase()) {
    if (current && ctx.measureText(current + character).width > maxWidth) {
      const boundary = current.lastIndexOf(' ');
      if (boundary > 0) {
        lines.push(current.slice(0, boundary));
        current = current.slice(boundary + 1);
      } else {
        lines.push(current);
        current = '';
      }
    }
    current += character;
  }
  if (current.trim()) lines.push(current.trim());
  return lines;
}

export function drawCover(canvas, config, { cover, background } = {}) {
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(canvas.width / 560, canvas.height / 390);
  ctx.imageSmoothingEnabled = false;
  if (cover) {
    ctx.drawImage(cover, 0, 0, 560, 390);
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.scale(560 / width, 390 / height);
  drawBackdrop(ctx, config, background, 76, 0);
  ctx.restore();
  const shade = ctx.createLinearGradient(0, 58, 475, 420);
  shade.addColorStop(0, '#23251df7');
  shade.addColorStop(0.59, '#23251daa');
  shade.addColorStop(1, '#23251d30');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 560, 390);
  ctx.strokeStyle = '#f6e5c387';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(20.5, 20.5, 519, 349);
  ctx.save();
  ctx.translate(38, 38);
  ctx.scale(0.49, 0.49);
  ctx.fillStyle = '#ed8a58';
  ctx.fill(new Path2D('M0 6 6 0h29v7H9l-2 2v15l2 2h26v7H6l-6-6zM16 13h19v7H16z'));
  ctx.restore();
  ctx.font = 'bold 14px monospace';
  ctx.fillStyle = '#e7dabf';
  ctx.textBaseline = 'top';
  ctx.fillText('CARTRIDGE', 62, 40);

  ctx.font = '900 48px "Segoe UI", sans-serif';
  let lines = wrappedLines(ctx, config.title, 438);
  if (lines.length > 3) {
    ctx.font = '900 37px "Segoe UI", sans-serif';
    lines = wrappedLines(ctx, config.title, 438);
  }
  ctx.fillStyle = '#f4e8cc';
  lines.forEach((line, index) => ctx.fillText(line, 36, 100 + index * 52, 463));
  drawProgramSprite(ctx, config, 452, 315, 6);
  ctx.font = 'bold 15px monospace';
  ctx.fillStyle = '#f6aa76';
  ctx.fillText(templates[config.template].name.toUpperCase(), 37, 325);
  ctx.font = 'bold 13px monospace';
  ctx.fillStyle = '#e7dabf';
  ctx.fillText('V' + config.version, 37, 347);
  ctx.restore();
}

export function coverFile(config, assets) {
  if (config.cover) return imageData(config.cover, false);
  const canvas = blankCanvas(560, 390);
  drawCover(canvas, config, assets);
  const png = canvas.toDataURL('image/png');
  return imageData(png.length <= maxImageData ? png : canvas.toDataURL('image/jpeg', 0.88), false);
}
