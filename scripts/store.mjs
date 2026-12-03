/**
 * 🔥 Auction — хранилище ГМа: Data/burn-auction-secret/auction-<мир>-<128 бит>.json.
 * Не документ и не настройка: сервер отдаёт мир всем клиентам без фильтра.
 */

import { MODULE_ID, STORE_DIR, parseFile, buildFile, newFileName, isWorldFile, normalizeHouse, isId } from "./logic.mjs";

const FP = () => foundry.applications.apps.FilePicker.implementation;
const state = { houses: {}, file: null, loaded: false, queue: Promise.resolve() };

async function ensureDir() {
  try { return await FP().browse("data", STORE_DIR, { extensions: [".json"] }); } catch { /* папки ещё нет */ }
  try { await FP().createDirectory("data", STORE_DIR, {}); } catch (e) {
    if (!/exist/i.test(String(e?.message ?? e))) throw e;
  }
  return FP().browse("data", STORE_DIR, { extensions: [".json"] });
}

async function read() {
  const res = await ensureDir();
  let file = null;
  const houses = {};
  for (const path of [...(res.files ?? [])].sort()) {
    const name = decodeURIComponent(path.split("/").pop());
    if (!isWorldFile(name, game.world.id)) continue;
    const r = await fetch(`${foundry.utils.getRoute(path)}?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) throw new Error(`${MODULE_ID}: store ${r.status}`);
    file = name;
    Object.assign(houses, parseFile(await r.text()));
  }
  state.file = file ?? state.file;
  state.houses = houses;
  state.loaded = true;
}

const enqueue = (fn) => {
  const p = state.queue.then(fn, fn);
  state.queue = p.catch(() => {});
  return p;
};

export async function loadStore({ force = false } = {}) {
  if (!game.user.isGM || (state.loaded && !force)) return;
  await enqueue(async () => { if (force || !state.loaded) await read(); });
}

export const houseIds = () => Object.keys(state.houses);
export const getHouse = (id) => (isId(id) && state.houses[id] ? normalizeHouse(structuredClone(state.houses[id])) : null);

/** Изменить дома: перечитать файл, fn(houses) правит набор, записать. Исключение отменяет запись. */
export function mutate(fn) {
  if (!game.user.isGM) throw new Error("GM only");
  return enqueue(async () => {
    await read();
    const work = structuredClone(state.houses);
    const result = await fn(work);
    const name = state.file ?? newFileName(game.world.id);
    const body = buildFile(work);
    const file = new File([JSON.stringify(body)], name, { type: "application/json" });
    const res = await FP().upload("data", STORE_DIR, file, {}, { notify: false });
    if (!res?.path) throw new Error(`${MODULE_ID}: store not written`);
    state.file = name;
    state.houses = parseFile(body);
    const gms = game.users.filter((u) => u.isGM && u.active && u.id !== game.user.id).map((u) => u.id);
    if (gms.length) game.socket.emit(`module.${MODULE_ID}`, { type: "auc.storeChanged" }, { recipients: gms });
    return result;
  });
}

/** Правка одного дома; fn(house) может вернуть значение. null — дома нет. */
export const editHouse = (id, fn) => mutate(async (all) => {
  if (!all[id]) return null;
  const h = normalizeHouse(all[id]);
  const r = await fn(h);
  all[id] = normalizeHouse(h);
  return r === undefined ? h : r;
});
