// 新しい作品を data/movies.json に追加する（週1回の新作登録で使う）。
// 使い方: node scripts/weekly/add-movies.mjs 新作.json
//   新作.json は作品の配列。各作品の欄は README.md を参照。
// 問題が1つでもあれば、何も書き換えずに終了する。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FILE = path.join(ROOT, "data/movies.json");
const GENRES = "ドラマ,コメディ,恋愛,アクション,犯罪,サスペンス,家族,SF,アニメ,ファンタジー,戦争,ホラー,青春,ミステリー,音楽,ミュージカル,西部劇,時代劇,ドキュメンタリー".split(",");
const NOTES = ["暴力的な描写があります。", "残酷な描写があります。", "性的な描写があります。"];
const hue = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; };
const norm = (s) => String(s || "").normalize("NFKC").toLowerCase().replace(/[^a-z0-9぀-鿿]/g, "");

const src = process.argv[2];
if (!src) { console.error("使い方: node scripts/weekly/add-movies.mjs 新作.json"); process.exit(1); }
const items = JSON.parse(fs.readFileSync(src, "utf8"));
const movies = JSON.parse(fs.readFileSync(FILE, "utf8"));
const slugs = new Set(movies.map((m) => m.slug));
const keys = new Set(movies.map((m) => `${norm(m.title)}|${m.year}`));
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const problems = [];
const add = [];
for (const [i, x] of items.entries()) {
  const at = `${i + 1}本目「${x.title ?? "?"}」`;
  for (const k of ["slug", "title", "yomi", "year", "director", "genres", "synopsis"]) if (!x[k] || (Array.isArray(x[k]) && !x[k].length)) problems.push(`${at}: ${k} がありません`);
  if (x.slug && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(x.slug)) problems.push(`${at}: slug は英小文字・数字・ハイフンだけにしてください`);
  if (slugs.has(x.slug)) problems.push(`${at}: slug「${x.slug}」はもう使われています`);
  if (keys.has(`${norm(x.title)}|${x.year}`)) { console.log(`skip ${at}: 同じ題名・同じ年の作品がすでにあります`); continue; }
  for (const g of x.genres ?? []) if (!GENRES.includes(g)) problems.push(`${at}: ジャンル「${g}」は使えません`);
  const lines = String(x.synopsis ?? "").split("\n");
  for (const l of lines.slice(1)) if (!NOTES.includes(l)) problems.push(`${at}: あらすじの2行目以降は注意書き（${NOTES.join(" / ")}）だけにしてください`);
  if (x.jp && !/^\d{4}-\d{2}-\d{2}$/.test(x.jp)) problems.push(`${at}: jp（日本公開日）は 2026-12-04 の形で書いてください`);
  if (/"/.test(x.synopsis ?? "")) problems.push(`${at}: あらすじに半角の " は使わず「」にしてください`);
  slugs.add(x.slug); keys.add(`${norm(x.title)}|${x.year}`);
  add.push({ slug: x.slug, title: x.title, yomi: x.yomi, original: x.original ?? "", year: Number(x.year), director: x.director,
    cast: x.cast ?? [], runtime: Number(x.runtime) || null, country: x.country ?? "", genres: x.genres, score: null, hue: hue(x.slug),
    added: today, catch: "", review: [], recommend: [], synopsis: x.synopsis, writer: "", cinematographer: "", music: "", ...(x.jp ? { jp: x.jp } : {}) });
}
if (problems.length) { for (const p of problems) console.error(`✘ ${p}`); process.exit(1); }
movies.push(...add);
fs.writeFileSync(FILE, JSON.stringify(movies, null, 2) + "\n");
console.log(`追加 ${add.length} 本（合計 ${movies.length} 本）`);
for (const m of add) console.log(`  + ${m.title}（${m.year}）${m.slug}`);
