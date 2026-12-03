/**
 * 🔥 Auction — чистая логика без Foundry (грузится и в node, tools/selftest.mjs).
 *
 * Всё об аукционе лежит в секретном файле ГМа: лоты, потолки соперников,
 * сданное игроками. Игроку уходит только собранное publicHouse / publicHall.
 */

export const MODULE_ID = "burn-auction";
export const STORE_DIR = "burn-auction-secret";
export const STORE_VERSION = 1;
export const SKILLS = Object.freeze(["ins", "per", "itm"]);
export const MAX_SEATS = 7;

const ID_RE = /^[0-9a-f]{12}$/;
const int = (v, d, min = 0, max = 1e9) => {
  const n = Math.round(Number(v));
  return v !== null && v !== "" && v !== undefined && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};
const num = (v, d, min, max) => {
  const n = Number(v);
  return v !== null && v !== "" && v !== undefined && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};
const str = (v, max = 400) => (typeof v === "string" ? v.slice(0, max) : "");

export function randomHex(bytes) {
  const a = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export const newId = () => randomHex(6);
export const isId = (k) => typeof k === "string" && ID_RE.test(k);

export const filePrefix = (worldId) => `auction-${String(worldId).replace(/[^A-Za-z0-9_-]/g, "_")}-`;
export const newFileName = (worldId) => `${filePrefix(worldId)}${randomHex(16)}.json`;
/** Файл именно этого мира: после префикса ровно 32 hex. */
export function isWorldFile(name, worldId) {
  const p = filePrefix(worldId);
  return name.startsWith(p) && /^[0-9a-f]{32}\.json$/.test(name.slice(p.length));
}

/* ───────────────────────────── Характеры ─────────────────────────────── */

/** Потолок — доля цены торговца; interest — шанс, что лот ему нужен. */
export const NATURES = Object.freeze({
  scalper: { min: 0.45, max: 0.75, interest: 0.9, dc: 0, jump: 0.1, late: false, itm: 0.15 },
  bully: { min: 0.4, max: 0.9, interest: 0.8, dc: 2, jump: 0.55, late: false, itm: 0.3 },
  agent: { min: 0.6, max: 1.0, interest: 0.9, dc: 2, jump: 0.15, late: false, itm: 0.15 },
  secret: { min: 0.7, max: 1.15, interest: 0.6, dc: 4, jump: 0.1, late: true, itm: 0.15 },
  collector: { min: 0.8, max: 1.35, interest: 0.5, dc: 1, jump: 0.3, late: false, itm: 0.1 }
});
export const natureOf = (k) => (Object.hasOwn(NATURES, k) ? k : "scalper");

/* ─────────────────────────────── Записи ──────────────────────────────── */

/** Где у картинки рот (доли кадра) и рост головы (доля высоты). */
export function normalizeFace(src) {
  const s = src ?? {};
  if (!Array.isArray(s.m)) return null;
  return { m: [num(s.m[0], 0.5, 0, 1), num(s.m[1], 0.3, 0, 1)], h: num(s.h, 0.25, 0.05, 1) };
}

export function normalizeLot(src = {}) {
  const s = src ?? {};
  const value = int(s.value, 0);
  return {
    id: isId(s.id) ? s.id : newId(),
    data: s.data && typeof s.data === "object" ? s.data : {},
    qty: int(s.qty, 1, 1, 9999),
    value,
    start: int(s.start, defaultStart(value), 1),
    sealed: !!s.sealed,
    shown: s.shown !== false,
    status: ["on", "sold", "passed"].includes(s.status) ? s.status : "on",
    soldTo: str(s.soldTo), soldFor: int(s.soldFor, 0),
    owner: isOwner(s.owner) ? { actorId: s.owner.actorId, name: str(s.owner.name), reserve: int(s.owner.reserve, 1, 1), consignId: isId(s.owner.consignId) ? s.owner.consignId : "" } : null
  };
}
const isOwner = (o) => !!o && typeof o.actorId === "string" && !!o.actorId;

export function normalizeRival(src = {}) {
  const s = src ?? {};
  return {
    id: isId(s.id) ? s.id : newId(),
    name: str(s.name), dat: str(s.dat), img: str(s.img, 2000),
    nature: natureOf(s.nature),
    budget: int(s.budget, 0), spent: int(s.spent, 0),
    face: normalizeFace(s.face), on: s.on !== false
  };
}

export function normalizeConsign(src = {}) {
  const s = src ?? {};
  return {
    id: isId(s.id) ? s.id : newId(),
    actorId: str(s.actorId), who: str(s.who),
    data: s.data && typeof s.data === "object" ? s.data : {},
    value: int(s.value, 0), reserve: int(s.reserve, 1, 1),
    status: ["held", "lot", "sold", "unsold"].includes(s.status) ? s.status : "held",
    price: int(s.price, 0)
  };
}

export const PHRASES = Object.freeze(["open", "start", "call", "one", "two", "three", "sold", "nobody", "bid", "pass"]);

export function normalizeHouse(src = {}) {
  const s = src ?? {}, a = s.auctioneer ?? {}, ph = s.phrases ?? {};
  return {
    id: isId(s.id) ? s.id : newId(),
    name: str(s.name), when: str(s.when),
    commission: int(s.commission, 10, 0, 90),
    dc: int(s.dc, 13, 1, 40),
    auctioneer: { name: str(a.name), img: str(a.img, 2000), face: normalizeFace(a.face) },
    lots: (Array.isArray(s.lots) ? s.lots : []).map(normalizeLot),
    rivals: (Array.isArray(s.rivals) ? s.rivals : []).map(normalizeRival),
    consigned: (Array.isArray(s.consigned) ? s.consigned : []).map(normalizeConsign),
    going: Object.fromEntries(Object.entries(s.going ?? {}).filter(([, v]) => v).map(([k]) => [k, true])),
    faces: Object.fromEntries(Object.entries(s.faces ?? {}).map(([k, v]) => [k, { face: normalizeFace(v?.face ?? v), dat: str(v?.dat) }])),
    phrases: Object.fromEntries(PHRASES.map((k) => [k, str(ph[k])]))
  };
}

export function parseFile(json) {
  let d = json;
  if (typeof json === "string") { try { d = JSON.parse(json); } catch { return {}; } }
  const out = {};
  for (const [k, v] of Object.entries(d?.houses ?? {})) if (isId(k) && v && typeof v === "object") out[k] = normalizeHouse({ ...v, id: k });
  return out;
}
export function buildFile(houses) {
  return { version: STORE_VERSION, houses: Object.fromEntries(Object.entries(houses).filter(([k]) => isId(k)).map(([k, v]) => [k, normalizeHouse({ ...v, id: k })])) };
}

/* ─────────────────────────────── Цены ────────────────────────────────── */

/** Округлить до «торгового» числа. */
export function roundPrice(v) {
  const n = Math.max(1, Math.round(Number(v) || 0));
  const s = n < 20 ? 1 : n < 100 ? 5 : n < 1000 ? 10 : 50;
  return Math.max(1, Math.round(n / s) * s);
}
export const defaultStart = (value) => roundPrice((Number(value) || 0) * 0.45);

/** Шаг торга. */
export function stepFor(price) {
  const p = Number(price) || 0;
  return p < 20 ? 1 : p < 100 ? 5 : p < 250 ? 10 : p < 500 ? 25 : p < 1500 ? 50 : p < 5000 ? 100 : 250;
}
/** Шаг нижней цены на расписке. */
export const reserveStep = (v) => (v < 20 ? 1 : v < 100 ? 5 : v < 1000 ? 25 : 100);
export const commissionOf = (price, pct) => Math.ceil(price * pct / 100);
/** Наименьшая допустимая ставка. */
export const minBid = (hall) => (hall.lead ? hall.price + stepFor(hall.price) : hall.price);

/** Кошелёк в медяках. rates: {gp:100,...} */
export const RATES = Object.freeze({ pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 });
export const purseGp = (cur) => Math.floor(Object.entries(RATES).reduce((s, [d, r]) => s + int(cur?.[d], 0) * r, 0) / 100);

/** Списать золото со сдачей. → новый кошелёк или null, если не хватает. */
export function payGp(cur, gp) {
  const w = Object.fromEntries(Object.keys(RATES).map((d) => [d, int(cur?.[d], 0)]));
  let need = Math.round(gp * 100);
  if (Object.entries(RATES).reduce((s, [d, r]) => s + w[d] * r, 0) < need) return null;
  const take = (order) => { for (const d of order) { const n = Math.min(w[d], Math.floor(need / RATES[d])); w[d] -= n; need -= n * RATES[d]; } };
  take(["gp", "ep", "sp", "cp", "pp"]);
  while (need > 0) {
    // разменять самую мелкую монету крупнее остатка
    const d = ["cp", "sp", "ep", "gp", "pp"].find((k) => w[k] > 0 && RATES[k] >= need) ?? ["pp", "gp", "ep", "sp", "cp"].find((k) => w[k] > 0);
    w[d] -= 1;
    let rest = RATES[d] - need;
    if (rest < 0) { need = -rest; continue; }
    need = 0;
    for (const k of ["gp", "sp", "cp"]) { const n = Math.floor(rest / RATES[k]); w[k] += n; rest -= n * RATES[k]; }
  }
  return w;
}

/**
 * Кто сколько платит: сначала сам, потом сбросившиеся по порядку.
 * pledges: [[id, gp]] → {id: gp} или null.
 */
export function splitBill(price, ownId, ownGp, pledges = []) {
  const out = {};
  let left = price;
  const own = Math.min(left, Math.max(0, ownGp));
  if (own) out[ownId] = own;
  left -= own;
  for (const [id, gp] of pledges) {
    const n = Math.min(left, Math.max(0, gp));
    if (n) out[id] = (out[id] ?? 0) + n;
    left -= n;
  }
  return left > 0 ? null : out;
}

/* ─────────────────────────────── Текст ───────────────────────────────── */

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", "#39": "'", mdash: "—", ndash: "–", laquo: "«", raquo: "»" };
/** Описание предмета без разметки и тегов Foundry, до max знаков по словам. */
export function plainText(html, max = 150) {
  let s = String(html ?? "");
  s = s.replace(/<section\b[^>]*\bsecret\b[^>]*>[\s\S]*?(<\/section>|$)/gi, " ").replace(/<(script|style|table)\b[\s\S]*?<\/\1>/gi, " ");
  s = s.replace(/<\/(p|li|h\d|div)>|<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "");
  s = s.replace(/(?:&amp;|&)Reference\[([^\]]*)\](?:\{([^}]*)\})?/gi, (m, a, b) => b ?? a).replace(/[@&]\w+\[[^\]]*\]\{([^}]*)\}/g, "$1").replace(/[@&]\w+\[[^\]]*\]/g, "");
  s = s.replace(/\[\[[^\]]*\]\]\{([^}]*)\}/g, "$1").replace(/\[\[\/\w+\s+([^\]]*)\]\]/g, "$1").replace(/\[\[([^\]]*)\]\]/g, "$1");
  s = s.replace(/&(#?\w+);/g, (m, k) => ENT[k] ?? " ").replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max * 0.6)).replace(/[\s,.;:–—-]+$/, "")}…`;
}

export const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, " ");
export const fill = (t, d) => String(t ?? "").replace(/\{(\w+)\}/g, (m, k) => (k in d ? d[k] : m));

/* ─────────────────────────────── Лоты ────────────────────────────────── */

export function rarityOf(data) {
  const s = data?.system ?? {};
  const list = Array.isArray(s.rarities) ? s.rarities : [];
  return list[0] ?? (typeof s.rarity === "string" ? s.rarity : "");
}
export const isUnident = (data) => data?.system?.identified === false;

/** Цена торговца в золоте. */
export function valueOf(data) {
  const p = data?.system?.price;
  const v = Number(typeof p === "object" ? p?.value : p) || 0;
  return Math.round(v * (RATES[p?.denomination ?? "gp"] ?? 100) / 100);
}

/**
 * Что игрок видит о лоте. Закрытый мешок не говорит даже картинку.
 * T: {sealedName, sealedDesc, unidentName, typeLine(data), sealedImg}
 */
export function publicLot(lot, T) {
  const base = { id: lot.id, start: lot.start, status: lot.status, soldTo: lot.soldTo, soldFor: lot.soldFor, qty: lot.qty };
  if (lot.sealed && lot.status !== "sold") return { ...base, qty: 1, img: T.sealedImg, name: T.sealedName, type: T.sealedType, desc: T.sealedDesc, value: 0, sealed: true };
  const d = lot.data;
  if (isUnident(d)) {
    const u = d.system?.unidentified ?? {};
    return { ...base, img: d.img, name: u.name || T.unidentName, type: "", desc: plainText(u.description), value: 0 };
  }
  return { ...base, img: d.img, name: d.name ?? "", type: T.typeLine(d), desc: plainText(d.system?.description?.value), value: lot.value };
}

/** Вещь для персонажа: без чужих id, не надета, не настроена. */
export function itemForActor(data, qty = 1) {
  const d = structuredClone(data);
  for (const k of ["_id", "folder", "sort", "ownership", "_stats"]) delete d[k];
  d.system ??= {};
  if ("quantity" in d.system || qty > 1) d.system.quantity = qty;
  delete d.system.container;
  if ("equipped" in d.system) d.system.equipped = false;
  if ("attuned" in d.system) d.system.attuned = false;
  return d;
}

/* ─────────────────────────────── Торги ───────────────────────────────── */

/** Потолок соперника на лот: 0 — не интересно. rnd() → [0,1). */
export function ceilingFor(rival, lot, rnd = Math.random) {
  const N = NATURES[natureOf(rival.nature)];
  if (rnd() >= N.interest) return 0;
  const base = lot.value > 0 ? lot.value : lot.start * 2;
  let c = base * (N.min + (N.max - N.min) * rnd());
  if (rival.budget) c = Math.min(c, Math.max(0, rival.budget - rival.spent));
  c = Math.floor(c);
  return c >= lot.start ? c : 0;
}

/**
 * Новый торг. pcs: [{id,name,...}], npcs: [{id, nature, ceiling}]
 * Фигура: {id, pc, name, dat, img, face, bid, out, idle}
 */
export function openHall(lot, figures, ceilings) {
  return {
    lotId: lot.id, price: lot.start, lead: null, phase: "open", count: 0, paused: false,
    figures: figures.map((f) => ({ ...f, bid: 0, out: !f.pc && !ceilings[f.id], idle: !f.pc && !ceilings[f.id] })),
    ceilings: { ...ceilings }, rolls: {}, pledges: {}
  };
}
export const figureOf = (hall, id) => hall.figures.find((f) => f.id === id) ?? null;

/** Ставка. → true, если принята. */
export function placeBid(hall, id, amount) {
  const f = figureOf(hall, id), v = Math.round(Number(amount));
  if (!f || f.out || hall.phase !== "open" || hall.lead === id || !Number.isFinite(v) || v < minBid(hall)) return false;
  hall.lead = id; hall.price = v; hall.count = 0; f.bid = v; f.idle = false;
  return true;
}
export function passBid(hall, id) {
  const f = figureOf(hall, id);
  if (!f || f.out || hall.lead === id || hall.phase !== "open") return false;
  f.out = true;
  return true;
}

/** Кому из соперников уже не по карману следующая ставка. */
export const quitters = (hall) => hall.figures.filter((f) => !f.pc && !f.out && f.id !== hall.lead && hall.ceilings[f.id] < minBid(hall));

/**
 * Кто из соперников перебьёт и на каком счёте (0 — сразу, 1 — после «раз», 2 — после «два»).
 * → null, если никто.
 */
export function pickRival(hall, natures, rnd = Math.random) {
  const min = minBid(hall);
  const will = hall.figures.filter((f) => !f.pc && !f.out && f.id !== hall.lead && hall.ceilings[f.id] >= min);
  if (!will.length) return null;
  const early = will.filter((f) => !NATURES[natureOf(natures[f.id])].late);
  const pool = early.length && rnd() < 0.8 ? early : will;
  const f = pool[Math.floor(rnd() * pool.length)];
  const N = NATURES[natureOf(natures[f.id])];
  let v = min;
  if (hall.lead && rnd() < N.jump) v = min + stepFor(min) * (1 + Math.floor(rnd() * 2));
  if (v > hall.ceilings[f.id]) v = min;
  const r = rnd();
  return { id: f.id, amount: v, at: N.late ? (r < 0.4 ? 1 : 2) : r < 0.6 ? 0 : r < 0.85 ? 1 : 2 };
}

/** Итог торга: кто и за сколько; у сданного игроком — не ниже его цены. */
export function settle(hall, lot) {
  if (!hall.lead) return { sold: false };
  if (lot.owner && hall.price < lot.owner.reserve) return { sold: false };
  const f = figureOf(hall, hall.lead);
  return { sold: true, id: f.id, pc: !!f.pc, name: f.name, price: hall.price };
}

/* ─────────────────────────── Броски в зале ───────────────────────────── */

export const rollDc = (house, rival) => house.dc + NATURES[natureOf(rival.nature)].dc;

/**
 * Бросок по сопернику: раз за лот на соперника.
 * → {ok, hint?} ; потолок меняется на месте.
 */
export function applySkill(hall, rival, actorId, skill, total, dc, rnd = Math.random) {
  if (!SKILLS.includes(skill) || !Number.isFinite(Number(total))) return null;
  const key = `${actorId}|${rival.id}`;
  if (hall.rolls[key]) return null;
  hall.rolls[key] = skill;
  const ok = Number(total) >= dc;
  const c = hall.ceilings[rival.id] ?? 0;
  if (skill === "ins") {
    if (!ok) return { ok: false };
    if (!c) return { ok: true, hint: 0 };
    return { ok: true, hint: roundPrice(c * (0.92 + 0.16 * rnd())) };
  }
  if (!c) return { ok };
  const N = NATURES[natureOf(rival.nature)];
  const k = skill === "per" ? (ok ? 0.85 : 1.05) : ok ? 1 - N.itm - 0.1 : 1 + N.itm;
  hall.ceilings[rival.id] = Math.max(0, Math.floor(c * k + 1e-6));
  return { ok };
}

/* ──────────────────────── Сданное игроками ───────────────────────────── */

/** Заочная продажа к следующему визиту: второй потолок решает цену. */
export function resolveConsign(c, rivals, rnd = Math.random) {
  const lot = { value: c.value, start: 1 };
  const tops = rivals.filter((r) => r.on !== false).map((r) => ceilingFor(r, lot, rnd)).sort((a, b) => b - a);
  while (tops.length < 3) tops.push(Math.floor((c.value || 2) * (0.3 + 0.5 * rnd()))), tops.sort((a, b) => b - a);
  const top = tops[0];
  if (top < c.reserve) return { ...c, status: "unsold", price: 0 };
  return { ...c, status: "sold", price: Math.max(c.reserve, Math.min(top, roundPrice(tops[1]))) };
}

/* ───────────────────────────── Рассадка ──────────────────────────────── */

const SEATS = {
  1: [720], 2: [590, 850], 3: [545, 742, 926], 4: [545, 742, 926, 1268], 5: [174, 545, 742, 926, 1268],
  6: [174, 545, 742, 926, 1180, 1345], 7: [95, 250, 545, 742, 926, 1180, 1345]
};
/**
 * Места: персонажи — в середине, соперники — по краям; не влезшие — голоса из зала.
 * → [{...f, x}] ; x = null — без места.
 */
export function seat(figures) {
  const all = [...figures.filter((f) => f.pc), ...figures.filter((f) => !f.pc)];
  const inRow = all.slice(0, MAX_SEATS), rest = all.slice(MAX_SEATS);
  const xs = SEATS[inRow.length] ?? [];
  const order = [...xs].sort((a, b) => Math.abs(a - 735) - Math.abs(b - 735));
  return [...inRow.map((f, i) => ({ ...f, x: order[i] })), ...rest.map((f) => ({ ...f, x: null }))];
}
