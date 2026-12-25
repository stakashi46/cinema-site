// 店内を歩いて回る棚（トップページと /mock/shelf.html）
// ジャンルのボタン・監督名の入力で棚を切り替える。切り替えるたびに、お客さんが歩くマンガのコマが入る
// マンガは Enter・タップ・スキップボタンで飛ばせる
(() => {
  const $ = (id) => document.getElementById(id);
  const store = $("store");
  if (!store) return;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const items = {}; // slug → 作品の情報（小窓用）
  let cur = JSON.parse($("shelf-first").textContent); // { id } だけ。中身はあとで読み込む
  let busy = false;

  // マンガのオン・オフ（「視差効果を減らす」がオンなら最初からオフ）
  const fxBox = $("store-fx");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let saved = null;
  try { saved = localStorage.getItem("ssb-store-fx"); } catch {}
  fxBox.checked = saved ? saved === "on" : !reduce;
  fxBox.addEventListener("change", () => { try { localStorage.setItem("ssb-store-fx", fxBox.checked ? "on" : "off"); } catch {} });

  // ---------- 棚を描く ----------
  const spine = (m) => `<button type="button" class="spine${m.p ? " has-photo" : ""}" data-peek="${esc(m.k)}" style="--h:${m.h}">${m.p ? `<span class="spine-photo"><img src="${esc(m.p)}" alt="" loading="lazy" decoding="async"></span>` : ""}<span class="spine-title${[...(m.st || m.t)].length > (m.p ? 6 : 10) ? " is-long" : ""}">${esc(m.st || m.t)}</span><span class="spine-year">${m.y}</span><span class="spine-label">S.S.B</span></button>`;
  const face = (m) => `<button type="button" class="faceout" data-peek="${esc(m.k)}" style="--h:${m.h}" aria-label="${esc(m.t)}（${m.y}）">
    <span class="poster${m.p ? " has-photo" : ""}">${m.p ? `<img class="poster-img" src="${esc(m.p)}" alt="" loading="lazy" decoding="async">` : ""}<span class="poster-title">${esc(m.st || m.t)}</span><span class="poster-year">${m.y}</span></span>
    <span class="pop-tag"><b>${m.pop ? "推しポップ" : "ピックアップ"}</b><span class="pop-text">${esc(m.pop ? m.pop.b : m.s)}</span>${m.pop ? `<small>— ${esc(m.pop.n)}</small>` : ""}</span></button>`;
  // 行（あ行・か行…）の仕切り板
  const divider = (row) => /^\d{4}年$/.test(row)
    ? `<span class="shelf-divider is-year" aria-label="${esc(row)}">${esc(row.replace(/年$/, ""))}</span>`
    : `<span class="shelf-divider" aria-label="${esc(row)}">${esc(row.replace(/行$/, ""))}</span>`;
  const html = (list) => list.map((m) => { items[m.k] = m; return (m.row ? divider(m.row) : "") + (m.f ? face(m) : spine(m)); }).join("");

  function drawHead() {
    // 棚の種類（CSS で今月の新作の棚を黒いケースにするのに使う）
    $("store-shelf").dataset.kind = cur.kind;
    $("shelf-kind").textContent = { director: "監督の棚", cast: "出演者の棚", decade: "年代の棚", kana: "50音の棚", new: cur.month && !cur.month.cur ? "日本公開" : "今月の日本公開" }[cur.kind] ?? "ジャンルの棚";
    $("shelf-name").textContent = cur.kind === "director" ? `${cur.name}監督` : cur.name;
    $("shelf-count").textContent = cur.total ? `${cur.total}本` : cur.kind === "new" ? (cur.month && !cur.month.cur ? "この月の新作は、まだ並んでいません" : "今月の新作は、公開されしだい並べていきます") : "この棚の作品は、まだありません";
    for (const b of store.querySelectorAll(".store-kana-grid [data-go], .store-new [data-go]")) b.setAttribute("aria-pressed", String(b.dataset.go === cur.id));
    // 50音の棚では「あ・い・う・え・お」の1文字ずつの入口を出す
    const ch = $("store-chars");
    ch.hidden = !cur.chars?.length;
    ch.innerHTML = (cur.chars ?? []).map((x) => `<button type="button" class="chip" data-char="${esc(x.k)}">${esc(x.c)}</button>`).join("");
    // 新作の棚：前の月・次の月へのボタン（右にスワイプでも前の月へ）
    // 看板の左下に前の月、右下に次の月（押しても、スワイプしても切り替わる）
    const mo = cur.kind === "new" ? cur.month : null;
    $("month-prev").hidden = !mo?.prev; $("month-prev").textContent = mo?.prev ? `‹ ${mo.prev.label}` : "";
    $("month-next").hidden = !mo?.next; $("month-next").textContent = mo?.next ? `${mo.next.label} ›` : "";
    $("month-prev").setAttribute("aria-label", mo?.prev ? `${mo.prev.label}の新作へ` : "");
    $("month-next").setAttribute("aria-label", mo?.next ? `${mo.next.label}の新作へ` : "");
    document.title = document.title.replace(/^[^｜]*/, `${cur.name}の棚（仮画面）`);
  }
  function drawMore() {
    const b = $("store-more");
    b.hidden = cur.next == null;
    if (cur.next != null) b.textContent = `この棚の続きを見る（あと${cur.total - cur.next}本）`;
    const p = $("store-prev");
    p.hidden = cur.prev == null;
    if (cur.prev != null) p.textContent = `この棚の前のほうを見る（前に${cur.offset}本）`;
  }
  function draw() {
    drawHead();
    $("store-shelf").innerHTML = html(cur.items);
    drawMore();
  }

  // 通信が一瞬切れても読み込めるよう、失敗したら少し待って2回までやり直す
  const getJson = async (q, tries = 3) => {
    for (let i = 1; ; i++) {
      try {
        const r = await fetch(`/shelf.json?${q}`, { cache: "no-store" });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return await r.json();
      } catch (e) {
        if (i >= tries) throw e;
        await new Promise((res) => setTimeout(res, 600 * i));
      }
    }
  };
  // 読み込めなかったときは、ポップアップではなく棚の上にお知らせを出す
  function notice(msg) {
    let n = $("store-notice");
    if (!n) { n = document.createElement("p"); n.id = "store-notice"; n.className = "store-notice"; n.setAttribute("role", "alert"); $("shelf-name").closest(".shelf-sign").before(n); }
    n.textContent = msg;
    n.hidden = !msg;
  }
  const load = (id, offset = 0, at = "") => getJson(`s=${encodeURIComponent(id)}&o=${offset}${at ? `&at=${encodeURIComponent(at)}` : ""}`);

  // ---------- 歩くマンガ（skip() で今すぐ終わらせられる） ----------
  let skip = null;
  const wait = (ms) => new Promise((res) => { const t = setTimeout(done, ms); function done() { clearTimeout(t); skip = null; res(); } skip = done; });
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  // お客さんの見た目（髪型と服の色）を毎回少し変える
  const HAIRS = [
    "M25 24 Q26 8 42 9 Q56 10 56 24 Q50 16 40 17 Q30 17 25 24 Z",
    "M24 30 Q22 8 42 8 Q60 9 57 30 Q55 18 46 16 Q34 22 24 30 Z",
    "M26 22 Q30 6 44 9 Q58 12 55 22 L58 16 L52 14 L54 8 L46 11 L44 4 L38 10 L32 5 L32 12 Z",
    "M23 40 Q20 10 42 8 Q62 10 58 40 Q57 22 50 18 Q38 22 30 18 Q24 24 23 40 Z",
  ];
  const BODIES = ["#111", "#fff", "url(#tone)"];
  const LINES = {
    genre: [["えーと、{n}の棚は…", "あった！"], ["今日は{n}の気分！", "このへんかな"], ["{n}、{n}…", "見つけた！"]],
    director: [["{n}監督の作品は…", "ここだ！"], ["{n}監督、まとめて観たいな", "あった！"]],
    cast: [["{n}が出ている映画は…", "ここだ！"], ["今日は{n}の出演作！", "あった！"]],
    kana: [["{n}の棚は…", "あった！"], ["{n}から探そう", "このへんだ！"]],
    decade: [["{n}の映画が観たいな", "このへんだ！"], ["{n}の棚は…", "あった！"], ["今日は{n}の気分！", "見つけた！"]],
    movie: [["『{t}』はどこかな…", "あった！"], ["『{t}』は{n}の棚かな？", "見つけた！"], ["今夜は『{t}』！", "ここだ！"]],
  };
  async function walk(shelf) {
    const w = $("walk");
    const name = shelf.kind === "director" ? `${shelf.name}監督` : shelf.name;
    $("walk-to").textContent = name;
    const [l1, l2] = pick(LINES[shelf.lines ?? shelf.kind] ?? LINES.genre);
    const fill = (x) => x.replaceAll("{n}", shelf.name).replaceAll("{t}", shelf.title ?? "");
    $("walk-say1").textContent = fill(l1);
    $("walk-say2").textContent = fill(l2);
    $("walk-hair").setAttribute("d", pick(HAIRS));
    $("walk-body").style.fill = pick(BODIES);
    w.hidden = false;
    w.classList.remove("go");
    void w.offsetWidth; // アニメーションを最初から
    w.classList.add("go");
    await wait(2300);
    w.hidden = true;
    w.classList.remove("go");
  }
  function arrive() {
    const s = $("store-shelf");
    if (!fxBox.checked) return;
    s.classList.remove("in-walk");
    void s.offsetWidth;
    s.classList.add("in-walk");
  }

  // 探した作品の背表紙を光らせて、画面の真ん中に出す
  function spotlight(slug) {
    const el = [...$("store-shelf").querySelectorAll("[data-peek]")].find((x) => x.dataset.peek === slug);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "instant" });
    el.classList.remove("is-found");
    void el.offsetWidth;
    el.classList.add("is-found");
    setTimeout(() => el.classList.remove("is-found"), 4200);
  }

  async function go(id, { push = true, fx = true, label = null, at = "", title = "" } = {}) {
    if (busy) return;
    busy = true;
    const data = load(id, 0, at);
    try {
      if (fx && fxBox.checked) {
        const kind = at ? "movie" : id.startsWith("d:") ? "director" : id.startsWith("c:") ? "cast" : id.startsWith("y:") ? "decade" : id.startsWith("k:") ? "kana" : "genre";
        await walk({ kind: kind === "movie" ? "genre" : kind, name: label ?? id.slice(2), title, lines: kind });
      }
      cur = await data;
      notice("");
      draw();
      if (fx) arrive();
      if (push) history.pushState({ s: cur.id }, "", `?s=${encodeURIComponent(cur.id)}`);
      const top = $("shelf-name").getBoundingClientRect().top + scrollY - 90;
      if (at) spotlight(at);
      else if (fx || scrollY > top) scrollTo({ top, behavior: "instant" });
    } catch {
      skip?.();
      $("walk").hidden = true;
      notice("棚を読み込めませんでした。電波のよい場所で、もう一度ボタンを押してください。");
    }
    busy = false;
  }

  // ---------- 作品名・監督名で探す ----------
  const form = $("store-dir"), q = $("store-dir-q"), hits = $("store-dir-hits");
  let found = { movies: [], directors: [], cast: [] }, timer = 0, seq = 0;
  async function suggest() {
    const v = q.value.trim();
    const my = ++seq;
    if (!v) { found = { movies: [], directors: [], cast: [] }; hits.innerHTML = ""; return; }
    try {
      const r = await getJson(`q=${encodeURIComponent(v)}`);
      if (my !== seq) return;
      found = r;
      const mv = r.movies.map((m) => `<button type="button" class="chip" data-find="${esc(m.k)}" data-genre="${esc(m.g)}" data-title="${esc(m.t)}">${esc(m.t)} <small>${m.y}</small></button>`).join("");
      const dr = r.directors.map((d) => `<button type="button" class="chip" data-go="${esc(d.id)}" data-name="${esc(d.name)}">${esc(d.name)}監督 <small>${d.n}本</small></button>`).join("");
      const ca = (r.cast ?? []).map((c) => `<button type="button" class="chip" data-go="${esc(c.id)}" data-name="${esc(c.name)}">${esc(c.name)} <small>${c.n}本</small></button>`).join("");
      hits.innerHTML = (r.maybe ? `<p class="store-maybe">「${esc(v)}」は見つかりませんでした。もしかして：</p>` : "")
        + (mv ? `<p class="store-hit-h">作品</p><div class="store-chips">${mv}</div>` : "")
        + (dr ? `<p class="store-hit-h">監督</p><div class="store-chips">${dr}</div>` : "")
        + (ca ? `<p class="store-hit-h">出演者</p><div class="store-chips">${ca}</div>` : "")
        || `<p class="hint">「${esc(v)}」に当てはまる作品・監督・出演者は、まだありません。</p>`;
    } catch {}
  }
  const findMovie = (m) => { q.blur(); go(`g:${m.g}`, { label: m.g, at: m.k, title: m.t }); };
  const findDirector = (d) => { q.blur(); go(d.id, { label: d.name }); };
  q.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(suggest, 200); });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearTimeout(timer);
    await suggest();
    // 名前がぴったり合う監督 → 作品 → 出演者 → 作品の候補の先頭 → 監督の候補の先頭 → 出演者の候補の先頭
    const { movies, directors } = found;
    const cast = found.cast ?? [];
    if (found.maybe) return; // 「もしかして」の候補は、押して選んでもらう
    const d = directors.find((x) => x.exact), m = movies.find((x) => x.exact), c = cast.find((x) => x.exact);
    if (d) findDirector(d);
    else if (m) findMovie(m);
    else if (c) findDirector(c);
    else if (movies[0]) findMovie(movies[0]);
    else if (directors[0]) findDirector(directors[0]);
    else if (cast[0]) findDirector(cast[0]);
  });

  // ---------- 小窓（作品の情報） ----------
  const peek = $("peek");
  function openPeek(m) {
    $("peek-poster").innerHTML = `<div class="poster${m.p ? " has-photo" : ""}" style="--h:${m.h}">${m.p ? `<img class="poster-img" src="${esc(m.p)}" alt="">` : ""}<span class="poster-title">${esc(m.st || m.t)}</span><span class="poster-year">${m.y}</span></div>`;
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
    if (t.closest("#walk")) { skip?.(); return; }
    const pk = t.closest("[data-peek]");
    if (pk && items[pk.dataset.peek]) { openPeek(items[pk.dataset.peek]); return; }
    if (t.closest("[data-peek-close]") || t === peek) { peek.close(); return; }
    const f = t.closest("[data-find]");
    if (f) { findMovie({ k: f.dataset.find, g: f.dataset.genre, t: f.dataset.title }); return; }
    const ch = t.closest("[data-char]");
    if (ch) { go(cur.id, { at: ch.dataset.char, fx: false, push: false }); return; }
    const g = t.closest("[data-go]");
    if (g && g.dataset.go !== cur.id) go(g.dataset.go, { label: g.dataset.name ?? null });
    // 左の「公開年・ジャンル・監督で探す」は、このページではその棚まで歩いて行く
    const a = t.closest('.side a[href^="/list.html?"]');
    if (a && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      const p = new URL(a.href).searchParams;
      const id = p.has("kana") ? `k:${p.get("kana")}` : p.has("genre") ? `g:${p.get("genre")}` : p.has("decade") ? `y:${p.get("decade")}` : p.has("director") ? `d:${p.get("director")}` : p.has("cast") ? `c:${p.get("cast")}` : "";
      if ([...p.keys()].length === 1 && id) {
        e.preventDefault();
        if (id !== cur.id) go(id, { label: id.startsWith("y:") ? `${id.slice(2)}年代` : id.startsWith("k:") ? (id === "k:英数" ? "英数字" : `${id.slice(2)}行`) : null });
        else $("store").scrollIntoView({ behavior: "instant" });
      }
    }
  });
  // Enter（または Esc・スペース）でマンガを飛ばす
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
    } catch { notice("続きを読み込めませんでした。もう一度「続きを見る」を押してください。"); }
    b.disabled = false;
  });
  $("store-prev").addEventListener("click", async (e) => {
    const b = e.currentTarget;
    if (cur.prev == null || b.disabled) return;
    b.disabled = true;
    try {
      const shelf = $("store-shelf");
      const before = shelf.getBoundingClientRect().bottom;
      const more = await load(cur.id, cur.prev);
      shelf.insertAdjacentHTML("afterbegin", html(more.items));
      scrollBy(0, shelf.getBoundingClientRect().bottom - before); // 見ていた場所がずれないように
      cur = { ...cur, offset: more.offset, prev: more.prev };
      drawMore();
    } catch { notice("前のほうを読み込めませんでした。もう一度押してください。"); }
    b.disabled = false;
  });
  // ---------- 新作の棚：横にスワイプして月を切り替える ----------
  async function month(dir) {
    const to = cur.kind === "new" && cur.month ? cur.month[dir] : null;
    if (!to || busy) return;
    await go(to.id, { fx: false });
    const sh = $("store-shelf");
    sh.classList.remove("slide-prev", "slide-next");
    void sh.offsetWidth;
    sh.classList.add(dir === "prev" ? "slide-prev" : "slide-next");
  }
  $("month-prev").addEventListener("click", () => month("prev"));
  $("month-next").addEventListener("click", () => month("next"));
  // 看板・月のボタンの列・棚のどこでスワイプしてもよい。指を動かしている途中で判定する
  // （スマホによっては、横に動かすと「指を離した」合図が届かないことがあるため）
  let sx = 0, sy = 0, armed = false;
  const zone = (el) => el && el.closest && el.closest(".shelf-sign, .store-shelf-wrap");
  store.addEventListener("touchstart", (e) => {
    armed = e.touches.length === 1 && cur.kind === "new" && Boolean(zone(e.target));
    if (armed) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }
  }, { passive: true });
  store.addEventListener("touchmove", (e) => {
    if (!armed) return;
    const t = e.touches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dy) > 40 && Math.abs(dy) > Math.abs(dx)) { armed = false; return; } // 縦のスクロール
    // 右へ動かすと前の月、左へ動かすと次の月
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) { armed = false; month(dx > 0 ? "prev" : "next"); }
  }, { passive: true });
  store.addEventListener("touchend", () => { armed = false; }, { passive: true });
  store.addEventListener("touchcancel", () => { armed = false; }, { passive: true });

  addEventListener("popstate", (e) => go(e.state?.s ?? new URLSearchParams(location.search).get("s") ?? "", { push: false, fx: false }));
  // 最初の棚を読み込む（ページはすでに表示されている）
  (async () => {
    try {
      cur = await load(cur.id);
      draw();
    } catch { notice("棚を読み込めませんでした。ページを読み込み直してください。"); }
    history.replaceState({ s: cur.id }, "", location.href);
  })();
})();
