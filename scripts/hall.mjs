/** 🔥 Auction — зал торгов: аукционист, лот, участники за лавкой, реплики по очереди. */

import { fmt, stepFor, SKILLS } from "./logic.mjs";
import { loadArt } from "./engrave.mjs";
import { L, LF, esc, asset, urlOf, el, openStage, stageEl, screenName, plank, fitText } from "./frame.mjs";

const HEAD = 86, MOUTH = 512;
const st = { view: null, act: null, sig: "", hints: {}, queue: Promise.resolve(), gen: 0, talker: null, pop: null, closed: false };

export const hallView = () => (screenName() === "hall" ? st.view : null);

/**
 * view: {id, lot, price, lead, phase: ready|open|sold|passed|empty|wait (игрок до начала лота), paused, figures[], auctioneer, me:{id,gold,pledged}, gm, min}
 * act: {bid(v), pass(), skill(figId, skill, ev), pledge(figId, n), gm(cmd, data), leave()}
 */
export async function openHallView(view, act, onClose) {
  const same = screenName() === "hall" && st.view?.id === view.id;
  const lotChanged = st.view?.lot?.id !== view.lot?.id || (st.view?.phase !== "ready" && view.phase === "ready");
  Object.assign(st, { view, act });
  if (!same) { st.sig = ""; st.hints = {}; build(openStage("hall", { onClose })); }
  if (lotChanged) st.hints = {};
  const host = stageEl();
  await Promise.all([figures(host), auctioneer(host)]);
  if (stageEl() !== host) return;
  paint(host, lotChanged);
}

function build(host) {
  host.innerHTML = `<img class="bg" src="${asset("hall.webp")}"><div class="auc"></div><img class="full" src="${asset("lectern.webp")}"><img class="gav" src="${asset("gavel.webp")}">
    <div class="nm"></div><div class="lotw"></div><div class="mk"></div><div class="pr"></div><div class="row"></div><img class="full" src="${asset("bench.webp")}"><div class="names"></div>
    <div class="bub"><svg viewBox="0 0 1440 810"></svg><span></span></div><div class="gold"></div><div class="bar"></div>`;
}

/* ─────────────────────────────── Фигуры ──────────────────────────────── */

const ratios = new Map();
function ratio(src) {
  if (!ratios.has(src)) ratios.set(src, new Promise((r) => {
    const im = new Image();
    im.onload = () => r((im.naturalWidth || 1) / (im.naturalHeight || 1));
    im.onerror = () => r(1);
    im.src = urlOf(src);
  }));
  return ratios.get(src);
}

async function figures(host) {
  const list = st.view.figures, sig = JSON.stringify(list.map((f) => [f.id, f.img, f.x, f.face, f.name]));
  if (sig === st.sig) return;
  st.sig = sig;
  const row = document.createElement("div"), names = document.createElement("div");
  row.className = "row";
  names.className = "names";
  for (const [i, f] of list.entries()) {
    if (f.x === null) continue;
    const ar = await ratio(f.img), h = HEAD / f.face.h, w = h * ar, dy = (i % 3) * 5 - 5;
    const art = await loadArt(f.img);
    const e = el(`<div class="p" data-id="${f.id}" style="left:${f.x}px;top:${MOUTH + dy}px;z-index:${2 + (i % 2)}"><img class="a ${edge(art)}" src="${esc(urlOf(f.img))}" style="height:${h}px;left:${-f.face.m[0] * w}px;top:${-f.face.m[1] * h}px"><div class="pad" style="left:44px;top:-66px"><img src="${asset("paddle.webp")}"><span></span></div><button type="button" class="hit" aria-label="${esc(f.name)}"></button></div>`);
    e.querySelector(".hit").addEventListener("click", () => popover(f.id));
    row.append(e);
    names.append(el(`<div class="n" data-id="${f.id}" style="left:${f.x}px"></div>`));
  }
  if (stageEl() !== host || sig !== st.sig) return;
  host.querySelector(".row").replaceWith(row);
  host.querySelector(".names").replaceWith(names);
}

/** Обрезанные краем кадра руки растворить; глухую картинку — в овал. */
const edge = (art) => (!art ? "" : art.opaque ? "box" : `${art.box[0] < 0.005 ? "el" : ""} ${art.box[0] + art.box[2] > 0.995 ? "er" : ""}`);

const mouthOf = (id) => {
  if (id === "auc") return { m: st.aucMouth ?? [563, 209], big: true };
  const i = st.view.figures.findIndex((f) => f.id === id), f = st.view.figures[i];
  if (!f) return null;
  return f.x === null ? { m: [30, 470], side: 1 } : { m: [f.x, MOUTH + (i % 3) * 5 - 5] };
};

async function auctioneer(host) {
  const a = st.view.auctioneer, box = host.querySelector(".auc"), key = JSON.stringify(a);
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  if (!a.img) { box.replaceChildren(); st.aucMouth = [585, 235]; return; }
  // голова 92 px, рот у (572, 212); низ срезает кафедра
  const ar = await ratio(a.img), h = Math.max(200, 96 / a.face.h), w = h * ar, art = await loadArt(a.img);
  const my = Math.max(212, 330 - h * (1 - a.face.m[1]));
  box.replaceChildren(el(`<img class="${edge(art)}" src="${esc(urlOf(a.img))}" style="height:${h}px;left:${572 - a.face.m[0] * w}px;top:${my - a.face.m[1] * h}px">`));
  st.aucMouth = [572, my];
}

/* ─────────────────────────────── Рисуем ──────────────────────────────── */

function paint(host, lotChanged) {
  const v = st.view, $ = (s) => host.querySelector(s);
  for (const f of v.figures) {
    const e = host.querySelector(`.p[data-id="${f.id}"]`), n = host.querySelector(`.n[data-id="${f.id}"]`);
    if (!e) continue;
    const lead = v.lead === f.id;
    e.classList.toggle("lead", lead);
    e.classList.toggle("up", lead);
    e.classList.toggle("out", !lead && (f.out || v.phase === "sold"));
    e.querySelector(".pad span").textContent = f.bid ? fmt(f.bid) : "";
    e.querySelector(".pad span").style.fontSize = f.bid > 99999 ? "20px" : "27px";
    e.querySelector(".hit").disabled = !canPop(f);
    n.classList.toggle("lead", lead);
    n.classList.toggle("out", !lead && (f.out || v.phase === "sold"));
    const hint = st.hints[f.id] ?? (v.gm && !f.pc && f.ceil !== undefined && v.phase === "open" ? `≤ ${fmt(f.ceil)}` : "") ;
    n.innerHTML = `${esc(f.name)}${hint ? ` <small>${esc(hint)}</small>` : ""}${v.me?.pledgedTo?.[f.id] ? ` <small>+${fmt(v.me.pledgedTo[f.id])}</small>` : ""}`;
    fitText(n, 190, 23, 13);
  }
  const l = v.lot;
  const wait = v.phase === "wait";
  $(".nm").classList.toggle("soon", wait);
  $(".nm").textContent = wait ? L("Soon") : l ? l.name + (l.qty > 1 ? ` × ${l.qty}` : "") : "";
  fitText($(".nm"), 262, wait ? 22 : 27, 13);
  $(".mk").textContent = l?.value ? LF("AtMerchant", { price: fmt(l.value) }) : "";
  $(".pr").textContent = l ? fmt(v.price) : "";
  $(".pr").style.fontSize = v.price > 99999 ? "32px" : "46px";
  const w = $(".lotw");
  if (lotChanged || w.dataset.id !== l?.id) {
    w.dataset.id = l?.id ?? "";
    w.dataset.img = "";
    w.classList.remove("fly");
    w.style.cssText = "";
    w.replaceChildren(...(l ? [el(`<img>`)] : []));
  }
  // мешок развязали — вещь видна
  if (l && w.dataset.img !== l.img) {
    w.dataset.img = l.img;
    w.firstElementChild.src = urlOf(l.img);
    loadArt(l.img).then((art) => { if (w.dataset.img === l.img) w.firstElementChild?.classList.toggle("box", !!art?.opaque); });
  }
  if (v.me) $(".gold").textContent = LF("Gold", { n: fmt(v.me.gold) }) + (v.me.pledged ? ` + ${fmt(v.me.pledged)}` : "");
  bar(host);
  if (st.pop && !canPop(v.figures.find((f) => f.id === st.pop))) closePop();
}

function bar(host) {
  const v = st.view, out = [], A = st.act;
  if (v.gm) {
    const g = (k, cmd, o = {}) => out.push(plank(L(k), () => A.gm(cmd), { cls: "s", ...o }));
    if (v.phase === "ready") { g("PrevLot", "prev"); g("StartLot", "start"); g("NextLot", "next"); g("CloseHall", "close"); }
    else if (v.phase === "open") { g(v.paused ? "Resume" : "Pause", "pause"); g("Hammer", "hammer", { disabled: !v.lead }); g("Withdraw", "withdraw"); }
    else { g("NextLot", "advance"); g("CloseHall", "close"); }
  } else {
    // выход — посередине: между ставками и «Пас», чтобы не съезжал
    const me = v.me && v.figures.find((f) => f.id === v.me.id), live = v.phase === "open" && me && !me.out && v.lead !== me.id && !v.own;
    if (v.phase === "open" && me) {
      const s = stepFor(v.min), money = v.me.gold + v.me.pledged;
      for (const n of v.lead ? [v.min, v.min + s, v.min + s * 4] : [v.min, v.min + s * 2, v.min + s * 4]) out.push(plank(fmt(n), () => A.bid(n), { disabled: !live || v.paused || n > money }));
      out.push(plank(L("Pass"), () => A.pass(), { disabled: !live }));
    }
    out.splice(Math.floor(out.length / 2), 0, exit());
  }
  host.querySelector(".bar").replaceChildren(...out);
}

/** Круглая бляха со стрелкой вниз: выйти из зала. Место на лавке остаётся. */
function exit() {
  const b = el(`<button type="button" class="bau-out" aria-label="${esc(L("Leave"))}" data-tooltip="${esc(L("Leave"))}" data-tooltip-direction="UP"><svg viewBox="0 0 24 24"><path d="M4 8 L12 17 L20 8"/></svg></button>`);
  b.addEventListener("click", () => st.act.leave());
  return b;
}

/* ─────────────────────────── Щелчок по фигуре ────────────────────────── */

function canPop(f) {
  const v = st.view;
  if (!f || v.phase !== "open" || f.out) return false;
  if (v.gm) return !f.pc;
  if (!v.me || f.id === v.me.id) return false;
  return f.pc ? v.me.gold > 0 : !v.me.rolled?.includes(f.id);
}

function closePop() { stageEl()?.querySelector(".pop")?.remove(); st.pop = null; }

function popover(id) {
  const was = st.pop;
  closePop();
  const v = st.view, f = v.figures.find((x) => x.id === id);
  if (was === id || !canPop(f)) return;
  st.pop = id;
  const box = el(`<div class="pop bau-nodrag" style="left:${Math.max(110, Math.min(1330, f.x))}px"></div>`);
  const add = (t, fn, o) => box.append(plank(t, (ev) => { closePop(); fn(ev); }, { cls: "s", ...o }));
  if (v.gm) { add(LF("GmBid", { price: fmt(v.min) }), () => st.act.gm("nudge", { id })); add(L("GmPass"), () => st.act.gm("drop", { id })); }
  else if (f.pc) for (const n of [10, 50, 100, 500].filter((x) => x <= v.me.gold)) add(LF("Pledge", { n: fmt(n) }), () => st.act.pledge(id, n));
  else for (const s of SKILLS) add(L(`Skill.${s}`), (ev) => st.act.skill(id, s, ev));
  stageEl().append(box);
}

export function setHint(id, text) {
  st.hints[id] = text;
  if (hallView()) paint(stageEl(), false);
}

/* ─────────────────────────────── Реплики ─────────────────────────────── */

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function shape(bub, who, text) {
  const s = mouthOf(who);
  if (!s) return false;
  const sp = bub.querySelector("span");
  sp.style.fontSize = s.big ? "28px" : "30px";
  sp.innerHTML = esc(text).replace(/\n/g, "<br>");
  sp.style.left = sp.style.top = "0";
  const [mx, my] = s.m, d = s.side ?? -1;
  let hw = sp.offsetWidth / 2 + 26;
  if (hw > 190) { sp.style.fontSize = `${Math.max(16, 28 * 190 / hw)}px`; hw = sp.offsetWidth / 2 + 26; }
  const hh = sp.offsetHeight / 2 + 17;
  let cx = mx + d * ((s.big ? 62 : 52) + hw), cy = my - (s.big ? 44 : 74);
  cx = Math.max(hw + 12, Math.min(1428 - hw, cx));
  cy = Math.max(hh + 12, cy);
  sp.style.left = `${cx}px`;
  sp.style.top = `${cy}px`;
  const tx = mx + d * (s.big ? 13 : 11), ty = my - 1, an = Math.atan2((ty - cy) / hh, (tx - cx) / hw), g = 0.3;
  const pt = (a) => { const c = Math.cos(a), n = Math.sin(a), e = 0.78; return [cx + hw * Math.sign(c) * Math.abs(c) ** e, cy + hh * Math.sign(n) * Math.abs(n) ** e]; };
  const A = pt(an - g), B = pt(an + g);
  let D = `M${A}`;
  for (let i = 1; i <= 64; i++) D += `L${pt(an - g - i * (Math.PI * 2 - 2 * g) / 64).map((v) => v.toFixed(1))}`;
  D += `Q${(B[0] * 0.45 + tx * 0.55).toFixed(1)} ${(B[1] * 0.6 + ty * 0.4).toFixed(1)} ${tx} ${ty}Q${(A[0] * 0.45 + tx * 0.55).toFixed(1)} ${(A[1] * 0.6 + ty * 0.4).toFixed(1)} ${A}Z`;
  bub.querySelector("svg").innerHTML = `<path filter="url(#bau-rough)" d="${D}" fill="#e9dcbd" stroke="#1a100a" stroke-width="3.2" stroke-linejoin="round"/>`;
  bub.style.transformOrigin = `${tx}px ${ty}px`;
  return true;
}

function mute() {
  const host = stageEl();
  host?.querySelector(".bub")?.classList.remove("on");
  host?.querySelectorAll(".p.talk").forEach((e) => e.classList.remove("talk"));
}

/** Реплика или действие от ГМа. cut — оборвать то, что звучит. */
export function cue(c) {
  if (!hallView()) return;
  if (c.t === "say") {
    const g = ++st.gen;
    mute();
    setTimeout(() => {
      const host = stageEl(), bub = host?.querySelector(".bub");
      if (g !== st.gen || !hallView() || !bub || !shape(bub, c.who, c.text)) return;
      bub.style.transition = "none";
      void bub.offsetWidth;
      bub.style.transition = "";
      bub.classList.add("on");
      host.querySelector(`.p[data-id="${c.who}"]`)?.classList.add("talk");
      setTimeout(() => { if (g === st.gen) mute(); }, c.ms);
    }, 130);
  } else if (c.t === "hush") { st.gen++; mute(); }
  else if (c.t === "strike") strike();
  else if (c.t === "fly") {
    const w = stageEl().querySelector(".lotw"), f = st.view.figures.find((x) => x.id === c.who);
    if (f) { w.classList.add("fly"); w.style.left = `${(f.x ?? 30) - 103}px`; w.style.top = "296px"; }
  }
}

async function strike() {
  const host = stageEl(), g = host.querySelector(".gav");
  g?.classList.add("hit");
  foundry.audio.AudioHelper.play({ src: asset("sounds/gavel.ogg"), volume: 0.8, channel: "interface" }, false);
  setTimeout(() => { host.classList.remove("quake"); void host.offsetWidth; host.classList.add("quake"); }, 80);
  await wait(900);
  g?.classList.remove("hit");
}
