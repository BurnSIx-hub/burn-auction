/** 🔥 Auction — окно: сцена 1440×810, которую тянут и растягивают, и общие детали. */

import { MODULE_ID } from "./logic.mjs";

export const L = (k) => game.i18n.localize(`BURNAUC.${k}`);
export const LF = (k, d) => game.i18n.format(`BURNAUC.${k}`, d);
export const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));
export const asset = (f) => foundry.utils.getRoute(`modules/${MODULE_ID}/assets/${f}`);
export const urlOf = (src) => (/^(https?:|data:|blob:|\/)/i.test(src ?? "") ? src : foundry.utils.getRoute(src || "icons/svg/mystery-man.svg"));

const W = 1440, H = 810;
const cur = { root: null, stage: null, screen: null, onClose: null };

export function registerFrame() {
  game.settings.register(MODULE_ID, "frame", { scope: "client", config: false, type: Object, default: {} });
}

export const screenName = () => cur.screen;
export const stageEl = () => cur.stage;

function layout() {
  if (!cur.root) return;
  const f = game.settings.get(MODULE_ID, "frame") ?? {};
  const maxW = Math.min(window.innerWidth * 0.98, window.innerHeight * 0.97 * W / H);
  const w = Math.max(420, Math.min(maxW, Number(f.w) || Math.min(1440, maxW * 0.94)));
  const h = w * H / W;
  const x = Number.isFinite(f.x) ? f.x : (window.innerWidth - w) / 2, y = Number.isFinite(f.y) ? f.y : (window.innerHeight - h) / 2;
  Object.assign(cur.root.style, {
    width: `${w}px`, height: `${h}px`,
    left: `${Math.max(-w * 0.7, Math.min(window.innerWidth - w * 0.3, x))}px`,
    top: `${Math.max(0, Math.min(window.innerHeight - 60, y))}px`
  });
  cur.stage.style.transform = `scale(${w / W})`;
}

const save = (patch) => game.settings.set(MODULE_ID, "frame", { ...(game.settings.get(MODULE_ID, "frame") ?? {}), ...patch });

/** Открыть экран: пустая сцена с классом экрана. Прежний экран закрывается. */
export function openStage(screen, { onClose = null } = {}) {
  if (cur.screen !== screen) cur.onClose?.();
  if (!cur.root) {
    const root = document.createElement("div");
    root.id = "burn-auction";
    root.innerHTML = `<svg width="0" height="0" style="position:absolute"><filter id="bau-rough" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="2" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="4"/></filter><filter id="bau-worn" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".11" numOctaves="3" seed="8" result="n"/><feColorMatrix in="n" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -7 5.1" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/></filter></svg><div class="bau-stage"></div><button type="button" class="bau-x"></button><div class="bau-grip"></div>`;
    document.body.append(root);
    cur.root = root;
    root.querySelector(".bau-x").addEventListener("click", closeStage);
    drag(root);
    grip(root.querySelector(".bau-grip"));
    root.addEventListener("pointerdown", () => { root.style.zIndex = String(++foundry.applications.api.ApplicationV2._maxZ || 100); });
  }
  cur.root.querySelector(".bau-x").setAttribute("aria-label", L("Close"));
  const fresh = document.createElement("div");
  fresh.className = `bau-stage bau-${screen}`;
  cur.root.querySelector(".bau-stage").replaceWith(fresh);
  Object.assign(cur, { stage: fresh, screen, onClose });
  layout();
  return fresh;
}

export function closeStage() {
  if (!cur.root) return;
  const f = cur.onClose;
  cur.root.remove();
  Object.assign(cur, { root: null, stage: null, screen: null, onClose: null });
  f?.();
}

function drag(root) {
  let d = null;
  root.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || ev.target.closest("button, input, select, textarea, a, label, .bau-grip, .bau-nodrag")) return;
    d = { id: ev.pointerId, x: ev.clientX - root.offsetLeft, y: ev.clientY - root.offsetTop, sx: ev.clientX, sy: ev.clientY, on: false };
  });
  root.addEventListener("pointermove", (ev) => {
    if (!d || ev.pointerId !== d.id) return;
    if (!d.on) {
      if (Math.hypot(ev.clientX - d.sx, ev.clientY - d.sy) < 5) return;
      d.on = true;
      try { root.setPointerCapture(d.id); } catch { /* указатель отпущен */ }
    }
    root.style.left = `${ev.clientX - d.x}px`;
    root.style.top = `${Math.max(0, ev.clientY - d.y)}px`;
  });
  const end = () => { if (d?.on) save({ x: root.offsetLeft, y: root.offsetTop }); d = null; };
  root.addEventListener("pointerup", end);
  root.addEventListener("pointercancel", end);
}

function grip(el) {
  let d = null;
  el.addEventListener("pointerdown", (ev) => {
    ev.stopPropagation();
    d = { x: ev.clientX, w: cur.root.offsetWidth };
    el.setPointerCapture(ev.pointerId);
  });
  el.addEventListener("pointermove", (ev) => {
    if (!d) return;
    const w = Math.max(420, Math.min(window.innerWidth * 0.98, window.innerHeight * 0.97 * W / H, d.w + ev.clientX - d.x));
    cur.root.style.width = `${w}px`;
    cur.root.style.height = `${w * H / W}px`;
    cur.stage.style.transform = `scale(${w / W})`;
  });
  el.addEventListener("pointerup", () => { if (d) save({ w: cur.root.offsetWidth, x: cur.root.offsetLeft, y: cur.root.offsetTop }); d = null; });
}

window.addEventListener("resize", layout);

/** Доска-кнопка. */
export function plank(text, fn, { disabled = false, sel = false, cls = "" } = {}) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = `bau-k${sel ? " sel" : ""}${cls ? ` ${cls}` : ""}`;
  b.textContent = text;
  const room = /\bw\b/.test(cls) ? 20 : /\bs\b/.test(cls) ? 14 : 13;
  if (text.length > room) b.style.fontSize = `${Math.max(13, Math.floor((/\bs\b/.test(cls) ? 20 : 23) * room / text.length))}px`;
  b.disabled = disabled;
  b.addEventListener("click", fn);
  return b;
}

/** Элемент по html. */
export function el(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

/** Подогнать кегль, чтобы строка влезла. */
export function fitText(node, max, from, min = 12) {
  node.style.fontSize = `${from}px`;
  const w = textWidth(node);
  if (w > max) node.style.fontSize = `${Math.max(min, Math.floor(from * max / w * 2) / 2)}px`;
}
/** Ужать строку из нескольких частей разного кегля, сохранив соотношение. gap — просвет между ними, он не сжимается. */
export function fitParts(node, max, gap) {
  const w = textWidth(node), g = gap * (node.children.length - 1);
  if (w <= max) return;
  for (const c of node.children) c.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(c).fontSize) * (max - g) / (w - g) * 2) / 2}px`;
}
/** Ширина строки в точках сцены. */
export function textWidth(node) {
  const k = (cur.stage?.getBoundingClientRect().width || W) / W, r = document.createRange();
  r.selectNodeContents(node);
  return r.getBoundingClientRect().width / k;
}

export const INK = "#26170d";
export const RING = `<svg class="ring" viewBox="0 0 202 166" preserveAspectRatio="none"><path d="M28 24C70-6 168-4 190 44C208 96 178 156 104 160C34 164-6 128 5 72C10 40 34 18 74 8"/></svg>`;
const dia = (x, y) => `<path d="M${x} ${y - 5}l7 5-7 5-7-5z" fill="${INK}" stroke="none"/>`;
export const rule = (a, b, y) => `<path d="M${a} ${y}H${b}" stroke-width="1"/>${dia((a + b) / 2, y)}`;
export const coin = (x, y, r) => `<g transform="translate(${x} ${y})" stroke="${INK}"><circle r="${r}" stroke-width="${r * 0.147}"/><circle r="${r * 0.79}" stroke-width="1.2"/><path d="M${-r * 0.44} ${-r * 0.44}L${r * 0.44} ${r * 0.44}M${r * 0.44} ${-r * 0.44}L${-r * 0.44} ${r * 0.44}" stroke-width="${r * 0.206}"/></g>`;
/** Печатная рамка листа. */
export function printFrame(w, h, headY, extra = "") {
  let s = `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" stroke-width="4"/><rect x="9" y="9" width="${w - 18}" height="${h - 18}" stroke-width="1.3"/>`;
  for (const [x, y, a, b] of [[9, 9, 1, 1], [w - 9, 9, -1, 1], [9, h - 9, 1, -1], [w - 9, h - 9, -1, -1]]) {
    s += `<path d="M${x + a * 26} ${y}Q${x + a * 24} ${y + b * 24} ${x} ${y + b * 26}" stroke-width="1.3"/><circle cx="${x + a * 9}" cy="${y + b * 9}" r="3.4" fill="${INK}" stroke="none"/>`;
  }
  s += `<path d="M28 ${headY}H${w - 28}" stroke-width="3"/><path d="M28 ${headY + 5}H${w - 28}" stroke-width="1.2"/>${extra}`;
  return `<svg class="fr" viewBox="0 0 ${w} ${h}">${s}</svg>`;
}
