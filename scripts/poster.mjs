/** 🔥 Auction — афиша: что сегодня с молотка и кто идёт. */

import { fmt } from "./logic.mjs";
import { engraveLot, engraveFace } from "./engrave.mjs";
import { L, LF, esc, asset, el, openStage, stageEl, screenName, plank, fitText, fitParts, textWidth, printFrame, rule, coin, RING, INK } from "./frame.mjs";

const PAGE = 12;
const st = { view: null, cur: null, page: 0, act: null, run: 0 };

export const posterView = () => (screenName() === "poster" ? st.view : null);

/**
 * view: {name, when, lots[], faces[{id,name,img,face,going}], me, going, gm}
 * act: {join(houseId), sell(houseId), book(), openHall()}
 */
export async function openPoster(view, act) {
  const same = screenName() === "poster" && st.view?.id === view.id;
  Object.assign(st, { view, act, cur: same && view.lots.some((l) => l.id === st.cur) ? st.cur : view.lots[0]?.id ?? null, page: same ? st.page : 0 });
  const run = ++st.run;
  const host = same ? stageEl() : openStage("poster");
  if (!same) {
    const deco = rule(34, 372, 298) + rule(34, 372, 470) + rule(844, 1182, 298) + rule(844, 1182, 470) + rule(430, 786, 576)
      + [390, 826].map((x) => `<path d="M${x} 134V640" stroke-width="1.3"/>`).join("");
    host.innerHTML = `<img class="bg" src="${asset("poster.webp")}"><div class="tone" style="left:84px;top:24px;width:1272px;height:712px"></div>
      <div class="sheet pr">${printFrame(1216, 660, 112, deco)}<svg class="fr logo" viewBox="0 0 1216 660"></svg><h1></h1><div class="sub"></div><div class="cells"></div>
      <div class="hero"><div class="hc"></div><div class="hn"></div><div class="ht"></div><div class="hd"></div><div class="hp"></div></div><div class="go"></div></div>
      <div class="vg"></div><div class="act"></div>`;
  }
  const $ = (s) => host.querySelector(s);
  $("h1").textContent = view.name;
  fitText($("h1"), 720, 60, 26);
  const half = Math.min(360, textWidth($("h1")) / 2);
  $(".logo").innerHTML = [-1, 1].map((s) => coin(608 + s * Math.min(418, half + 130), 60, 34) + `<path d="M${608 + s * (half + 26)} 60H${608 + s * (half + 78)}" stroke="${INK}" stroke-width="3"/>`).join("");
  $(".sub").textContent = view.when;
  await cells(host, run);
  if (run !== st.run) return;
  await Promise.all([hero(host, run), faces(host, run)]);
  buttons(host);
}

async function cells(host, run) {
  const box = document.createElement("div");
  const pages = Math.max(1, Math.ceil(st.view.lots.length / PAGE));
  st.page = Math.min(st.page, pages - 1);
  const list = st.view.lots.slice(st.page * PAGE, st.page * PAGE + PAGE);
  for (const [i, l] of list.entries()) {
    const b = el(`<button type="button" class="cell ${l.id === st.cur ? "cur" : ""} ${l.status}" style="left:${[18, 200, 836, 1018][i % 4]}px;top:${130 + Math.floor(i / 4) * 172}px" aria-label="${esc(l.name)}"><b>${esc(l.name)}${l.qty > 1 ? ` × ${l.qty}` : ""}</b><i>${l.status === "sold" ? LF("SoldFor", { price: fmt(l.soldFor) }) : fmt(l.start)}</i>${RING}</button>`);
    b.prepend(await engraveLot(l.img, 164, 106, 13000));
    b.addEventListener("click", () => { st.cur = l.id; host.querySelectorAll(".cell").forEach((c) => c.classList.toggle("cur", c === b)); hero(host, st.run); });
    box.append(b);
  }
  if (run !== st.run) return;
  const old = host.querySelector(".cells");
  box.className = "cells";
  old.replaceWith(box);
  box.querySelectorAll("b").forEach((b) => fitText(b, 186, 18, 11));
  if (pages > 1) for (const [s, x, t] of [[-1, 418, "‹"], [1, 772, "›"]]) {
    const a = el(`<button type="button" class="pg" style="left:${x}px" aria-label="${L(s < 0 ? "Prev" : "Next")}">${t}</button>`);
    a.disabled = st.page + s < 0 || st.page + s >= pages;
    a.addEventListener("click", () => { st.page += s; cells(host, st.run); });
    box.append(a);
  }
}

async function hero(host, run) {
  const l = st.view.lots.find((x) => x.id === st.cur), $ = (s) => host.querySelector(s);
  if (!l) { $(".hc").replaceChildren(); for (const k of [".hn", ".ht", ".hd", ".hp"]) $(k).textContent = k === ".hn" ? L("NoLots") : ""; return; }
  const c = await engraveLot(l.img, 390, 236, 66000);
  if (run !== st.run || l.id !== st.cur) return;
  $(".hc").replaceChildren(c);
  $(".hn").textContent = l.name + (l.qty > 1 ? ` × ${l.qty}` : "");
  fitText($(".hn"), 412, 40, 18);
  $(".ht").textContent = l.type;
  $(".hd").textContent = l.desc;
  fitHeight($(".hd"), 54, 20);
  $(".hp").innerHTML = l.status === "sold" ? `<b>${esc(LF("SoldFor", { price: fmt(l.soldFor) }))}</b><span>${esc(l.soldTo)}</span>`
    : `<b>${esc(LF("From", { price: fmt(l.start) }))}</b>${l.value ? `<span>${esc(LF("AtMerchant", { price: fmt(l.value) }))}</span>` : ""}`;
  fitParts($(".hp"), 420, 26);
}

/** Уменьшить кегль, пока текст не влезет по высоте. */
export function fitHeight(node, max, from, min = 13) {
  let s = from;
  do { node.style.fontSize = `${s}px`; node.style.lineHeight = `${Math.round(s * 1.24)}px`; } while (node.scrollHeight > max && --s >= min);
}

async function faces(host, run) {
  const out = [];
  for (const f of st.view.faces) {
    const d = el(`<div class="f ${f.going ? "y" : ""}" data-tooltip="${esc(f.name)}"></div>`);
    d.append(await engraveFace(f.img, 56, f.face));
    out.push(d);
  }
  if (run === st.run) host.querySelector(".go").replaceChildren(...out);
}

function buttons(host) {
  const v = st.view, out = [];
  if (v.me) {
    out.push(plank(L("ToAuction"), () => st.act.join(v.id), { cls: "w" }));
    out.push(plank(L("SellThings"), () => st.act.sell(v.id), { cls: "w" }));
  }
  if (v.gm) {
    out.push(plank(L("GmBook"), () => st.act.book()));
    out.push(plank(L(v.hall ? "ToHall" : "OpenHall"), () => st.act.openHall()));
  }
  host.querySelector(".act").replaceChildren(...out);
}
