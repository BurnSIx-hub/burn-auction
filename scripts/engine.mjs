/**
 * 🔥 Auction — ход торгов на клиенте активного ГМа.
 * Состояние живёт в памяти; игрокам уходит только viewFor(user).
 */

import {
  MODULE_ID, PHRASES, ceilingFor, openHall, placeBid, passBid, quitters, pickRival, settle, minBid, figureOf, seat,
  applySkill, rollDc, splitBill, fill, fmt, isId
} from "./logic.mjs";
import { getHouse, editHouse, loadStore } from "./store.mjs";
import { guessFace } from "./engrave.mjs";
import { lotView, purse, pay, earn, giveItem } from "./items.mjs";
import { L, LF, esc } from "./frame.mjs";
import { cue } from "./hall.mjs";

const SOCKET = `module.${MODULE_ID}`;
let S = null; // {id, idx, phase, H, figs, ceilings, gen, paused, viewers}
let onChange = () => {};

export const setEngineListener = (fn) => { onChange = fn; };
export const hallOpen = () => (S ? S.id : null);
export const isEngine = () => game.user.isGM && game.users.activeGM?.id === game.user.id;

/* ───────────────────────────── Таймеры ───────────────────────────────── */

// В фоновой вкладке обычные таймеры спят до минуты — считаем в Worker.
let worker = null, seq = 0;
const pending = new Map();
function wait(ms) {
  try {
    worker ??= (() => {
      const w = new Worker(URL.createObjectURL(new Blob(["onmessage=e=>setTimeout(()=>postMessage(e.data[0]),e.data[1])"], { type: "text/javascript" })));
      w.onmessage = (e) => { pending.get(e.data)?.(); pending.delete(e.data); };
      w.onerror = () => { for (const f of pending.values()) f(); pending.clear(); };
      return w;
    })();
    return new Promise((r) => { pending.set(++seq, r); worker.postMessage([seq, ms]); });
  } catch { return new Promise((r) => setTimeout(r, ms)); }
}
const pace = () => Number(game.settings.get(MODULE_ID, "pace")) || 1;

/* ───────────────────────────── Участники ─────────────────────────────── */

/**
 * Персонаж игрока — только свой. Поле character игрок правит сам (ядро не сверяет владельца),
 * так что чужой актёр здесь не считается: иначе ставки и «скинуться» шли бы из чужого кошелька.
 */
export const heroOf = (u) => {
  const a = u?.character;
  return a && !u.isGM && a.testUserPermission(u, "OWNER") ? a : null;
};

/** Игроки с персонажами: [{user, actor}], персонаж один раз. */
export function party({ active = true } = {}) {
  const seen = new Set(), out = [];
  for (const u of game.users) {
    const a = heroOf(u);
    if (!a || (active && !u.active) || seen.has(a.id)) continue;
    seen.add(a.id);
    out.push({ user: u, actor: a });
  }
  return out;
}

/** Картинка фигуры: subject кольца, токен, портрет. */
export function figureImg(actor) {
  const t = actor.prototypeToken, ok = (s) => typeof s === "string" && s && !s.includes("*") && !/\.(webm|mp4|m4v)$/i.test(s);
  if (t?.ring?.enabled && ok(t.ring.subject?.texture)) return t.ring.subject.texture;
  if (ok(t?.texture?.src)) return t.texture.src;
  return ok(actor.img) ? actor.img : "icons/svg/mystery-man.svg";
}

export async function pcFigure(house, actor) {
  const img = figureImg(actor), f = house.faces[actor.id];
  return { id: actor.id, pc: true, name: actor.name, dat: f?.dat || actor.name, img, face: f?.face ?? await guessFace(img) };
}
async function npcFigure(r) {
  const img = r.img || "icons/svg/mystery-man.svg";
  return { id: r.id, pc: false, name: r.name, dat: r.dat || r.name, img, face: r.face ?? await guessFace(img) };
}
async function buildFigures(house) {
  const list = [...await Promise.all(party().filter((p) => house.going[p.actor.id]).map((p) => pcFigure(house, p.actor))), ...await Promise.all(house.rivals.filter((r) => r.on).map(npcFigure))];
  return seat(list);
}

/* ───────────────────────────── Что видно ─────────────────────────────── */

const liveLots = (house) => house.lots.filter((l) => l.status === "on");
const curLot = (house) => house.lots.find((l) => l.id === S.lotId) ?? null;

export function viewFor(user) {
  if (!S) return null;
  const house = getHouse(S.id), lot = house && curLot(house);
  if (!house) return null;
  const H = S.H, me = heroOf(user);
  // Пока ГМ не начал лот, игрокам — пустой стол и «Торги скоро начнутся».
  if (!user.isGM && (!lot || S.phase === "ready")) return { ...viewFor({ isGM: true }), lot: null, price: 0, min: 0, lead: null, phase: "wait", gm: false, own: false, figures: S.figs.map((f) => ({ id: f.id, pc: f.pc, name: f.name, img: f.img, face: f.face, x: f.x, bid: 0, out: false })), me: me ? { id: me.id, gold: purse(me), pledged: 0, pledgedTo: {}, rolled: [] } : null };
  const figures = S.figs.map((f) => {
    const h = H && figureOf(H, f.id);
    return { id: f.id, pc: f.pc, name: f.name, img: f.img, face: f.face, x: f.x, bid: h?.bid ?? 0, out: h?.out ?? false, ...(user.isGM && H && !f.pc ? { ceil: H.ceilings[f.id] ?? 0 } : {}) };
  });
  return {
    id: S.id, lot: lot ? lotView(lot) : null, price: H?.price ?? lot?.start ?? 0, min: H ? minBid(H) : lot?.start ?? 0,
    lead: H?.lead ?? null, phase: lot ? S.phase : "empty", paused: S.paused, figures,
    auctioneer: S.auctioneer, gm: user.isGM,
    own: !!me && lot?.owner?.actorId === me.id,
    me: me ? { id: me.id, gold: purse(me), pledged: H ? pledgedFor(me.id) : 0, pledgedTo: H ? Object.fromEntries(Object.entries(H.pledges).map(([t, m]) => [t, m[me.id] ?? 0])) : {}, rolled: H ? Object.keys(H.rolls).filter((k) => k.startsWith(`${me.id}|`)).map((k) => k.split("|")[1]) : [] } : null
  };
}

export function push({ open = false, only = null, to = null } = {}) {
  if (!S) return;
  for (const u of game.users) {
    if (!u.active || u.id === game.user.id || (only && u.id !== only) || (to && !to.has(u.id))) continue;
    if (!open && !S.viewers.has(u.id)) continue;
    S.viewers.add(u.id);
    game.socket.emit(SOCKET, { type: "auc.hallView", open, data: viewFor(u) }, { recipients: [u.id] });
  }
  if ((!only || only === game.user.id) && !to) onChange({ open });
}

function send(c) {
  const ids = [...S.viewers].filter((id) => id !== game.user.id && game.users.get(id)?.active);
  if (ids.length) game.socket.emit(SOCKET, { type: "auc.cue", data: c }, { recipients: ids });
  cue(c);
}

const phrase = (key, data) => fill(S.phrases[key] || L(`Phrase.${key}`), data);

async function say(g, who, key, data = {}, ms = 1300) {
  if (!S || g !== S.gen) return;
  const text = phrase(key, data);
  const t = ms * Math.min(1.8, Math.max(1, text.length / 22));
  send({ t: "say", who, text, ms: t });
  await wait(t + 260);
}
async function hold(g) {
  while (S && g === S.gen && S.paused) await wait(250);
}

/* ───────────────────────────── Ход торгов ────────────────────────────── */

/** Открыть зал для всех. */
export async function openSession(houseId) {
  await loadStore({ force: true });
  const house = getHouse(houseId);
  if (!house) return false;
  if (S) closeSession();
  const a = house.auctioneer;
  S = { id: houseId, lotId: liveLots(house)[0]?.id ?? null, phase: "ready", H: null, figs: await buildFigures(house), ceilings: {}, gen: 0, paused: false, viewers: new Set(), phrases: house.phrases,
    auctioneer: { name: a.name, img: a.img, face: a.img ? a.face ?? await guessFace(a.img) : null } };
  // Зал сам открывается только у тех, кто записался «На аукцион».
  const to = new Set(party().filter((p) => house.going[p.actor.id]).map((p) => p.user.id));
  push({ open: true, to });
  onChange({ open: true });
  return true;
}

export function closeSession() {
  if (!S) return;
  const ids = game.users.filter((u) => u.active && u.id !== game.user.id).map((u) => u.id);
  if (ids.length) game.socket.emit(SOCKET, { type: "auc.hallClosed" }, { recipients: ids });
  S.gen++;
  S = null;
  onChange({ closed: true });
}

export function joinHall(user) {
  if (!S) return false;
  S.viewers.add(user.id);
  push({ open: true, only: user.id });
  return true;
}
export const leaveHall = (userId) => S?.viewers.delete(userId);

/** Перечитать дом, если ГМ его правил во время торгов. */
export async function refreshHall() {
  if (!S) return;
  const house = getHouse(S.id);
  if (!house) return closeSession();
  S.phrases = house.phrases;
  const a = house.auctioneer;
  S.auctioneer = { name: a.name, img: a.img, face: a.img ? a.face ?? await guessFace(a.img) : null };
  if (!S) return;
  if (S.phase !== "open") {
    if (!curLot(house) || (S.phase === "ready" && curLot(house).status !== "on")) S.lotId = liveLots(house)[0]?.id ?? null;
    const figs = await buildFigures(house);
    if (!S) return;
    if (S.phase === "ready") { S.figs = figs; S.H = null; }
  }
  push();
}

function go(d) {
  const house = getHouse(S.id), list = liveLots(house);
  if (!list.length) { S.lotId = null; S.phase = "ready"; S.H = null; return; }
  const i = list.findIndex((l) => l.id === S.lotId);
  S.lotId = list[((i < 0 ? 0 : i + d) + list.length) % list.length].id;
  S.phase = "ready";
  S.H = null;
}

async function startLot() {
  const house = getHouse(S.id), lot = curLot(house);
  if (!lot || lot.status !== "on") return;
  const s0 = S, figs = await buildFigures(house);
  // Пока собирались фигуры, ГМ мог перелистнуть лот или закрыть зал: торг по старому лоту продал бы новый.
  if (S !== s0 || S.phase !== "ready" || S.lotId !== lot.id) return;
  S.figs = figs;
  const ceil = (S.ceilings[lot.id] ??= Object.fromEntries(house.rivals.filter((r) => r.on).map((r) => [r.id, ceilingFor(r, lot)])));
  S.H = openHall(lot, S.figs, ceil);
  // Хозяин своего лота не торгуется.
  if (lot.owner) { const f = figureOf(S.H, lot.owner.actorId); if (f) f.out = true; }
  S.phase = "open";
  S.paused = false;
  const g = ++S.gen, name = lotView(lot).name;
  push();
  await say(g, "auc", "open", { lot: name, price: fmt(lot.start) }, 1500);
  await say(g, "auc", "start", { lot: name, price: fmt(lot.start) }, 1400);
  run(g, true);
}

function bidNow(id, amount) {
  if (!S?.H || S.phase !== "open" || !placeBid(S.H, id, amount)) return false;
  const g = ++S.gen;
  push();
  run(g, false);
  return true;
}

/** Круг: реплика, отказы, ставка соперника или счёт до молотка. */
async function run(g, quiet) {
  const alive = () => S && g === S.gen && S.H && S.phase === "open";
  // зал могли закрыть, пока звучала реплика перед run
  if (!alive()) return;
  try {
    const H = S.H, k = pace();
    if (!quiet && H.lead) {
      await say(g, H.lead, "bid", { price: fmt(H.price) }, 1200);
      await say(g, "auc", "call", { price: fmt(H.price) }, 1300);
    }
    if (!alive()) return;
    for (const q of quitters(H).slice(0, 2)) {
      if (!alive()) return;
      passBid(H, q.id);
      await say(g, q.id, "pass", {}, 900);
      if (alive()) push();
    }
    if (!alive()) return;
    const natures = Object.fromEntries(getHouse(S.id).rivals.map((r) => [r.id, r.nature]));
    const d = pickRival(H, natures), at = d ? (H.lead ? d.at : Math.min(1, d.at)) : 9;
    const hush = !H.figures.some((f) => f.pc && !f.out); // игроки вышли — NPC торгуются быстрее
    const base = (hush ? 0.6 : 1) * k;
    await wait((H.lead ? 1100 : 3200) * base + Math.random() * 900 * base);
    for (let i = 0; i < 4; i++) {
      await hold(g);
      if (!alive()) return;
      if (i === at) { if (bidNow(d.id, d.amount)) return; }
      if (i === 3) break;
      if (i === 2) send({ t: "strike" });
      await say(g, "auc", ["one", "two", "three"][i], { price: fmt(H.price) }, i === 2 ? 900 : 1000);
      if (i < 2) await wait(900 * base);
    }
    if (alive()) await finish(g);
  } catch (e) {
    console.error(`${MODULE_ID}`, e);
    ui.notifications.error(LF("GmError", { error: e.message }));
  }
}

async function finish(g) {
  const H = S.H, lotId = S.lotId;
  H.phase = "sold";
  S.phase = "sold";
  push();
  const res = await editHouse(S.id, (h) => conclude(h, lotId, H));
  if (!S) return;
  if (!res?.sold) {
    S.phase = "passed";
    H.lead = null;
    push();
    await say(g, "auc", "nobody", {}, 1800);
  } else {
    const f = figureOf(H, res.id);
    push();
    send({ t: "fly", who: res.id });
    await say(g, "auc", "sold", { name: f.dat || f.name, price: fmt(res.price), lot: res.lotName }, 2600);
    if (game.settings.get(MODULE_ID, "chat")) await ChatMessage.create({ content: `<div class="burn-auction-chat">${esc(LF("ChatSold", { lot: res.lotName, name: f.name, price: fmt(res.price) }))}</div>` });
  }
}

/** Деньги, вещь и отметка лота. Исключение отменяет запись в файл. */
async function conclude(house, lotId, H) {
  const lot = house.lots.find((l) => l.id === lotId);
  if (!lot || lot.status !== "on") return { sold: false };
  const res = settle(H, lot);
  const back = lot.owner?.consignId ? house.consigned.find((c) => c.id === lot.owner.consignId) : null;
  if (res.sold && res.pc) {
    const actor = game.actors.get(res.id);
    const pledges = Object.entries(H.pledges[res.id] ?? {}).map(([id, n]) => [id, Math.min(n, purse(game.actors.get(id)))]);
    const bill = actor && splitBill(res.price, res.id, purse(actor), pledges);
    if (!bill) { res.sold = false; ui.notifications.warn(LF("NoMoneyGm", { name: res.name })); }
    else {
      const paid = [];
      try {
        for (const [id, n] of Object.entries(bill)) {
          if (!await pay(game.actors.get(id), n)) throw new Error(L("NoMoney"));
          paid.push([id, n]);
        }
        await giveItem(actor, lot.data, lot.qty);
      } catch (e) {
        for (const [id, n] of paid) await earn(game.actors.get(id), n);
        throw e;
      }
    }
  }
  if (!res.sold) {
    lot.status = "passed";
    if (back) { back.status = "unsold"; back.price = 0; }
    return { sold: false };
  }
  lot.status = "sold";
  lot.soldTo = res.name;
  lot.soldFor = res.price;
  if (back) { back.status = "sold"; back.price = res.price; }
  if (!res.pc) { const r = house.rivals.find((x) => x.id === res.id); if (r) r.spent += res.price; }
  return { ...res, lotName: lotView(lot).name };
}

/* ───────────────────────────── Команды ГМа ───────────────────────────── */

export async function gmCommand(cmd, data = {}) {
  if (!S) return;
  const H = S.H;
  if (cmd === "close") return closeSession();
  if (cmd === "start" && S.phase === "ready") return startLot();
  if ((cmd === "prev" || cmd === "next") && S.phase === "ready") { go(cmd === "next" ? 1 : -1); return push(); }
  if (cmd === "advance" && ["sold", "passed"].includes(S.phase)) {
    const h = getHouse(S.id), figs = await buildFigures(h);
    if (!S) return;
    S.figs = figs;
    S.gen++;
    send({ t: "hush" });
    go(0);
    return push();
  }
  if (S.phase !== "open" || !H) return;
  if (cmd === "pause") { S.paused = !S.paused; return push(); }
  if (cmd === "withdraw") {
    S.gen++;
    send({ t: "hush" });
    S.phase = "ready";
    S.H = null;
    return push();
  }
  if (cmd === "hammer" && H.lead) {
    const g = ++S.gen;
    S.paused = false;
    send({ t: "strike" });
    return finish(g);
  }
  if (cmd === "nudge") {
    const f = figureOf(H, data.id);
    if (!f || f.pc || f.out || H.lead === f.id) return;
    S.paused = false;
    const v = minBid(H);
    H.ceilings[f.id] = Math.max(H.ceilings[f.id] ?? 0, v);
    return void bidNow(f.id, v);
  }
  if (cmd === "drop" && passBid(H, data.id)) {
    const g = ++S.gen;
    push();
    await say(g, data.id, "pass", {}, 900);
    run(g, true);
  }
}

/* ───────────────────────────── Игроки ────────────────────────────────── */

const pledgedFor = (id) => Object.entries(S.H?.pledges[id] ?? {}).reduce((s, [from, n]) => s + Math.min(n, purse(game.actors.get(from))), 0);

export function playerBid(user, amount) {
  const a = heroOf(user);
  if (!a || !S?.H || S.paused || !S.viewers.has(user.id)) return false;
  if (Number(amount) > purse(a) + pledgedFor(a.id)) return "NoMoney";
  return bidNow(a.id, Number(amount)) || "Outbid";
}

export async function playerPass(user) {
  const a = heroOf(user);
  if (!a || !S?.H || !passBid(S.H, a.id)) return;
  const g = ++S.gen;
  push();
  await say(g, a.id, "pass", {}, 900);
  run(g, true);
}

/** Скинуться: обещание золота другому герою на этот лот. */
export function playerPledge(user, to, n) {
  const a = heroOf(user), f = S?.H && figureOf(S.H, to), v = Math.round(Number(n));
  if (!a || !f?.pc || f.id === a.id || f.out || S.phase !== "open" || !(v > 0) || S.H.lead === a.id) return false;
  const m = (S.H.pledges[to] ??= {});
  m[a.id] = Math.min(purse(a), (m[a.id] ?? 0) + v);
  push();
  return true;
}

/** → {ok, hint?} или null. */
export function playerSkill(user, rivalId, skill, total) {
  const a = heroOf(user), f = S?.H && figureOf(S.H, rivalId);
  if (!a || !f || f.pc || f.out || S.phase !== "open" || !isId(rivalId)) return null;
  const house = getHouse(S.id), r = house?.rivals.find((x) => x.id === rivalId);
  if (!r) return null;
  const res = applySkill(S.H, r, a.id, skill, total, rollDc(house, r));
  if (res) push();
  return res && { ...res, name: f.name, skill };
}

export const _debug = { get S() { return S; }, PHRASES };
