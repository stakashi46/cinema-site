// 今月の映画好きへの質問：答えの一覧・「わかる！」・通報・答える
(() => {
  const root = document.querySelector("[data-qa]");
  if (!root) return;
  const $ = (s) => root.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const month = root.dataset.month;
  let items = [], sort = "new", picked = null, all = null;
  const when = (iso) => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()}`; };
  // 「※ネタバレ」から始まる答えは、押すまで隠す
  const bodyHtml = (b) => /^\s*※ネタバレ/.test(b)
    ? `<details class="qa-spoiler"><summary>※ネタバレを含む答えです（押すと表示）</summary><p>${esc(b.replace(/^\s*※ネタバレ[:：\s]*/, "")).replace(/\n/g, "<br>")}</p></details>`
    : `<p>${esc(b).replace(/\n/g, "<br>")}</p>`;
  function paint() {
    const list = [...items].sort((a, b) => (sort === "likes" ? b.likes - a.likes || b.id - a.id : b.id - a.id));
    $("[data-qa-count]").textContent = items.length ? `（${items.length}件）` : "";
    $("[data-qa-list]").innerHTML = list.length ? list.map((r) => `
      <article class="qa-answer">
        <p class="qa-meta"><b>${esc(r.name)}</b> <span class="hint">${when(r.created_at)}</span></p>
        ${r.movie_title ? `<p class="qa-movie-tag"><a href="/movies/${encodeURIComponent(r.movie)}.html">『${esc(r.movie_title)}』${r.year ? `（${esc(r.year)}年）` : ""}</a></p>` : ""}
        ${bodyHtml(r.body)}
        <p class="qa-actions">
          <button type="button" class="chip qa-like${r.liked ? " on" : ""}" data-qa-like="${r.id}" ${r.mine || r.liked ? "disabled" : ""}>わかる！ <b>${r.likes}</b></button>
          ${r.mine ? `<span class="hint">あなたの答え</span>` : `<button type="button" class="qa-report" data-qa-report="${r.id}">通報</button>`}
        </p>
      </article>`).join("") : `<p class="empty-state">まだ答えがありません。${root.dataset.open ? "最初のひとりになってみませんか？" : ""}</p>`;
    // 挙げられた作品の集計
    const count = new Map();
    for (const r of items) if (r.movie_title) { const c = count.get(r.movie) || { n: 0, t: r.movie_title }; c.n++; count.set(r.movie, c); }
    const top = [...count.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 12);
    $("[data-qa-top]").hidden = !top.length;
    $("[data-qa-top-list]").innerHTML = top.map(([slug, c]) => `<a class="mood-chip" href="/movies/${encodeURIComponent(slug)}.html">${esc(c.t)}${c.n > 1 ? ` <b>×${c.n}</b>` : ""}</a>`).join("");
  }
  const load = () => fetch(`/api/qa?month=${month}`).then((r) => r.json()).then((d) => { items = d.items || []; paint(); })
    .catch(() => { $("[data-qa-list]").innerHTML = `<p class="hint">読み込めませんでした。時間をおいてお試しください。</p>`; });
  load();
  const post = (url, body) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) })
    .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || "うまく送れませんでした。"); return d; });

  root.addEventListener("click", async (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.dataset.qaSort) {
      sort = t.dataset.qaSort;
      root.querySelectorAll("[data-qa-sort]").forEach((b) => b.setAttribute("aria-pressed", String(b === t)));
      paint();
    } else if (t.dataset.qaLike) {
      try { const d = await post(`/api/qa/${t.dataset.qaLike}/like`); const r = items.find((x) => x.id === Number(t.dataset.qaLike)); r.likes = d.likes; r.liked = true; paint(); }
      catch (err) { alert(err.message); }
    } else if (t.dataset.qaReport) {
      if (!confirm("この答えを通報しますか？（悪口・宣伝・ルール違反のとき）")) return;
      await post(`/api/qa/${t.dataset.qaReport}/report`).catch(() => {});
      t.textContent = "通報しました"; t.disabled = true;
    } else if (t.dataset.qaPick) {
      const m = (await titles()).get(t.dataset.qaPick);
      picked = m;
      $("[data-qa-picked]").innerHTML = `<span class="mood-chip">『${esc(m.title)}』（${esc(m.year)}年）</span> <button type="button" class="btn btn-ghost btn-small" data-qa-unpick>外す</button>`;
      $("[data-qa-picked]").hidden = false; $("[data-qa-search]").hidden = true; $("[data-qa-search]").value = ""; $("[data-qa-suggest]").innerHTML = "";
    } else if (t.dataset.qaUnpick !== undefined) {
      picked = null; $("[data-qa-picked]").hidden = true; $("[data-qa-search]").hidden = false;
    }
  });

  const form = $("[data-qa-form]");
  if (!form) return;
  const titles = () => (all ??= fetch("/lottery.json").then((r) => r.json()).then((a) => new Map(a.map((m) => [m.slug, m]))));
  const norm = (s) => String(s).toLowerCase().replace(/[\s・:：!！?？、。'"「」『』-]/g, "").replace(/[ァ-ン]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  $("[data-qa-search]").addEventListener("input", async (e) => {
    const q = norm(e.target.value), ul = $("[data-qa-suggest]");
    if (!q) { ul.innerHTML = ""; return; }
    const hits = [];
    for (const m of (await titles()).values()) { if (norm(m.title).includes(q)) { hits.push(m); if (hits.length >= 8) break; } }
    ul.innerHTML = hits.length ? hits.map((m) => `<li><button type="button" data-qa-pick="${esc(m.slug)}">${esc(m.title)}（${esc(m.year)}年）</button></li>`).join("") : `<li class="hint">見つかりませんでした（作品なしでも答えられます）。</li>`;
  });
  try { form.elements.name.value = localStorage.getItem("ssb-qa-name") || ""; } catch { /* 保存できない環境 */ }
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $("[data-qa-msg]");
    msg.textContent = "送っています…";
    try {
      await post("/api/qa", { month, name: form.elements.name.value, body: form.elements.body.value, movie: picked?.slug || "", website: form.elements.website.value });
      try { localStorage.setItem("ssb-qa-name", form.elements.name.value); } catch { /* 保存できない環境 */ }
      form.elements.body.value = ""; picked = null; $("[data-qa-picked]").hidden = true; $("[data-qa-search]").hidden = false;
      msg.textContent = "答えを載せました！ ありがとうございます。";
      sort = "new"; load();
    } catch (err) { msg.textContent = err.message; }
  });
})();
