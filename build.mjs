// Screen Search Box ビルドスクリプト
// ページの HTML は worker/（Cloudflare Workers）がアクセスのたびに組み立てます。
// ここでは、配信するファイル（CSS・JavaScript）を dist/ にそろえ、作品データの書き間違いを確認します。
// 使い方: node build.mjs
import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync, cpSync, existsSync } from "node:fs";

const config = JSON.parse(readFileSync("config.json", "utf8"));
const movies = JSON.parse(readFileSync("data/movies.json", "utf8"));
const OUT = "dist";

const problems = [];
const warnings = [];
for (const m of movies) {
  for (const key of ["slug", "title", "yomi", "year", "director", "runtime", "genres", "score", "review", "added"]) {
    if (m[key] === undefined) problems.push(`${m.slug ?? m.title}: "${key}" がありません`);
  }
  if (m.slug && !/^[a-z0-9-]+$/.test(m.slug)) problems.push(`${m.slug}: slug は半角の小文字・数字・ハイフンだけにしてください`);
  if (/^u\d+$/.test(m.slug ?? "")) problems.push(`${m.slug}: 「u＋数字」の slug は投稿作品用なので使えません`);
}
if (new Set(movies.map((m) => m.slug)).size !== movies.length) problems.push("slug が重複しています");
if (!movies.some((m) => m.slug === config.featured)) warnings.push(`config.json の featured「${config.featured}」が作品にありません`);
if (!config.affiliate.amazonTag) warnings.push("config.json の amazonTag が未設定です（Amazonリンクに報酬が付きません）");

if (problems.length) {
  for (const p of problems) console.error(`✘ ${p}`);
  process.exit(1);
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const files = ["style.css", "posts.js", "post-form.js", "admin.js", "chat.js", "submit.js", "card-photo.js", "cards.js", "marks.js", "lottery.js", "pops.js", "share-card.js", "shelf.js", "search.js", "insta.js", "quiz.js", "stamps.js", "xauto.js", "share.js", "shelf-image.js", "visit.js", "member.js", "admin-regulars.js", "qa.js", "pick-suggest.js"];
for (const f of files) copyFileSync(`src/${f}`, `${OUT}/${f}`);
copyFileSync("src/og.jpg", `${OUT}/og.jpg`); // SNSでシェアしたときに出る画像（1200×630）
cpSync("src/og", `${OUT}/og`, { recursive: true }); // 作品ごとのシェア用カード画像（900×473）
const noCard = movies.filter((m) => !existsSync(`src/og/${m.slug}.jpg`)).map((m) => m.slug);
if (noCard.length) warnings.push(`シェア用カード画像がない作品が ${noCard.length} 本あります（node scripts/og/make-cards.cjs で作れます）: ${noCard.slice(0, 5).join(", ")}`);
writeFileSync(`${OUT}/robots.txt`, `User-agent: *\nDisallow: /admin.html\nDisallow: /api/\nAllow: /\nSitemap: ${config.siteUrl}/sitemap.xml\n`);

// あいうえお順の並びを前もって作っておく（サイトで毎回 8000本以上を並べ替えなくて済むように）
{
  const ja = new Intl.Collator("ja");
  const hira = (x) => String(x ?? "").replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  const order = movies.map((m, i) => [hira(m.yomi), m.year, i]).sort((a, b) => ja.compare(a[0], b[0]) || a[1] - b[1] || a[2] - b[2]).map((x) => movies[x[2]].slug);
  mkdirSync("worker/gen", { recursive: true });
  writeFileSync("worker/gen/yomi-order.json", JSON.stringify(order));
}

console.log(`✔ 作品 ${movies.length} 本のデータを確認し、${files.length + 1} 個のファイルを ${OUT}/ に書き出しました`);
for (const w of warnings) console.log(`⚠ ${w}`);
