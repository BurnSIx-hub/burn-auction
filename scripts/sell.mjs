/** 🔥 Auction — «сдать своё»: вещи героя и расписка с печатью. */

import { fmt, valueOf, roundPrice, reserveStep, commissionOf, isUnident, isId } from "./logic.mjs";
import { engraveLot } from "./engrave.mjs";
import { L, LF, esc, asset, el, openStage, stageEl, screenName, plank, fitText, printFrame, rule, coin, RING } from "./frame.mjs";

const PAGE = 12;
const SELLABLE = new Set(["weapon", "equipment", "consumable", "tool", "loot", "container"]);
const st = { view: null, act: null, cur: null, page: 0, run: 0, reserve: new Map() };

export const sellView = () => (screenName() === "sell" ? st.view : null);

/**
 * view: {id, name, commission, actorId, consigned:[{id,name,img,type,value,reserve,status,price}]}
 * act: {consign(itemId, reserve), back(id), collect(id), poster(), typeLine(data)}
 */
export async function openSell(view, act, { stamp = null } = {}) {
  const same = screenName() === "sell";
  Object.assign(st, { view, act });
  const run = ++st.run, host = same ? stageEl() : openStage("sell");
  if (!same) {
    st.page = 0;
    host.innerHTML = `<img class="bg" src="${asset("counter.webp")}"><div class="tone a"></div><div class="tone b"></div>
      <div class="sheet left">${printFrame(812, 652, 72, rule(34, 778, 268) + rule(34, 778, 457))}<h2>${esc(L("SellTitle"))}</h2><div class="gold"></div><div class="cells"></div></div>
      <div class="sheet right">${printFrame(400, 652, 72, rule(70, 330, 356) + coin(54, 38, 19) + coin(346, 38, 19))}<h2>${esc(L("Receipt"))}</h2><div class="hc"></div><div class="hn"></div><div class="ht"></div><div class="rows"></div>${stampSvg()}</div>
      <div class="vg"></div><div class="bl"></div><div class="br"></div>`;
    host.querySelector(".bl").append(plank(L("ToPoster"), () => st.act.poster()));
    for (const k of ["h2"]) host.querySelectorAll(k).forEach((h) => fitText(h, h.closest(".right") ? 230 : 560, 40, 20));
  }
  await draw(host, run, stamp);
}

export const stampSvg = () => `<svg class="st" viewBox="0 0 150 150" filter="url(#bau-worn)"><g fill="none" stroke="#8c1d14"><circle cx="75" cy="75" r="69" stroke-width="6"/><circle cx="75" cy="75" r="58" stroke-width="2"/><path stroke-width="5.5" d="M67 23l16 16M83 23l-16 16M67 111l16 16M83 111l-16 16"/></g><text x="75" y="82" text-anchor="middle" font-weight="900" font-size="21" fill="#8c1d14"></text></svg>`;

function rowsOf(actor) {
  const mine = st.view.consigned.map((c) => ({ kind: "c", id: c.id, ...c }));
  const own = (actor?.items.contents ?? []).filter((i) => SELLABLE.has(i.type) && !isUnident(i) && !i.system.container && !(i.type === "container" && i.system.contents?.size) && (i.system.quantity ?? 1) > 0)
    .map((i) => ({ kind: "i", id: i.id, name: i.name, img: i.img, type: st.act.typeLine(i.toObject()), value: valueOf(i), qty: i.system.quantity ?? 1, status: "own" }))
    .sort((a, b) => b.value - a.value);
  return [...mine, ...own];
}

async function draw(host, run, stamp) {
  const actor = game.actors.get(st.view.actorId), rows = rowsOf(actor), $ = (s) => host.querySelector(s);
  if (stamp && isId(stamp)) st.cur = stamp;
  if (!rows.some((r) => r.id === st.cur)) st.cur = rows[0]?.id ?? null;
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  if (stamp) st.page = Math.floor(rows.findIndex((r) => r.id === st.cur) / PAGE);
  st.page = Math.max(0, Math.min(st.page, pages - 1));
  $(".gold").textContent = LF("Gold", { n: fmt(Number(actor ? st.view.gold : 0)) });
  const box = el(`<div class="cells"></div>`);
  for (const [i, r] of rows.slice(st.page * PAGE, st.page * PAGE + PAGE).entries()) {
    const line = r.status === "held" || r.status === "lot" ? LF("HeldFrom", { price: fmt(r.reserve) }) : r.status === "sold" ? LF("SoldFor", { price: fmt(r.price) }) : r.status === "unsold" ? L("Unsold") : fmt(r.value);
    const b = el(`<button type="button" class="cell ${r.status} ${r.id === st.cur ? "cur" : ""}" style="left:${24 + (i % 4) * 192}px;top:${88 + Math.floor(i / 4) * 189}px" aria-label="${esc(r.name)}"><b>${esc(r.name)}${r.qty > 1 ? ` × ${r.qty}` : ""}</b><i>${esc(line)}</i>${RING}</button>`);
    b.prepend(await engraveLot(r.img, 158, 112, 12600));
    b.addEventListener("click", () => { st.cur = r.id; draw(host, ++st.run); });
    box.append(b);
  }
  const r = rows.find((x) => x.id === st.cur);
  const art = r ? await engraveLot(r.img, 340, 190, 42000) : null;
  if (run !== st.run || !host.isConnected) return;
  $(".cells").replaceWith(box);
  box.querySelectorAll("b").forEach((b) => fitText(b, 186, 18, 11));
  box.querySelectorAll("i").forEach((b) => fitText(b, 180, 21, 12));
  if (pages > 1) for (const [s, x, t] of [[-1, 560, "‹"], [1, 604, "›"]]) {
    const a = el(`<button type="button" class="pg" style="left:${x}px" aria-label="${L(s < 0 ? "Prev" : "Next")}">${t}</button>`);
    a.disabled = st.page + s < 0 || st.page + s >= pages;
    a.addEventListener("click", () => { st.page += s; draw(host, ++st.run); });
    box.append(a);
  }
  receipt(host, r, art, stamp && r?.id === stamp);
}

function receipt(host, r, art, slam) {
  const $ = (s) => host.querySelector(s), S = $(".st"), B = $(".br");
  B.replaceChildren();
  S.classList.remove("on", "slam");
  $(".hc").replaceChildren(...(art ? [art] : []));
  $(".hn").textContent = r?.name ?? L("NothingToSell");
  fitText($(".hn"), 376, 32, 16);
  $(".ht").textContent = r?.type ?? "";
  fitText($(".ht"), 372, 18, 12);
  if (!r) { $(".rows").replaceChildren(); return; }
  const own = r.status === "own";
  if (own && !st.reserve.has(r.id)) st.reserve.set(r.id, roundPrice(r.value * 0.5));
  const price = r.status === "sold" ? r.price : own ? st.reserve.get(r.id) : r.reserve;
  const fee = commissionOf(price, st.view.commission);
  const row = (y, t, v, c = "") => `<div class="row ${c}" style="top:${y}px"><span>${esc(t)}</span><i></i>${v}</div>`;
  $(".rows").innerHTML = row(378, L("RowMerchant"), `<b>${fmt(r.value)}</b>`)
    + (own ? row(424, L("RowReserve"), `<button type="button" class="pm" data-d="-1" aria-label="${L("Less")}">−</button><b>${fmt(price)}</b><button type="button" class="pm" data-d="1" aria-label="${L("More")}">+</button>`)
      : row(424, L(r.status === "sold" ? "RowSold" : "RowReserve"), `<b>${fmt(price)}</b>`))
    + row(470, L("RowFee"), `<b>${fmt(fee)}</b>`) + row(526, L(r.status === "sold" ? "RowHand" : "RowHandFrom"), `<b>${fmt(price - fee)}</b>`, "red");
  for (const b of $(".rows").querySelectorAll(".pm")) b.addEventListener("click", (ev) => {
    const d = Number(b.dataset.d), k = ev.shiftKey ? 5 : 1;
    st.reserve.set(r.id, Math.max(1, d > 0 ? price + reserveStep(price) * k : price - reserveStep(Math.max(1, price - 1)) * k));
    receipt(host, r, art, false);
  });
  if (!own) {
    const t = S.querySelector("text");
    t.textContent = L(r.status === "sold" ? "StampSold" : r.status === "unsold" ? "StampUnsold" : "StampTaken");
    t.setAttribute("font-size", String(Math.min(21, 190 / t.textContent.length)));
    S.classList.add("on");
    if (slam) { void S.getBoundingClientRect(); S.classList.add("slam"); host.classList.remove("quake"); void host.offsetWidth; host.classList.add("quake"); }
  }
  if (own) B.append(plank(L("Consign"), (ev) => { ev.currentTarget.disabled = true; st.act.consign(r.id, price); }));
  else if (r.status === "sold") B.append(plank(LF("Collect", { n: fmt(price - fee) }), (ev) => { ev.currentTarget.disabled = true; st.act.collect(r.id); }));
  else if (r.status !== "lot") B.append(plank(L("TakeBack"), (ev) => { ev.currentTarget.disabled = true; st.act.back(r.id); }));
}
