/** 🔥 Auction — книга ГМа: лоты, соперники, сданное игроками, сам аукцион. */

import { MODULE_ID, NATURES, PHRASES, newId, normalizeHouse, normalizeLot, normalizeRival, valueOf, defaultStart, fmt, resolveConsign, commissionOf, isUnident } from "./logic.mjs";
import { loadStore, getHouse, houseIds, mutate, editHouse } from "./store.mjs";
import { engraveLot, engraveFace, guessFace } from "./engrave.mjs";
import { lotView, giveItem, typeLine } from "./items.mjs";
import { party, figureImg } from "./engine.mjs";
import { L, LF, esc, asset, urlOf, el, openStage, stageEl, screenName, plank, fitText, printFrame, rule, RING } from "./frame.mjs";

const PAGE = 12;
const TABS = ["lots", "rivals", "consigned", "house"];
const st = { id: null, tab: "lots", sel: {}, page: {}, run: 0, act: null };
export const managerOpen = () => screenName() === "book";
export const currentHouse = () => st.id;

/** act: {publish(id|null), published(), hall(id), changed(id), board(id)} */
export async function openBook(act, id = null) {
  if (act) st.act = act;
  await loadStore();
  const ids = houseIds();
  if (!ids.length) { st.id = newId(); await mutate((all) => { all[st.id] = normalizeHouse({ id: st.id, name: L("NewHouse"), when: L("NewWhen") }); }); }
  else st.id = [id, st.id, st.act.published()].find((x) => ids.includes(x)) ?? ids[0];
  const host = openStage("book");
  host.innerHTML = `<img class="bg" src="${asset("counter.webp")}"><div class="tone a"></div><div class="tone b"></div>
    <div class="sheet left"><div class="deco"></div><div class="top"></div><div class="body"></div></div>
    <div class="sheet right">${printFrame(400, 652, 72, "")}<h2></h2><div class="body bau-nodrag"></div></div><div class="vg"></div><div class="bl"></div><div class="br"></div>`;
  host.addEventListener("dragover", (ev) => ev.preventDefault());
  host.addEventListener("drop", onDrop);
  await draw();
}

export const refreshBook = () => (managerOpen() ? draw() : null);

async function edit(fn) {
  const r = await editHouse(st.id, fn);
  await st.act.changed(st.id);
  await refreshBook();
  return r;
}

async function draw() {
  const host = stageEl(), run = ++st.run, house = getHouse(st.id);
  if (!house) return openBook(null);
  const $ = (s) => host.querySelector(s);
  $(".left .deco").innerHTML = printFrame(812, 652, 72, ["lots", "rivals", "consigned"].includes(st.tab) ? rule(34, 778, 268) + rule(34, 778, 457) : "");
  top($(".top"), house);
  const left = document.createElement("div"), right = document.createElement("div");
  left.className = `body ${st.tab}`;
  right.className = "body bau-nodrag";
  await { lots, rivals, consigned, house: houseTab }[st.tab](house, left, right, host);
  if (run !== st.run || stageEl() !== host) return;
  $(".left .body").replaceWith(left);
  $(".right .body").replaceWith(right);
  left.querySelectorAll(".cell b").forEach((b) => fitText(b, 186, 18, 11));
  left.querySelectorAll(".cell i").forEach((b) => fitText(b, 184, 20, 11));
  $(".right h2").textContent = L(`Tab.${st.tab}`);
  fitText($(".right h2"), 360, 36, 18);
  const pub = st.act.published() === st.id;
  $(".bl").replaceChildren(
    plank(L(pub ? "Unpublish" : "Publish"), () => st.act.publish(pub ? null : st.id), { sel: pub }),
    plank(L("OpenHall"), () => st.act.hall(st.id)),
    ...(st.tab === "consigned" ? [plank(L("NextVisit"), nextVisit)] : st.tab === "rivals" ? [plank(L("NewRival"), newRival)] : [])
  );
}

function top(box, house) {
  const sel = el(`<select aria-label="${esc(L("House"))}">${houseIds().map((i) => `<option value="${i}" ${i === st.id ? "selected" : ""}>${esc(getHouse(i).name || "—")}</option>`).join("")}<option value="+">${esc(L("AddHouse"))}</option></select>`);
  sel.addEventListener("change", async () => {
    if (sel.value === "+") { const id = newId(); await mutate((all) => { all[id] = normalizeHouse({ id, name: L("NewHouse"), when: L("NewWhen"), rivals: house.rivals.map((r) => ({ ...r, id: newId(), spent: 0 })), auctioneer: house.auctioneer, phrases: house.phrases, faces: house.faces }); }); st.id = id; st.tab = "house"; }
    else st.id = sel.value;
    draw();
  });
  const tabs = TABS.map((t) => { const b = el(`<button type="button" class="tab ${t === st.tab ? "on" : ""}">${esc(L(`Tab.${t}`))}${t === "consigned" && house.consigned.length ? ` ${house.consigned.length}` : ""}</button>`); b.addEventListener("click", () => { st.tab = t; draw(); }); return b; });
  box.replaceChildren(sel, ...tabs);
}

/** Сетка ячеек с перелистыванием. rows: [{id, name, line, cls, pic: async()=>node}] */
async function grid(box, rows, empty) {
  const t = st.tab, pages = Math.max(1, Math.ceil(rows.length / PAGE));
  st.page[t] = Math.max(0, Math.min(st.page[t] ?? 0, pages - 1));
  if (!rows.some((r) => r.id === st.sel[t])) st.sel[t] = rows[0]?.id ?? null;
  for (const [i, r] of rows.slice(st.page[t] * PAGE, (st.page[t] + 1) * PAGE).entries()) {
    const b = el(`<button type="button" class="cell ${r.cls ?? ""} ${r.id === st.sel[t] ? "cur" : ""}" style="left:${24 + (i % 4) * 192}px;top:${88 + Math.floor(i / 4) * 189}px"><b>${esc(r.name)}</b><i>${esc(r.line)}</i>${RING}</button>`);
    b.prepend(await r.pic());
    b.addEventListener("click", () => { st.sel[t] = r.id; draw(); });
    box.append(b);
  }
  if (!rows.length) box.append(el(`<div class="empty">${esc(empty)}</div>`));
  if (pages > 1) for (const [s, x, c] of [[-1, 366, "‹"], [1, 410, "›"]]) {
    const a = el(`<button type="button" class="pg" style="left:${x}px;top:626px">${c}</button>`);
    a.disabled = st.page[t] + s < 0 || st.page[t] + s >= pages;
    a.addEventListener("click", () => { st.page[t] += s; draw(); });
    box.append(a);
  }
  return rows.find((r) => r.id === st.sel[t]) ?? null;
}

/* ─────────────────────────────── Поля ────────────────────────────────── */

function field(label, kind, value, fn, o = {}) {
  const id = `bau-${Math.random().toString(36).slice(2)}`;
  const input = kind === "check" ? `<input id="${id}" type="checkbox" ${value ? "checked" : ""}>`
    : kind === "select" ? `<select id="${id}">${Object.entries(o.options).map(([k, v]) => `<option value="${k}" ${k === value ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>`
    : kind === "range" ? `<input id="${id}" type="range" min="${o.min}" max="${o.max}" step="${o.step}" value="${value}">`
    : `<input id="${id}" type="${kind}" value="${esc(value)}" ${kind === "number" ? `min="${o.min ?? 0}"` : ""} ${o.ph ? `placeholder="${esc(o.ph)}"` : ""}>`;
  const row = el(`<div class="fld ${kind}"><label for="${id}">${esc(label)}</label>${input}</div>`), i = row.querySelector("input, select");
  i.addEventListener("change", () => fn(kind === "check" ? i.checked : kind === "number" || kind === "range" ? Number(i.value) : i.value));
  return row;
}
const head = (pic, name, sub) => {
  const d = el(`<div class="head"><div class="hc"></div><div class="hn">${esc(name)}</div><div class="ht">${esc(sub)}</div></div>`);
  if (pic) d.querySelector(".hc").append(pic);
  requestAnimationFrame(() => fitText(d.querySelector(".hn"), 330, 30, 14));
  return d;
};
const tools = (...b) => { const d = el(`<div class="tools"></div>`); d.append(...b.filter(Boolean)); return d; };
const link = (text, fn) => { const b = el(`<button type="button" class="lnk">${esc(text)}</button>`); b.addEventListener("click", fn); return b; };

/* ─────────────────────────────── Лоты ────────────────────────────────── */

async function lots(house, left, right) {
  const row = await grid(left, house.lots.map((l) => ({
    id: l.id, name: (l.data.name ?? "") + (l.qty > 1 ? ` × ${l.qty}` : ""), cls: l.status,
    line: l.status === "sold" ? LF("SoldFor", { price: fmt(l.soldFor) }) : l.status === "passed" ? L("Passed") : fmt(l.start) + (l.sealed ? ` · ${L("SealedShort")}` : ""),
    pic: () => engraveLot(l.data.img, 158, 112, 12600)
  })), L("DropLots"));
  const l = house.lots.find((x) => x.id === row?.id);
  if (!l) return;
  const set = (patch) => edit((h) => { const x = h.lots.find((y) => y.id === l.id); if (x) Object.assign(x, patch); });
  right.append(head(await engraveLot(l.data.img, 300, 150, 30000), l.data.name ?? "", [typeLine(l.data), isUnident(l.data) ? L("UnidentShort") : ""].filter(Boolean).join(", ")));
  if (l.owner) right.append(el(`<div class="note">${esc(LF("OwnerNote", { name: l.owner.name, price: fmt(l.owner.reserve) }))}</div>`));
  right.append(
    field(L("RowMerchant"), "number", l.value, (v) => set({ value: v })),
    field(L("RowStart"), "number", l.start, (v) => set({ start: v }), { min: 1 }),
    ...(l.owner ? [] : [field(L("RowQty"), "number", l.qty, (v) => set({ qty: v }), { min: 1 })]),
    field(L("Sealed"), "check", l.sealed, (v) => set({ sealed: v })),
    field(L("OnBoard"), "check", l.shown, (v) => set({ shown: v })),
    tools(
      l.status !== "on" && !(l.owner && l.status === "sold") ? link(L("BackOn"), () => relist(l)) : null,
      link(L("MoveUp"), () => edit((h) => { const i = h.lots.findIndex((x) => x.id === l.id); if (i > 0) h.lots.splice(i - 1, 0, ...h.lots.splice(i, 1)); })),
      link(L("Delete"), () => edit((h) => {
        h.lots = h.lots.filter((x) => x.id !== l.id);
        const c = l.owner && h.consigned.find((x) => x.id === l.owner.consignId);
        if (c?.status === "lot") c.status = "held";
      }))
    )
  );
  if (l.status === "sold") right.append(el(`<div class="note">${esc(`${l.soldTo}, ${fmt(l.soldFor)}`)}</div>`));
}

const relist = (l) => edit((h) => {
  const x = h.lots.find((y) => y.id === l.id), c = x?.owner && h.consigned.find((y) => y.id === x.owner.consignId);
  if (!x || (x.owner && c?.status !== "unsold" && c?.status !== "held")) return;
  Object.assign(x, { status: "on", soldTo: "", soldFor: 0 });
  if (c) c.status = "lot";
});

/* ───────────────────────────── Соперники ─────────────────────────────── */

async function rivals(house, left, right) {
  const a = house.auctioneer, pcs = party({ active: false });
  const face = async (img, f) => engraveFace(img || "icons/svg/mystery-man.svg", 110, f ?? await guessFace(img || "icons/svg/mystery-man.svg"));
  const row = await grid(left, [
    { id: "auc", name: a.name || L("Auctioneer"), line: L("Auctioneer"), pic: () => face(a.img, a.face) },
    ...house.rivals.map((r) => ({ id: r.id, name: r.name, line: L(`Nature.${r.nature}`), cls: r.on ? "" : "passed", pic: () => face(r.img, r.face) })),
    ...pcs.map((p) => ({ id: p.actor.id, name: p.actor.name, line: L("Hero"), pic: () => face(figureImg(p.actor), house.faces[p.actor.id]?.face) }))
  ], "");
  const id = row.id;
  if (id === "auc") {
    const set = (p) => edit((h) => { Object.assign(h.auctioneer, p); });
    right.append(await faceEditor(a.img, a.face, (f) => set({ face: f })), field(L("Name"), "text", a.name, (v) => set({ name: v })), picture(a.img, (img) => set({ img, face: null })), el(`<div class="note">${esc(L("DropAuctioneer"))}</div>`));
    return;
  }
  const r = house.rivals.find((x) => x.id === id);
  if (!r) {
    const p = pcs.find((x) => x.actor.id === id), f = house.faces[id];
    const set = (q) => edit((h) => { const o = h.faces[id]; h.faces[id] = { m: o?.face?.m ?? f?.face?.m, h: o?.face?.h ?? f?.face?.h, dat: o?.dat ?? "", ...q }; });
    right.append(await faceEditor(figureImg(p.actor), f?.face, (q) => set(q)), head(null, p.actor.name, L("Hero")), field(L("Dative"), "text", f?.dat ?? "", (v) => set({ dat: v }), { ph: p.actor.name }));
    return;
  }
  const set = (p) => edit((h) => { const x = h.rivals.find((y) => y.id === id); if (x) Object.assign(x, p); });
  right.append(
    await faceEditor(r.img, r.face, (f) => set({ face: f })),
    field(L("Name"), "text", r.name, (v) => set({ name: v })),
    field(L("Dative"), "text", r.dat, (v) => set({ dat: v }), { ph: r.name }),
    field(L("NatureLabel"), "select", r.nature, (v) => set({ nature: v }), { options: Object.fromEntries(Object.keys(NATURES).map((k) => [k, L(`Nature.${k}`)])) }),
    field(L("Budget"), "number", r.budget, (v) => set({ budget: v, spent: 0 })),
    field(L("Comes"), "check", r.on, (v) => set({ on: v })),
    picture(r.img, (img) => set({ img, face: null }), link(L("Delete"), () => edit((h) => { h.rivals = h.rivals.filter((x) => x.id !== id); })))
  );
}

/**
 * Рамка головы стоит на месте, картинка под ней двигается: тянуть — сдвиг, колесо и ползунок — масштаб.
 * Рамка — то, что в зале встаёт над лавкой: рот на 72 % её высоты.
 */
const FE = { w: 330, h: 210, top: 40, fh: 130 };
async function faceEditor(img, face, fn) {
  const src = img || "icons/svg/mystery-man.svg", f = structuredClone(face ?? await guessFace(src));
  const mx = FE.w / 2, my = FE.top + FE.fh * 0.72, x0 = 34, x1 = FE.w - 34, y0 = FE.top, y1 = FE.top + FE.fh;
  const box = el(`<div class="fe"><div class="view bau-nodrag"><img draggable="false" alt="" src="${esc(urlOf(src))}"><svg viewBox="0 0 ${FE.w} ${FE.h}">
    <path fill="#1a100acc" fill-rule="evenodd" d="M0 0H${FE.w}V${FE.h}H0ZM${x0} ${y0}H${x1}V${y1}H${x0}Z"/>
    <rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="none" stroke="#c9a25a" stroke-width="2"/>
    <path d="M${mx - 7} ${my}h14M${mx} ${my - 7}v14" stroke="#c0392b" stroke-width="2.5"/></svg></div></div>`);
  const view = box.querySelector(".view"), im = box.querySelector("img");
  const ar = await new Promise((r) => { const t = new Image(); t.onload = () => r((t.naturalWidth || 1) / (t.naturalHeight || 1)); t.onerror = () => r(1); t.src = urlOf(src); });
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const place = () => {
    const H = FE.fh / f.h, W = H * ar;
    Object.assign(im.style, { height: `${H}px`, width: `${W}px`, left: `${mx - f.m[0] * W}px`, top: `${my - f.m[1] * H}px` });
  };
  let timer = null;
  const save = (ms = 0) => { clearTimeout(timer); timer = setTimeout(() => fn({ m: [...f.m], h: f.h }), ms); };
  // сдвиг: курсор тянет картинку, точка рта уходит в обратную сторону
  let d = null;
  view.addEventListener("pointerdown", (ev) => { if (ev.button !== 0) return; d = { x: ev.clientX, y: ev.clientY, m: [...f.m], k: view.getBoundingClientRect().width / FE.w }; view.setPointerCapture(ev.pointerId); view.classList.add("grab"); });
  view.addEventListener("pointermove", (ev) => {
    if (!d) return;
    const H = FE.fh / f.h, W = H * ar;
    f.m = [clamp(d.m[0] - (ev.clientX - d.x) / d.k / W, 0, 1), clamp(d.m[1] - (ev.clientY - d.y) / d.k / H, 0, 1)];
    place();
  });
  const end = () => { if (!d) return; d = null; view.classList.remove("grab"); save(); };
  view.addEventListener("pointerup", end);
  view.addEventListener("pointercancel", end);
  // масштаб: ползунок по логарифму, вправо — крупнее
  const zoom = field(L("HeadSize"), "range", -Math.log(f.h), () => save(), { min: 0, max: 3, step: 0.01 });
  const slider = zoom.querySelector("input");
  slider.addEventListener("input", () => { f.h = clamp(Math.exp(-Number(slider.value)), 0.05, 1); place(); });
  view.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    f.h = clamp(f.h * (ev.deltaY < 0 ? 1 / 1.08 : 1.08), 0.05, 1);
    slider.value = String(-Math.log(f.h));
    place();
    save(400);
  }, { passive: false });
  place();
  box.append(zoom, el(`<div class="note">${esc(L("FaceHint"))}</div>`));
  return box;
}

const picture = (img, fn, ...more) => tools(link(L("PickImage"), () => new foundry.applications.apps.FilePicker.implementation({ type: "image", current: img, callback: fn }).render(true)), ...more);

async function newRival() {
  const id = newId(), keys = Object.keys(NATURES);
  st.sel.rivals = id;
  await edit((h) => { h.rivals.push(normalizeRival({ id, name: L("NewRivalName"), nature: keys[h.rivals.length % keys.length] })); });
}

/* ────────────────────────────── Сданное ──────────────────────────────── */

async function consigned(house, left, right) {
  const line = (c) => (c.status === "sold" ? LF("SoldFor", { price: fmt(c.price) }) : c.status === "unsold" ? L("Unsold") : c.status === "lot" ? L("OnLots") : LF("HeldFrom", { price: fmt(c.reserve) }));
  const row = await grid(left, house.consigned.map((c) => ({ id: c.id, name: c.data.name ?? "", line: line(c), cls: c.status, pic: () => engraveLot(c.data.img, 158, 112, 12600) })), L("NoConsigned"));
  const c = house.consigned.find((x) => x.id === row?.id);
  if (!c) return;
  right.append(head(await engraveLot(c.data.img, 300, 170, 34000), c.data.name ?? "", c.who));
  const r = (t, v) => el(`<div class="fld ro"><label>${esc(t)}</label><b>${esc(v)}</b></div>`);
  right.append(r(L("RowMerchant"), fmt(c.value)), r(L("RowReserve"), fmt(c.reserve)), r(L("Status"), line(c)));
  if (c.status === "sold") right.append(r(L("RowHand"), fmt(c.price - commissionOf(c.price, house.commission))));
  if (c.status === "held" || c.status === "unsold") right.append(tools(
    link(L("ToLots"), () => edit((h) => {
      const x = h.consigned.find((y) => y.id === c.id);
      if (!x || !["held", "unsold"].includes(x.status)) return;
      x.status = "lot";
      h.lots = h.lots.filter((l) => !(l.owner?.consignId === c.id));
      h.lots.push(normalizeLot({ data: x.data, value: x.value, start: Math.min(defaultStart(x.value), x.reserve), owner: { actorId: x.actorId, name: x.who, reserve: x.reserve, consignId: x.id } }));
    })),
    link(L("GiveBack"), () => edit(async (h) => {
      const x = h.consigned.find((y) => y.id === c.id), actor = game.actors.get(x?.actorId);
      if (!actor) return void ui.notifications.warn(L("NoActor"));
      await giveItem(actor, x.data, 1);
      h.consigned = h.consigned.filter((y) => y !== x);
      h.lots = h.lots.filter((l) => l.owner?.consignId !== c.id);
    }))
  ));
}

/** Следующий визит: сданное расходится, соперники снова при деньгах. */
const nextVisit = () => edit((h) => {
  h.consigned = h.consigned.map((c) => (c.status === "held" || c.status === "unsold" ? resolveConsign(c, h.rivals) : c));
  h.lots = h.lots.filter((l) => l.status === "on");
  h.going = {};
  for (const r of h.rivals) r.spent = 0;
});

/* ────────────────────────────── Аукцион ──────────────────────────────── */

async function houseTab(house, left, right) {
  const set = (p) => edit((h) => { Object.assign(h, p); });
  const col = el(`<div class="form bau-nodrag"></div>`);
  col.append(field(L("HouseName"), "text", house.name, (v) => set({ name: v })), field(L("HouseWhen"), "text", house.when, (v) => set({ when: v })));
  for (const k of PHRASES) col.append(field(L(`PhraseLabel.${k}`), "text", house.phrases[k], (v) => edit((h) => { h.phrases[k] = v; }), { ph: L(`Phrase.${k}`).replace(/\n/g, " ") }));
  left.append(col);
  right.append(
    field(L("Commission"), "number", house.commission, (v) => set({ commission: v })),
    field(L("DC"), "number", house.dc, (v) => set({ dc: v })),
    el(`<div class="note">${esc(L("PhraseHint"))}</div>`),
    tools(link(L("PlaceBoard"), () => st.act.board(st.id))),
    tools(link(L("DeleteHouse"), async () => {
      const yes = await foundry.applications.api.DialogV2.confirm({ window: { title: L("DeleteHouse") }, content: `<p>${esc(LF("DeleteHouseAsk", { name: house.name, n: house.consigned.length }))}</p>` });
      if (!yes) return;
      if (st.act.published() === st.id) await st.act.publish(null);
      await mutate((all) => { delete all[st.id]; });
      st.id = null;
      openBook(null);
    }))
  );
}

/* ───────────────────────────── Бросить ───────────────────────────────── */

async function onDrop(ev) {
  ev.preventDefault();
  ev.stopPropagation();
  let d;
  try { d = JSON.parse(ev.dataTransfer.getData("text/plain")); } catch { return; }
  await dropData(d);
}

/** Item / RollTable / Folder → лоты, Actor → соперник (или аукционист, если выбран). */
export async function dropData(d) {
  const doc = await fromUuid(d?.uuid ?? "");
  if (!doc) return;
  if (doc.documentName === "Actor") {
    const img = figureImg(doc);
    if (st.tab === "rivals" && st.sel.rivals === "auc") return edit((h) => { h.auctioneer = { name: doc.name, img, face: null }; });
    const id = newId(), keys = Object.keys(NATURES);
    st.tab = "rivals";
    st.sel.rivals = id;
    return edit((h) => { h.rivals.push(normalizeRival({ id, name: doc.name, img, nature: keys[h.rivals.length % keys.length] })); });
  }
  let items = [];
  if (doc.documentName === "Item") items = [doc];
  else if (doc.documentName === "Folder" && doc.type === "Item") items = doc.contents;
  else if (doc.documentName === "RollTable") {
    const { results } = await doc.draw({ displayChat: false });
    for (const r of results) {
      const it = await fromUuid(r.documentUuid ?? "");
      if (it?.documentName === "Item") items.push(it);
    }
    if (!items.length) ui.notifications.warn(L("TableEmpty"));
  }
  if (!items.length) return;
  const made = items.filter((i) => i.system?.price !== undefined || i.system?.quantity !== undefined).map((i) => {
    const data = i.toObject(), value = valueOf(data);
    return normalizeLot({ data, value, qty: 1, start: defaultStart(value) });
  });
  if (!made.length) return;
  st.tab = "lots";
  st.sel.lots = made.at(-1).id;
  st.page.lots = 999;
  await edit((h) => { h.lots.push(...made); });
}

export { MODULE_ID, lotView };
