// クイズ・今月の質問・10本特集など「作品以外のページ」のシェア用カード画像（1200×630）を作るスクリプト
// 使い方（先に node build.mjs を実行しておく）:  node scripts/og/make-page-cards.cjs
// 画像は src/og/page-*.jpg に保存され、build.mjs が dist/og/ にコピーします。
// data/picks.json や data/questions.json を変えたら、もう一度実行してください。
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..", "..");
const OUT = path.join(ROOT, "src", "og");
const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, "data", f), "utf8"));
const movies = new Map(read("movies.json").map((m) => [m.slug, m]));
const picks = read("picks.json"), questions = read("questions.json");
const css = fs.readFileSync(path.join(ROOT, "src", "style.css"), "utf8");
const render = fs.readFileSync(path.join(ROOT, "worker", "render.js"), "utf8");
const tv = /return `(<svg class="logo-tv".*?<\/svg>)`;/s.exec(render)[1].replace('class="logo-tv"', 'class="tv"').replace("currentColor", "#f4eefc");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const PAGE = `<!doctype html><html lang="ja"><head><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Dela+Gothic+One&family=Permanent+Marker&family=Zen+Kaku+Gothic+New:wght@400;700;900&display=block">
<style>${css}
html,body{margin:0}
body{width:1200px;height:630px;overflow:hidden;position:relative;--poster-l:34%;color:#f4eefc;font-family:var(--font-body);
  background:radial-gradient(circle at 80% 10%,var(--glow,#4a2f80),#2b1d4a 55%,#170f2b)}
.poster::after{display:none}
.brand{position:absolute;left:64px;top:48px;display:flex;align-items:center;gap:12px}
.brand .tv{width:52px;height:48px}
.brand b{font-family:"Permanent Marker";font-weight:400;font-size:34px;color:#f6d743;-webkit-text-stroke:1.5px #120c20;paint-order:stroke fill;text-shadow:3px 3px 0 #ff4f9a}
.box{position:absolute;left:64px;top:130px;right:64px;bottom:96px;display:flex;flex-direction:column;justify-content:center}
.label{align-self:flex-start;font-size:30px;font-weight:900;color:#120c20;background:var(--accent,#3fd0c9);border:4px solid #120c20;border-radius:12px;padding:4px 20px;transform:rotate(-2deg);box-shadow:5px 5px 0 #120c20}
.title{font-family:"Dela Gothic One",var(--font-display);font-size:76px;line-height:1.2;margin:26px 0 0;color:#fff;text-shadow:5px 5px 0 #120c20;word-break:auto-phrase}
.sub{font-size:30px;font-weight:700;color:#e6dcff;margin-top:18px;line-height:1.5}
.has-art .box{right:470px}
.art{position:absolute;right:56px;top:120px;width:400px;height:400px}
.art .poster{position:absolute;width:180px;border:4px solid #120c20;padding:12px 12px 33%;filter:drop-shadow(8px 10px 0 #120c20)}
.art .poster-title{font-size:26px}
.art .p0{left:0;top:30px;transform:rotate(-8deg)} .art .p1{left:110px;top:0;transform:rotate(2deg);z-index:2} .art .p2{left:220px;top:40px;transform:rotate(9deg)}
.grid{display:flex;gap:14px;position:absolute;right:64px;top:250px}
.grid i{width:76px!important;height:76px!important}
.grid i{width:92px;height:92px;border-radius:16px;border:5px solid #120c20;box-shadow:5px 5px 0 #120c20}
.grid i:nth-child(odd){background:#4cd964}.grid i:nth-child(even){background:#ff4f9a}.grid i:nth-child(5){background:#f6d743}
.bubble{position:absolute;right:70px;top:150px;width:330px;height:300px;border-radius:50%;background:#fff;border:6px solid #120c20;box-shadow:8px 8px 0 #120c20;display:grid;place-items:center;font-family:var(--font-display);font-size:150px;color:#2bb3a3}
.bubble::after{content:"";position:absolute;left:40px;bottom:-34px;border:26px solid transparent;border-top:44px solid #120c20;transform:rotate(25deg)}
.tape{position:absolute;left:0;right:0;bottom:0;height:22px;background:repeating-linear-gradient(90deg,#f6d743 0 40px,#120c20 40px 80px)}
.foot{position:absolute;left:64px;bottom:40px;font-size:22px;color:#c9bde6;letter-spacing:.06em}
</style></head><body><div id="root"></div></body></html>`;

const poster = (m, i) => `<div class="poster p${i}" style="--h:${Number(m.hue) || 0}"><span class="poster-title">${esc(m.title)}</span><span class="poster-year">${esc(m.year)}</span></div>`;
const slide = ({ label, title, sub, art = "", accent = "#3fd0c9", glow = "#4a2f80" }) => `
<style>body{--accent:${accent};--glow:${glow}}</style>
<div class="brand">${tv}<b>Screen Search Box</b></div>
<div class="box"><div class="label">${esc(label)}</div><div class="title" id="t">${esc(title)}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ""}</div>
${art}
<div class="foot">ssb-movie.com ─ 空想レンタルビデオ店</div><div class="tape"></div>`;

const cards = [
  { file: "page-quiz", label: "映画クイズ", title: "今日の5問、何問わかる？", sub: "毎日0時に変わる名場面クイズ。結果をシェアして友だちに挑戦！", art: `<div class="grid"><i></i><i></i><i></i><i></i><i></i></div>`, accent: "#ff4f9a", glow: "#6a2a5c", wide: true },
  { file: "page-picks", label: "迷ったらこの10本", title: "選んだ理由つき 10本特集", sub: "失恋した日に、日曜の午後に、80年代ホラー入門…気分で選べる入口です。", accent: "#f6d743" },
  { file: "page-regulars", label: "常連さんの棚", title: "常連さんが選んだ、おすすめの棚", sub: "来店スタンプをためた常連さんが、理由つきで選んでいます。", accent: "#f6d743" },
  ...questions.map((q, i) => ({ file: `page-question-${i}`, label: "今月の映画好きへの質問", title: q.q, sub: "みんなの答えを見る・答える", art: `<div class="bubble">？</div>`, accent: "#2bb3a3", glow: "#1f4a52", wide: true })),
  ...picks.map((p) => {
    const ms = p.items.slice(0, 3).map((it) => movies.get(it.slug)).filter(Boolean);
    return { file: `page-pick-${p.id}`, label: "迷ったらこの10本", title: p.title, sub: "選んだ理由つき", art: `<div class="art">${ms.map(poster).join("")}</div>`, accent: "#f6d743", wide: true };
  }),
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 0.75 });
  await page.setContent(PAGE, { waitUntil: "networkidle" });
  for (const c of cards) {
    await page.evaluate(([h, wide]) => { document.getElementById("root").innerHTML = h; document.body.classList.toggle("has-art", wide); }, [slide(c), !!c.wide]);
    await page.evaluate(async () => {
      await document.fonts.ready;
      const t = document.getElementById("t"), box = document.querySelector(".box");
      let size = 76;
      while (size > 36 && box.scrollHeight > box.clientHeight + 2) { size -= 4; t.style.fontSize = size + "px"; }
      document.querySelectorAll(".art .poster").forEach((p) => { const pt = p.querySelector(".poster-title"); let s = 26; while (s > 14 && pt.scrollHeight > p.clientHeight * 0.75) { s -= 2; pt.style.fontSize = s + "px"; } });
    });
    await page.screenshot({ path: path.join(OUT, `${c.file}.jpg`), type: "jpeg", quality: 78 });
  }
  console.log(`${cards.length}枚作りました`);
  await browser.close();
})();
