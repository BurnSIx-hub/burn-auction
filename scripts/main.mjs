/**
 * 🔥 Auction — городские торги.
 *
 * Игрок просит показать экран, клиент активного ГМа собирает для него только
 * видимое и всё решает сам: ставки, броски, деньги, вещи.
 */

import { MODULE_ID, normalizeConsign, valueOf, isUnident, commissionOf, fmt, isId } from "./logic.mjs";
import { loadStore, getHouse, editHouse } from "./store.mjs";
import { lotView, purse, earn, giveItem, takeOne, typeLine } from "./items.mjs";
import { guessFace } from "./engrave.mjs";
import { L, LF, esc, registerFrame, closeStage, screenName } from "./frame.mjs";
import { openPoster, posterView } from "./poster.mjs";
import { openSell, sellView } from "./sell.mjs";
import { openHallView, hallView, cue, setHint } from "./hall.mjs";
import { openBook, refreshBook, managerOpen, dropData } from "./manager.mjs";
import * as E from "./engine.mjs";
import { watchBoards, watchPapers, boardHouse, hasBoard, placeBoard, pickBoardSpot } from "./board.mjs";

const SOCKET = `module.${MODULE_ID}`;
const published = () => game.settings.get(MODULE_ID, "published")?.id ?? null;
const fail = (e) => { console.error(MODULE_ID, e); ui.notifications.error(LF("GmError", { error: e.message })); };

/* ═══════════════════════════ Игрок → ГМ ═════════════════════════════════ */

function send(type, data = {}) {
  const gm = game.users.activeGM;
  if (!gm) return void ui.notifications.warn(L("NoGM"));
  if (gm.id === game.user.id) return void onSocket({ type, ...data }, game.user.id);
  game.socket.emit(SOCKET, { type, ...data }, { recipients: [gm.id] });
}
/** ГМ → один пользователь (и самому себе). */
function reply(userId, msg) {
  if (userId === game.user.id) return onClient(msg);
  game.socket.emit(SOCKET, msg, { recipients: [userId] });
}
const note = (userId, key, data = {}) => reply(userId, { type: "auc.note", key, data });

/* ═══════════════════════════ Сборка экранов (ГМ) ════════════════════════ */

/** Игроку доступен вывешенный аукцион и любой, чья тумба стоит на сцене. */
const reachable = (id) => isId(id) && (id === published() || hasBoard(id));

async function buildPoster(user, id) {
  const house = getHouse(id);
  if (!house) return null;
  const faces = [];
  for (const { actor } of E.party()) {
    const img = E.figureImg(actor);
    faces.push({ id: actor.id, name: actor.name, img, face: house.faces[actor.id]?.face ?? await guessFace(img), going: !!house.going[actor.id] });
  }
  const me = E.heroOf(user);
  return { id: house.id, name: house.name, when: house.when, lots: house.lots.filter((l) => l.status !== "passed" && l.shown).map(lotView), faces, me: me ? { id: me.id } : null, going: me ? !!house.going[me.id] : false, gm: user.isGM, hall: E.hallOpen() === house.id };
}
let posterId = null;

function buildSell(user, id) {
  const house = getHouse(id), actor = E.heroOf(user);
  if (!house || !actor) return null;
  return {
    id: house.id, name: house.name, commission: house.commission, actorId: actor.id, gold: purse(actor),
    consigned: house.consigned.filter((c) => c.actorId === actor.id).map((c) => ({ id: c.id, name: c.data.name, img: c.data.img, type: typeLine(c.data), value: c.value, reserve: c.reserve, status: c.status, price: c.price }))
  };
}

/** Кто что смотрит: userId → id аукциона. */
const watchers = { poster: new Map(), sell: new Map() };
const sellHouse = (user) => watchers.sell.get(user.id) ?? published();

async function pushPoster({ open = false } = {}) {
  for (const u of game.users) {
    if (!u.active || u.isGM) continue;
    const id = watchers.poster.get(u.id) ?? (open ? published() : null);
    if (!id) continue;
    const data = await buildPoster(u, id);
    watchers.poster.set(u.id, id);
    if (data) reply(u.id, { type: "auc.posterView", open, data });
  }
  if (game.user.isGM && posterView()) showPoster(await buildPoster(game.user, posterId ?? published()));
}
function pushSell(userId = null, extra = {}) {
  for (const u of game.users) {
    if (!u.active || u.isGM || (userId ? u.id !== userId : !watchers.sell.has(u.id))) continue;
    const data = buildSell(u, sellHouse(u));
    if (data) reply(u.id, { type: "auc.sellView", data, ...extra });
  }
}

/** ГМ поправил дом в книге. */
async function houseChanged() {
  await pushPoster();
  pushSell();
  await E.refreshHall();
}

/* ═══════════════════════════ Обработчики (ГМ) ═══════════════════════════ */

const handlers = {
  "auc.poster": async (msg, user) => {
    await loadStore();
    let id = published();
    if (typeof msg.board === "string") {
      const t = fromUuidSync(msg.board, { strict: false });
      id = t?.documentName === "Tile" && !t.hidden ? boardHouse(t) : null;
    } else if (reachable(msg.house)) id = msg.house;
    const data = id && await buildPoster(user, id);
    if (!data) return note(user.id, "NoAuction");
    watchers.poster.set(user.id, id);
    reply(user.id, { type: "auc.posterView", open: true, data });
  },
  "auc.sell": async (msg, user) => {
    await loadStore();
    const id = reachable(msg.house) ? msg.house : published();
    const data = buildSell(user, id);
    if (!data) return note(user.id, E.heroOf(user) ? "NoAuction" : "NeedCharacter");
    watchers.sell.set(user.id, id);
    reply(user.id, { type: "auc.sellView", open: true, data });
  },
  /** «На аукцион»: место на лавке; зал открыт — сразу туда. */
  "auc.join": async (msg, user) => {
    const a = E.heroOf(user);
    if (!a) return note(user.id, "NeedCharacter");
    if (!reachable(msg.house)) return note(user.id, "NoAuction");
    if (!getHouse(msg.house)?.going[a.id]) await editHouse(msg.house, (h) => { h.going[a.id] = true; });
    if (E.hallOpen() === msg.house) { await E.refreshHall(); E.joinHall(user); }
    else note(user.id, "Soon");
    await pushPoster();
  },
  "auc.consign": async (msg, user) => {
    // Дом — тот, чью расписку видит игрок: после перезагрузки ГМа список «кто что смотрит» пуст,
    // и без этого вещь ушла бы на вывешенный аукцион. Сдать можно только туда, куда игрок может подойти.
    if (isId(msg.house)) watchers.sell.set(user.id, msg.house);
    const actor = E.heroOf(user), item = actor?.items.get(String(msg.item));
    const reserve = Math.round(Number(msg.reserve));
    if (!item || isUnident(item) || item.system.container || !(reserve >= 1 && reserve < 1e9) || !reachable(sellHouse(user)) || !getHouse(sellHouse(user))) return refuse(user);
    if (item.type === "container" && item.system.contents?.size) return refuse(user);
    if (!["weapon", "equipment", "consumable", "tool", "loot", "container"].includes(item.type) || !(Number(item.system.quantity ?? 1) > 0)) return refuse(user);
    if (busy.has(item.uuid)) return;
    busy.add(item.uuid);
    try {
      const data = item.toObject();
      data.system.quantity = 1;
      const c = normalizeConsign({ actorId: actor.id, who: actor.name, data, value: valueOf(data), reserve });
      const ok = await editHouse(sellHouse(user), (h) => { h.consigned.push(c); return true; });
      if (!ok) return refuse(user);
      try { await takeOne(item); } catch (e) {
        await editHouse(sellHouse(user), (h) => { h.consigned = h.consigned.filter((x) => x.id !== c.id); });
        throw e;
      }
      pushSell(user.id, { stamp: c.id });
      refreshBook();
    } finally { busy.delete(item.uuid); }
  },
  "auc.back": async (msg, user) => {
    if (isId(msg.house)) watchers.sell.set(user.id, msg.house);
    const actor = E.heroOf(user);
    await editHouse(sellHouse(user), async (h) => {
      const c = h.consigned.find((x) => x.id === msg.id && x.actorId === actor?.id);
      if (!c || !["held", "unsold"].includes(c.status)) return null;
      await giveItem(actor, c.data, 1);
      h.consigned = h.consigned.filter((x) => x !== c);
      h.lots = h.lots.filter((l) => l.owner?.consignId !== c.id);
      return true;
    });
    pushSell(user.id);
    refreshBook();
  },
  "auc.collect": async (msg, user) => {
    if (isId(msg.house)) watchers.sell.set(user.id, msg.house);
    const actor = E.heroOf(user);
    await editHouse(sellHouse(user), async (h) => {
      const c = h.consigned.find((x) => x.id === msg.id && x.actorId === actor?.id);
      if (!c || c.status !== "sold") return null;
      await earn(actor, c.price - commissionOf(c.price, h.commission));
      h.consigned = h.consigned.filter((x) => x !== c);
      return true;
    });
    pushSell(user.id);
    refreshBook();
  },
  "auc.leave": (msg, user) => {
    E.leaveHall(user.id);
  },
  "auc.bid": (msg, user) => { const r = E.playerBid(user, msg.v); if (typeof r === "string") { note(user.id, r); E.push({ only: user.id }); } },
  "auc.pass": (msg, user) => E.playerPass(user),
  "auc.pledge": (msg, user) => { E.playerPledge(user, String(msg.to), msg.n); },
  "auc.skill": (msg, user) => {
    const r = E.playerSkill(user, String(msg.id), String(msg.skill), msg.total);
    if (!r) return;
    const text = r.skill === "ins" ? (!r.ok ? L("InsFail") : r.hint ? LF("InsHint", { n: fmt(r.hint) }) : L("InsNone")) : L(`${r.skill === "per" ? "Per" : "Itm"}${r.ok ? "Ok" : "Fail"}`);
    reply(user.id, { type: "auc.hint", id: msg.id, text, name: r.name });
  }
};
const busy = new Set();
const refuse = (user) => { note(user.id, "CantSell"); pushSell(user.id); };

/* ═══════════════════════════ Клиент ═════════════════════════════════════ */

const posterAct = {
  join: (house) => send("auc.join", { house }), sell: (house) => send("auc.sell", { house }),
  book: () => book(posterId), openHall: () => startHall(posterId ?? published()).catch(fail)
};
const showPoster = (data) => data && openPoster(data, posterAct);
const sellAct = {
  consign: (item, reserve) => send("auc.consign", { item, reserve, house: sellView()?.id }),
  back: (id) => send("auc.back", { id, house: sellView()?.id }), collect: (id) => send("auc.collect", { id, house: sellView()?.id }),
  poster: () => send("auc.poster", { house: sellView()?.id }), typeLine
};
const hallAct = {
  bid: (v) => send("auc.bid", { v }), pass: () => send("auc.pass"), pledge: (to, n) => send("auc.pledge", { to, n }),
  leave: () => closeStage(),
  gm: (cmd, data) => (E.isEngine() ? E.gmCommand(cmd, data).catch(fail) : ui.notifications.warn(L("OnlyActiveGM"))),
  skill: async (id, skill, ev) => {
    const actor = game.user.character;
    if (!actor?.rollSkill) return;
    const rolls = await actor.rollSkill({ skill, event: ev }, {}, {});
    const roll = Array.isArray(rolls) ? rolls[0] : rolls;
    if (roll) send("auc.skill", { id, skill, total: roll.total });
  }
};
const showHall = (data) => data && openHallView(data, hallAct, () => send("auc.leave"));

function onClient(msg) {
  if (msg.type === "auc.posterView") { if (msg.open || posterView()) showPoster(msg.data); }
  else if (msg.type === "auc.sellView") { if (msg.open || sellView()) openSell(msg.data, sellAct, { stamp: msg.stamp }); }
  else if (msg.type === "auc.hallView") { if (msg.data && (msg.open || hallView())) showHall(msg.data); }
  else if (msg.type === "auc.cue") cue(msg.data);
  else if (msg.type === "auc.hint") { setHint(msg.id, msg.text); ui.notifications.info(`${msg.name}: ${msg.text}`); }
  else if (msg.type === "auc.hallClosed") { if (hallView()) closeStage(); }
  else if (msg.type === "auc.note") ui.notifications.warn(LF(`Note.${msg.key}`, msg.data ?? {}));
}

/** senderId подставляет сервер, подделать его клиент не может. */
function onSocket(msg, senderId) {
  if (typeof msg?.type !== "string" || !msg.type.startsWith("auc.")) return;
  const user = game.users.get(senderId);
  if (handlers[msg.type]) {
    if (!E.isEngine() || !user) return;
    return void Promise.resolve().then(() => handlers[msg.type](msg, user)).catch((e) => { fail(e); note(senderId, "Error"); });
  }
  if (!user?.isGM) return;
  if (msg.type === "auc.storeChanged") { if (game.user.isGM) loadStore({ force: true }).then(() => refreshBook()).catch(fail); return; }
  onClient(msg);
}

/* ═══════════════════════════ ГМ ═════════════════════════════════════════ */

async function publish(id) {
  const house = id ? getHouse(id) : null;
  await game.settings.set(MODULE_ID, "published", house ? { id: house.id, name: house.name } : {});
  if (house) {
    if (game.settings.get(MODULE_ID, "chat")) await ChatMessage.create({ content: `<div class="burn-auction-chat"><b>${esc(house.name)}</b>${house.when ? `<span>${esc(house.when)}</span>` : ""}<button type="button" data-burn-auction="poster">${esc(L("OpenPoster"))}</button></div>` });
    await pushPoster({ open: true });
  } else watchers.poster.clear();
  refreshBook();
}

/** Открыть зал; уже открыт этот же — просто показать. */
async function startHall(id) {
  if (!E.isEngine()) return ui.notifications.warn(L("OnlyActiveGM"));
  if (E.hallOpen() === id) return showHall(E.viewFor(game.user));
  await E.openSession(id);
}

const bookAct = { publish: (id) => publish(id).catch(fail), published, hall: (id) => startHall(id).catch(fail), changed: () => houseChanged(), board: (id) => setBoard(id).catch(fail) };

/** Книга уходит, ГМ щёлкает по сцене, книга возвращается. */
async function setBoard(id) {
  if (!canvas.ready || !canvas.scene) return ui.notifications.warn(L("NoScene"));
  closeStage();
  ui.notifications.info(L("PlaceBoardHint"));
  await pickBoardSpot(id);
  await book(id);
}
function book(id) { return openBook(bookAct, id).catch(fail); }

E.setEngineListener(({ open, closed }) => {
  if (closed) { if (hallView()) closeStage(); if (managerOpen()) refreshBook(); return; }
  if (open || hallView()) showHall(E.viewFor(game.user));
  if (!open && managerOpen()) refreshBook();
});

/** Кнопка: ГМ — книга (или зал, если идут торги), игрок — афиша или зал. */
export function openMain() {
  if (game.user.isGM) {
    if (E.hallOpen() && !hallView()) return showHall(E.viewFor(game.user));
    return book(null);
  }
  send("auc.hallOrPoster");
}
/** Кто уже записался на идущие торги — в зал, остальные — к афише. */
handlers["auc.hallOrPoster"] = (msg, user) => {
  const id = E.hallOpen(), a = E.heroOf(user);
  if (id && a && reachable(id) && getHouse(id)?.going[a.id]) return void E.joinHall(user);
  return handlers["auc.poster"]({}, user);
};

/* ═══════════════════════════ Хуки ═══════════════════════════════════════ */

Hooks.once("init", () => {
  registerFrame();
  game.settings.register(MODULE_ID, "published", { scope: "world", config: false, type: Object, default: {}, onChange: () => ui.controls?.render({ reset: true }) });
  game.settings.register(MODULE_ID, "pace", { name: "BURNAUC.Settings.Pace.Name", hint: "BURNAUC.Settings.Pace.Hint", scope: "world", config: true, type: Number, default: 1.4, range: { min: 0.4, max: 4, step: 0.2 } });
  game.settings.register(MODULE_ID, "chat", { name: "BURNAUC.Settings.Chat.Name", hint: "BURNAUC.Settings.Chat.Hint", scope: "world", config: true, type: Boolean, default: true });
  game.keybindings.register(MODULE_ID, "open", { name: "BURNAUC.Settings.Key", editable: [], onDown: () => { openMain(); return true; } });
});

Hooks.on("getSceneControlButtons", (controls) => {
  if (!game.user.isGM && !published()) return;
  const t = controls.tokens?.tools;
  if (t) t.burnAuction = { name: "burnAuction", title: "BURNAUC.Title", icon: "fa-solid fa-gavel", order: 95, button: true, visible: true, onChange: () => openMain() };
});

Hooks.on("renderChatMessageHTML", (message, html) => {
  for (const b of html.querySelectorAll('[data-burn-auction="poster"]')) b.addEventListener("click", () => (game.user.isGM ? gmPoster() : send("auc.hallOrPoster")));
});

async function gmPoster(id = published()) {
  if (!isId(id)) return;
  await loadStore();
  posterId = id;
  showPoster(await buildPoster(game.user, id));
}

/** Щелчок по тумбе: ГМ смотрит афишу сам, игрок просит у ГМа. */
watchPapers();
watchBoards((tile) => (game.user.isGM ? gmPoster(boardHouse(tile)).catch(fail) : send("auc.poster", { board: tile.uuid })));

Hooks.once("ready", () => {
  game.socket.on(SOCKET, onSocket);
  if (game.system.id !== "dnd5e") ui.notifications.warn(L("NeedDnd"));
  if (game.user.isGM) loadStore().catch(fail);
  game.burnAuction = { apiVersion: 1, open: openMain, openBook: () => game.user.isGM && book(null), openPoster: gmPoster, placeBoard: (id) => game.user.isGM && placeBoard(id), drop: dropData, _engine: E };
});

Hooks.on("userConnected", (user, on) => {
  if (on) return;
  E.leaveHall(user.id);
  watchers.poster.delete(user.id);
  watchers.sell.delete(user.id);
});

/** Кошелёк или сумка изменились — обновить у игрока суммы и вещи. */
let timer = null;
const touched = (actor) => {
  if (!game.user.isGM && actor?.id === game.user.character?.id && sellView()) { clearTimeout(timer); timer = setTimeout(() => { if (sellView()) send("auc.sellRefresh"); }, 150); }
  if (E.isEngine() && E.hallOpen() && actor?.hasPlayerOwner) E.push();
};
handlers["auc.sellRefresh"] = (msg, user) => pushSell(user.id);
Hooks.on("updateActor", (a, d) => { if (foundry.utils.hasProperty(d, "system.currency")) touched(a); });
for (const h of ["createItem", "updateItem", "deleteItem"]) Hooks.on(h, (i) => { if (i.parent?.documentName === "Actor" && sellView() && i.parent.id === game.user.character?.id) touched(i.parent); });

export { screenName };
