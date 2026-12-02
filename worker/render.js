// ページのHTMLを組み立てる
import config from "../config.json";
import { esc, score, KANA_ROWS, OTHER_ROW, kanaRow, byYomi, decadeOf, GENRES } from "./lib.js";

const KINDS = [["trivia", "Fun fact（雑学）"], ["location", "ロケ地"], ["theater", "映画館"]];
const href = (m) => `/movies/${encodeURIComponent(m.slug)}.html`;
const listHref = (params) => `/list.html?${new URLSearchParams(params)}`;
// 現在の年（Workers では起動時に日時が取れないため、毎回その場で計算する）
const thisYear = () => new Date().getFullYear();

// ---------- 部品 ----------
export const poster = (m, cls = "") =>
  `<div class="poster ${cls}" style="--h:${Number(m.hue) || 0}" aria-hidden="true"><span class="poster-title">${esc(m.title)}</span><span class="poster-year">${esc(m.year)}</span></div>`;

function factBadges(c = {}) {
  const items = [["trivia", "Fun fact"], ["location", "ロケ地"], ["theater", "映画館"], ["chat", "チャット"]]
    .filter(([k]) => c[k] > 0)
    .map(([k, l]) => `<span class="ff-badge ff-${k}">${l} <b>${c[k]}</b></span>`);
  return items.length ? `<div class="ff-badges">${items.join("")}</div>` : "";
}

const card = (m, counts) => `
      <a class="card" href="${href(m)}">
        ${poster(m)}
        <h3 class="card-title">${esc(m.title)}</h3>
        <dl class="card-people">
          ${m.director ? `<div><dt>監督</dt><dd>${esc(m.director)}</dd></div>` : ""}
          ${(m.cast ?? []).length ? `<div><dt>主演</dt><dd>${m.cast.slice(0, 2).map(esc).join("、")}</dd></div>` : ""}
        </dl>
        <div class="card-meta"><span>${(m.genres ?? []).map(esc).join("・")}</span><span class="score">${score(m.score)}<small>/10</small></span></div>
        ${factBadges(counts?.[m.slug])}
      </a>`;

const grid = (movies, counts) => `<div class="grid">${movies.map((m) => card(m, counts)).join("")}</div>`;

// 左袖：五十音・公開年・ジャンルで探す
function sidebar(movies, current = {}) {
  const rowCount = {};
  const decadeCount = {};
  const genreCount = {};
  for (const m of movies) {
    rowCount[kanaRow(m.yomi)] = (rowCount[kanaRow(m.yomi)] ?? 0) + 1;
    decadeCount[decadeOf(m.year)] = (decadeCount[decadeOf(m.year)] ?? 0) + 1;
    for (const g of m.genres ?? []) genreCount[g] = (genreCount[g] ?? 0) + 1;
  }
  const kana = [...KANA_ROWS.map(([r]) => r), OTHER_ROW].map((r) => {
    const n = rowCount[r] ?? 0;
    const cur = current.kana === r ? ' aria-current="page"' : "";
    return n
      ? `<a class="kana-link" href="${listHref({ kana: r })}"${cur} title="${r}行（${n}本）">${r === OTHER_ROW ? "英数" : r}</a>`
      : `<span class="kana-link is-empty" title="${r}行（0本）">${r === OTHER_ROW ? "英数" : r}</span>`;
  }).join("");
  const decades = Object.keys(decadeCount).map(Number).sort((a, b) => b - a).map((d) =>
    `<li><a href="${listHref({ decade: d })}"${String(current.decade) === String(d) ? ' aria-current="page"' : ""}>${d}年代<span>${decadeCount[d]}</span></a></li>`).join("");
  const genres = Object.entries(genreCount).sort((a, b) => b[1] - a[1]).map(([g, n]) =>
    `<li><a href="${listHref({ genre: g })}"${current.genre === g ? ' aria-current="page"' : ""}>${esc(g)}<span>${n}</span></a></li>`).join("");
  return `
<aside class="side" aria-label="作品を探す">
  <form class="side-search" action="/list.html" method="get" role="search">
    <input class="search" type="search" name="q" value="${esc(current.q ?? "")}" placeholder="タイトル・監督・俳優" aria-label="作品を検索">
  </form>
  <a class="btn side-cta" href="/submit.html">作品を投稿する</a>
  <section class="side-box">
    <h2>五十音で探す</h2>
    <div class="kana-grid">${kana}</div>
  </section>
  <section class="side-box">
    <h2>公開年で探す</h2>
    <ul class="side-list">${decades}</ul>
  </section>
  <section class="side-box">
    <h2>ジャンルで探す</h2>
    <ul class="side-list">${genres}</ul>
  </section>
  <section class="side-box">
    <ul class="side-list">
      <li><a href="/list.html">すべての作品<span>${movies.length}</span></a></li>
      <li><a href="${listHref({ ff: 1 })}"${current.ff ? ' aria-current="page"' : ""}>Fun fact がある作品</a></li>
    </ul>
  </section>
</aside>`;
}

// ---------- 枠 ----------
export function layout({ title, description, current = "", body, path, jsonLd = "", head = "", side = "" }) {
  const fullTitle = title ? `${title}｜${config.siteName}` : `${config.siteName}｜${config.tagline}`;
  const nav = [["/index.html", "トップ"], ["/list.html", "作品をさがす"], ["/ranking.html", "ランキング"], ["/posts.html", "みんなの投稿"], ["/submit.html", "作品を投稿"], ["/about.html", "このサイトについて"]]
    .map(([h, label]) => `<a href="${h}"${current === h ? ' aria-current="page"' : ""}>${label}</a>`).join("");
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<script>try{var t=localStorage.getItem("ssb-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}</script>
<title>${esc(fullTitle)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(config.siteUrl + path)}">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Dela+Gothic+One&family=Zen+Kaku+Gothic+New:wght@400;700&display=swap">
<link rel="stylesheet" href="/style.css">${jsonLd}${head}
</head>
<body>
<div class="pr-bar"><div class="wrap">当サイトはアフィリエイト広告（PR）を利用しています。</div></div>
<header class="site-header"><div class="wrap">
  <a class="logo" href="/index.html"><span class="logo-mark">▶</span>${esc(config.siteName)}<span class="logo-short">${esc(config.siteShort ?? "")}</span></a>
  <div class="theme-switch" role="group" aria-label="背景の色">
    <button type="button" data-theme-set="light" aria-pressed="false">白</button><button type="button" data-theme-set="dark" aria-pressed="false">黒</button>
  </div>
  <nav class="nav" aria-label="メイン">${nav}</nav>
</div></header>
<main><div class="wrap${side ? " with-side" : ""}">
${side ? `${side}\n<div class="main-col">${body}</div>` : body}
</div></main>
<footer class="site-footer"><div class="wrap">
  <span>© ${thisYear()} ${esc(config.siteName)}</span>
  <nav aria-label="フッター"><a href="/guidelines.html">投稿ガイドライン</a><a href="/about.html">運営者情報</a><a href="/about.html#ads">広告について</a><a href="/about.html#privacy">プライバシーポリシー</a></nav>
</div></footer>
<script>
(function () {
  var root = document.documentElement, dark = window.matchMedia("(prefers-color-scheme: dark)");
  var buttons = document.querySelectorAll("[data-theme-set]");
  function current() { return root.dataset.theme || (dark.matches ? "dark" : "light"); }
  function show() { buttons.forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.themeSet === current())); }); }
  buttons.forEach(function (b) {
    b.addEventListener("click", function () {
      root.dataset.theme = b.dataset.themeSet;
      try { localStorage.setItem("ssb-theme", b.dataset.themeSet); } catch (e) {}
      show();
    });
  });
  dark.addEventListener && dark.addEventListener("change", show);
  show();
})();
</script>
</body>
</html>
`;
}

// ---------- アフィリエイト ----------
function amazonUrl(m) {
  if (m.links?.amazon) return m.links.amazon;
  const u = new URL("https://www.amazon.co.jp/s");
  u.searchParams.set("k", m.title);
  if (config.affiliate.amazonTag) u.searchParams.set("tag", config.affiliate.amazonTag);
  return u.toString();
}
function watchBox(m) {
  const rows = config.affiliate.services.map((s) => `
      <div class="watch-row">
        <div><strong>${esc(s.name)}</strong><span>${esc(s.note)}</span></div>
        <a class="btn" href="${esc(s.url || s.fallbackUrl)}" target="_blank" rel="sponsored noopener">${esc(s.label)}</a>
      </div>`).join("");
  return `
    <aside class="watch" aria-labelledby="watch-h">
      <h2 id="watch-h"><span class="pr">PR</span>『${esc(m.title)}』を観る</h2>
      <p class="watch-note">配信状況は日々変わります。最新の配信状況は各サービスでご確認ください。</p>
      <div class="watch-list">${rows}
        <div class="watch-row">
          <div><strong>Amazon</strong><span>DVD・ブルーレイ、Prime Videoのレンタル</span></div>
          <a class="btn btn-ghost" href="${esc(amazonUrl(m))}" target="_blank" rel="sponsored noopener">Amazonで探す</a>
        </div>
      </div>
    </aside>`;
}

// ---------- 投稿（Fun fact・ロケ地・映画館） ----------
const kindTabs = () => `
    <div class="chips" role="group" aria-label="投稿の種類で絞り込む">
      <button type="button" class="chip" data-kind-tab="" aria-pressed="true">すべて <span data-count>0</span></button>
      ${KINDS.map(([k, l]) => `<button type="button" class="chip" data-kind-tab="${k}" aria-pressed="false">${l} <span data-count>0</span></button>`).join("")}
    </div>`;

function funFact(m) {
  const trivia = (m.trivia ?? []).length
    ? `<div class="trivia-box">
      <h3>管理人の Fun fact</h3>
      <ul class="trivia">${m.trivia.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
    </div>` : "";
  const q = (kind) => `/post.html?movie=${encodeURIComponent(m.slug)}&amp;kind=${kind}`;
  return `
<section class="funfact" aria-labelledby="ff-h">
  <p class="section-label">Fun fact</p>
  <h2 id="ff-h" class="page-title">Fun fact ＜雑学＞</h2>
  <p class="lead">『${esc(m.title)}』の Fun fact（雑学）や、ロケ地・映画館の情報をみんなで集めています。</p>
  ${trivia}
  <div class="community" data-posts data-movie="${esc(m.slug)}">
    <div class="community-head">
      <h3>みんなの投稿</h3>
      <div class="cta-row">
        <a class="btn" href="${q("trivia")}">Fun fact を投稿</a>
        <a class="btn btn-ghost" href="${q("location")}">ロケ地を投稿</a>
      </div>
    </div>
    ${kindTabs()}
    <p class="empty" data-status>投稿を読み込んでいます…</p>
    <div class="post-list" data-list></div>
  </div>
</section>`;
}

function chatBox(m) {
  return `
<section class="chat" aria-labelledby="chat-h" data-chat data-movie="${esc(m.slug)}">
  <p class="section-label">Talk</p>
  <h2 id="chat-h" class="page-title">『${esc(m.title)}』好きの語り場</h2>
  <p class="lead">この作品が好きな人同士で、気軽に語り合いましょう。ネタバレを書くときは、最初に「※ネタバレ」と付けてください（タップするまで隠れます）。</p>
  <div class="chat-log" data-log aria-live="polite" tabindex="0">
    <p class="empty" data-status>メッセージを読み込んでいます…</p>
  </div>
  <form class="chat-form" data-form>
    <div class="chat-row">
      <label class="sr-only" for="chat-name">ニックネーム</label>
      <input id="chat-name" name="name" type="text" maxlength="20" placeholder="ニックネーム（任意）" autocomplete="nickname">
    </div>
    <div class="chat-row chat-send">
      <label class="sr-only" for="chat-body">メッセージ</label>
      <textarea id="chat-body" name="body" rows="2" maxlength="300" placeholder="メッセージを書く（300文字まで）" required></textarea>
      <button class="btn" type="submit">送信</button>
    </div>
    <div class="hp" aria-hidden="true"><input name="website" type="text" tabindex="-1" autocomplete="off"></div>
    <p class="hint" data-msg aria-live="polite">URLは書き込めません。<a href="/guidelines.html#chat">チャットのルール</a>に合わないメッセージは削除します。</p>
  </form>
</section>`;
}

// ---------- ページ ----------
export function indexPage(movies, counts) {
  const f = movies.find((m) => m.slug === config.featured) ?? movies[0];
  const newest = [...movies].sort((a, b) => String(b.added).localeCompare(String(a.added))).slice(0, 12);
  const body = `
<p class="page-title" style="margin-bottom:24px">${esc(config.tagline)}</p>
<section class="feature" aria-labelledby="feature-h">
  <a href="${href(f)}" tabindex="-1">${poster(f, "poster-lg")}</a>
  <div>
    <p class="section-label">今週の一本</p>
    <h2 id="feature-h">${esc(f.title)}</h2>
    <p class="feature-people">監督 <b>${esc(f.director)}</b>${(f.cast ?? []).length ? `　主演 <b>${f.cast.slice(0, 2).map(esc).join("、")}</b>` : ""}</p>
    <div class="card-meta" style="justify-content:flex-start;gap:16px"><span>${esc(f.year)}年・${esc(f.country)}・${esc(f.runtime)}分</span><span class="score" style="font-size:22px">${score(f.score)}<small>/10</small></span></div>
    <p class="catch">${esc(f.catch)}</p>
    <p>${esc(f.review[0])}</p>
    <a class="btn" href="${href(f)}">レビューを読む</a>
  </div>
</section>

<section class="latest" aria-labelledby="latest-h">
  <div class="community" data-posts data-limit="3">
    <div class="community-head">
      <h2 id="latest-h" class="latest-title">新着の Fun fact・ロケ地・映画館</h2>
      <div class="cta-row"><a class="btn btn-ghost" href="/posts.html">すべて見る</a><a class="btn" href="/post.html">投稿する</a></div>
    </div>
    <p class="empty" data-status>投稿を読み込んでいます…</p>
    <div class="post-list" data-list></div>
  </div>
</section>

<p class="section-label">新着の作品</p>
<div class="community-head" style="margin-bottom:20px">
  <h1 class="page-title" style="margin:0">新しく追加された作品</h1>
  <a class="btn btn-ghost" href="/list.html">すべての作品（${movies.length}本）</a>
</div>
${grid(newest, counts)}`;
  return layout({ current: "/index.html", path: "/", description: config.intro, body, side: sidebar(movies),
    head: `\n<script src="/posts.js" defer></script>` });
}

export function listPage(movies, counts, params) {
  const p = Object.fromEntries(["kana", "decade", "year", "genre", "q", "ff"].map((k) => [k, params.get(k) ?? ""]));
  let shown = [...movies];
  let heading = "すべての作品";
  let groups = null; // [[見出し, movies]]
  if (p.kana) {
    shown = shown.filter((m) => kanaRow(m.yomi) === p.kana).sort(byYomi);
    heading = p.kana === OTHER_ROW ? "英数字・その他で始まる作品" : `「${p.kana}」行の作品`;
  } else if (p.year) {
    shown = shown.filter((m) => String(m.year) === p.year).sort(byYomi);
    heading = `${p.year}年公開の作品`;
  } else if (p.decade) {
    shown = shown.filter((m) => String(decadeOf(m.year)) === p.decade).sort((a, b) => b.year - a.year || byYomi(a, b));
    heading = `${p.decade}年代の作品`;
    const years = [...new Set(shown.map((m) => m.year))];
    groups = years.map((y) => [`${y}年`, shown.filter((m) => m.year === y), y]);
  } else if (p.genre) {
    shown = shown.filter((m) => (m.genres ?? []).includes(p.genre)).sort(byYomi);
    heading = `ジャンル「${p.genre}」の作品`;
  } else if (p.q) {
    const t = p.q.toLowerCase();
    shown = shown.filter((m) => [m.title, m.yomi, m.original, m.director, ...(m.cast ?? []), m.country].join(" ").toLowerCase().includes(t)).sort(byYomi);
    heading = `「${p.q}」の検索結果`;
  } else if (p.ff) {
    shown = shown.filter((m) => counts[m.slug]?.trivia > 0).sort(byYomi);
    heading = "Fun fact がある作品";
  } else {
    shown.sort(byYomi);
  }
  if (!groups && (p.kana || !Object.values(p).some(Boolean) || p.genre || p.q || p.ff)) {
    // 五十音の見出しでまとめる
    const map = new Map();
    for (const m of shown) {
      const k = p.kana ? (m.yomi || "").charAt(0) : kanaRow(m.yomi);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(m);
    }
    groups = [...map.entries()].map(([k, list]) => [k === OTHER_ROW ? "英数字・その他" : k, list]);
  }
  groups ??= [[heading, shown]];
  const yearLinks = p.decade
    ? `<div class="chips" style="margin-bottom:24px">${Array.from({ length: 10 }, (_, i) => Number(p.decade) + i).filter((y) => movies.some((m) => m.year === y))
      .map((y) => `<a class="chip" href="#y${y}">${y}年</a>`).join("")}</div>` : "";
  const content = shown.length
    ? groups.map(([label, list, id]) => `
<section class="group">
  <h2 class="group-title"${id ? ` id="y${id}"` : ""}>${esc(label)}<span>${list.length}本</span></h2>
  ${grid(list, counts)}
</section>`).join("")
    : `<p class="empty">該当する作品はまだありません。<a href="/submit.html">作品を投稿</a>してみませんか？</p>`;
  const body = `
<p class="section-label">作品をさがす</p>
<h1 class="page-title">${esc(heading)}<span class="count-badge">${shown.length}本</span></h1>
${yearLinks}
${content}`;
  return layout({ title: heading, current: "/list.html", path: `/list.html${params.toString() ? `?${params}` : ""}`,
    description: `${heading}の一覧。${config.siteName}`, body, side: sidebar(movies, p) });
}

export function rankingPage(movies) {
  const byScore = movies.filter((m) => m.score !== null && m.score !== undefined)
    .sort((a, b) => b.score - a.score || b.year - a.year).slice(0, 50);
  const items = byScore.map((m, i) => `
  <li class="rank-item">
    <span class="rank-no">${i + 1}</span>
    <a href="${href(m)}" tabindex="-1">${poster(m)}</a>
    <div class="rank-body">
      <h2><a href="${href(m)}">${esc(m.title)}</a></h2>
      <p>${esc(m.year)}年・${esc(m.director)}${m.catch ? `｜${esc(m.catch)}` : ""}</p>
    </div>
    <span class="score rank-score">${score(m.score)}<small>/10</small></span>
  </li>`).join("");
  const body = `
<p class="section-label">ランキング</p>
<h1 class="page-title">点数の高い順</h1>
<p class="lead">レビューの点数（10点満点）が高い順に、上位50作品を並べています。同点の場合は新しい作品が上です。</p>
<ol class="rank-list">${items}
</ol>`;
  return layout({ title: "映画ランキング", current: "/ranking.html", path: "/ranking.html", description: `${config.siteName}の点数が高い映画ランキング`, body });
}

export function moviePage(m, movies) {
  const related = movies.filter((x) => x.slug !== m.slug && (x.genres ?? []).some((g) => (m.genres ?? []).includes(g)))
    .sort((a, b) => b.score - a.score).slice(0, 4);
  const reviewer = m.source === "user" ? `${m.author} さん` : config.author;
  const jsonLd = m.score === null || m.score === undefined ? "" : `
<script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org", "@type": "Review",
    itemReviewed: { "@type": "Movie", name: m.title, dateCreated: String(m.year), ...(m.director ? { director: { "@type": "Person", name: m.director } } : {}) },
    reviewRating: { "@type": "Rating", ratingValue: m.score, bestRating: 10, worstRating: 0 },
    author: { "@type": "Person", name: reviewer },
    reviewBody: m.review.join("\n"),
  }).replace(/</g, "\\u003c")}</script>`;
  const row = kanaRow(m.yomi);
  const body = `
<nav class="crumbs" aria-label="パンくず"><a href="/list.html">作品をさがす</a> ／ <a href="${listHref({ kana: row })}">${row === OTHER_ROW ? "英数" : `${row}行`}</a> ／ ${esc(m.title)}</nav>
<article class="movie">
  <div class="movie-side">
    ${poster(m, "poster-lg")}
    <div class="score-box"><span class="score">${score(m.score)}</span><span>/ 10点<br>${m.source === "user" ? `${esc(m.author)} さんの評価` : "管理人の評価"}</span></div>
  </div>
  <div style="min-width:0">
    <h1>${esc(m.title)}</h1>
    ${m.original ? `<p class="original">${esc(m.original)}</p>` : ""}
    <dl class="facts">
      <dt>公開</dt><dd><a href="${listHref({ year: m.year })}">${esc(m.year)}年</a></dd>
      ${m.director ? `<dt>監督</dt><dd>${esc(m.director)}</dd>` : ""}
      ${(m.cast ?? []).length ? `<dt>出演</dt><dd>${m.cast.map(esc).join("、")}</dd>` : ""}
      ${m.runtime ? `<dt>上映時間</dt><dd>${esc(m.runtime)}分</dd>` : ""}
      ${m.country ? `<dt>製作国</dt><dd>${esc(m.country)}</dd>` : ""}
      ${(m.genres ?? []).length ? `<dt>ジャンル</dt><dd>${m.genres.map((g) => `<a href="${listHref({ genre: g })}">${esc(g)}</a>`).join("、")}</dd>` : ""}
    </dl>
    ${m.source === "user" ? `<p class="reviewer">この作品は <b>${esc(m.author)}</b> さんが投稿しました</p>` : ""}
    ${m.catch ? `<p class="catch">${esc(m.catch)}</p>` : ""}
    <div class="review">${m.review.map((p) => `<p>${esc(p)}</p>`).join("")}</div>
    ${watchBox(m)}
    ${(m.recommend ?? []).length ? `<h2 style="font-size:17px;margin:0">こんな人におすすめ</h2>
    <ul class="recommend">${m.recommend.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}
  </div>
</article>
${funFact(m)}
${chatBox(m)}
${related.length ? `<section class="related" aria-labelledby="rel-h"><p class="section-label" id="rel-h">同じジャンルの作品</p>${grid(related)}</section>` : ""}`;
  return layout({
    title: `${m.title}（${m.year}）のレビュー・評価`, path: href(m),
    description: `${m.title}（${m.year}年${m.director ? `・${m.director}監督` : ""}）のレビューと Fun fact。${m.catch ?? ""}`, body, jsonLd,
    head: `\n<script src="/posts.js" defer></script>\n<script src="/chat.js" defer></script>`,
  });
}

export function aboutPage() {
  const body = `
<div class="prose">
<p class="section-label">このサイトについて</p>
<h1 class="page-title">運営者情報・ポリシー</h1>
<p>${esc(config.intro)}</p>

<h2>運営者</h2>
<p>運営：${esc(config.author)}<br>お問い合わせ：${config.contact ? esc(config.contact) : "（ここに問い合わせフォームのURLかメールアドレスを書きます）"}</p>

<h2 id="ads">広告について</h2>
<p>当サイトはアフィリエイトプログラムに参加しており、記事内のリンクから商品やサービスを購入・登録すると、当サイトに報酬が支払われることがあります。リンクには「PR」と表示しています。報酬の有無によって作品の評価を変えることはありません。</p>
<p>Amazonのアソシエイトとして、${esc(config.siteName)}は適格販売により収入を得ています。</p>

<h2 id="privacy">プライバシーポリシー</h2>
<p>当サイトでは、アクセス解析や広告配信のためにCookieを使用する場合があります。Cookieはブラウザの設定で無効にできます。取得した情報は、サイトの改善と広告の配信以外には使用しません。</p>
<p>投稿やチャットの際は、迷惑投稿を防ぐため、IPアドレスを元に作った識別用の文字列（元のIPアドレスには戻せない形）を保存します。投稿された写真は送信前に縮小され、撮影位置などの情報は取り除かれます。</p>

<h2>免責事項</h2>
<p>配信状況や価格は記事作成時点のものです。最新の情報は各サービスの公式サイトでご確認ください。訪問者が投稿した作品・レビュー・チャットの内容は投稿者個人の意見であり、当サイトの見解ではありません。</p>
</div>`;
  return layout({ title: "このサイトについて", current: "/about.html", path: "/about.html", description: `${config.siteName}の運営者情報・広告ポリシー`, body });
}

const COPYRIGHT_NOTICE = `
  <div class="notice notice-warn" role="note">
    <strong>写真の著作権について必ずお読みください</strong>
    <ul>
      <li>投稿できるのは、<b>あなた自身が撮影した写真だけ</b>です。</li>
      <li>映画の場面写真・ポスター・予告編やテレビ画面のスクリーンショット、ほかのサイトやSNSから保存した画像は投稿できません。</li>
      <li>上映中の映画館の中で、スクリーンを撮影することは法律で禁止されています。映画館の写真は外観やロビーなど、撮影が許可された場所のものにしてください。</li>
      <li>知らない人の顔がはっきり写っている写真や、車のナンバー・個人の家が特定できる写真は避けてください。</li>
    </ul>
    <p>くわしくは<a href="/guidelines.html">投稿ガイドライン</a>をご覧ください。ルールに合わない投稿は、公開せずに削除します。</p>
  </div>`;

export function postPage(movies) {
  const options = [...movies].sort(byYomi).map((m) => `<option value="${esc(m.slug)}">${esc(m.title)}（${esc(m.year)}）</option>`).join("");
  const body = `
<div class="form-page">
<p class="section-label">投稿する</p>
<h1 class="page-title">Fun fact・ロケ地・映画館を投稿する</h1>
<p class="lead">好きな映画の Fun fact（雑学）や、訪れたロケ地、お気に入りの映画館を教えてください。管理人が内容を確認してから公開します。</p>

<form id="post-form" class="post-form" novalidate>
  <fieldset class="field">
    <legend>投稿の種類</legend>
    <div class="kind-picker">
      ${KINDS.map(([k, l], i) => `<label class="kind-option"><input type="radio" name="kind" value="${k}"${i === 0 ? " checked" : ""}><span>${l}</span></label>`).join("")}
    </div>
  </fieldset>

  <div class="field">
    <label for="movie">作品</label>
    <select id="movie" name="movie" required>
      <option value="">作品を選んでください</option>
      ${options}
      <option value="general">特定の作品なし（映画館の紹介など）</option>
    </select>
    <p class="hint">一覧にない作品は、先に<a href="/submit.html">作品を投稿</a>してください。</p>
  </div>

  <div id="place-fields" class="field-pair" hidden>
    <div class="field">
      <label for="title" id="title-label">ロケ地の名前</label>
      <input id="title" name="title" type="text" maxlength="60" autocomplete="off">
    </div>
    <div class="field">
      <label for="area" id="area-label">場所（都道府県・市区町村など）</label>
      <input id="area" name="area" type="text" maxlength="60" placeholder="例：東京都台東区" autocomplete="off">
    </div>
  </div>

  <div class="field">
    <label for="body" id="body-label">Fun fact（雑学）</label>
    <textarea id="body" name="body" rows="6" maxlength="1000" required></textarea>
    <p class="hint"><span id="body-count">0 / 1000</span>　ネタバレを含む場合は、最初に「※ネタバレあり」と書いてください。</p>
  </div>

  <div class="field">
    <label for="photo">写真（任意）</label>
    ${COPYRIGHT_NOTICE}
    <input id="photo" name="photo" type="file" accept="image/*">
    <p class="hint" id="photo-msg" aria-live="polite"></p>
    <div class="photo-preview-wrap"><img id="photo-preview" alt="選んだ写真のプレビュー" hidden></div>
    <button type="button" class="btn btn-ghost btn-small" id="photo-clear" hidden>写真を外す</button>
  </div>

  <div class="field">
    <label for="name">ニックネーム（任意）</label>
    <input id="name" name="name" type="text" maxlength="30" placeholder="空欄の場合は「名無しの映画好き」になります" autocomplete="nickname">
    <p class="hint">本名や連絡先は書かないでください。</p>
  </div>

  <div class="hp" aria-hidden="true">
    <label for="website">この欄には何も入力しないでください</label>
    <input id="website" name="website" type="text" tabindex="-1" autocomplete="off">
  </div>

  <label class="consent"><input id="consent" type="checkbox" name="consent" value="yes" required>
    <span><a href="/guidelines.html" target="_blank">投稿ガイドライン</a>を読み、写真は自分で撮影したものであることを確認しました。</span></label>

  <div class="notice" id="post-result" role="status" hidden></div>
  <button class="btn btn-large" id="post-submit" type="submit">投稿する</button>
</form>
</div>`;
  return layout({ title: "Fun fact・ロケ地・映画館を投稿", current: "/posts.html", path: "/post.html",
    description: "映画の Fun fact（雑学）、ロケ地、映画館の情報を投稿できます。", body,
    head: `\n<script src="/post-form.js" defer></script>` });
}

export function submitPage() {
  const genres = GENRES.map((g) => `<label class="check-chip"><input type="checkbox" name="genres" value="${esc(g)}"><span>${esc(g)}</span></label>`).join("");
  const body = `
<div class="form-page">
<p class="section-label">作品を投稿</p>
<h1 class="page-title">観た映画を投稿する</h1>
<p class="lead">サイトにまだない映画を、あなたのレビューと一緒に投稿してください。管理人が内容を確認してから、作品ページとして公開します。</p>

<form id="submit-form" class="post-form" data-endpoint="/api/movies" novalidate>
  <h2 class="form-section">作品の情報</h2>
  <div class="field-pair">
    <div class="field">
      <label for="m-title">作品名 <em>必須</em></label>
      <input id="m-title" name="title" type="text" maxlength="80" required placeholder="例：ローマの休日">
    </div>
    <div class="field">
      <label for="m-yomi">よみがな <em>必須</em></label>
      <input id="m-yomi" name="yomi" type="text" maxlength="120" required placeholder="例：ろーまのきゅうじつ" pattern="[ぁ-ゖァ-ヺー・ 　A-Za-z0-9]+">
      <p class="hint">ひらがなで入力してください。五十音順の並びに使います。</p>
    </div>
  </div>
  <div class="field-pair">
    <div class="field">
      <label for="m-year">公開年 <em>必須</em></label>
      <input id="m-year" name="year" type="number" inputmode="numeric" min="1888" max="${thisYear() + 1}" required placeholder="例：1953">
    </div>
    <div class="field">
      <label for="m-original">原題（任意）</label>
      <input id="m-original" name="original" type="text" maxlength="120" placeholder="例：Roman Holiday">
    </div>
  </div>
  <div class="field-pair">
    <div class="field">
      <label for="m-director">監督</label>
      <input id="m-director" name="director" type="text" maxlength="60" placeholder="例：ウィリアム・ワイラー">
    </div>
    <div class="field">
      <label for="m-cast">主演（2人まで、「、」で区切る）</label>
      <input id="m-cast" name="cast" type="text" maxlength="80" placeholder="例：オードリー・ヘプバーン、グレゴリー・ペック">
    </div>
  </div>
  <div class="field-pair">
    <div class="field">
      <label for="m-country">製作国</label>
      <input id="m-country" name="country" type="text" maxlength="30" placeholder="例：アメリカ">
    </div>
    <div class="field">
      <label for="m-runtime">上映時間（分）</label>
      <input id="m-runtime" name="runtime" type="number" inputmode="numeric" min="1" max="1000" placeholder="例：118">
    </div>
  </div>
  <fieldset class="field">
    <legend>ジャンル（3つまで）</legend>
    <div class="check-chips">${genres}</div>
  </fieldset>

  <h2 class="form-section">あなたのレビュー</h2>
  <div class="field">
    <label for="m-score">点数（10点満点）</label>
    <select id="m-score" name="score">
      <option value="">点数をつけない</option>
      ${Array.from({ length: 21 }, (_, i) => (10 - i * 0.5).toFixed(1)).map((s) => `<option value="${s}">${s}点</option>`).join("")}
    </select>
  </div>
  <div class="field">
    <label for="m-catch">ひとことで言うと（任意）</label>
    <input id="m-catch" name="catch" type="text" maxlength="40" placeholder="例：何度観ても、最後の記者会見で泣いてしまう。">
  </div>
  <div class="field">
    <label for="m-review">レビュー <em>必須</em></label>
    <textarea id="m-review" name="review" rows="9" minlength="50" maxlength="2000" required placeholder="どんな映画か、どこが良かったかを、ネタバレなしで書いてください（50文字以上）。段落を分けるときは、空行を入れてください。"></textarea>
    <p class="hint"><span data-count-for="m-review">0 / 2000</span>　ネタバレは書かないでください。</p>
  </div>
  <div class="field">
    <label for="m-name">ニックネーム（任意）</label>
    <input id="m-name" name="name" type="text" maxlength="30" placeholder="空欄の場合は「名無しの映画好き」になります" autocomplete="nickname">
  </div>
  <div class="hp" aria-hidden="true"><input name="website" type="text" tabindex="-1" autocomplete="off"></div>
  <label class="consent"><input type="checkbox" name="consent" value="yes" required>
    <span><a href="/guidelines.html" target="_blank">投稿ガイドライン</a>を読み、レビューは自分の言葉で書いたものであることを確認しました。</span></label>
  <div class="notice" data-result role="status" hidden></div>
  <button class="btn btn-large" type="submit">作品を投稿する</button>
</form>
</div>`;
  return layout({ title: "作品を投稿", current: "/submit.html", path: "/submit.html",
    description: "観た映画を、レビューと一緒に投稿できます。", body,
    head: `\n<script src="/submit.js" defer></script>` });
}

export function postsPage() {
  const body = `
<p class="section-label">みんなの投稿</p>
<h1 class="page-title">みんなの Fun fact・ロケ地・映画館</h1>
<p class="lead">映画好きのみなさんから届いた、新しい投稿です。</p>
<div class="community" data-posts>
  <div class="community-head">
    ${kindTabs()}
    <a class="btn" href="/post.html">投稿する</a>
  </div>
  <p class="empty" data-status>投稿を読み込んでいます…</p>
  <div class="post-list" data-list></div>
</div>`;
  return layout({ title: "みんなの投稿", current: "/posts.html", path: "/posts.html",
    description: "映画の Fun fact（雑学）、ロケ地、映画館についてのみんなの投稿。", body,
    head: `\n<script src="/posts.js" defer></script>` });
}

export function guidelinesPage() {
  const body = `
<div class="prose">
<p class="section-label">投稿ガイドライン</p>
<h1 class="page-title">投稿ガイドライン</h1>
<p>${esc(config.siteName)}は、映画好きのみなさんが作品のレビューや Fun fact（雑学）、ロケ地、映画館の情報を持ち寄り、語り合う場所です。気持ちよく使っていただくために、次のルールを守ってください。</p>

<h2>作品・レビューの投稿</h2>
<ul>
  <li>レビューは、あなた自身が観て、自分の言葉で書いたものにしてください。ほかのサイトや雑誌の文章の丸写しはできません。</li>
  <li>ネタバレは書かないでください。</li>
  <li>すでにサイトにある作品は、新しく投稿できません。その作品のページのチャットや Fun fact で感想を共有してください。</li>
</ul>

<h2>投稿できる写真</h2>
<ul>
  <li>あなた自身が撮影した写真</li>
  <li>ロケ地の風景、映画館の外観・ロビー・看板など、撮影が許可されている場所の写真</li>
</ul>

<h2>投稿できない写真</h2>
<ul>
  <li>映画の場面写真、ポスター、パンフレット、予告編やテレビ・配信画面のスクリーンショット</li>
  <li>ほかのサイト・SNS・本などから保存・スキャンした画像（著作権は撮影者や映画会社にあります）</li>
  <li>上映中の映画館内でスクリーンを撮影した写真（映画盗撮防止法で禁止されています）</li>
  <li>撮影が禁止されている場所で撮った写真</li>
  <li>知らない人の顔がはっきり分かる写真、車のナンバーや個人の住まいが特定できる写真</li>
</ul>

<h2 id="chat">チャットのルール</h2>
<ul>
  <li>作品が好きな人同士で、楽しく語り合う場所です。違う意見も尊重しましょう。</li>
  <li>ネタバレを書くときは、最初に「※ネタバレ」と付けてください。タップするまで内容が隠れます。</li>
  <li>悪口・差別的な発言・個人情報・宣伝・URLの書き込みはできません。</li>
  <li>問題のあるメッセージは「通報」ボタンで知らせてください。複数の人から通報されると自動で非表示になり、管理人が確認します。</li>
</ul>

<h2>文章のルール</h2>
<ul>
  <li>ネタバレを含む場合は、最初に「※ネタバレあり」と書いてください。</li>
  <li>人を傷つける内容、差別的な内容、宣伝や勧誘、ほかの人の文章の丸写しは投稿できません。</li>
  <li>不確かな情報は「〜と言われています」など、分かるように書いてください。</li>
  <li>私有地のロケ地は、住所を細かく書かないでください。訪問するときは、地域の方の迷惑にならないようにしましょう。</li>
</ul>

<h2>公開までの流れ</h2>
<p>作品・Fun fact・ロケ地・映画館の投稿は、管理人が内容を確認してから公開します。チャットはすぐに表示されますが、ルールに合わないものは削除します。</p>

<h2>投稿の扱い</h2>
<p>投稿の著作権は投稿者にありますが、投稿された文章と写真を当サイト内で表示することを許可していただいたものとします。写真は送信前に縮小され、撮影位置などの情報は取り除かれます。</p>

<h2 id="takedown">削除のご依頼</h2>
<p>ご自身の権利を侵害している投稿や、自分の投稿を削除したい場合は、<a href="/about.html">運営者情報</a>のお問い合わせ先までご連絡ください。投稿のページと内容をお知らせいただければ、確認のうえ対応します。</p>
</div>`;
  return layout({ title: "投稿ガイドライン", path: "/guidelines.html",
    description: `${config.siteName}への投稿とチャットのルール、写真の著作権についての注意。`, body });
}

export function adminPage() {
  const body = `
<p class="section-label">管理</p>
<h1 class="page-title">投稿の管理</h1>
<form id="login" class="post-form admin-login">
  <div class="field">
    <label for="admin-password">管理用パスワード</label>
    <input id="admin-password" type="password" autocomplete="current-password" required>
  </div>
  <p class="hint" id="login-msg" aria-live="polite"></p>
  <button class="btn" type="submit">ログイン</button>
</form>
<div id="admin-main" hidden>
  <div class="chips admin-tabs" role="group" aria-label="管理する内容">
    <button type="button" class="chip" data-type-tab="movies" aria-pressed="true">作品の投稿</button>
    <button type="button" class="chip" data-type-tab="posts" aria-pressed="false">Fun fact・ロケ地・映画館</button>
    <button type="button" class="chip" data-type-tab="chat" aria-pressed="false">チャット</button>
  </div>
  <div class="chips" role="group" aria-label="表示する投稿" id="status-tabs">
    <button type="button" class="chip" data-status-tab="pending" aria-pressed="true">確認待ち</button>
    <button type="button" class="chip" data-status-tab="approved" aria-pressed="false">公開中</button>
  </div>
  <p class="empty" id="admin-msg" hidden></p>
  <div class="post-list" id="admin-list"></div>
</div>`;
  return layout({ title: "投稿の管理", path: "/admin.html", description: "管理ページ", body,
    head: `\n<meta name="robots" content="noindex, nofollow">\n<script src="/admin.js" defer></script>` });
}

export function notFoundPage() {
  const body = `
<p class="section-label">404</p>
<h1 class="page-title">ページが見つかりません</h1>
<p class="lead">URLが間違っているか、ページが削除された可能性があります。</p>
<p><a class="btn" href="/index.html">トップページへ</a>　<a class="btn btn-ghost" href="/list.html">作品をさがす</a></p>`;
  return layout({ title: "ページが見つかりません", path: "/404", description: "ページが見つかりません", body });
}

export function sitemap(movies) {
  const urls = ["/", "/list.html", "/ranking.html", "/posts.html", "/submit.html", "/post.html", "/guidelines.html", "/about.html", ...movies.map(href)];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${esc(config.siteUrl + u)}</loc></url>`).join("\n")}
</urlset>
`;
}
