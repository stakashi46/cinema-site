// みんなの投稿（Fun fact／ロケ地／おすすめリンク）を表示する
// data-limit="3" を付けると、新しい順にその件数だけ表示します（トップページ用）。
// <div data-posts data-movie="slug" data-root="../"> を置くと、その中に投稿を読み込みます。
// data-movie がなければ、全作品の新しい投稿を表示します。
(() => {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const date = (iso) => {
    const d = new Date(iso);
    return isNaN(d) ? "" : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
  };

  // 投稿されたリンク（http/https だけ）。外部サイトなので nofollow を付け、別タブで開く
  const safeUrl = (u) => {
    try {
      const x = new URL(u);
      return ["http:", "https:"].includes(x.protocol) ? x : null;
    } catch {
      return null;
    }
  };
  const linkBox = (p) => {
    const u = safeUrl(p.url);
    if (!u) return "";
    const host = u.hostname.replace(/^www\./, "");
    const label = p.kind === "link" ? (p.title || host) : "参考にしたページ";
    return `<a class="post-link" href="${esc(u.href)}" target="_blank" rel="nofollow ugc noopener noreferrer">
        <span class="post-link-title">${esc(label)}</span><span class="post-link-host">${esc(host)} ↗</span></a>`;
  };

  // YouTube の動画なら、ページの中で再生できるようにする（押すまでは画像だけ。押したら動画を読み込む）
  const youtubeId = (u) => {
    if (!u) return "";
    const host = u.hostname.replace(/^(www|m|music)\./, "");
    let id = "";
    if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0];
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      id = u.pathname === "/watch" ? u.searchParams.get("v") ?? "" : (/^\/(?:shorts|embed|live)\/([^/?]+)/.exec(u.pathname)?.[1] ?? "");
    }
    return /^[\w-]{11}$/.test(id) ? id : "";
  };
  const videoBox = (p) => {
    const id = youtubeId(safeUrl(p.url));
    if (!id) return "";
    const label = p.title || "動画";
    return `<div class="post-video"><button type="button" class="yt-lite" data-yt="${id}" data-title="${esc(label)}" aria-label="動画を再生：${esc(label)}">
        <img src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" alt="" loading="lazy"><span class="yt-play" aria-hidden="true"></span></button></div>`;
  };
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.(".yt-lite");
    if (!b) return;
    const f = document.createElement("iframe");
    f.src = `https://www.youtube-nocookie.com/embed/${b.dataset.yt}?autoplay=1&rel=0`;
    f.title = b.dataset.title || "動画";
    f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    f.allowFullscreen = true;
    f.referrerPolicy = "strict-origin-when-cross-origin";
    b.replaceWith(f);
  });

  function postCard(p, root, showMovie) {
    const place = p.kind !== "trivia" && p.kind !== "link" && p.title
      ? `<h3 class="post-title">${esc(p.title)}${p.area ? `<span class="post-area">${esc(p.area)}</span>` : ""}</h3>` : "";
    const movie = showMovie && p.movie_title
      ? `<a class="post-movie" href="/movies/${encodeURIComponent(p.movie)}.html">『${esc(p.movie_title)}』</a>` : "";
    const quote = p.photo_kind === "quote";
    const img = p.has_image
      ? `<figure class="post-photo${quote ? " is-quote" : ""}">
          <a href="/api/images/${p.id}" target="_blank" rel="noopener"><img src="/api/images/${p.id}" alt="${quote ? `引用画像：${esc(p.photo_source)}` : `${esc(p.title || p.kind_label)}の写真（投稿者撮影）`}" loading="lazy"></a>
          ${quote ? `<figcaption><span class="quote-tag">引用</span>出典：${esc(p.photo_source)}</figcaption>` : ""}
        </figure>` : "";
    return `<article class="post" data-kind="${esc(p.kind)}">
      <div class="post-head"><span class="kind kind-${esc(p.kind)}">${esc(p.kind_label)}</span>${movie}</div>
      ${place}${videoBox(p)}${p.kind === "link" ? linkBox(p) : ""}${img}
      <p class="post-body">${esc(p.body)}</p>
      ${p.kind !== "link" ? linkBox(p) : ""}
      <p class="post-foot">${esc(p.name)}・${date(p.created_at)}</p>
    </article>`;
  }

  async function load(box) {
    const root = box.dataset.root ?? "";
    const movie = box.dataset.movie;
    const list = box.querySelector("[data-list]");
    const tabs = [...box.querySelectorAll("[data-kind-tab]")];
    const status = box.querySelector("[data-status]");
    let posts = [];
    try {
      const res = await fetch(`/api/posts${movie ? `?movie=${encodeURIComponent(movie)}` : ""}`, { headers: { accept: "application/json" } });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "投稿を読み込めませんでした。");
      posts = data.posts;
    } catch (e) {
      status.textContent = e.message.includes("fetch") ? "投稿を読み込めませんでした。時間をおいて再読み込みしてください。" : e.message;
      status.hidden = false;
      return;
    }
    const limit = Number(box.dataset.limit) || Infinity;
    const render = (kind) => {
      const shown = (kind ? posts.filter((p) => p.kind === kind) : posts).slice(0, limit);
      list.innerHTML = shown.map((p) => postCard(p, root, !movie)).join("");
      status.hidden = shown.length > 0;
      status.textContent = posts.length === 0
        ? "まだ投稿がありません。最初のひとつを投稿してみませんか？"
        : "この種類の投稿はまだありません。";
    };
    for (const t of tabs) {
      const n = t.dataset.kindTab ? posts.filter((p) => p.kind === t.dataset.kindTab).length : posts.length;
      t.querySelector("[data-count]").textContent = n;
      t.addEventListener("click", () => {
        tabs.forEach((x) => x.setAttribute("aria-pressed", x === t));
        render(t.dataset.kindTab);
      });
    }
    render("");
    // 作品カードのボタン（#ff-location など）から来たときは、その種類だけ表示する
    const want = /^#ff-(trivia|location|link)$/.exec(location.hash)?.[1];
    if (movie && want) tabs.find((t) => t.dataset.kindTab === want)?.click();
  }

  document.querySelectorAll("[data-posts]").forEach(load);
})();
