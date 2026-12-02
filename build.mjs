// Screen Search Box ビルドスクリプト
// 使い方: node build.mjs   → dist/ にサイト一式を書き出します（追加パッケージ不要）
import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync } from "node:fs";

const config = JSON.parse(readFileSync("config.json", "utf8"));
const movies = JSON.parse(readFileSync("data/movies.json", "utf8"));
const OUT = "dist";

// ---------- ユーティリティ ----------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const score = (n) => Number(n).toFixed(1);
const byScore = [...movies].sort((a, b) => b.score - a.score || b.year - a.year);
const byNew = [...movies].sort((a, b) => b.added.localeCompare(a.added));
const genres = [...new Set(movies.flatMap((m) => m.genres))];

const warnings = [];
for (const m of movies) {
  for (const key of ["slug", "title", "year", "director", "runtime", "genres", "score", "review"]) {
    if (m[key] === undefined) warnings.push(`${m.slug ?? m.title}: "${key}" がありません`);
  }
}
if (new Set(movies.map((m) => m.slug)).size !== movies.length) warnings.push("slug が重複しています");

// ---------- アフィリエイトリンク ----------
function amazonUrl(m) {
  if (m.links?.amazon) return m.links.amazon;
  const u = new URL("https://www.amazon.co.jp/s");
  u.searchParams.set("k", m.title);
  if (config.affiliate.amazonTag) u.searchParams.set("tag", config.affiliate.amazonTag);
  return u.toString();
}
if (!config.affiliate.amazonTag) warnings.push("config.json の amazonTag が未設定です（Amazonリンクに報酬が付きません）");
for (const s of config.affiliate.services) {
  if (!s.url) warnings.push(`config.json の ${s.name} の url が未設定です（公式サイトに直接リンクします）`);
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

// ---------- 部品 ----------
const poster = (m, cls = "") =>
  `<div class="poster ${cls}" style="--h:${Number(m.hue) || 0}" aria-hidden="true"><span class="poster-title">${esc(m.title)}</span><span class="poster-year">${m.year}</span></div>`;

const card = (m, root) => `
      <a class="card" href="${root}movies/${m.slug}.html" data-genres="${esc(m.genres.join(","))}" data-text="${esc([m.title, m.original, m.director, m.country].join(" ").toLowerCase())}">
        ${poster(m)}
        <h3 class="card-title">${esc(m.title)}</h3>
        <div class="card-meta"><span>${m.year}・${esc(m.genres[0])}</span><span class="score">${score(m.score)}<small>/10</small></span></div>
      </a>`;

function layout({ title, description, root, current, body, path, jsonLd = "" }) {
  const fullTitle = title ? `${title}｜${config.siteName}` : `${config.siteName}｜${config.tagline}`;
  const nav = [["index.html", "作品一覧"], ["ranking.html", "ランキング"], ["about.html", "このサイトについて"]]
    .map(([href, label]) => `<a href="${root}${href}"${current === href ? ' aria-current="page"' : ""}>${label}</a>`).join("");
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<title>${esc(fullTitle)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="claude:viewport-fit-sides" content="cover">
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(config.siteUrl + "/" + path)}">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Dela+Gothic+One&family=Zen+Kaku+Gothic+New:wght@400;700&display=swap">
<link rel="stylesheet" href="${root}style.css">${jsonLd}
</head>
<body>
<div class="pr-bar"><div class="wrap">当サイトはアフィリエイト広告（PR）を利用しています。</div></div>
<header class="site-header"><div class="wrap">
  <a class="logo" href="${root}index.html"><span class="logo-mark">▶</span>${esc(config.siteName)}<span class="logo-short">${esc(config.siteShort ?? "")}</span></a>
  <nav class="nav" aria-label="メイン">${nav}</nav>
</div></header>
<main><div class="wrap">
${body}
</div></main>
<footer class="site-footer"><div class="wrap">
  <span>© ${new Date().getFullYear()} ${esc(config.siteName)}</span>
  <nav aria-label="フッター"><a href="${root}about.html">運営者情報</a><a href="${root}about.html#ads">広告について</a><a href="${root}about.html#privacy">プライバシーポリシー</a></nav>
</div></footer>
</body>
</html>
`;
}

// ---------- ページ ----------
function indexPage() {
  const f = movies.find((m) => m.slug === config.featured) ?? byNew[0];
  const chips = ["すべて", ...genres].map((g, i) =>
    `<button type="button" class="chip" data-genre="${i === 0 ? "" : esc(g)}" aria-pressed="${i === 0}">${esc(g)}</button>`).join("");
  const body = `
<p class="page-title" style="margin-bottom:24px">${esc(config.tagline)}</p>
<section class="feature" aria-labelledby="feature-h">
  <a href="movies/${f.slug}.html" tabindex="-1">${poster(f, "poster-lg")}</a>
  <div>
    <p class="section-label">今週の一本</p>
    <h2 id="feature-h">${esc(f.title)}</h2>
    <div class="card-meta" style="justify-content:flex-start;gap:16px"><span>${f.year}年・${esc(f.country)}・${f.runtime}分</span><span class="score" style="font-size:22px">${score(f.score)}<small>/10</small></span></div>
    <p class="catch">${esc(f.catch)}</p>
    <p>${esc(f.review[0])}</p>
    <a class="btn" href="movies/${f.slug}.html">レビューを読む</a>
  </div>
</section>

<p class="section-label">作品一覧</p>
<h1 class="page-title">レビューした映画 ${movies.length}本</h1>
<div class="toolbar">
  <input id="q" class="search" type="search" placeholder="タイトル・監督・国で探す" aria-label="作品を検索">
  <div class="chips" role="group" aria-label="ジャンルで絞り込む">${chips}</div>
</div>
<div class="grid" id="grid">${byNew.map((m) => card(m, "")).join("")}
</div>
<p class="empty" id="empty" hidden>条件に合う作品がありません。キーワードかジャンルを変えてみてください。</p>
<script>
(() => {
  const q = document.getElementById("q"), cards = [...document.querySelectorAll("#grid .card")];
  const chips = [...document.querySelectorAll(".chip")], empty = document.getElementById("empty");
  let genre = "";
  const apply = () => {
    const t = q.value.trim().toLowerCase(); let n = 0;
    for (const c of cards) {
      const ok = (!genre || c.dataset.genres.split(",").includes(genre)) && (!t || c.dataset.text.includes(t));
      c.hidden = !ok; if (ok) n++;
    }
    empty.hidden = n > 0;
  };
  q.addEventListener("input", apply);
  chips.forEach((b) => b.addEventListener("click", () => {
    genre = b.dataset.genre; chips.forEach((x) => x.setAttribute("aria-pressed", x === b)); apply();
  }));
})();
</script>`;
  return layout({ root: "", current: "index.html", path: "", description: config.intro, body });
}

function rankingPage() {
  const items = byScore.map((m, i) => `
  <li class="rank-item">
    <span class="rank-no">${i + 1}</span>
    <a href="movies/${m.slug}.html" tabindex="-1">${poster(m)}</a>
    <div class="rank-body">
      <h2><a href="movies/${m.slug}.html">${esc(m.title)}</a></h2>
      <p>${m.year}年・${esc(m.director)}｜${esc(m.catch)}</p>
    </div>
    <span class="score rank-score">${score(m.score)}<small>/10</small></span>
  </li>`).join("");
  const body = `
<p class="section-label">ランキング</p>
<h1 class="page-title">点数の高い順</h1>
<p class="lead">管理人の点数（10点満点）が高い順に並べています。同点の場合は新しい作品が上です。</p>
<ol class="rank-list">${items}
</ol>`;
  return layout({ title: "映画ランキング", root: "", current: "ranking.html", path: "ranking.html", description: `${config.siteName}の点数が高い映画ランキング`, body });
}

function moviePage(m) {
  const related = movies.filter((x) => x.slug !== m.slug && x.genres.some((g) => m.genres.includes(g)))
    .sort((a, b) => b.score - a.score).slice(0, 4);
  const jsonLd = `
<script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org", "@type": "Review",
    itemReviewed: { "@type": "Movie", name: m.title, dateCreated: String(m.year), director: { "@type": "Person", name: m.director } },
    reviewRating: { "@type": "Rating", ratingValue: m.score, bestRating: 10, worstRating: 0 },
    author: { "@type": "Person", name: config.author },
    reviewBody: m.review.join("\n"),
  }).replace(/</g, "\\u003c")}</script>`;
  const body = `
<nav class="crumbs" aria-label="パンくず"><a href="../index.html">作品一覧</a> ／ ${esc(m.genres[0])} ／ ${esc(m.title)}</nav>
<article class="movie">
  <div class="movie-side">
    ${poster(m, "poster-lg")}
    <div class="score-box"><span class="score">${score(m.score)}</span><span>/ 10点<br>管理人の評価</span></div>
  </div>
  <div style="min-width:0">
    <h1>${esc(m.title)}</h1>
    ${m.original ? `<p class="original">${esc(m.original)}</p>` : ""}
    <dl class="facts">
      <dt>公開</dt><dd>${m.year}年</dd>
      <dt>監督</dt><dd>${esc(m.director)}</dd>
      <dt>上映時間</dt><dd>${m.runtime}分</dd>
      <dt>製作国</dt><dd>${esc(m.country)}</dd>
      <dt>ジャンル</dt><dd>${m.genres.map(esc).join("、")}</dd>
    </dl>
    <p class="catch">${esc(m.catch)}</p>
    <div class="review">${m.review.map((p) => `<p>${esc(p)}</p>`).join("")}</div>
    ${watchBox(m)}
    <h2 style="font-size:17px;margin:0">こんな人におすすめ</h2>
    <ul class="recommend">${m.recommend.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
  </div>
</article>
${related.length ? `<section class="related" aria-labelledby="rel-h"><p class="section-label" id="rel-h">同じジャンルの作品</p><div class="grid">${related.map((r) => card(r, "../")).join("")}</div></section>` : ""}`;
  return layout({
    title: `${m.title}（${m.year}）のレビュー・評価`, root: "../", current: "", path: `movies/${m.slug}.html`,
    description: `${m.title}（${m.year}年・${m.director}監督）を${score(m.score)}点で評価。${m.catch}`, body, jsonLd,
  });
}

function aboutPage() {
  const body = `
<div class="prose">
<p class="section-label">このサイトについて</p>
<h1 class="page-title">運営者情報・ポリシー</h1>
<p>${esc(config.intro)}</p>

<h2>運営者</h2>
<p>運営：${esc(config.author)}<br>お問い合わせ：（ここに問い合わせフォームのURLかメールアドレスを書きます）</p>

<h2 id="ads">広告について</h2>
<p>当サイトはアフィリエイトプログラムに参加しており、記事内のリンクから商品やサービスを購入・登録すると、当サイトに報酬が支払われることがあります。リンクには「PR」と表示しています。報酬の有無によって作品の評価を変えることはありません。</p>
<p>Amazonのアソシエイトとして、${esc(config.siteName)}は適格販売により収入を得ています。</p>

<h2 id="privacy">プライバシーポリシー</h2>
<p>当サイトでは、アクセス解析や広告配信のためにCookieを使用する場合があります。Cookieはブラウザの設定で無効にできます。取得した情報は、サイトの改善と広告の配信以外には使用しません。</p>

<h2>免責事項</h2>
<p>配信状況や価格は記事作成時点のものです。最新の情報は各サービスの公式サイトでご確認ください。</p>
</div>`;
  return layout({ title: "このサイトについて", root: "", current: "about.html", path: "about.html", description: `${config.siteName}の運営者情報・広告ポリシー`, body });
}

// ---------- 書き出し ----------
rmSync(OUT, { recursive: true, force: true });
mkdirSync(`${OUT}/movies`, { recursive: true });
writeFileSync(`${OUT}/index.html`, indexPage());
writeFileSync(`${OUT}/ranking.html`, rankingPage());
writeFileSync(`${OUT}/about.html`, aboutPage());
for (const m of movies) writeFileSync(`${OUT}/movies/${m.slug}.html`, moviePage(m));
copyFileSync("src/style.css", `${OUT}/style.css`);

const urls = ["", "ranking.html", "about.html", ...movies.map((m) => `movies/${m.slug}.html`)];
writeFileSync(`${OUT}/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${esc(config.siteUrl + "/" + u)}</loc></url>`).join("\n")}
</urlset>
`);
writeFileSync(`${OUT}/robots.txt`, `User-agent: *\nAllow: /\nSitemap: ${config.siteUrl}/sitemap.xml\n`);

console.log(`✔ ${urls.length} ページを ${OUT}/ に書き出しました`);
for (const w of warnings) console.log(`⚠ ${w}`);
