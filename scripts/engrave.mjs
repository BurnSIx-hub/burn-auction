/** 🔥 Auction — гравюра из любой картинки: контур пером, штрих по теням, акварель. */

const arts = new Map();
const urlOf = (src) => (/^(https?:|data:|blob:|\/)/i.test(src) ? src : foundry.utils.getRoute(src));

async function image(src) {
  const im = new Image();
  if (/^https?:/i.test(src) && !src.startsWith(location.origin)) im.crossOrigin = "anonymous";
  im.src = urlOf(src);
  await im.decode();
  return im;
}

/** Картинка, обрезанная по непрозрачному. → {canvas, w, h, opaque} или null. */
export function loadArt(src) {
  if (!src) return Promise.resolve(null);
  if (!arts.has(src)) arts.set(src, trim(src).catch(() => null));
  return arts.get(src);
}

async function trim(src) {
  const im = await image(src);
  const W = im.naturalWidth || 512, H = im.naturalHeight || 512, k = Math.min(1, 900 / Math.max(W, H));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(W * k));
  c.height = Math.max(1, Math.round(H * k));
  const x = c.getContext("2d", { willReadFrequently: true });
  x.imageSmoothingQuality = "high";
  x.drawImage(im, 0, 0, c.width, c.height);
  const p = x.getImageData(0, 0, c.width, c.height).data;
  let l = c.width, t = c.height, r = -1, b = -1, solid = 0;
  for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) {
    const a = p[(j * c.width + i) * 4 + 3];
    if (a > 240) solid++;
    if (a < 12) continue;
    if (i < l) l = i;
    if (i > r) r = i;
    if (j < t) t = j;
    if (j > b) b = j;
  }
  if (r < 0) return null;
  const o = document.createElement("canvas");
  o.width = r - l + 1;
  o.height = b - t + 1;
  o.getContext("2d").drawImage(c, -l, -t);
  return { canvas: o, w: o.width, h: o.height, opaque: solid > c.width * c.height * 0.97, box: [l / c.width, t / c.height, o.width / c.width, o.height / c.height] };
}

/** Одинаковый зрительный вес: подгон по площади в пределах окна. */
export function fitArt(art, mw, mh, area) {
  const k = Math.min(Math.sqrt(area / (art.w * art.h)), mw / art.w, mh / art.h);
  return [Math.max(1, Math.round(art.w * k)), Math.max(1, Math.round(art.h * k))];
}

/** Гравюра лота в окно mw×mh; без картинки — пустой холст. */
export async function engraveLot(src, mw, mh, area) {
  const art = await loadArt(src);
  if (!art) return document.createElement("canvas");
  const [W, H] = fitArt(art, mw, mh, art.opaque ? area * 0.8 : area);
  return engrave(W, H, (x) => x.drawImage(art.canvas, 0, 0, x.canvas.width, x.canvas.height));
}

/** Лицо в круге диаметром D: face — точка рта и рост головы в долях кадра. */
export async function engraveFace(src, D, face) {
  let im;
  try { im = await image(src); } catch { return document.createElement("canvas"); }
  const W = im.naturalWidth || 512, H = im.naturalHeight || 512;
  const r = face.h * H * 0.66, cx = face.m[0] * W, cy = face.m[1] * H - face.h * H * 0.22;
  return engrave(D, D, (x) => {
    x.beginPath();
    x.arc(D, D, D, 0, 7);
    x.clip();
    x.drawImage(im, 0, 0, W, H, D - cx * D / r, D - cy * D / r, W * D / r, H * D / r);
  });
}

function engrave(W, H, draw) {
  const S = 2, c = document.createElement("canvas");
  c.width = W * S;
  c.height = H * S;
  c.style.width = `${W}px`;
  c.style.height = `${H}px`;
  const x = c.getContext("2d", { willReadFrequently: true });
  x.imageSmoothingQuality = "high";
  draw(x);
  let d;
  try { d = x.getImageData(0, 0, c.width, c.height); } catch { return c; }
  const p = d.data, w = c.width, h = c.height, n = w * h, L = new Float32Array(n), A = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    A[i] = p[i * 4 + 3] / 255;
    L[i] = (p[i * 4] * 0.3 + p[i * 4 + 1] * 0.59 + p[i * 4 + 2] * 0.11) / 255 * A[i] + 1 - A[i];
  }
  // растянуть тона, чтобы тёмные вещи не слились в пятно
  const hs = [];
  for (let i = 0; i < n; i += 7) if (A[i] > 0.6) hs.push(L[i]);
  hs.sort((a, b) => a - b);
  const lo = hs[Math.floor(hs.length * 0.04)] ?? 0, hi = hs[Math.floor(hs.length * 0.95)] ?? 1, rg = Math.max(0.18, hi - lo);
  const T = (i) => Math.max(0, Math.min(1, (L[i] - lo) / rg)), tri = (v) => Math.abs(v - 0.5) * 2;
  for (let j = 0; j < h; j++) for (let k = 0; k < w; k++) {
    const i = j * w + k, a = A[i];
    if (a < 0.03) { p[i * 4 + 3] = 0; continue; }
    const r = i + 1 < n ? i + 1 : i, u = i + w < n ? i + w : i, l = i > 0 ? i - 1 : i, o = i >= w ? i - w : i;
    const gx = T(r) * A[r] - T(l) * A[l] + A[l] - A[r], gy = T(u) * A[u] - T(o) * A[o] + A[o] - A[u];
    let ink = Math.max(0, Math.min(1, Math.hypot(gx, gy) * 2.1 - 0.22));
    ink = Math.max(ink, Math.min(1, Math.max(Math.abs(A[r] - A[l]), Math.abs(A[u] - A[o])) * 1.3));
    const t = T(i), q = ((k + j) % 7) / 7, q2 = (((k - j) % 7) + 7) % 7 / 7;
    if (t < 0.55 && tri(q) < (0.55 - t) * 1.15) ink = Math.max(ink, 0.72);
    if (t < 0.24 && tri(q2) < (0.24 - t) * 1.6) ink = Math.max(ink, 0.72);
    const g = 0.35 + 0.65 * Math.pow(t, 0.75), m = Math.max(p[i * 4], p[i * 4 + 1], p[i * 4 + 2], 1), soft = Math.min(1, m / 110);
    for (let z = 0; z < 3; z++) {
      const hue = 1 - soft * (1 - Math.pow(p[i * 4 + z] / m, 1.35));
      const col = 255 * (0.16 + 0.84 * hue) * (0.5 + 0.5 * g) * 0.82 + 255 * (0.82 + 0.18 * t) * 0.18;
      p[i * 4 + z] = col * (1 - ink) + [38, 23, 13][z] * ink;
    }
    p[i * 4 + 3] = 255 * Math.min(1, a * 1.1);
  }
  x.putImageData(d, 0, 0);
  return c;
}

const guess = new Map();
/** Где у фигуры лицо, если ГМ не указал: верх силуэта, середина по непрозрачному. */
export async function guessFace(src) {
  if (guess.has(src)) return guess.get(src);
  const art = await loadArt(src);
  let face = { m: [0.5, 0.3], h: 0.3 };
  if (art?.opaque) face = { m: [0.5, 0.42], h: 0.42 };
  else if (art) {
    const { box, w, h } = art, x = art.canvas.getContext("2d").getImageData(0, 0, w, Math.max(1, Math.round(h * 0.26))).data;
    let sum = 0, n = 0;
    for (let i = 0; i < x.length / 4; i++) if (x[i * 4 + 3] > 128) { sum += i % w; n++; }
    face = { m: [box[0] + box[2] * (n ? sum / n / w : 0.5), box[1] + box[3] * 0.235], h: box[3] * 0.28 };
  }
  guess.set(src, face);
  return face;
}
