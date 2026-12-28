/* Scratch Card: the Canvas2D adapter.
 *
 * The same list of marks that the Skia component draws, drawn here with the
 * Canvas2D calls of the same names, plus the foil strip cut by the mask. The
 * web preview and any harness that wants a frame use this one function, so
 * there is a single place where the drawing can drift and it is not here.
 */

import { SC_COLS, SC_FOIL, SC_H, SC_ROWS, SC_W, type ScState } from './scratchMath';
import { SC_STAGE, scDesign, scFoilTexture, type ScItem } from './scratchDesign';

const WEIGHT: Record<string, string> = { normal: '400', medium: '500', bold: '700' };

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  if (r > 0.5) c.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
  else c.rect(x, y, w, h);
}

export type FoilAssets = {
  tex: HTMLCanvasElement;
  layer: HTMLCanvasElement;
  mask: HTMLCanvasElement;
  maskData: ImageData;
  texScale: number;
};

/** The foil texture and the scratch buffers, built once per page. */
export function makeFoilAssets(scale = 2): FoilAssets {
  const t = scFoilTexture(scale);
  const tex = document.createElement('canvas');
  tex.width = t.width;
  tex.height = t.height;
  const texCtx = tex.getContext('2d')!;
  const img = texCtx.createImageData(t.width, t.height);
  img.data.set(t.data);
  texCtx.putImageData(img, 0, 0);

  const layer = document.createElement('canvas');
  layer.width = t.width;
  layer.height = t.height;

  const mask = document.createElement('canvas');
  mask.width = SC_COLS;
  mask.height = SC_ROWS;
  const maskCtx = mask.getContext('2d')!;

  return { tex, layer, mask, maskData: maskCtx.createImageData(SC_COLS, SC_ROWS), texScale: scale };
}

function drawItem(c: CanvasRenderingContext2D, it: ScItem, family: string) {
  if (it.k === 'foil') return;
  if (it.k === 'shadow') {
    c.save();
    c.filter = `blur(${it.blur}px)`;
    c.fillStyle = it.color;
    roundRect(c, it.x, it.y + it.dy, it.w, it.h, it.r);
    c.fill();
    c.restore();
    return;
  }
  if (it.k === 'crumb') {
    const s = it.size;
    c.save();
    c.globalAlpha = it.alpha;
    c.translate(it.x, it.y);
    c.rotate(it.rot);
    const g = c.createLinearGradient(0, -s, 0, s * 0.6);
    g.addColorStop(0, '#f6f8fa');
    g.addColorStop(0.5, '#ccd1d8');
    g.addColorStop(1, '#8d939b');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(-s, -s * 0.35);
    c.lineTo(-s * 0.2, -s * 0.72);
    c.lineTo(s, -s * 0.15);
    c.lineTo(s * 0.35, s * 0.6);
    c.lineTo(-s * 0.8, s * 0.45);
    c.closePath();
    c.fill();
    c.restore();
    return;
  }

  c.save();
  if (it.alpha !== undefined) c.globalAlpha = it.alpha;
  if ('rot' in it && it.rot) {
    c.translate(it.rot.cx, it.rot.cy);
    c.rotate((it.rot.deg * Math.PI) / 180);
    c.translate(-it.rot.cx, -it.rot.cy);
  }
  if ('clipX' in it && it.clipX !== undefined) {
    c.beginPath();
    c.rect(0, 0, it.clipX, SC_H);
    c.clip();
  }

  if (it.k === 'rect') {
    roundRect(c, it.x, it.y, it.w, it.h, it.r);
    if (it.fill && it.fill !== 'transparent') {
      c.fillStyle = it.fill;
      c.fill();
    }
    if (it.stroke) {
      c.strokeStyle = it.stroke;
      c.lineWidth = it.sw ?? 1;
      c.stroke();
    }
  } else if (it.k === 'vgrad' || it.k === 'hgrad') {
    const g =
      it.k === 'vgrad'
        ? c.createLinearGradient(it.x, it.y, it.x, it.y + it.h)
        : c.createLinearGradient(it.x, it.y, it.x + it.w, it.y);
    for (const [at, colour] of it.stops) g.addColorStop(at, colour);
    c.fillStyle = g;
    if ('rot' in it && it.rot) {
      // a turned band is still the card's shape: clip first, then fill wide
      c.save();
      roundRect(c, it.x, it.y, it.w, it.h, it.r);
      c.clip();
      c.fillRect(it.x - it.w, it.y - it.h, it.w * 3, it.h * 3);
      c.restore();
    } else {
      roundRect(c, it.x, it.y, it.w, it.h, it.r);
      c.fill();
    }
  } else if (it.k === 'line') {
    c.strokeStyle = it.color;
    c.lineWidth = it.width;
    c.beginPath();
    c.moveTo(it.x1, it.y1);
    c.lineTo(it.x2, it.y2);
    c.stroke();
  } else if (it.k === 'text') {
    const mono = it.mono ? 'ui-monospace, SFMono-Regular, Menlo, monospace' : family;
    c.font = `${WEIGHT[it.weight ?? 'normal']} ${it.size}px ${mono}`;
    c.letterSpacing = `${it.ls ?? 0}px`;
    c.fillStyle = it.color;
    c.textAlign = it.align ?? 'left';
    c.textBaseline = 'alphabetic';
    c.fillText(it.s, it.x, it.y);
  }
  c.restore();
}

/** The strip: the foil texture, cut by the mask, with a shadow under what is
 *  left of it. maskDirty skips the per-cell rebuild when nothing came off. */
export function drawFoil(
  c: CanvasRenderingContext2D,
  state: ScState,
  assets: FoilAssets,
  maskDirty: boolean,
): boolean {
  const layerCtx = assets.layer.getContext('2d')!;
  if (maskDirty) {
    const d = assets.maskData.data;
    const m = state.mask;
    for (let i = 0; i < m.length; i++) {
      const k = i * 4;
      d[k] = 255;
      d[k + 1] = 255;
      d[k + 2] = 255;
      // destination-out removes where this alpha is high: the inverse of the
      // foil that is left
      d[k + 3] = 255 - m[i];
    }
    assets.mask.getContext('2d')!.putImageData(assets.maskData, 0, 0);
  }
  layerCtx.globalCompositeOperation = 'source-over';
  layerCtx.clearRect(0, 0, assets.layer.width, assets.layer.height);
  layerCtx.drawImage(assets.tex, 0, 0);
  layerCtx.globalCompositeOperation = 'destination-out';
  layerCtx.imageSmoothingEnabled = true;
  layerCtx.drawImage(assets.mask, 0, 0, assets.layer.width, assets.layer.height);
  layerCtx.globalCompositeOperation = 'source-over';

  c.save();
  c.filter = 'blur(3px)';
  c.globalAlpha = 0.2;
  c.fillStyle = '#231f18';
  roundRect(c, SC_FOIL.x + 1, SC_FOIL.y + 2.5, SC_FOIL.w - 2, SC_FOIL.h - 2, SC_FOIL.r);
  c.fill();
  c.restore();

  c.drawImage(assets.layer, SC_FOIL.x, SC_FOIL.y, SC_FOIL.w, SC_FOIL.h);
  return false;
}

/** One whole frame: the stage, every mark in order, and the foil where the
 *  design puts it. */
export function drawScratchFrame(
  c: CanvasRenderingContext2D,
  state: ScState,
  assets: FoilAssets,
  maskDirty: boolean,
  family: string,
): boolean {
  c.clearRect(0, 0, SC_W, SC_H);
  c.fillStyle = SC_STAGE;
  c.fillRect(0, 0, SC_W, SC_H);
  let dirty = maskDirty;
  for (const it of scDesign(state)) {
    if (it.k === 'foil') dirty = drawFoil(c, state, assets, dirty);
    else drawItem(c, it, family);
  }
  return dirty;
}
