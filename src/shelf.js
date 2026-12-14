// 仮画面：店内を歩いて回る棚（/mock/shelf.html）
// 棚の中身は /mock/shelf.json から少しずつ読み込む。移動の演出は Enter・タップ・スキップボタンで飛ばせる
(() => {
  const $ = (id) => document.getElementById(id);
  const store = $("store");
  if (!store) return;
  const INDEX = JSON.parse($("shelf-index").textContent);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const KIND = { new: "入口", genre: "ジャンルの棚", director: "監督の棚" };
  const items = {}; // slug → 作品の情報（小窓用）
  let cur = JSON.parse($("shelf-first").textContent);
  let busy = false;

  // 演出のオン・オフ（「視差効果を減らす」がオンなら最初からオフ）
  const fxBox = $("store-fx");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let saved = null;
  try { saved = localStorage.getItem("ssb-store-fx"); } catch {}
  fxBox.checked = saved ? saved === "on" : !reduce;
  fxBox.addEventListener("change", () => { try { localStorage.setItem("ssb-store-fx", fxBox.checked ? "on" : "off"); } catch {} });

  // ---------- 棚を描く ----------
  const spine = (m) => `<button type="button" class="spine${m.p ? " has-photo" : ""}" data-peek="${esc(m.k)}" style="--h:${m.h}">${m.p ? `<span class="spine-photo"><img src="${esc(m.p)}" alt="" loading="lazy" decoding="async"></span>` : ""}<span class="spine-title${[...m.t].length > (m.p ? 6 : 10) ? " is-long" : ""}">${esc(m.t)}</span><span class="spine-year">${m.y}</span><span class="spine-label">S.S.B</span></button>`;
  const face = (m) => `<button type="button" class="faceout" data-peek="${esc(m.k)}" style="--h:${m.h}" aria-label="${esc(m.t)}（${m.y}）">
    <span class="poster${m.p ? " has-photo" : ""}">${m.p ? `<img class="poster-img" src="${esc(m.p)}" alt="" loading="lazy" decoding="async">` : ""}<span class="poster-title">${esc(m.t)}</span><span class="poster-year">${m.y}</span></span>
    <span class="pop-tag"><b>${m.pop ? "推しポップ" : "ピックアップ"}</b><span class="pop-text">${esc(m.pop ? m.pop.b : m.s)}</span>${m.pop ? `<small>— ${esc(m.pop.n)}</small>` : ""}</span></button>`;
  const html = (list) => list.map((m) => { items[m.k] = m; return m.f ? face(m) : spine(m); }).join("");

  function drawHead() {
    $("shelf-kind").textContent = KIND[cur.kind] ?? "";
    $("shelf-name").textContent = cur.kind === "director" ? `${cur.name}監督` : cur.name;
    $("shelf-count").textContent = `${cur.total}本`;
    $("shelf-prev").textContent = cur.prevShelf.name;
    $("shelf-next").textContent = cur.nextShelf.name;
    document.title = document.title.replace(/^[^｜]*/, `${cur.name}の棚（仮画面）`);
  }
  function drawMore() {
    const b = $("store-more");
    b.hidden = cur.next == null;
    if (cur.next != null) b.textContent = `この棚の続きを見る（あと${cur.total - cur.next}本）`;
  }
  function draw() {
    drawHead();
    $("store-shelf").innerHTML = html(cur.items);
    drawMore();
  }

  async function load(id, offset = 0) {
    const r = await fetch(`/mock/shelf.json?s=${encodeURIComponent(id)}&o=${offset}`);
    if (!r.ok) throw new Error("load");
    return r.json();
  }

  // ---------- 演出（どれも skip() で今すぐ終わらせられる） ----------
  let skip = null;
  const wait = (ms) => new Promise((res) => { const t = setTimeout(done, ms); function done() { clearTimeout(t); skip = null; res(); } skip = done; });

  async function walk(name) {
    const w = $("walk");
    $("walk-to").textContent = name;
    w.hidden = false;
    w.classList.remove("go");
    void w.offsetWidth; // アニメーションを最初から
    w.classList.add("go");
    await wait(1900);
    w.hidden = true;
    w.classList.remove("go");
  }
  async function slideOut(dir) {
    const s = $("store-shelf");
    s.classList.remove("in-prev", "in-next");
    s.classList.add(dir === "next" ? "out-next" : "out-prev");
    await wait(320);
  }
  function slideIn(dir) {
    const s = $("store-shelf");
    s.classList.remove("out-prev", "out-next");
    if (!fxBox.checked) return;
    s.classList.add(dir === "next" ? "in-next" : dir === "prev" ? "in-prev" : "in-walk");
    setTimeout(() => s.classList.remove("in-next", "in-prev", "in-walk"), 450);
  }

  // how: "walk"（マップから歩いて行く）・"next"/"prev"（隣の棚へ）・"none"（演出なし）
  async function go(id, how, push = true) {
    if (busy) return;
    busy = true;
    const fx = fxBox.checked && how !== "none";
    const target = INDEX.find((s) => s.id === id);
    const data = load(id);
    try {
      if (fx && how === "walk") await walk(target ? (target.kind === "director" ? `${target.name}監督` : target.name) : "");
      else if (fx) await slideOut(how);
      cur = await data;
      draw();
      slideIn(fx ? how : "");
      if (push) history.pushState({ s: id }, "", `?s=${encodeURIComponent(id)}`);
      const top = store.getBoundingClientRect().top + scrollY - 8;
      if (scrollY > top) scrollTo({ top, behavior: "instant" });
    } catch {
      $("walk").hidden = true;
      $("store-shelf").classList.remove("out-prev", "out-next");
      alert("棚を読み込めませんでした。通信の状態を確かめて、もう一度お試しください。");
    }
    busy = false;
  }

  // ---------- 店内マップ ----------
  const map = $("store-map");
  for (const box of map.querySelectorAll(".store-chips")) {
    box.innerHTML = INDEX.filter((s) => s.kind === box.dataset.kind)
      .map((s) => `<button type="button" class="chip" data-go="${esc(s.id)}" data-name="${esc(s.name)}">${esc(s.name)} <small>${s.n}</small></button>`).join("");
  }
  $("store-filter").addEventListener("input", (e) => {
    const q = e.target.value.replace(/[\s・]/g, "");
    for (const b of map.querySelectorAll(".store-chips-dir .chip")) b.hidden = q && !b.dataset.name.replace(/[\s・]/g, "").includes(q);
  });

  // ---------- 小窓（作品の情報） ----------
  const peek = $("peek");
  function openPeek(m) {
    $("peek-poster").innerHTML = `<div class="poster${m.p ? " has-photo" : ""}" style="--h:${m.h}">${m.p ? `<img class="poster-img" src="${esc(m.p)}" alt="">` : ""}<span class="poster-title">${esc(m.t)}</span><span class="poster-year">${m.y}</span></div>`;
    $("peek-t").textContent = m.t;
    $("peek-meta").textContent = [`${m.y}年`, m.c, m.r ? `${m.r}分` : "", m.g].filter(Boolean).join("／");
    $("peek-people").innerHTML = (m.d ? `<div><dt>監督</dt><dd>${esc(m.d)}</dd></div>` : "") + (m.a ? `<div><dt>主演</dt><dd>${esc(m.a)}</dd></div>` : "");
    $("peek-syn").textContent = m.s;
    $("peek-go").href = m.u;
    peek.showModal();
  }

  // ---------- 操作 ----------
  document.addEventListener("click", (e) => {
    const t = e.target;
    if (t.closest("[data-walk-skip]") || t.closest("#walk")) { skip?.(); return; }
    const pk = t.closest("[data-peek]");
    if (pk && items[pk.dataset.peek]) { openPeek(items[pk.dataset.peek]); return; }
    if (t.closest("[data-peek-close]") || t === peek) { peek.close(); return; }
    if (t.closest("[data-store-map]")) { map.showModal(); return; }
    if (t.closest("[data-map-close]") || t === map) { map.close(); return; }
    const g = t.closest("[data-go]");
    if (g) { map.close(); if (g.dataset.go !== cur.id) go(g.dataset.go, "walk"); return; }
    const side = t.closest("[data-store-side]");
    if (side) { const dir = side.dataset.storeSide; go((dir === "next" ? cur.nextShelf : cur.prevShelf).id, dir); return; }
  });
  // Enter（または Esc・スペース）で演出を飛ばす
  document.addEventListener("keydown", (e) => {
    if (skip && (e.key === "Enter" || e.key === "Escape" || e.key === " ")) { e.preventDefault(); skip(); }
  });
  $("store-more").addEventListener("click", async (e) => {
    const b = e.currentTarget;
    if (cur.next == null || b.disabled) return;
    b.disabled = true;
    try {
      const more = await load(cur.id, cur.next);
      $("store-shelf").insertAdjacentHTML("beforeend", html(more.items));
      cur = { ...cur, next: more.next };
      drawMore();
    } catch { alert("続きを読み込めませんでした。もう一度お試しください。"); }
    b.disabled = false;
  });
  addEventListener("popstate", (e) => go(e.state?.s ?? new URLSearchParams(location.search).get("s") ?? "new", "none", false));
  history.replaceState({ s: cur.id }, "", location.href);

  draw();
})();
