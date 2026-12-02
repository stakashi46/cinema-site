// 管理ページ：投稿の確認・公開・削除
(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const KEY = "ssb-admin";
  let password = "";
  try { password = sessionStorage.getItem(KEY) || ""; } catch {}
  let status = "pending";

  const api = async (path, opts = {}) => {
    const res = await fetch(path, { ...opts, headers: { ...(opts.headers || {}), authorization: `Bearer ${password}` } });
    if (res.status === 401) throw Object.assign(new Error("パスワードが違います。"), { auth: true });
    return res;
  };

  async function loadImages(root) {
    for (const img of root.querySelectorAll("img[data-id]")) {
      try {
        const res = await api(`/api/admin/images/${img.dataset.id}`);
        if (res.ok) img.src = URL.createObjectURL(await res.blob());
      } catch {}
    }
  }

  function row(p) {
    const when = new Date(p.created_at).toLocaleString("ja-JP");
    return `<article class="post admin-post" data-id="${p.id}">
      <div class="post-head"><span class="kind kind-${esc(p.kind)}">${esc(p.kind_label)}</span>
        <span class="post-movie">${p.movie_title ? `『${esc(p.movie_title)}』` : "作品の指定なし"}</span></div>
      ${p.title ? `<h3 class="post-title">${esc(p.title)}${p.area ? `<span class="post-area">${esc(p.area)}</span>` : ""}</h3>` : ""}
      ${p.has_image ? `<div class="post-photo"><img data-id="${p.id}" alt="投稿された写真"></div>` : ""}
      <p class="post-body">${esc(p.body)}</p>
      <p class="post-foot">${esc(p.name)}・${esc(when)}・投稿者ID ${esc((p.ip_hash || "").slice(0, 8))}</p>
      <div class="admin-actions">
        ${p.status === "pending"
          ? `<button class="btn" data-action="approve">公開する</button>`
          : `<button class="btn btn-ghost" data-action="unpublish">非公開に戻す</button>`}
        <button class="btn btn-ghost btn-danger" data-action="delete">削除する</button>
      </div>
    </article>`;
  }

  async function refresh() {
    const list = $("admin-list");
    const msg = $("admin-msg");
    msg.hidden = true;
    list.innerHTML = "";
    try {
      const res = await api(`/api/admin/posts?status=${status}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "読み込めませんでした。");
      $("login").hidden = true;
      $("admin-main").hidden = false;
      list.innerHTML = data.posts.map(row).join("");
      if (!data.posts.length) {
        msg.textContent = status === "pending" ? "確認待ちの投稿はありません。" : "公開中の投稿はありません。";
        msg.hidden = false;
      }
      loadImages(list);
    } catch (e) {
      if (e.auth) {
        try { sessionStorage.removeItem(KEY); } catch {}
        $("login").hidden = false;
        $("admin-main").hidden = true;
        $("login-msg").textContent = password ? e.message : "";
        return;
      }
      msg.textContent = e.message;
      msg.hidden = false;
    }
  }

  $("login").addEventListener("submit", (ev) => {
    ev.preventDefault();
    password = $("admin-password").value;
    try { sessionStorage.setItem(KEY, password); } catch {}
    refresh();
  });

  document.querySelectorAll("[data-status-tab]").forEach((b) =>
    b.addEventListener("click", () => {
      status = b.dataset.statusTab;
      document.querySelectorAll("[data-status-tab]").forEach((x) => x.setAttribute("aria-pressed", x === b));
      refresh();
    }));

  $("admin-list").addEventListener("click", async (ev) => {
    const btn = ev.target.closest("button[data-action]");
    if (!btn) return;
    const card = btn.closest("[data-id]");
    const action = btn.dataset.action;
    // 削除は2回押しで確定（うっかり防止）
    if (action === "delete" && btn.dataset.armed !== "1") {
      btn.dataset.armed = "1";
      btn.textContent = "もう一度押すと削除します";
      setTimeout(() => { btn.dataset.armed = ""; btn.textContent = "削除する"; }, 4000);
      return;
    }
    btn.disabled = true;
    try {
      const res = await api(`/api/admin/posts/${card.dataset.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "操作できませんでした。");
      card.remove();
      if (!$("admin-list").children.length) refresh();
    } catch (e) {
      btn.disabled = false;
      $("admin-msg").textContent = e.message;
      $("admin-msg").hidden = false;
    }
  });

  if (password) refresh();
})();
