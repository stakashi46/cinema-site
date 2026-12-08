// 作品ごとの「シェア用カード画像」（1200×630）を作るスクリプト
// 作品ページのリンクを X や LINE に貼ったとき、この画像が出ます。
// 使い方（先に node build.mjs を実行しておく）:
//   node scripts/og/make-cards.cjs          … まだ画像がない作品だけ作る
//   node scripts/og/make-cards.cjs --all    … 全部作り直す
//   node scripts/og/make-cards.cjs slug1 slug2 … 指定した作品だけ作り直す
// 画像は src/og/<slug>.jpg に保存され、build.mjs が dist/og/ にコピーします。
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..", "..");
const OUT = path.join(ROOT, "src", "og");
const movies = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "movies.json"), "utf8"));
const css = fs.readFileSync(path.join(ROOT, "src", "style.css"), "utf8");
const render = fs.readFileSync(path.join(ROOT, "worker", "render.js"), "utf8");
const tv = /return `(<svg class="logo-tv".*?<\/svg>)`;/s.exec(render)[1].replace('class="logo-tv"', 'class="tv"').replace("currentColor", "#f4eefc");

const args = process.argv.slice(2);
const all = args.includes("--all");
const only = args.filter((a) => !a.startsWith("--"));
fs.mkdirSync(OUT, { recursive: true });
const targets = movies.filter((m) => only.length ? only.includes(m.slug) : all || !fs.existsSync(path.join(OUT, `${m.slug}.jpg`)));

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const people = (s) => String(s ?? "").split(/[、,，\/／]|\s+and\s+|(?<=[）)])\s*・/).map((x) => x.replace(/[（(][^）)]*[）)]/g, "").trim()).filter(Boolean);
const PAGE = `<!doctype html><html lang="ja"><head><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Dela+Gothic+One&family=Permanent+Marker&family=Zen+Kaku+Gothic+New:wght@400;700&display=block">
<style>${css}
html,body{margin:0}
body{width:1200px;height:630px;overflow:hidden;position:relative;--poster-l:34%;color:#f4eefc;font-family:var(--font-body);
  background:radial-gradient(circle at 20% 15%,#4a2f80,#2b1d4a 55%,#170f2b)}
.poster::after{display:none}
.shelf{position:absolute;left:0;right:0;top:548px;height:26px;background:linear-gradient(#5a3d2a,#3b2618);box-shadow:0 6px 14px rgba(0,0,0,.45)}
.card-wrap{position:absolute;left:96px;top:50px;width:330px;transform:rotate(-3deg);filter:drop-shadow(10px 14px 0 #120c20)}
.card-wrap .poster{width:330px;border:4px solid #120c20;padding:18px 18px 33%}
.card-wrap .poster-title{font-size:40px}
.info{position:absolute;left:500px;right:64px;top:56px;bottom:90px;display:flex;flex-direction:column}
.brand{display:flex;align-items:center;gap:12px}
.brand .tv{width:52px;height:48px}
.brand b{font-family:"Permanent Marker";font-weight:400;font-size:34px;color:#f6d743;-webkit-text-stroke:1.5px #120c20;paint-order:stroke fill;text-shadow:3px 3px 0 #ff4f9a}
.title{font-family:var(--font-display);font-size:64px;line-height:1.18;margin:28px 0 0;color:#fff;text-shadow:4px 4px 0 #120c20;word-break:auto-phrase}
.orig{font-size:22px;color:#c9bde6;margin-top:10px}
.meta{font-size:28px;font-weight:700;margin-top:18px}
.tags{display:flex;flex-wrap:wrap;gap:10px;margin-top:18px}
.tags span{font-size:22px;font-weight:700;background:#3fd0c9;color:#120c20;border:3px solid #120c20;border-radius:999px;padding:2px 16px}
.score{position:absolute;right:64px;top:50px;font-family:var(--font-display);font-size:30px;color:#120c20;background:#f6d743;border:4px solid #120c20;border-radius:10px;padding:4px 16px;transform:rotate(4deg);box-shadow:5px 5px 0 #120c20}
.score small{font-size:18px}
.tape{position:absolute;left:0;right:0;bottom:0;height:22px;background:repeating-linear-gradient(90deg,#f6d743 0 40px,#120c20 40px 80px)}
.foot{position:absolute;left:500px;bottom:40px;font-size:22px;color:#c9bde6;letter-spacing:.06em}
</style></head><body><div id="root"></div></body></html>`;

const slide = (m) => {
  const dir = people(m.director);
  const hasScore = m.score !== null && m.score !== undefined && m.score !== "";
  return `<div class="shelf"></div>
<div class="card-wrap"><div class="poster" style="--h:${Number(m.hue) || 0}"><span class="poster-title">${esc(m.title)}</span><span class="poster-year">${esc(m.year)}</span></div></div>
${hasScore ? `<div class="score">${Number(m.score).toFixed(1)}<small> / 10</small></div>` : ""}
<div class="info">
  <div class="brand">${tv}<b>Screen Search Box</b></div>
  <div class="title" id="t">${esc(m.title)}</div>
  ${m.original && m.original !== m.title ? `<div class="orig">${esc(m.original)}</div>` : ""}
  <div class="meta">${esc(m.year)}年${dir.length ? `・${esc(dir.slice(0, 2).join("・"))}監督` : ""}</div>
  <div class="tags">${(m.genres ?? []).slice(0, 3).map((g) => `<span>${esc(g)}</span>`).join("")}</div>
</div>
<div class="foot">空想レンタルビデオ店 ─ 好きな映画を、好きなだけ語ろう。</div>
<div class="tape"></div>`;
};

(async () => {
  if (!targets.length) { console.log("新しく作る画像はありません"); return; }
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 0.75 });
  await page.setContent(PAGE, { waitUntil: "networkidle" });
  let n = 0;
  for (const m of targets) {
    await page.evaluate((h) => { document.getElementById("root").innerHTML = h; }, slide(m));
    // 作品名が長いときは、枠に収まるまで文字を小さくする
    await page.evaluate(async () => {
      await document.fonts.ready;
      const t = document.getElementById("t"), info = document.querySelector(".info");
      let size = 64;
      while (size > 30 && (info.scrollHeight > info.clientHeight || t.scrollWidth > t.clientWidth)) { size -= 4; t.style.fontSize = size + "px"; }
      const pt = document.querySelector(".poster-title"), p = document.querySelector(".poster");
      let ps = 40;
      while (ps > 20 && pt.scrollWidth > p.clientWidth - 36) { ps -= 2; pt.style.fontSize = ps + "px"; }
    });
    await page.screenshot({ path: path.join(OUT, `${m.slug}.jpg`), type: "jpeg", quality: 72 });
    if (++n % 100 === 0) console.log(`${n} / ${targets.length}`);
  }
  await browser.close();
  console.log(`✔ ${n} 枚の画像を src/og/ に作りました`);
})();
