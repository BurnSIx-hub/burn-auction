/** 🔥 Auction — тумба на сцене: плитка с флагом аукциона, щелчок по ней открывает афишу. */

import { MODULE_ID, isId } from "./logic.mjs";

export const BOARD_IMG = `modules/${MODULE_ID}/assets/board.webp`;
// Картинка — 2,9 м земли; тумба с листами — круг вокруг (0.397, 0.414) радиусом 0.27 ширины.
const SPAN_M = 2.9, PX = 0.397, PY = 0.414, PR = 0.27;

export const boardHouse = (tile) => { const id = tile?.getFlag?.(MODULE_ID, "house"); return isId(id) ? id : null; };

/** Аукцион, к которому игрок может подойти: стоит его незакрытая тумба на какой-нибудь сцене. */
export const hasBoard = (houseId) => isId(houseId) && game.scenes.some((s) => s.tiles.some((t) => !t.hidden && boardHouse(t) === houseId));

/** Сторона плитки в точках сцены: картинка — 2,9 м земли. */
function boardSize(scene) {
  const g = scene.grid, units = String(g.units ?? "").toLowerCase();
  const cellM = /^(ft|feet|фут)/.test(units) ? g.distance * 0.3048 : /^(m|м)/.test(units) ? g.distance : 1.5;
  return Math.round(g.size * SPAN_M / (cellM || 1.5));
}

/** Поставить тумбу так, чтобы сама тумба встала в точку (x, y) сцены. */
export async function placeBoard(houseId, at = canvas.stage.pivot) {
  const scene = canvas.scene;
  if (!scene || !isId(houseId)) return null;
  const size = boardSize(scene);
  const [tile] = await scene.createEmbeddedDocuments("Tile", [{
    texture: { src: BOARD_IMG }, width: size, height: size,
    x: Math.round(at.x - size * PX), y: Math.round(at.y - size * PY),
    flags: { [MODULE_ID]: { house: houseId } }
  }]);
  return tile;
}

/**
 * «Выставить тумбу»: полупрозрачная тумба идёт за курсором, щелчок по сцене ставит её.
 * Esc или правая кнопка — отмена. → Promise<TileDocument|null>
 */
export function pickBoardSpot(houseId) {
  const view = canvas.app?.view;
  if (!canvas.ready || !canvas.scene || !view || !isId(houseId)) return Promise.resolve(null);
  const size = boardSize(canvas.scene);
  const ghost = document.createElement("img");
  ghost.src = foundry.utils.getRoute(BOARD_IMG);
  ghost.className = "burn-auction-ghost";
  document.body.append(ghost);
  let last = null;
  const show = (ev = last) => {
    if (!ev) return;
    last = ev;
    const w = size * canvas.stage.scale.x, over = document.elementFromPoint(ev.clientX, ev.clientY) === view;
    Object.assign(ghost.style, { width: `${w}px`, height: `${w}px`, left: `${ev.clientX - w * PX}px`, top: `${ev.clientY - w * PY}px`, display: over ? "" : "none" });
  };
  return new Promise((done) => {
    const finish = (r) => {
      window.removeEventListener("pointermove", show, true);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key, true);
      view.removeEventListener("wheel", wheel);
      window.removeEventListener("contextmenu", menu, true);
      ghost.remove();
      done(r);
    };
    // Перехват до холста: щелчок не должен выделять и снимать выделение.
    const down = (ev) => {
      if (ev.target !== view) return;
      ev.stopPropagation();
      ev.preventDefault();
      if (ev.button === 2) return finish(null);
      if (ev.button !== 0) return;
      const p = canvas.canvasCoordinatesFromClient({ x: ev.clientX, y: ev.clientY });
      placeBoard(houseId, p).then(finish, (e) => { finish(null); throw e; });
    };
    const key = (ev) => { if (ev.key === "Escape") { ev.stopPropagation(); finish(null); } };
    const menu = (ev) => { if (ev.target === view) ev.preventDefault(); };
    const wheel = () => requestAnimationFrame(() => show());
    window.addEventListener("pointermove", show, true);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("contextmenu", menu, true);
    view.addEventListener("wheel", wheel);
  });
}

/** Тумба под курсором (не в слое плиток: там ГМ её двигает). */
function hit(ev) {
  if (!canvas.ready || !canvas.scene || canvas.activeLayer === canvas.tiles) return null;
  const p = canvas.canvasCoordinatesFromClient({ x: ev.clientX, y: ev.clientY });
  const tiles = canvas.scene.tiles.filter((t) => boardHouse(t) && (!t.hidden || game.user.isGM)).sort((a, b) => (b.elevation - a.elevation) || (b.sort - a.sort));
  for (const t of tiles) {
    const cx = t.x + t.width / 2, cy = t.y + t.height / 2, a = -Math.toRadians(t.rotation ?? 0);
    const dx = p.x - cx, dy = p.y - cy, lx = dx * Math.cos(a) - dy * Math.sin(a) + t.width / 2, ly = dx * Math.sin(a) + dy * Math.cos(a) + t.height / 2;
    if (Math.hypot(lx / t.width - PX, ly / t.height - PY) <= PR) return t;
  }
  return null;
}

/* ─────────────────────────── Листы на ветру ─────────────────────────── */

// Плитка — тумба без листов. Листы приколоты к тумбе булавками; их позы отрендерены
// в Blender (`board-papers.webp`, атлас: столбец — насколько лист задрало ветром,
// строка — насколько развернуло вокруг булавки). Фильтр на меше плитки рисует каждый
// лист в его позе: точка картинки принадлежит листу, ближайшему по углу вокруг тумбы.
// Позу каждому листу считает ветер Wild Canvas: с подветренной стороны листы задирает
// и треплет, с наветренной прижимает, боковой ветер разворачивает. Нет Wild Canvas или
// штиль — листы висят в покое. Документ не меняется: колышет каждый у себя.
export const PAPERS_IMG = `modules/${MODULE_ID}/assets/board-papers.webp`;
const WC = "burn-living-map";
/* POSES:BEGIN — пишет burn-auction-макеты/исходники/board_atlas.py */
const POSES = {"n": 14, "nd": 13, "ns": 5, "grid": 30, "rows": 31, "cell": 112, "boxes": [[0.41336, 0.13848, 0.22665], [0.20025, 0.48955, 0.23906], [0.35545, 0.11588, 0.20687], [0.3124, 0.49508, 0.25104], [0.48798, 0.29271, 0.24658], [0.13765, 0.10534, 0.2564], [0.48045, 0.4023, 0.20833], [0.22784, 0.11728, 0.21319], [0.46445, 0.19366, 0.24191], [0.08052, 0.30992, 0.21239], [0.40951, 0.47144, 0.22653], [0.16631, 0.47599, 0.2168], [0.10428, 0.19384, 0.21636], [0.0885, 0.40387, 0.25566]], "angles": [-0.9222, 1.89223, -1.29309, 1.40087, 0.00952, -2.14404, 0.4049, -1.84674, -0.40947, 3.12983, 0.97595, 2.14625, -2.65496, 2.62003], "dl": [-0.3, -0.225, -0.15, -0.075, 0.0, 0.075, 0.15, 0.225, 0.3, 0.375, 0.45, 0.525, 0.6], "sw": [-0.3, -0.15, 0, 0.15, 0.3], "os": 2.9, "geo": [[0.48123, 0.30209, 0.9222, 0.83906], [0.35723, 0.53187, 4.39096, 0.86216], [0.43524, 0.27807, 1.29309, 0.8508], [0.4177, 0.53706, 4.88232, 0.80948], [0.51601, 0.41493, -0.00952, 0.81882], [0.33333, 0.31586, 2.14404, 0.86738], [0.5208, 0.46704, 5.87828, 0.85384], [0.35966, 0.28353, 1.84674, 0.96946], [0.50245, 0.36783, 0.40947, 0.93001], [0.25765, 0.41543, 3.15336, 0.80009], [0.47246, 0.52598, 5.30724, 0.83509], [0.32537, 0.52353, 4.13693, 0.92732], [0.28035, 0.35231, 2.65496, 0.83554], [0.2858, 0.47743, 3.66315, 0.82007]]};
/* POSES:END */
const N = 14;
const PAPERS_FRAG = `
varying vec2 vTextureCoord;
uniform sampler2D uSampler, uAtlas;
uniform vec4 inputSize;
uniform vec4 outputFrame;
uniform float uAng, uND, uNS, uGrid, uRows, uCell, uOS;
uniform vec4 uGrd; // первый наклон, шаг наклона, первый разворот, шаг разворота
uniform vec3 uB[${N}];
uniform vec4 uG[${N}];
uniform float uL[${N}], uS[${N}];
vec4 cell(vec2 luv, float k) {
  if (luv.x < 0.0 || luv.y < 0.0 || luv.x > 1.0 || luv.y > 1.0) return vec4(0.0);
  luv = clamp(luv, 0.5 / uCell, 1.0 - 0.5 / uCell);
  float cy = floor((k + 0.5) / uGrid), cx = k - cy * uGrid;
  return texture2D(uAtlas, vec2((cx + luv.x) / uGrid, (cy + luv.y) / uRows));
}
// точка листа (x поперёк, z вдоль от булавки) → доля картинки при наклоне th и развороте sw
vec2 toImage(vec2 xz, float th, float sw, vec4 g) {
  float a = xz.x * cos(sw) + xz.y * sin(sw), c = -xz.x * sin(sw) + xz.y * cos(sw), r = c * sin(th);
  vec2 w = a * vec2(-sin(g.z), cos(g.z)) + r * vec2(cos(g.z), sin(g.z));
  return g.xy + vec2(w.x, -w.y) / uOS;
}
// кадр (li, si) листа i, сдвинутый так, чтобы лист лёг в точную позу: сверху жёсткий лист — аффинная картинка
vec4 posed(vec3 b, float base, vec2 xz, float li, float si, vec4 g) {
  float th = min(g.w + uGrd.x + li * uGrd.y, 1.5), sw = uGrd.z + si * uGrd.w;
  return cell((toImage(xz, th, sw, g) - b.xy) / b.z, base + si * uND + li);
}
void main() {
  vec4 col = texture2D(uSampler, vTextureCoord);
  vec2 pos = vTextureCoord * inputSize.xy + outputFrame.xy;
  // экран → доли картинки: рамка фильтра — описанный квадрат повёрнутой плитки
  float c = cos(uAng), s = sin(uAng);
  float side = outputFrame.z / (abs(c) + abs(s));
  vec2 q = pos - (outputFrame.xy + outputFrame.zw * 0.5);
  vec2 uv = vec2(c * q.x + s * q.y, -s * q.x + c * q.y) / side + 0.5;
  // каждый лист — своя рамка и своя поза; снизу вверх по высоте булавки
  for (int i = 0; i < ${N}; i++) {
    vec3 b = uB[i];
    if (uv.x < b.x || uv.y < b.y || uv.x > b.x + b.z || uv.y > b.y + b.z) continue;
    vec4 g = uG[i];
    float L = uL[i], S = uS[i];
    // точная поза → координаты на листе
    float th = min(g.w + uGrd.x + L * uGrd.y, 1.5), sw = uGrd.z + S * uGrd.w;
    vec2 d = (uv - g.xy) * uOS; d.y = -d.y;
    float t = dot(d, vec2(-sin(g.z), cos(g.z))), cc = dot(d, vec2(cos(g.z), sin(g.z))) / sin(th);
    vec2 xz = vec2(t * cos(sw) - cc * sin(sw), t * sin(sw) + cc * cos(sw));
    // четыре соседних кадра, совмещённые по листу, — свет меняется плавно, лист не двоится
    float l0 = min(floor(L), uND - 2.0), s0 = min(floor(S), uNS - 2.0), fl = L - l0, fs = S - s0;
    float k = float(i) * uND * uNS;
    vec4 p = mix(mix(posed(b, k, xz, l0, s0, g), posed(b, k, xz, l0 + 1.0, s0, g), fl),
                 mix(posed(b, k, xz, l0, s0 + 1.0, g), posed(b, k, xz, l0 + 1.0, s0 + 1.0, g), fl), fs);
    col = p + col * (1.0 - p.a);
  }
  gl_FragColor = col;
}`;

let atlas = null;
const filters = new Map(); // tile.id → PIXI.Filter

function windNow() {
  try {
    if (!game.modules.get(WC)?.active) return { force: 0, dx: 1, dy: 0 };
    const g = (k) => game.settings.get(WC, k);
    const a = (Number(g("treeWindDirection")) * Math.PI) / 180;
    return { force: g("enabled") ? Number(g("treeWind")) * Number(g("strength")) : 0, dx: Math.cos(a), dy: Math.sin(a) };
  } catch { return { force: 0, dx: 1, dy: 0 }; }
}

function phaseOf(id) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (h % 10000) / 10000 * Math.PI * 2;
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Значение → дробный номер позы в ряду отрендеренных значений. */
function slot(list, v) {
  v = clamp(v, list[0], list.at(-1));
  for (let i = 0; i < list.length - 1; i++) if (v <= list[i + 1]) return i + (v - list[i]) / (list[i + 1] - list[i]);
  return list.length - 1;
}

/** Поза листа: (wx, wy) — ветер в осях картинки с силой, ph — зерно листа. */
export function paperPose(angle, wx, wy, gust, t, ph) {
  const k = Math.hypot(wx, wy), nx = Math.cos(angle), ny = Math.sin(angle);
  if (!k) return { dl: 0, sw: 0 };
  const lee = (nx * wx + ny * wy) / k, side = (nx * wy - ny * wx) / k, g = Math.min(k, 2) * gust;
  // подветренный лист отрывает от тумбы и треплет; наветренный прижимает
  const flap = Math.sin(t * 3.6 + ph) * 0.6 + Math.sin(t * 5.8 + ph * 2.3) * 0.4;
  const dl = lee > 0 ? g * (0.14 * lee + 0.06 * (0.3 + lee) * flap) : g * 0.1 * lee;
  const sw = g * (0.09 * side + 0.03 * Math.sin(t * 1.9 + ph * 1.3));
  return { dl, sw };
}

function flutter() {
  if (!canvas.ready || !atlas || !POSES.n) return;
  const { force, dx, dy } = windNow(), t = performance.now() / 1000;
  // порыв в такт кронам Wild Canvas
  const gust = 0.65 + 0.35 * Math.sin(t * 0.21) * Math.sin(t * 0.13 + 1.3);
  const seen = new Set();
  for (const tile of canvas.tiles?.placeables ?? []) {
    const mesh = tile.mesh;
    if (!boardHouse(tile.document) || !mesh || mesh.destroyed) continue;
    seen.add(tile.id);
    let f = filters.get(tile.id);
    if (!f) {
      f = new PIXI.Filter(undefined, PAPERS_FRAG, {
        uAtlas: atlas, uAng: 0, uND: POSES.nd, uNS: POSES.ns, uGrid: POSES.grid, uRows: POSES.rows, uCell: POSES.cell, uOS: POSES.os,
        uGrd: new Float32Array([POSES.dl[0], POSES.dl[1] - POSES.dl[0], POSES.sw[0], POSES.sw[1] - POSES.sw[0]]), uG: new Float32Array(POSES.geo.flat()),
        uB: new Float32Array(POSES.boxes.flat()), uL: new Float32Array(N), uS: new Float32Array(N)
      });
      f.autoFit = false;
      f.padding = 0;
      f.resolution = canvas.app.renderer.resolution;
      f.ph = phaseOf(tile.id);
      filters.set(tile.id, f);
    }
    if (!mesh.filters?.includes(f)) mesh.filters = [...(mesh.filters ?? []), f];
    const rot = Math.toRadians(tile.document.rotation ?? 0), u = f.uniforms;
    // ветер — в оси картинки
    const wx = force * (dx * Math.cos(rot) + dy * Math.sin(rot)), wy = force * (-dx * Math.sin(rot) + dy * Math.cos(rot));
    for (let i = 0; i < POSES.n; i++) {
      const p = paperPose(POSES.angles[i], wx, wy, gust, t, f.ph + i * 2.39);
      u.uL[i] = slot(POSES.dl, p.dl);
      u.uS[i] = slot(POSES.sw, p.sw);
    }
    u.uAng = rot;
  }
  for (const id of [...filters.keys()]) if (!seen.has(id)) filters.delete(id);
}

/** Листы на всех тумбах сцены. */
export function watchPapers() {
  Hooks.on("canvasReady", async () => {
    filters.clear();
    atlas ??= await foundry.canvas.loadTexture(PAPERS_IMG).catch(() => null);
    canvas.app.ticker.remove(flutter);
    canvas.app.ticker.add(flutter);
  });
  Hooks.on("canvasTearDown", () => { filters.clear(); canvas.app?.ticker.remove(flutter); });
}

/** Слушать холст: onOpen(tile) при щелчке без протяжки. */
export function watchBoards(onOpen) {
  let down = null, over = false;
  const view = () => canvas.app?.view;
  const attach = () => {
    const v = view();
    if (!v || v.dataset.burnAuction) return;
    v.dataset.burnAuction = "1";
    v.addEventListener("pointerdown", (ev) => { down = ev.button === 0 ? { x: ev.clientX, y: ev.clientY, t: hit(ev) } : null; });
    v.addEventListener("pointerup", (ev) => {
      const d = down;
      down = null;
      if (!d?.t || ev.button !== 0 || Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 6) return;
      const t = hit(ev);
      if (t && t.id === d.t.id) onOpen(t);
    });
    v.addEventListener("pointermove", (ev) => {
      if (ev.buttons) return;
      const on = !!hit(ev);
      if (on !== over) { over = on; v.style.cursor = on ? "pointer" : ""; }
    });
  };
  Hooks.on("canvasReady", attach);
  if (globalThis.canvas?.ready) attach();
}
