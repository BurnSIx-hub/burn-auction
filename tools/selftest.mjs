/** Самопроверка: node tools/selftest.mjs (код выхода 0 — норма). */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as A from "../scripts/logic.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let ok = 0, bad = 0;
const t = (name, cond, info = "") => { if (cond) ok++; else { bad++; console.log("ПРОВАЛ:", name, info); } };
const eq = (name, a, b) => t(name, JSON.stringify(a) === JSON.stringify(b), `${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
/** Предсказуемый генератор. */
const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

/* ── кошелёк ── */
const cp = (w) => Object.entries(A.RATES).reduce((s, [d, r]) => s + (w[d] ?? 0) * r, 0);
eq("ровная оплата", A.payGp({ gp: 50 }, 30), { pp: 0, gp: 20, ep: 0, sp: 0, cp: 0 });
t("не хватает", A.payGp({ gp: 5, sp: 9 }, 6) === null);
eq("сдача с платины", A.payGp({ pp: 1 }, 3), { pp: 0, gp: 7, ep: 0, sp: 0, cp: 0 });
t("пустой кошелёк", A.payGp(undefined, 1) === null);
{
  const r = rng(1);
  let good = true;
  for (let i = 0; i < 4000; i++) {
    const w = Object.fromEntries(Object.keys(A.RATES).map((d) => [d, Math.floor(r() * 30)]));
    const p = Math.floor(r() * 400), out = A.payGp(w, p);
    if (cp(w) < p * 100 ? out !== null : !out || cp(out) !== cp(w) - p * 100 || Object.values(out).some((v) => v < 0 || !Number.isInteger(v))) { good = false; console.log(w, p, out); break; }
  }
  t("4000 случайных оплат сходятся до медяка", good);
}
t("кошелёк в золоте", A.purseGp({ pp: 2, gp: 3, sp: 19 }) === 24);
eq("счёт из своего", A.splitBill(100, "a", 150), { a: 100 });
eq("скинулись", A.splitBill(100, "a", 60, [["b", 30], ["c", 50]]), { a: 60, b: 30, c: 10 });
t("не скинулись", A.splitBill(100, "a", 60, [["b", 30]]) === null);

/* ── цены ── */
t("комиссия вверх", A.commissionOf(45, 10) === 5 && A.commissionOf(2400, 10) === 240);
t("старт ниже рынка", A.defaultStart(2200) === 990 && A.defaultStart(50) === 25 && A.defaultStart(0) === 1);
t("шаг растёт", A.stepFor(5) === 1 && A.stepFor(900) === 50 && A.stepFor(9000) === 250);
t("цена предмета", A.valueOf({ system: { price: { value: 5, denomination: "sp" } } }) === 1 && A.valueOf({ system: { price: { value: 400, denomination: "gp" } } }) === 400 && A.valueOf({}) === 0);
t("число с пробелами", A.fmt(1450) === "1 450" && A.fmt(25) === "25" && A.fmt(1000000) === "1 000 000");
t("подстановка", A.fill("Продано, {name}! {x}", { name: "Гамбит" }) === "Продано, Гамбит! {x}");

/* ── текст ── */
t("теги и ссылки", A.plainText('<p>Бьёт &amp;Reference[prone] и @UUID[Item.x]{холодом} на [[/r 2d4 + 2]] хита</p>') === "Бьёт prone и холодом на 2d4 + 2 хита", A.plainText('<p>Бьёт &amp;Reference[prone] и @UUID[Item.x]{холодом} на [[/r 2d4 + 2]] хита</p>'));
t("секрет ГМа не виден", !/проклят/.test(A.plainText('<p>Меч.</p><section id="s1" class="secret"><p>На деле проклят.</p></section>')));
t("секрет с другими классами не виден", !/проклят/.test(A.plainText("<p>Меч.</p><section class='secret revealed x'>проклят</section>")));
t("обрезка по словам", A.plainText("слово ".repeat(80)).length <= 150 && A.plainText("слово ".repeat(80)).endsWith("слово…"));

/* ── записи ── */
{
  const h = A.normalizeHouse({ name: "X", lots: [{ data: { name: "a" }, value: 100 }], rivals: [{ nature: "нет" }], consigned: [{ status: "ура" }], going: { a: true, b: false } });
  t("старт по умолчанию", h.lots[0].start === 45 && h.lots[0].status === "on");
  t("характер по умолчанию", h.rivals[0].nature === "scalper" && h.consigned[0].status === "held");
  eq("идут", h.going, { a: true });
  t("комиссия по умолчанию", h.commission === 10 && h.dc === 13);
  const back = A.parseFile(JSON.stringify(A.buildFile({ [h.id]: h })));
  eq("файл туда и обратно", back[h.id], h);
  eq("повтор ничего не меняет", A.normalizeHouse(h), h);
  eq("битый файл", A.parseFile("{"), {});
  t("чужой ключ отброшен", !Object.keys(A.parseFile({ houses: { "__proto__x": {} } })).length);
}
{
  const h = A.normalizeHouse({ faces: { a: { m: [0.4, 0.3], h: 0.2, dat: "Гамбиту" } } });
  eq("лицо героя переживает повторную запись", A.normalizeHouse(A.parseFile(JSON.stringify(A.buildFile({ [h.id]: h })))[h.id]).faces.a, { face: { m: [0.4, 0.3], h: 0.2 }, dat: "Гамбиту" });
}
{
  const { paperPose } = await import("../scripts/board.mjs");
  const calm = paperPose(0, 0, 0, 1, 3, 0), lee = paperPose(0, 1.5, 0, 1, 0, 0), wind = paperPose(Math.PI, 1.5, 0, 1, 0, 0), side = paperPose(0, 0, 1.5, 1, 0, 0);
  t("штиль — лист в покое", calm.dl === 0 && calm.sw === 0);
  t("подветренный лист задирает", lee.dl > 0.1);
  t("наветренный лист прижат", wind.dl < -0.05 && wind.dl > -0.31);
  t("боковой ветер разворачивает лист", side.sw > 0.05 && Math.abs(side.dl) < 0.1);
}
t("лот на тумбе по умолчанию", A.normalizeLot({}).shown === true && A.normalizeLot({ shown: false }).shown === false && A.normalizeLot(A.normalizeLot({ shown: false })).shown === false);
t("лот помнит расписку хозяина", A.normalizeLot(A.normalizeLot({ owner: { actorId: "z", name: "n", reserve: 5, consignId: "0123456789ab" } })).owner.consignId === "0123456789ab");
t("файл только своего мира", A.isWorldFile(A.newFileName("a-b"), "a-b") && !A.isWorldFile(A.newFileName("a-b"), "a"));
t("имя файла не угадать", A.newFileName("w") !== A.newFileName("w") && /-[0-9a-f]{32}\.json$/.test(A.newFileName("w")));

/* ── что видит игрок ── */
const T = { sealedImg: "S", sealedName: "Кот", sealedType: "?", sealedDesc: "мешок", unidentName: "Нечто", typeLine: () => "тип" };
{
  const data = { name: "Тайный меч", img: "secret.webp", system: { description: { value: "тайна" }, price: { value: 900, denomination: "gp" } } };
  const lot = A.normalizeLot({ data, value: 900, sealed: true, owner: { actorId: "X", reserve: 77 } });
  const s = JSON.stringify({ ...A.publicLot(lot, T), id: "" }); // в случайном id бывает «77»
  t("мешок ничего не выдаёт", !/Тайный|secret|тайна|900|77/.test(s), s);
  const u = JSON.stringify(A.publicLot(A.normalizeLot({ value: 900, start: 10, data: { ...data, system: { ...data.system, identified: false, unidentified: { name: "Ржавый клинок", description: "ржа" } } } }), T));
  t("неопознанное не выдаёт себя", !/Тайный|тайна|900/.test(u) && /Ржавый/.test(u), u);
  const o = A.publicLot(A.normalizeLot({ value: 900, data }), T);
  t("обычный лот", o.name === "Тайный меч" && o.value === 900 && o.desc === "тайна" && !("owner" in o));
}
{
  const d = A.itemForActor({ _id: "x", folder: "f", name: "n", system: { quantity: 5, equipped: true, attuned: true, container: "c" } }, 2);
  t("вещь для персонажа чистая", !d._id && !d.folder && d.system.quantity === 2 && !d.system.equipped && !d.system.attuned && !d.system.container);
}

/* ── торги ── */
const LOT = A.normalizeLot({ data: {}, value: 1000, start: 450 });
const RIV = Object.keys(A.NATURES).map((nature, i) => A.normalizeRival({ name: nature, nature, id: `00000000000${i}` }));
{
  const r = rng(7);
  for (const rv of RIV) {
    const N = A.NATURES[rv.nature], cs = Array.from({ length: 3000 }, () => A.ceilingFor(rv, LOT, r)), on = cs.filter(Boolean);
    t(`потолок ${rv.nature}`, Math.max(...on) <= 1000 * N.max && Math.min(...on) >= Math.max(450, 1000 * N.min - 1), `${Math.min(...on)}–${Math.max(...on)}`);
  }
  t("бюджет режет потолок", Array.from({ length: 300 }, () => A.ceilingFor({ nature: "collector", budget: 700, spent: 200 }, LOT, r)).every((c) => c <= 500));
}
const newHall = (ceil, pcs = ["p1", "p2"]) => A.openHall(LOT, [...pcs.map((id) => ({ id, pc: true, name: id })), ...Object.keys(ceil).map((id) => ({ id, pc: false, name: id }))], ceil);
{
  const h = newHall({ a: 600, b: 0 });
  t("неинтересный сидит молча", A.figureOf(h, "b").out && A.figureOf(h, "b").idle && !A.figureOf(h, "a").out);
  t("первая ставка — старт", A.minBid(h) === 450 && !A.placeBid(h, "p1", 449) && A.placeBid(h, "p1", 450));
  t("себя не перебить", !A.placeBid(h, "p1", 600));
  t("ниже шага нельзя", !A.placeBid(h, "p2", 474) && A.placeBid(h, "p2", 475), A.minBid(h));
  t("лидер не пасует", !A.passBid(h, "p2") && A.passBid(h, "p1"));
  t("после паса не ставят", !A.placeBid(h, "p1", 600));
  t("мусор не принят", !A.placeBid(h, "нет", 600) && !A.placeBid(h, "a", NaN) && !A.placeBid(h, "a", "1e9x"));
  h.phase = "sold";
  t("после молотка поздно", !A.placeBid(h, "a", 500));
}
{
  const s = A.settle({ lead: null, price: 450, figures: [] }, LOT);
  t("без ставок не продано", !s.sold);
  const h = newHall({}); A.placeBid(h, "p1", 450);
  t("ниже цены хозяина не продаётся", !A.settle(h, { ...LOT, owner: { actorId: "z", reserve: 500 } }).sold);
  eq("итог", A.settle(h, LOT), { sold: true, id: "p1", pc: true, name: "p1", price: 450 });
}
/* прогон 3000 торгов целиком: потолки не превышены, всё кончается */
{
  const r = rng(42);
  let worst = 0, stuck = 0, over = 0, kinds = new Set(), sumRatio = 0, n = 0;
  for (let i = 0; i < 3000; i++) {
    const ceil = Object.fromEntries(RIV.map((x) => [x.id, A.ceilingFor(x, LOT, r)]));
    const nat = Object.fromEntries(RIV.map((x) => [x.id, x.nature]));
    const h = A.openHall(LOT, RIV.map((x) => ({ id: x.id, pc: false, name: x.name })), ceil);
    let k = 0;
    for (; k < 500; k++) {
      for (const q of A.quitters(h)) A.passBid(h, q.id);
      const d = A.pickRival(h, nat, r);
      if (!d) break;
      kinds.add(d.at);
      if (!A.placeBid(h, d.id, d.amount)) { stuck++; break; }
      if (h.price > ceil[d.id]) over++;
    }
    worst = Math.max(worst, k);
    if (h.lead) { n++; sumRatio += h.price / LOT.value; }
  }
  t("никто не выше потолка", over === 0);
  t("торги всегда кончаются", stuck === 0 && worst < 200, `${stuck} ${worst}`);
  t("ставят и сразу, и на счёт", kinds.size === 3);
  const avg = sumRatio / n;
  t("NPC между собой торгуются ниже торговца", avg > 0.5 && avg < 0.95, avg.toFixed(2));
  t("обычно лот кому-то нужен", n > 2500, n);
}

/* ── броски ── */
{
  const rv = RIV[2], h = newHall({ [rv.id]: 800 });
  const ins = A.applySkill(h, rv, "p1", "ins", 20, 15, rng(3));
  t("проницательность даёт примерный потолок", ins.ok && Math.abs(ins.hint - 800) <= 800 * 0.1, JSON.stringify(ins));
  t("второй раз нельзя", A.applySkill(h, rv, "p1", "per", 30, 15) === null);
  t("другому можно, убеждение снижает", A.applySkill(h, rv, "p2", "per", 30, 15).ok && h.ceilings[rv.id] === 680);
  const h2 = newHall({ [rv.id]: 800 });
  t("провал запугивания поднимает", !A.applySkill(h2, rv, "p1", "itm", 2, 15).ok && h2.ceilings[rv.id] === 920);
  t("чужой навык не принят", A.applySkill(h2, rv, "p2", "ath", 30, 15) === null);
  t("провал проницательности молчит", A.applySkill(h2, rv, "p2", "ins", 2, 15).hint === undefined);
}

/* ── сданное ── */
{
  const r = rng(11);
  let sold = 0, low = 0, high = 0;
  for (let i = 0; i < 2000; i++) {
    const c = A.resolveConsign(A.normalizeConsign({ value: 1000, reserve: 500 }), RIV, r);
    if (c.status === "sold") { sold++; if (c.price < 500) low++; if (c.price > 1350) high++; }
  }
  t("не дешевле цены игрока", low === 0 && high === 0);
  t("за полцены берут часто", sold > 1200, sold);
  let dear = 0;
  for (let i = 0; i < 1000; i++) if (A.resolveConsign(A.normalizeConsign({ value: 1000, reserve: 1400 }), RIV, r).status === "sold") dear++;
  t("дороже рынка не берут", dear === 0, dear);
  t("без соперников тоже решается", ["sold", "unsold"].includes(A.resolveConsign(A.normalizeConsign({ value: 10, reserve: 3 }), [], r).status));
}

/* ── рассадка ── */
for (let n = 1; n <= 11; n++) {
  const s = A.seat(Array.from({ length: n }, (_, i) => ({ id: i, pc: i % 3 === 0 })));
  const xs = s.filter((f) => f.x !== null).map((f) => f.x);
  t(`мест на ${n}`, s.length === n && xs.length === Math.min(n, A.MAX_SEATS) && new Set(xs).size === xs.length);
}
t("персонаж сидит в середине", A.seat([{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5, pc: true }]).find((f) => f.pc).x === 742);

/* ── переводы и манифест ── */
{
  const flat = (o, p = "") => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? flat(v, `${p}${k}.`) : [`${p}${k}`]));
  const man = JSON.parse(fs.readFileSync(path.join(ROOT, "module.json"), "utf8"));
  const [ru, en] = ["ru", "en"].map((l) => JSON.parse(fs.readFileSync(path.join(ROOT, `lang/${l}.json`), "utf8")));
  const kr = flat(ru).sort(), ke = flat(en).sort();
  eq("ключи ru = en", kr.filter((k) => !ke.includes(k)).concat(ke.filter((k) => !kr.includes(k))), []);
  t("в английском нет кириллицы", !/[а-яё]/i.test(JSON.stringify(en)));
  const pairs = (o, p = "") => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? pairs(v, `${p}${k}.`) : [`${p}${k} ${(v.match(/\{\w+\}/g) ?? []).sort().join()}`])).sort();
  for (const { lang, path: file } of man.languages.filter((l) => l.lang !== "en")) {
    const o = JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));
    eq(`ключи и подстановки ${lang} = en`, pairs(o), pairs(en));
    if (lang !== "ru") t(`в ${lang} нет кириллицы`, !/[а-яё]/i.test(JSON.stringify(o)));
  }
  for (const f of [...man.esmodules, ...man.styles, ...man.languages.map((l) => l.path)]) t(`есть ${f}`, fs.existsSync(path.join(ROOT, f)));
  const code = fs.readdirSync(path.join(ROOT, "scripts")).map((f) => fs.readFileSync(path.join(ROOT, "scripts", f), "utf8")).join("\n");
  const used = [...code.matchAll(/\bL[F]?\("([\w.]+)"/g)].map((m) => `BURNAUC.${m[1]}`);
  for (const k of new Set(used)) t(`строка ${k}`, kr.includes(k));
  for (const k of A.PHRASES) t(`фраза ${k}`, kr.includes(`BURNAUC.Phrase.${k}`));
  for (const k of Object.keys(A.NATURES)) t(`характер ${k}`, kr.includes(`BURNAUC.Nature.${k}`));
  const css = fs.readFileSync(path.join(ROOT, "styles/auction.css"), "utf8");
  for (const m of css.matchAll(/url\("?\.\.\/(assets\/[^")]+)/g)) t(`файл ${m[1]}`, fs.existsSync(path.join(ROOT, m[1])));
  t("стили не вылезают наружу", !/^(html|body|button|\*)\s*[{,]/m.test(css));
}

console.log(`${ok} прошло, ${bad} провалов`);
process.exit(bad ? 1 : 0);
