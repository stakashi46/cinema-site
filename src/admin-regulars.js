// 管理画面：常連さんの棚の確認（承認すると /regulars.html に公開）
(() => {
  const box = document.querySelector("[data-admin-regulars]");
  if (!box) return;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const pw = () => { try { return sessionStorage.getItem("ssb-admin") || ""; } catch { return ""; } };
  let status = "pending";
  const api = (path, opts = {}) => fetch(path, { ...opts, headers: { "Content-Type": "application/json", authorization: `Bearer ${pw()}` } }).then((r) => r.json());
  const list = box.querySelector("[data-ar-list]");
  async function load() {
    if (!pw()) { list.innerHTML = `<p class="hint">ログインすると表示されます。</p>`; return; }
    const d = await api(`/api/admin/regulars?status=${status}`);
    if (d.error) { list.innerHTML = `<p class="hint">${esc(d.error)}</p>`; return; }
    list.innerHTML = d.items.length ? d.items.map((r) => `
      <article class="admin-item">
        <p><b>${esc(r.title)}</b>　${esc(r.name)} さん（来店${r.days}日）<small>　${esc(new Date(r.updated_at).toLocaleString("ja-JP"))}</small></p>
        ${r.intro ? `<p>${esc(r.intro)}</p>` : ""}
        <ol>${r.items.map((it) => `<li><b>${esc(it.title)}</b>（${esc(it.year)}）：${esc(it.reason)}</li>`).join("")}</ol>
        <p>${status === "pending" ? `<button class="btn btn-small" data-ar="approve" data-id="${r.id}">承認して公開</button>` : `<a class="btn btn-ghost btn-small" href="/regulars/${r.id}.html" target="_blank">公開ページ</a> <button class="btn btn-ghost btn-small" data-ar="unpublish" data-id="${r.id}">非公開に戻す</button>`}
          <button class="btn btn-ghost btn-small" data-ar="delete" data-id="${r.id}">削除</button></p>
      </article>`).join("") : `<p class="hint">${status === "pending" ? "確認待ちの棚はありません。" : "公開中の棚はありません。"}</p>`;
  }
  box.addEventListener("click", async (e) => {
    const t = e.target.closest("[data-ar],[data-ar-tab]");
    if (!t) return;
    if (t.dataset.arTab) {
      status = t.dataset.arTab;
      box.querySelectorAll("[data-ar-tab]").forEach((b) => b.setAttribute("aria-pressed", String(b === t)));
      return load();
    }
    if (t.dataset.ar === "delete" && !confirm("この棚を削除しますか？")) return;
    await api(`/api/admin/regulars/${t.dataset.id}`, { method: "POST", body: JSON.stringify({ action: t.dataset.ar }) });
    load();
  });
  // ログインしたら読み込む（admin.js が #admin-main を表示したとき）
  const main = document.getElementById("admin-main");
  new MutationObserver(() => { if (!main.hidden) load(); }).observe(main, { attributes: true, attributeFilter: ["hidden"] });
  if (!main.hidden) load();
})();

// 管理画面：今月の質問の答え（非表示・再表示・削除）
(() => {
  const box = document.querySelector("[data-admin-qa]");
  if (!box) return;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const pw = () => { try { return sessionStorage.getItem("ssb-admin") || ""; } catch { return ""; } };
  const api = (path, opts = {}) => fetch(path, { ...opts, headers: { "Content-Type": "application/json", authorization: `Bearer ${pw()}` } }).then((r) => r.json());
  const list = box.querySelector("[data-aq-list]");
  async function load() {
    if (!pw()) return;
    const d = await api("/api/admin/qa");
    if (d.error) { list.innerHTML = `<p class="hint">${esc(d.error)}</p>`; return; }
    list.innerHTML = d.items.length ? `<details><summary>答え ${d.items.length}件（新しい順）</summary>${d.items.map((r) => `
      <article class="admin-item"${r.hidden ? ' style="opacity:.55"' : ""}>
        <p><b>${esc(r.name)}</b> <small>${esc(r.month)}・わかる${r.likes}・通報${r.reports}${r.hidden ? "・非表示中" : ""}${r.movie ? `・${esc(r.movie)}` : ""}</small></p>
        <p>${esc(r.body)}</p>
        <p>${r.hidden ? `<button class="btn btn-ghost btn-small" data-aq="show" data-id="${r.id}">再表示</button>` : `<button class="btn btn-ghost btn-small" data-aq="hide" data-id="${r.id}">非表示</button>`}
          <button class="btn btn-ghost btn-small" data-aq="delete" data-id="${r.id}">削除</button></p>
      </article>`).join("")}</details>` : `<p class="hint">まだ答えはありません。</p>`;
  }
  box.addEventListener("click", async (e) => {
    const t = e.target.closest("[data-aq]");
    if (!t) return;
    if (t.dataset.aq === "delete" && !confirm("この答えを削除しますか？")) return;
    await api(`/api/admin/qa/${t.dataset.id}`, { method: "POST", body: JSON.stringify({ action: t.dataset.aq }) });
    load();
  });
  const main = document.getElementById("admin-main");
  new MutationObserver(() => { if (!main.hidden) load(); }).observe(main, { attributes: true, attributeFilter: ["hidden"] });
  if (!main.hidden) load();
})();

// 管理画面：10本特集への「わたしのおすすめ」（承認すると特集ページに公開）
(() => {
  const box = document.querySelector("[data-admin-picksuggest]");
  if (!box) return;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const pw = () => { try { return sessionStorage.getItem("ssb-admin") || ""; } catch { return ""; } };
  const api = (path, opts = {}) => fetch(path, { ...opts, headers: { "Content-Type": "application/json", authorization: `Bearer ${pw()}` } }).then((r) => r.json());
  const list = box.querySelector("[data-aps-list]");
  let status = "pending";
  async function load() {
    if (!pw()) return;
    const d = await api(`/api/admin/pick-suggest?status=${status}`);
    if (d.error) { list.innerHTML = `<p class="hint">${esc(d.error)}</p>`; return; }
    list.innerHTML = d.items.length ? d.items.map((r) => `
      <article class="admin-item">
        <p><b>『${esc(r.title)}』</b>（${esc(r.year)}）→ <a href="/picks/${esc(r.pick_id)}.html" target="_blank">${esc(r.pick_title)}</a><small>　${esc(r.month)}・${esc(r.name)} さん・推し${r.votes}</small></p>
        <p>${esc(r.reason)}</p>
        <p>${status === "pending" ? `<button class="btn btn-small" data-aps="approve" data-id="${r.id}">承認して公開</button>` : `<button class="btn btn-ghost btn-small" data-aps="unpublish" data-id="${r.id}">非公開に戻す</button>`}
          <button class="btn btn-ghost btn-small" data-aps="delete" data-id="${r.id}">削除</button></p>
      </article>`).join("") : `<p class="hint">${status === "pending" ? "確認待ちのおすすめはありません。" : "公開中のおすすめはありません。"}</p>`;
  }
  box.addEventListener("click", async (e) => {
    const t = e.target.closest("[data-aps],[data-aps-tab]");
    if (!t) return;
    if (t.dataset.apsTab) {
      status = t.dataset.apsTab;
      box.querySelectorAll("[data-aps-tab]").forEach((b) => b.setAttribute("aria-pressed", String(b === t)));
      return load();
    }
    if (t.dataset.aps === "delete" && !confirm("このおすすめを削除しますか？")) return;
    await api(`/api/admin/pick-suggest/${t.dataset.id}`, { method: "POST", body: JSON.stringify({ action: t.dataset.aps }) });
    load();
  });
  const main = document.getElementById("admin-main");
  new MutationObserver(() => { if (!main.hidden) load(); }).observe(main, { attributes: true, attributeFilter: ["hidden"] });
  if (!main.hidden) load();
})();
