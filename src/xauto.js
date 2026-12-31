// 管理ページ：X 自動投稿（連携・下書き・承認・今すぐ投稿）
(() => {
  const box = document.getElementById("x-auto");
  if (!box) return;
  const $ = (s) => box.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const pass = () => { try { return sessionStorage.getItem("ssb-admin") || ""; } catch { return ""; } };
  const call = async (path, body) => {
    const res = await fetch("/api/admin/x/" + path, body === undefined
      ? { headers: { authorization: "Bearer " + pass() } }
      : { method: "POST", headers: { authorization: "Bearer " + pass(), "content-type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || "うまくいきませんでした。");
    return d;
  };
  const LABEL = { draft: "下書き", approved: "承認済み（投稿待ち）", posted: "投稿済み" };
  const note = { ok: "X と連携しました。", denied: "X での許可がキャンセルされました。", expired: "時間切れか、確認に失敗しました。もう一度「Xと連携する」を押してください。", error: "X との連携でエラーが起きました。少し待ってもう一度お試しください。" };

  const item = (r) => `<article class="post-card x-item" data-id="${r.id}">
    <p><b>『${esc(r.title)}』</b> <span class="origin-badge${r.status === "approved" ? " is-auto" : r.status === "posted" ? "" : " is-manual"}">${LABEL[r.status] || r.status}</span>
      ${r.photo ? `<span class="origin-badge is-edited">📷 写真あり</span>` : ""}${r.next ? ` <b class="hint">← 次に投稿</b>` : ""}
      ${r.posted_at ? `<span class="hint">${new Date(r.posted_at).toLocaleString("ja-JP")}${r.tweet_id ? ` ・ <a href="https://x.com/i/web/status/${esc(r.tweet_id)}" target="_blank" rel="noopener">投稿を見る</a>` : ""}</span>` : ""}</p>
    ${r.status === "posted" ? `<p class="x-full">${esc(r.full).replace(/\n/g, "<br>")}</p>` : `
    <textarea class="x-text" rows="5" data-xa-text>${esc(r.text)}</textarea>
    <input class="x-tags" data-xa-tags value="${esc(r.tags)}" placeholder="ハッシュタグ（# なし・空白区切り）">`}
    <p class="hint">文字数 ${r.length} / 280（ハッシュタグ・写真のクレジット込み）${r.error ? `<br><b style="color:var(--velvet)">前回のエラー：${esc(r.error)}</b>` : ""}</p>
    ${r.status === "posted" ? "" : `<div class="admin-actions">
      <button class="btn btn-ghost" data-xa="save">文章を保存</button>
      ${r.status === "draft" ? `<button class="btn" data-xa="approve">承認する</button>` : `<button class="btn btn-ghost" data-xa="unapprove">承認を取り消す</button>`}
      <button class="btn" data-xa="post_now">今すぐ投稿</button>
      <button class="btn btn-ghost btn-danger" data-xa="delete">削除</button></div>`}
    <p class="hint" data-xa-msg aria-live="polite"></p>
  </article>`;

  async function load() {
    try {
      const d = await call("status");
      const st = $("[data-xa-status]");
      st.innerHTML = !d.configured
        ? `<p class="notice notice-warn">Cloudflare に X_CLIENT_ID と X_CLIENT_SECRET がまだ登録されていません。</p>`
        : d.needsReconnect
          ? `<p class="notice notice-warn">前回、X に写真のアップロードを断られました。X ともう一度連携してください。 <button class="btn" data-xa-connect>Xともう一度連携する</button></p>`
        : d.connected
          ? `<p>✅ X と連携済み${d.username ? `（@${esc(d.username)}）` : ""} <button class="btn btn-ghost" data-xa-disconnect>連携を解除</button></p>${d.scope ? `<p class="hint">X から受け取った許可：${esc(d.scope)}</p>` : ""}`
          : `<p>まだ X と連携していません。 <button class="btn" data-xa-connect>Xと連携する</button></p>`;
      $("[data-xa-list]").innerHTML = d.items.length ? d.items.map(item).join("") : `<p class="empty">まだ文章がありません。</p>`;
    } catch (e) {
      $("[data-xa-status]").innerHTML = `<p class="hint">${esc(e.message)}</p>`;
    }
  }

  box.addEventListener("click", async (e) => {
    const t = e.target;
    if (t.matches("[data-xa-connect]")) {
      try { location.href = (await call("connect", {})).url; } catch (err) { alert(err.message); }
      return;
    }
    if (t.matches("[data-xa-disconnect]")) {
      if (!confirm("X との連携を解除しますか？自動投稿は止まります。")) return;
      await call("disconnect", {}).catch((err) => alert(err.message));
      return load();
    }
    const b = t.closest("[data-xa]");
    if (!b) return;
    const card = b.closest("[data-id]"), id = Number(card.dataset.id), action = b.dataset.xa, msg = card.querySelector("[data-xa-msg]");
    if (action === "post_now" && !confirm("この文章を、今すぐ X に投稿しますか？")) return;
    if (action === "delete" && !confirm("この文章を削除しますか？")) return;
    b.disabled = true; msg.textContent = "処理しています…";
    try {
      if (action === "save" || action === "post_now" || action === "approve") {
        await call("queue", { action: "save", id, text: card.querySelector("[data-xa-text]").value, tags: card.querySelector("[data-xa-tags]").value });
      }
      if (action !== "save") await call("queue", { action, id });
      await load();
      if (action === "post_now") alert("X に投稿しました。");
    } catch (err) {
      msg.textContent = err.message; b.disabled = false;
      if (action === "post_now") load();
    }
  });

  $("[data-xa-add]").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, msg = $("[data-xa-add-msg]");
    try {
      await call("queue", { action: "add", movie: f.movie.value, text: f.text.value, tags: f.tags.value });
      f.reset(); msg.textContent = "下書きに追加しました。"; load();
    } catch (err) { msg.textContent = err.message; }
  });

  // ログインして管理画面が表示されたら読み込む
  const main = document.getElementById("admin-main");
  const start = () => { if (main && !main.hidden && box.hidden) { box.hidden = false; load(); } };
  if (main) new MutationObserver(start).observe(main, { attributes: true, attributeFilter: ["hidden"] });
  start();
  const q = new URLSearchParams(location.search).get("x");
  if (q && note[q]) setTimeout(() => alert(note[q]), 300);
})();
