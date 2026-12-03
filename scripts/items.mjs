/** 🔥 Auction — предметы и кошельки dnd5e. */

import { rarityOf, itemForActor, isUnident, purseGp, payGp, publicLot } from "./logic.mjs";
import { L, asset } from "./frame.mjs";

const label = (v) => {
  const s = v?.label ?? v ?? "";
  return typeof s === "string" ? game.i18n.localize(s) : "";
};
const low = (s) => s.toLocaleLowerCase(game.i18n.lang);

/** «кольцо, редкий» — вид и редкость одной строкой. */
export function typeLine(d) {
  const D = CONFIG.DND5E ?? {}, t = d.system?.type?.value;
  const sub = { consumable: D.consumableTypes, equipment: { ...D.miscEquipmentTypes, ...D.armorTypes, ...D.equipmentTypes }, loot: D.lootTypes, tool: D.toolTypes, weapon: D.weaponTypes }[d.type]?.[t];
  const kind = label(sub) || label(CONFIG.Item.typeLabels?.[d.type]);
  const r = rarityOf(d);
  const rar = r ? label(D.itemRarity?.[r]) : "";
  return [kind, rar].filter(Boolean).map(low).join(", ");
}

export const lotTexts = () => ({
  sealedImg: asset("sack.webp"), sealedName: L("SealedName"), sealedType: L("SealedType"), sealedDesc: L("SealedDesc"),
  unidentName: L("UnidentName"), typeLine
});
export const lotView = (lot) => publicLot(lot, lotTexts());

export const purse = (actor) => purseGp(actor?.system?.currency);

/** Списать золото; false — не хватило. */
export async function pay(actor, gp) {
  const w = payGp(actor?.system?.currency, gp);
  if (!w) return false;
  await actor.update(Object.fromEntries(Object.entries(w).map(([d, n]) => [`system.currency.${d}`, n])));
  return true;
}
export const earn = (actor, gp) => actor.update({ "system.currency.gp": Number(actor.system.currency?.gp ?? 0) + gp });

const STACK = new Set(["consumable", "loot"]);

/** Вещь в инвентарь; одинаковое складывается в стопку. */
export async function giveItem(actor, data, qty) {
  const d = itemForActor(data, qty);
  const same = STACK.has(d.type) && !isUnident(d)
    ? actor.items.find((x) => x.type === d.type && x.name === d.name && x.img === d.img && x.system.identified !== false
      && !x.system.container && rarityOf(x) === rarityOf(d) && !x.system.uses?.spent && !(d.system.uses?.spent > 0))
    : null;
  if (same) return void (await same.update({ "system.quantity": (same.system.quantity ?? 1) + qty }));
  const made = await actor.createEmbeddedDocuments("Item", [d]);
  if (made.length !== 1) throw new Error("Item creation was cancelled");
}

/** Забрать одну штуку у персонажа. */
export async function takeOne(item) {
  const q = Number(item.system.quantity ?? 1);
  if (q > 1) await item.update({ "system.quantity": q - 1 });
  else await item.delete();
}
