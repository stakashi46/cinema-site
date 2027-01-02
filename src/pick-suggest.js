// 10本特集への「わたしのおすすめ」：投稿・今月のおすすめ一覧・「わたしも推す」
(() => {
  const root = document.querySelector("[data-pick-suggest]");
  if (!root) return;
  const $ = (s) => root.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const pick = root.dataset.pick;
  const inList = new Set([...document.querySelectorAll(".pick-item .pick-title a")].map((a) => decodeURIComponent(a.getAttribute("href").replace(/^\/movies\/|\.html$/g, ""))));
  const taken = new Set((root.dataset.taken || "").split(" ").filter(Boolean)); // ほかの10本特集に入っている作品
  let items = [], picked = null, all = null;
  const post = (url, body) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) })
    .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || "うまく送れませんでした。"); return d; });
  function paint() {
    const shown = items.filter((r) => r.status === "approved");
    $("[data-ps-count]").textContent = shown.length ? `（${shown.length}件）` : "";
    const mine = items.filter((r) => r.status !== "approved");
    $("[data-ps-list]").innerHTML = (mine.length ? `<p class="hint">確認待ちのあなたのおすすめ：${mine.map((r) => `『${esc(r.title)}』`).join("、")}（店員が確認したら載ります）</p>` : "")
      + (shown.length ? `<ol class="ps-list">${shown.map((r, i) => `
      <li class="qa-answer">
        <p class="qa-meta"><b class="ps-rank">${i + 1}</b> <a href="/movies/${encodeURIComponent(r.slug)}.html"><b>『${esc(r.title)}』</b></a>${r.year ? `（${esc(r.year)}年）` : ""}</p>
        <p>${esc(r.reason)}</p>
        <p class="qa-actions"><span class="hint">${esc(r.name)} さん</span>
          <button type="button" class="chip qa-like${r.voted ? " on" : ""}" data-ps-vote="${r.id}" ${r.mine || r.voted ? "disabled" : ""}>わたしも推す <b>${r.votes}</b></button>
          ${r.mine ? `<span class="hint">あなたのおすすめ</span>` : ""}</p>
      </li>`).join("")}</ol>` : `<p class="empty-state">まだ今月のおすすめはありません。最初のひとりになってみませんか？</p>`);
  }
  const load = () => fetch(`/api/pick-suggest?pick=${encodeURIComponent(pick)}`).then((r) => r.json()).then((d) => { items = d.items || []; paint(); })
    .catch(() => { $("[data-ps-list]").innerHTML = `<p class="hint">読み込めませんでした。時間をおいてお試しください。</p>`; });
  load();
  const titles = () => (all ??= fetch("/lottery.json").then((r) => r.json()).then((a) => new Map(a.map((m) => [m.slug, m]))));
  const norm = (s) => String(s).toLowerCase().replace(/[\s・:：!！?？、。'"「」『』-]/g, "").replace(/[ァ-ン]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  const setPicked = (m) => {
    picked = m;
    $("[data-ps-picked]").innerHTML = m ? `<span class="mood-chip">『${esc(m.title)}』（${esc(m.year)}年）</span> <button type="button" class="btn btn-ghost btn-small" data-ps-unpick>選び直す</button>` : "";
    $("[data-ps-picked]").hidden = !m; $("[data-ps-search]").hidden = !!m;
    if (m) { $("[data-ps-search]").value = ""; $("[data-ps-suggest]").innerHTML = ""; }
  };
  root.addEventListener("click", async (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.dataset.psVote) {
      try { const d = await post(`/api/pick-suggest/${t.dataset.psVote}/vote`); const r = items.find((x) => x.id === Number(t.dataset.psVote)); r.votes = d.votes; r.voted = true; paint(); }
      catch (err) { alert(err.message); }
    } else if (t.dataset.psPick) setPicked((await titles()).get(t.dataset.psPick));
    else if (t.dataset.psUnpick !== undefined) setPicked(null);
  });
  $("[data-ps-search]").addEventListener("input", async (e) => {
    const q = norm(e.target.value), ul = $("[data-ps-suggest]");
    if (!q) { ul.innerHTML = ""; return; }
    const hits = [];
    for (const m of (await titles()).values()) { if (norm(m.title).includes(q)) { hits.push(m); if (hits.length >= 8) break; } }
    ul.innerHTML = hits.length ? hits.map((m) => inList.has(m.slug) || taken.has(m.slug)
      ? `<li class="hint">${esc(m.title)}（${esc(m.year)}年）… ${inList.has(m.slug) ? "もうこの10本に入っています" : "ほかの10本特集に入っています"}</li>`
      : `<li><button type="button" data-ps-pick="${esc(m.slug)}">${esc(m.title)}（${esc(m.year)}年）</button></li>`).join("") : `<li class="hint">見つかりませんでした。別の書き方でも探してみてください。</li>`;
  });
  const form = $("[data-ps-form]");
  try { form.elements.name.value = localStorage.getItem("ssb-qa-name") || ""; } catch { /* 保存できない環境 */ }
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $("[data-ps-msg]");
    if (!picked) { msg.textContent = "おすすめする作品を選んでください。"; return; }
    msg.textContent = "送っています…";
    try {
      await post("/api/pick-suggest", { pick, slug: picked.slug, name: form.elements.name.value, reason: form.elements.reason.value, website: form.elements.website.value });
      try { localStorage.setItem("ssb-qa-name", form.elements.name.value); } catch { /* 保存できない環境 */ }
      form.elements.reason.value = ""; setPicked(null);
      msg.textContent = "おすすめを受け付けました！ 店員が確認してから載せます。";
      load();
    } catch (err) { msg.textContent = err.message; }
  });
})();
