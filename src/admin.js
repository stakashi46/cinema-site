// 管理画面を開いたこの端末は、アクセス解析に数えない（サイト運営者自身の閲覧を除くため）
try { localStorage.setItem("ssb-owner", "1"); } catch (e) {}
// 管理ページ：作品の投稿・Fun fact などの投稿・チャットの確認と公開・削除
(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const when = (iso) => new Date(iso).toLocaleString("ja-JP");
  const KEY = "ssb-admin";
  let password = "";
  try { password = sessionStorage.getItem(KEY) || ""; } catch {}
  let type = "movies";
  let status = "pending";
  const items = new Map(); // 表示中の項目（id → データ）。作品の編集に使う

  // 作品の編集フォーム
  const input = (name, label, value, attrs = "") =>
    `<label class="field"><span>${label}</span><input name="${name}" value="${esc(value ?? "")}" ${attrs}></label>`;
  const editForm = (m) => `<form class="post-form admin-edit" data-edit>
      <div class="field-pair">${input("title", "作品名", m.title, 'maxlength="80" required')}${input("yomi", "よみがな（漢字で始まらない作品名は空欄で自動）", m.yomi, 'maxlength="120"')}</div>
      <div class="field-pair">${input("year", "公開年", m.year, 'type="number" required')}${input("original", "原題", m.original, 'maxlength="120"')}</div>
      <div class="field-pair">${input("director", "監督", m.director, 'maxlength="60"')}${input("cast", "主演（「、」区切り・2人まで）", m.cast.join("、"), 'maxlength="80"')}</div>
      <div class="field-pair">${input("country", "製作国", m.country, 'maxlength="30"')}${input("runtime", "上映時間（分）", m.runtime, 'type="number"')}</div>
      <div class="field-pair">${input("writer", "脚本", m.writer, 'maxlength="60"')}${input("cinematographer", "撮影", m.cinematographer, 'maxlength="60"')}</div>
      <div class="field-pair">${input("music", "音楽", m.music, 'maxlength="60"')}<span></span></div>
      <label class="field"><span>あらすじ</span><textarea name="synopsis" rows="4" maxlength="600">${esc(m.synopsis)}</textarea></label>
      <label class="field"><span>受賞歴（1行に1つ）</span><textarea name="awards" rows="3" maxlength="400">${esc(m.awards)}</textarea></label>
      <div class="field-pair">${input("genres", "ジャンル（「、」区切り・3つまで）", m.genres.join("、"), 'maxlength="60"')}${input("score", "点数（0〜10、0.5刻み。空欄で点数なし）", m.score, 'type="number" step="0.5" min="0" max="10"')}</div>
      ${input("catch", "ひとこと", m.catch, 'maxlength="40"')}
      <label class="field"><span>レビュー（段落の間は空行）</span><textarea name="review" rows="8" maxlength="2000">${esc(m.review.join("\n\n"))}</textarea></label>
      ${input("name", "ニックネーム", m.author, 'maxlength="30"')}
      <p class="hint" data-edit-msg aria-live="polite"></p>
      <div class="admin-actions"><button class="btn" data-action="save">保存する</button><button class="btn btn-ghost" data-action="cancel">やめる</button></div>
    </form>`;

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

  const btn = (action, label, ghost) => `<button class="btn${ghost ? " btn-ghost" : ""}${action === "delete" ? " btn-danger" : ""}" data-action="${action}">${label}</button>`;
  // 自動入力からどこを直したか（直した項目は運営者が確認する）
  const originBadge = (m) => {
    if (!m.wikidata) return `<span class="origin-badge is-manual">手入力</span>`;
    const n = m.changes ? Object.keys(m.changes).length : 0;
    return n ? `<span class="origin-badge is-edited">自動入力から${n}か所修正</span>` : `<span class="origin-badge is-auto">自動入力のまま</span>`;
  };
  const changesBox = (m) => {
    const list = Object.values(m.changes ?? {});
    if (!list.length) return "";
    return `<div class="changes-box"><p class="changes-title">投稿者が直した項目</p>${list.map((c) => `
      <div class="change-row"><b>${esc(c.label)}</b>
        <div class="change-pair"><span class="change-old"><small>自動入力</small>${esc(c.auto || "（空欄）")}</span><span class="change-new"><small>投稿された内容</small>${esc(c.sent || "（空欄）")}</span></div>
      </div>`).join("")}</div>`;
  };
  const publishButtons = (s) => (s === "pending" ? btn("approve", "公開する") : btn("unpublish", "非公開に戻す", true)) + btn("delete", "削除する", true);

  // カード写真：ブラウザの中で縮小（長い辺 1200px・JPEG）
  async function shrink(file) {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const q of [0.85, 0.75, 0.6]) {
      const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", q));
      if (blob && blob.size <= 1_400_000) return blob;
    }
    throw new Error("写真を小さくできませんでした。別の写真でお試しください。");
  }
  const cardPoster = (c) => `<div class="poster${c.updated_at ? " has-photo" : ""}" style="--h:${Number(c.hue) || 0}">${c.updated_at
    ? `<img class="poster-img" src="/api/card-images/${encodeURIComponent(c.slug)}?v=${encodeURIComponent(c.updated_at)}" alt="">` : ""}<span class="poster-title">${esc(c.title)}</span><span class="poster-year">${esc(c.year)}</span></div>`;

  const cardRequest = (r) => `<article class="post admin-post admin-card" data-id="${r.id}" data-request>
      <div class="poster has-photo" style="--h:${Number(r.hue) || 0}"><img class="poster-img" data-req-img="${r.id}" alt="申請された写真">
        ${r.credit ? `<span class="poster-credit">${esc(r.credit)}</span>` : ""}<span class="poster-title">${esc(r.movie_title ?? r.movie)}</span><span class="poster-year">${esc(r.year)}</span></div>
      <div>
        <h3 class="post-title">${esc(r.movie_title ?? r.movie)}<span class="post-area">${r.current ? "今の写真を差し替える申請" : "写真のない作品への申請"}</span></h3>
        <p class="post-foot"><b>${esc(r.source_label)}</b>${r.credit ? `<br>クレジット：${esc(r.credit)}` : ""}</p>
        ${r.source ? `<p class="post-body"><b>許可の内容・入手先</b>\n${esc(r.source)}</p>` : ""}
        <p class="post-foot">${esc(r.name)}・${esc(when(r.created_at))}・投稿者ID ${esc((r.ip_hash || "").slice(0, 8))}</p>
        <p class="hint">確認：場面写真やポスターの無断利用ではないか／許可やライセンスの説明に納得できるか／人の顔や個人の家が写っていないか</p>
        <div class="admin-actions">${btn("approve", "カードに使う")}${btn("delete", "却下して削除", true)}</div>
      </div>
    </article>`;
  async function loadRequestImages(root) {
    for (const img of root.querySelectorAll("img[data-req-img]")) {
      try {
        const res = await api(`/api/admin/card-requests/${img.dataset.reqImg}`);
        if (res.ok) img.src = URL.createObjectURL(await res.blob());
      } catch {}
    }
  }

  const RENDER = {
    cards: (c) => `<article class="post admin-post admin-card" data-id="${esc(c.slug)}">
      ${cardPoster(c)}
      <form class="post-form" data-card-form>
        <h3 class="post-title">${esc(c.title)}<span class="post-area">${esc(c.year)}年${c.updated_at ? "・写真あり" : "・写真なし"}</span></h3>
        <label class="field"><span>写真を選ぶ（縦長がおすすめ）</span><input type="file" name="photo" accept="image/*"></label>
        <label class="field"><span>クレジット（任意・例：© 2019 CJ ENM）</span><input type="text" name="credit" maxlength="100" value="${esc(c.credit)}"></label>
        <p class="hint" data-card-msg aria-live="polite"></p>
        <div class="admin-actions"><button class="btn" data-action="card-save">保存する</button>${c.updated_at ? btn("card-remove", "写真を外す", true) : ""}</div>
      </form>
    </article>`,
    movies: (m) => `<article class="post admin-post" data-id="${m.id}">
      <div class="post-head"><span class="kind kind-trivia">作品</span><span class="post-movie">${esc(m.year)}年</span>${originBadge(m)}</div>
      ${changesBox(m)}
      <h3 class="post-title">${esc(m.title)}<span class="post-area">${esc(m.yomi)}${m.original ? `／${esc(m.original)}` : ""}</span></h3>
      <p class="post-foot">監督：${esc(m.director || "—")}　主演：${esc(m.cast.join("、") || "—")}<br>
        製作国：${esc(m.country || "—")}　上映時間：${m.runtime ? esc(m.runtime) + "分" : "—"}　ジャンル：${esc(m.genres.join("・") || "—")}<br>
        脚本：${esc(m.writer || "—")}　撮影：${esc(m.cinematographer || "—")}　音楽：${esc(m.music || "—")}<br>
        受賞歴：${esc(m.awards || "—")}<br>
        点数：${m.score ?? "なし"}　ひとこと：${esc(m.catch || "—")}</p>
      ${m.synopsis ? `<p class="post-body"><b>あらすじ</b>${m.synopsisBy === "ai" ? "（AIが作成）" : ""}\n${esc(m.synopsis)}</p>` : ""}
      ${m.review.length ? `<p class="post-body"><b>レビュー</b>\n${esc(m.review.join("\n\n"))}</p>` : ""}
      <p class="post-foot">${esc(m.author)}・${esc(when(m.created_at))}・投稿者ID ${esc((m.ip_hash || "").slice(0, 8))}</p>
      ${m.status === "approved" ? `<p><a href="/movies/${esc(m.slug)}.html" target="_blank">作品ページを開く</a></p>` : ""}
      <div class="admin-actions">${publishButtons(m.status)}<button class="btn btn-ghost" data-action="edit">編集する</button></div>
      ${m.status === "approved" ? `<p class="hint">削除すると、この作品の Fun fact とチャットも一緒に消えます。</p>` : ""}
    </article>`,
    posts: (p) => `<article class="post admin-post" data-id="${p.id}">
      <div class="post-head"><span class="kind kind-${esc(p.kind)}">${esc(p.kind_label)}</span>
        <span class="post-movie">${p.movie_title ? `『${esc(p.movie_title)}』` : "作品の指定なし"}</span></div>
      ${p.title ? `<h3 class="post-title">${esc(p.title)}${p.area ? `<span class="post-area">${esc(p.area)}</span>` : ""}</h3>` : ""}
      ${p.has_image ? `<div class="post-photo"><img data-id="${p.id}" alt="投稿された写真"></div>
        <p class="post-foot">${p.photo_kind === "quote"
          ? `<b>引用の画像</b>　出典：${esc(p.photo_source)}<br>公開前に確認：本文が主で画像が従か／必要な1枚か／加工されていないか／出典が正しいか／ネタバレでないか`
          : "自分で撮影した写真（申告）"}</p>` : ""}
      <p class="post-body">${esc(p.body)}</p>
      ${p.url ? `<p class="post-foot">リンク先：<a href="${esc(p.url)}" target="_blank" rel="nofollow noopener noreferrer">${esc(p.url)}</a><br>公開する前に、リンク先が安全なページか開いて確かめてください。</p>` : ""}
      <p class="post-foot">${esc(p.name)}・${esc(when(p.created_at))}・投稿者ID ${esc((p.ip_hash || "").slice(0, 8))}</p>
      <div class="admin-actions">${publishButtons(p.status)}</div>
    </article>`,
    chat: (c) => `<article class="post admin-post" data-id="${c.id}">
      <div class="post-head"><span class="kind ${c.hidden ? "kind-trivia" : "kind-theater"}">${c.hidden ? "非表示中" : "表示中"}</span>
        <span class="post-movie">${c.movie_title ? `『${esc(c.movie_title)}』` : esc(c.movie)}</span>${c.score !== null && c.score !== undefined ? `<span class="post-movie">★ ${Number(c.score).toFixed(1)}</span>` : ""}${c.reports ? `<span class="post-movie">通報 ${c.reports}件</span>` : ""}</div>
      <p class="post-body">${esc(c.body)}</p>
      <p class="post-foot">${esc(c.name)}・${esc(when(c.created_at))}・投稿者ID ${esc((c.ip_hash || "").slice(0, 8))}</p>
      <div class="admin-actions">${c.hidden ? btn("show", "表示に戻す") : btn("hide", "非表示にする", true)}${btn("delete", "削除する", true)}</div>
    </article>`,
    pops: (c) => `<article class="post admin-post" data-id="${c.id}">
      <div class="post-head"><span class="kind ${c.hidden ? "kind-trivia" : "kind-theater"}">${c.hidden ? "非表示中" : "表示中"}</span>
        <span class="post-movie">${c.movie_title ? `『${esc(c.movie_title)}』` : esc(c.movie)}</span><span class="post-movie">♥ ${c.likes}</span>${c.reports ? `<span class="post-movie">通報 ${c.reports}件</span>` : ""}${c.staff ? `<span class="post-movie">店員のポップ</span>` : ""}</div>
      <p class="post-body">${esc(c.body)}</p>
      <p class="post-foot">${esc(c.name)}・${esc(when(c.created_at))}${c.ip_hash ? `・投稿者ID ${esc(c.ip_hash.slice(0, 8))}` : ""}</p>
      <div class="admin-actions">${c.hidden ? btn("show", "表示に戻す") : btn("hide", "非表示にする", true)}${c.staff ? "" : btn("delete", "削除する", true)}</div>
    </article>`,
  };
  const STATUS_LABELS = {
    cards: ["申請（確認待ち）", "登録・差し替え"],
    movies: ["確認待ち", "公開中"],
    posts: ["確認待ち", "公開中"],
    chat: ["通報・非表示", "最近のメッセージ"],
    pops: ["通報・非表示", "表示中のポップ"],
  };
  const EMPTY = {
    cards: ["確認待ちのカード写真はありません。", "作品がありません。"],
    movies: ["確認待ちの作品はありません。", "公開中の投稿作品はありません。"],
    posts: ["確認待ちの投稿はありません。", "公開中の投稿はありません。"],
    chat: ["通報されたメッセージはありません。", "メッセージはまだありません。"],
    pops: ["通報されたポップはありません。", "ポップはまだありません。"],
  };

  // カード写真が入った作品の「写真入りシェア用カード画像」を、足りない分だけ作る（src/share-card.js）
  function syncShareCards() {
    const out = $("share-msg");
    window.ssbShareCards?.sync(api, (t) => { if (out) { out.textContent = t; out.hidden = !t; } });
  }

  async function refresh() {
    const list = $("admin-list");
    const msg = $("admin-msg");
    msg.hidden = true;
    list.innerHTML = "";
    const [a, b] = STATUS_LABELS[type];
    const tabs = document.querySelectorAll("[data-status-tab]");
    tabs[0].textContent = a;
    tabs[1].textContent = b;
    $("cards-note").hidden = type !== "cards";
    try {
      const requests = type === "cards" && status === "pending";
      const res = await api(requests ? "/api/admin/card-requests" : `/api/admin/${type}?status=${status}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "読み込めませんでした。");
      $("login").hidden = true;
      $("admin-main").hidden = false;
      loadStats();
      items.clear();
      data.items.forEach((it) => items.set(String(it.id), it));
      list.innerHTML = data.items.map(requests ? cardRequest : RENDER[type]).join("");
      if (requests) loadRequestImages(list);
      if (!data.items.length) {
        msg.textContent = EMPTY[type][status === "pending" ? 0 : 1];
        msg.hidden = false;
      }
      if (type === "posts") loadImages(list);
      syncShareCards();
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

  // サイトの数字（ログインしたときに1回読む）
  let statsLoaded = false;
  async function loadStats() {
    if (statsLoaded) return;
    try {
      const res = await api("/api/admin/stats");
      const d = await res.json();
      if (!res.ok) return;
      statsLoaded = true;
      const n = (v) => Number(v || 0).toLocaleString("ja-JP");
      const box = (label, v, sub = "") => `<div class="admin-stat"><span>${label}</span><b>${n(v)}</b>${sub ? `<small>${sub}</small>` : ""}</div>`;
      $("admin-stats").innerHTML = [
        box("公開中の作品", d.all, `管理人 ${n(d.staff)}・投稿 ${n(d.mApproved)}`),
        box("作品の投稿（確認待ち）", d.mPending),
        box("Fun fact・ロケ地・リンク", d.pApproved, `確認待ち ${n(d.pPending)}`),
        box("語り場の書き込み", d.chat),
        box("推しポップ", d.pops),
        box("カード写真の申請", d.cardReq),
        box("「観た！」", d.seen),
        box("「観たい！」", d.want),
      ].join("");
    } catch {}
  }

  $("login").addEventListener("submit", (ev) => {
    ev.preventDefault();
    password = $("admin-password").value;
    try { sessionStorage.setItem(KEY, password); } catch {}
    refresh();
  });

  const bindTabs = (selector, apply) =>
    document.querySelectorAll(selector).forEach((b) =>
      b.addEventListener("click", () => {
        document.querySelectorAll(selector).forEach((x) => x.setAttribute("aria-pressed", x === b));
        apply(b);
        refresh();
      }));
  bindTabs("[data-type-tab]", (b) => {
    type = b.dataset.typeTab;
    status = "pending";
    document.querySelectorAll("[data-status-tab]").forEach((x, i) => x.setAttribute("aria-pressed", i === 0));
  });
  bindTabs("[data-status-tab]", (b) => (status = b.dataset.statusTab));

  $("admin-list").addEventListener("click", async (ev) => {
    const b = ev.target.closest("button[data-action]");
    if (!b) return;
    ev.preventDefault();
    const card = b.closest("[data-id]");
    const action = b.dataset.action;
    const item = items.get(card.dataset.id);
    // カード写真の保存・取り外し
    if (action === "card-save" || action === "card-remove") {
      const form = card.querySelector("[data-card-form]");
      const msg = form.querySelector("[data-card-msg]");
      if (action === "card-remove" && b.dataset.armed !== "1") {
        b.dataset.armed = "1";
        b.textContent = "もう一度押すと外します";
        return;
      }
      const fd = new FormData();
      fd.append("credit", form.credit.value.trim());
      if (action === "card-remove") fd.append("action", "remove");
      b.disabled = true;
      try {
        const file = form.photo.files[0];
        if (action === "card-save" && file) {
          msg.textContent = "写真を準備しています…";
          fd.append("photo", await shrink(file), "card.jpg");
        }
        const res = await api(`/api/admin/cards/${encodeURIComponent(card.dataset.id)}`, { method: "POST", body: fd });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "保存できませんでした。");
        refresh();
      } catch (e) {
        msg.textContent = e.message;
        msg.classList.add("is-error");
        b.disabled = false;
      }
      return;
    }
    // 作品の編集（画面の中だけで切り替える）
    if (action === "edit") {
      card.querySelector(".admin-actions").hidden = true;
      card.insertAdjacentHTML("beforeend", editForm(item));
      card.querySelector("[data-edit] input").focus();
      return;
    }
    if (action === "cancel") {
      card.outerHTML = RENDER.movies(item);
      return;
    }
    if (action === "save") {
      const form = card.querySelector("[data-edit]");
      const fd = Object.fromEntries(new FormData(form));
      fd.genres = String(fd.genres || "").split(/[、,，・]/).map((g) => g.trim()).filter(Boolean);
      const msg = form.querySelector("[data-edit-msg]");
      b.disabled = true;
      try {
        const res = await api(`/api/admin/movies/${card.dataset.id}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "update", data: fd }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "保存できませんでした。");
        items.set(card.dataset.id, data.item);
        card.outerHTML = RENDER.movies(data.item).replace('class="post admin-post"', 'class="post admin-post is-saved"');
      } catch (e) {
        msg.textContent = e.message;
        msg.classList.add("is-error");
        b.disabled = false;
      }
      return;
    }
    // 削除は2回押しで確定（うっかり防止）
    if (action === "delete" && b.dataset.armed !== "1") {
      b.dataset.armed = "1";
      b.textContent = "もう一度押すと削除します";
      setTimeout(() => { b.dataset.armed = ""; b.textContent = "削除する"; }, 4000);
      return;
    }
    b.disabled = true;
    try {
      const res = await api(`/api/admin/${card.hasAttribute("data-request") ? "card-requests" : type}/${card.dataset.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "操作できませんでした。");
      if (action === "approve" && card.hasAttribute("data-request")) syncShareCards();
      card.remove();
      if (!$("admin-list").children.length) refresh();
    } catch (e) {
      b.disabled = false;
      $("admin-msg").textContent = e.message;
      $("admin-msg").hidden = false;
    }
  });

  if (password) refresh();
})();
