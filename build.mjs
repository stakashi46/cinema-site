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

// 作品カードの Fun fact 件数。管理人の Fun fact の数を最初から入れておき、
// ページを開いたときに みんなの投稿の数（/api/counts）を足して表示し直す。
const factBadges = (m) => {
  const own = (m.trivia ?? []).length;
  return `<div class="ff-badges" data-ff-movie="${esc(m.slug)}" data-ff-own="${own}"${own ? "" : " hidden"}>` +
    `<span class="ff-badge ff-trivia"${own ? "" : " hidden"}>Fun fact <b>${own}</b></span>` +
    `<span class="ff-badge ff-location" hidden>ロケ地 <b>0</b></span>` +
    `<span class="ff-badge ff-theater" hidden>映画館 <b>0</b></span></div>`;
};

const card = (m, root) => `
      <a class="card" href="${root}movies/${m.slug}.html" data-genres="${esc(m.genres.join(","))}" data-text="${esc([m.title, m.original, m.director, ...(m.cast ?? []), m.country].join(" ").toLowerCase())}">
        ${poster(m)}
        <h3 class="card-title">${esc(m.title)}</h3>
        <dl class="card-people">
          <div><dt>監督</dt><dd>${esc(m.director)}</dd></div>
          ${(m.cast ?? []).length ? `<div><dt>主演</dt><dd>${m.cast.slice(0, 2).map(esc).join("、")}</dd></div>` : ""}
        </dl>
        <div class="card-meta"><span>${m.genres.map(esc).join("・")}</span><span class="score">${score(m.score)}<small>/10</small></span></div>
        ${factBadges(m)}
      </a>`;

function layout({ title, description, root, current, body, path, jsonLd = "", head = "" }) {
  const fullTitle = title ? `${title}｜${config.siteName}` : `${config.siteName}｜${config.tagline}`;
  const nav = [["index.html", "作品一覧"], ["ranking.html", "ランキング"], ["posts.html", "みんなの投稿"], ["post.html", "投稿する"], ["about.html", "このサイトについて"]]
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
<link rel="stylesheet" href="${root}style.css">${jsonLd}${head}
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
  <nav aria-label="フッター"><a href="${root}guidelines.html">投稿ガイドライン</a><a href="${root}about.html">運営者情報</a><a href="${root}about.html#ads">広告について</a><a href="${root}about.html#privacy">プライバシーポリシー</a></nav>
</div></footer>
</body>
</html>
`;
}

// ---------- 投稿（Fun fact・ロケ地・映画館） ----------
const KINDS = [["trivia", "Fun fact（雑学）"], ["location", "ロケ地"], ["theater", "映画館"]];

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
  return `
<section class="funfact" aria-labelledby="ff-h">
  <p class="section-label">Fun fact</p>
  <h2 id="ff-h" class="page-title">Fun fact ＜雑学＞</h2>
  <p class="lead">『${esc(m.title)}』の Fun fact（雑学）や、ロケ地・映画館の情報をみんなで集めています。</p>
  ${trivia}
  <div class="community" data-posts data-movie="${esc(m.slug)}" data-root="../">
    <div class="community-head">
      <h3>みんなの投稿</h3>
      <div class="cta-row">
        <a class="btn" href="../post.html?movie=${encodeURIComponent(m.slug)}&amp;kind=trivia">Fun fact を投稿</a>
        <a class="btn btn-ghost" href="../post.html?movie=${encodeURIComponent(m.slug)}&amp;kind=location">ロケ地を投稿</a>
      </div>
    </div>
    ${kindTabs()}
    <p class="empty" data-status>投稿を読み込んでいます…</p>
    <div class="post-list" data-list></div>
  </div>
</section>`;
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
    <p>くわしくは<a href="guidelines.html">投稿ガイドライン</a>をご覧ください。ルールに合わない投稿は、公開せずに削除します。</p>
  </div>`;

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
    <p class="feature-people">監督 <b>${esc(f.director)}</b>${(f.cast ?? []).length ? `　主演 <b>${f.cast.slice(0, 2).map(esc).join("、")}</b>` : ""}</p>
    <div class="card-meta" style="justify-content:flex-start;gap:16px"><span>${f.year}年・${esc(f.country)}・${f.runtime}分</span><span class="score" style="font-size:22px">${score(f.score)}<small>/10</small></span></div>
    <p class="catch">${esc(f.catch)}</p>
    <p>${esc(f.review[0])}</p>
    <a class="btn" href="movies/${f.slug}.html">レビューを読む</a>
  </div>
</section>

<section class="latest" aria-labelledby="latest-h">
  <div class="community" data-posts data-root="" data-limit="3">
    <div class="community-head">
      <h2 id="latest-h" class="latest-title">新着の Fun fact・ロケ地・映画館</h2>
      <div class="cta-row"><a class="btn btn-ghost" href="posts.html">すべて見る</a><a class="btn" href="post.html">投稿する</a></div>
    </div>
    <p class="empty" data-status>投稿を読み込んでいます…</p>
    <div class="post-list" data-list></div>
  </div>
</section>

<p class="section-label">作品一覧</p>
<h1 class="page-title">レビューした映画 ${movies.length}本</h1>
<label class="ff-only"><input type="checkbox" id="ff-only"> Fun fact がある作品だけ表示</label>
<div class="toolbar">
  <input id="q" class="search" type="search" placeholder="タイトル・監督・俳優・国で探す" aria-label="作品を検索">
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
      const hasFF = !c.querySelector("[data-ff-movie]").hidden;
      const ok = (!genre || c.dataset.genres.split(",").includes(genre)) && (!t || c.dataset.text.includes(t)) && (!ffOnly.checked || hasFF);
      c.hidden = !ok; if (ok) n++;
    }
    empty.hidden = n > 0;
  };
  const ffOnly = document.getElementById("ff-only");
  ffOnly.addEventListener("change", apply);
  q.addEventListener("input", apply);
  // みんなの投稿の件数を作品カードに反映
  fetch("/api/counts").then((r) => (r.ok ? r.json() : null)).then((data) => {
    if (!data) return;
    for (const box of document.querySelectorAll("[data-ff-movie]")) {
      const c = data.counts[box.dataset.ffMovie] ?? {};
      const n = { trivia: Number(box.dataset.ffOwn) + (c.trivia ?? 0), location: c.location ?? 0, theater: c.theater ?? 0 };
      for (const k of Object.keys(n)) {
        const el = box.querySelector(".ff-" + k);
        el.querySelector("b").textContent = n[k];
        el.hidden = n[k] === 0;
      }
      box.hidden = !(n.trivia || n.location || n.theater);
    }
    apply();
  }).catch(() => {});
  chips.forEach((b) => b.addEventListener("click", () => {
    genre = b.dataset.genre; chips.forEach((x) => x.setAttribute("aria-pressed", x === b)); apply();
  }));
})();
</script>`;
  return layout({ root: "", current: "index.html", path: "", description: config.intro, body, head: `\n<script src="posts.js" defer></script>` });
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
      ${(m.cast ?? []).length ? `<dt>出演</dt><dd>${m.cast.map(esc).join("、")}</dd>` : ""}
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
${funFact(m)}
${related.length ? `<section class="related" aria-labelledby="rel-h"><p class="section-label" id="rel-h">同じジャンルの作品</p><div class="grid">${related.map((r) => card(r, "../")).join("")}</div></section>` : ""}`;
  return layout({
    title: `${m.title}（${m.year}）のレビュー・評価`, root: "../", current: "", path: `movies/${m.slug}.html`,
    description: `${m.title}（${m.year}年・${m.director}監督）を${score(m.score)}点で評価。${m.catch}`, body, jsonLd,
    head: `\n<script src="../posts.js" defer></script>`,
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
<p>当サイトでは、アクセス解析や広告配信のためにCookieを使用する場合があります。Cookieはブラウザの設定で無効にできます。取得した情報は、サイトの改善と広告の配信以外には使用しません。</p>\n<p>投稿の際は、迷惑投稿を防ぐため、IPアドレスを元に作った識別用の文字列（元のIPアドレスには戻せない形）を保存します。投稿された写真は送信前に縮小され、撮影位置などの情報は取り除かれます。</p>

<h2>免責事項</h2>
<p>配信状況や価格は記事作成時点のものです。最新の情報は各サービスの公式サイトでご確認ください。</p>
</div>`;
  return layout({ title: "このサイトについて", root: "", current: "about.html", path: "about.html", description: `${config.siteName}の運営者情報・広告ポリシー`, body });
}

function postPage() {
  const options = [...movies].sort((a, b) => a.title.localeCompare(b.title, "ja"))
    .map((m) => `<option value="${esc(m.slug)}">${esc(m.title)}（${m.year}）</option>`).join("");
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
    <p class="hint">一覧にない作品の投稿は、今後対応する予定です。</p>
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
    <span><a href="guidelines.html" target="_blank">投稿ガイドライン</a>を読み、写真は自分で撮影したものであることを確認しました。</span></label>

  <div class="notice" id="post-result" role="status" hidden></div>
  <button class="btn btn-large" id="post-submit" type="submit">投稿する</button>
</form>
</div>`;
  return layout({ title: "投稿する", root: "", current: "post.html", path: "post.html",
    description: "映画の Fun fact（雑学）、ロケ地、映画館の情報を投稿できます。", body,
    head: `\n<script src="post-form.js" defer></script>` });
}

function postsPage() {
  const body = `
<p class="section-label">みんなの投稿</p>
<h1 class="page-title">みんなの Fun fact・ロケ地・映画館</h1>
<p class="lead">映画好きのみなさんから届いた、新しい投稿です。</p>
<div class="community" data-posts data-root="">
  <div class="community-head">
    ${kindTabs()}
    <a class="btn" href="post.html">投稿する</a>
  </div>
  <p class="empty" data-status>投稿を読み込んでいます…</p>
  <div class="post-list" data-list></div>
</div>`;
  return layout({ title: "みんなの投稿", root: "", current: "posts.html", path: "posts.html",
    description: "映画の Fun fact（雑学）、ロケ地、映画館についてのみんなの投稿。", body,
    head: `\n<script src="posts.js" defer></script>` });
}

function guidelinesPage() {
  const body = `
<div class="prose">
<p class="section-label">投稿ガイドライン</p>
<h1 class="page-title">投稿ガイドライン</h1>
<p>${esc(config.siteName)}は、映画好きのみなさんが Fun fact（雑学）やロケ地、映画館の情報を持ち寄る場所です。気持ちよく使っていただくために、次のルールを守ってください。</p>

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

<h2>文章のルール</h2>
<ul>
  <li>ネタバレを含む場合は、最初に「※ネタバレあり」と書いてください。</li>
  <li>人を傷つける内容、差別的な内容、宣伝や勧誘、ほかの人の文章の丸写しは投稿できません。</li>
  <li>不確かな情報は「〜と言われています」など、分かるように書いてください。</li>
  <li>私有地のロケ地は、住所を細かく書かないでください。訪問するときは、地域の方の迷惑にならないようにしましょう。</li>
</ul>

<h2>公開までの流れ</h2>
<p>投稿は、管理人が内容を確認してから公開します。ルールに合わない投稿は、公開せずに削除することがあります。公開後でも、問題が見つかった場合は削除することがあります。</p>

<h2>投稿の扱い</h2>
<p>投稿の著作権は投稿者にありますが、投稿された文章と写真を当サイト内で表示することを許可していただいたものとします。写真は送信前に縮小され、撮影位置などの情報は取り除かれます。</p>

<h2 id="takedown">削除のご依頼</h2>
<p>ご自身の権利を侵害している投稿や、自分の投稿を削除したい場合は、<a href="about.html">運営者情報</a>のお問い合わせ先までご連絡ください。投稿のページと内容をお知らせいただければ、確認のうえ対応します。</p>
</div>`;
  return layout({ title: "投稿ガイドライン", root: "", current: "", path: "guidelines.html",
    description: `${config.siteName}への投稿のルールと、写真の著作権についての注意。`, body });
}

function adminPage() {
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
  <div class="chips" role="group" aria-label="表示する投稿">
    <button type="button" class="chip" data-status-tab="pending" aria-pressed="true">確認待ち</button>
    <button type="button" class="chip" data-status-tab="approved" aria-pressed="false">公開中</button>
  </div>
  <p class="empty" id="admin-msg" hidden></p>
  <div class="post-list" id="admin-list"></div>
</div>`;
  return layout({ title: "投稿の管理", root: "", current: "", path: "admin.html", description: "管理ページ", body,
    head: `\n<meta name="robots" content="noindex, nofollow">\n<script src="admin.js" defer></script>` });
}

// ---------- 書き出し ----------
rmSync(OUT, { recursive: true, force: true });
mkdirSync(`${OUT}/movies`, { recursive: true });
writeFileSync(`${OUT}/index.html`, indexPage());
writeFileSync(`${OUT}/ranking.html`, rankingPage());
writeFileSync(`${OUT}/about.html`, aboutPage());
writeFileSync(`${OUT}/post.html`, postPage());
writeFileSync(`${OUT}/posts.html`, postsPage());
writeFileSync(`${OUT}/guidelines.html`, guidelinesPage());
writeFileSync(`${OUT}/admin.html`, adminPage());
for (const m of movies) writeFileSync(`${OUT}/movies/${m.slug}.html`, moviePage(m));
for (const f of ["style.css", "posts.js", "post-form.js", "admin.js"]) copyFileSync(`src/${f}`, `${OUT}/${f}`);

const urls = ["", "ranking.html", "posts.html", "post.html", "guidelines.html", "about.html", ...movies.map((m) => `movies/${m.slug}.html`)];
writeFileSync(`${OUT}/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${esc(config.siteUrl + "/" + u)}</loc></url>`).join("\n")}
</urlset>
`);
writeFileSync(`${OUT}/robots.txt`, `User-agent: *\nDisallow: /admin.html\nDisallow: /api/\nAllow: /\nSitemap: ${config.siteUrl}/sitemap.xml\n`);

console.log(`✔ ${urls.length} ページを ${OUT}/ に書き出しました`);
for (const w of warnings) console.log(`⚠ ${w}`);
