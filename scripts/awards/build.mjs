import fs from "fs";
// data/awards.json を作り直す。使い方：node scripts/awards/fetch.mjs && node scripts/awards/build.mjs
// 表の読み取りがおかしいとき（件数が減る・最新の回が欠けるなど）は書き込まずに止まる
import { oscar, japan, festival, clean } from "./parse.mjs";
const OUT = new URL("../../data/awards.json", import.meta.url).pathname;
const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : null;
const maxKey = (o) => Math.max(...Object.keys(o).map(Number));
// 4部門すべての受賞者が出そろった回だけ載せる（候補発表だけの回は待つ）
const complete = (r, cats) => cats.every((c) => (r[c] ?? []).length);
const FEST = new Set(["cannes", "venice", "berlin"]);
const P = (s) => s.replace(/^.*\|/, "").trim();
// ---- アカデミー賞
const oc = { picture: oscar("アカデミー作品賞.txt", "picture"), director: oscar("アカデミー監督賞.txt", "director"), actor: oscar("アカデミー主演男優賞.txt", "actor"), actress: oscar("アカデミー主演女優賞.txt", "actress") };
oc.director[95] = [{ person: "ダニエル・クワン、ダニエル・シャイナート", title: "エブリシング・エブリウェア・オール・アット・ワンス" }];
oc.actor[1] = [{ person: "エミール・ヤニングス", title: "最後の命令" }, { person: "エミール・ヤニングス", title: "肉体の道" }];
oc.actor[49] = [{ person: "ピーター・フィンチ", title: "ネットワーク" }];
oc.actress[1] = [{ person: "ジャネット・ゲイナー", title: "第七天国" }, { person: "ジャネット・ゲイナー", title: "街の天使" }, { person: "ジャネット・ゲイナー", title: "サンライズ" }];
oc.actress[41] = [{ person: "キャサリン・ヘプバーン", title: "冬のライオン" }, { person: "バーブラ・ストライサンド", title: "ファニー・ガール" }];
oc.actress[44] = [{ person: "ジェーン・フォンダ", title: "コールガール" }];
oc.picture[8] = [{ title: "戦艦バウンティ号の叛乱" }];
oc.picture[6] = [{ title: "カヴァルケード" }];
oc.actor[45] = [{ person: "マーロン・ブランド", title: "ゴッドファーザー" }];
oc.actor[43] = [{ person: "ジョージ・C・スコット", title: "パットン大戦車軍団" }];
const oyear = (n) => n <= 6 ? null : n + 1927;
const olabel = (n) => ({ 1: "1927/28年度", 2: "1928/29年度", 3: "1929/30年度", 4: "1930/31年度", 5: "1931/32年度", 6: "1932/33年度" })[n] ?? `${n + 1927}年度`;
const ofy = (n) => n <= 6 ? n + 1926 : n + 1927;
const oscarRows = [];
for (let n = Math.min(...Object.values(oc).map(maxKey)); n >= 1; n--) oscarRows.push({ n, label: olabel(n), year: ofy(n), picture: oc.picture[n].map((w) => ({ title: w.title })), director: oc.director[n].map((w) => ({ person: w.person, title: w.title })), actor: oc.actor[n].map((w) => ({ person: w.person, title: w.title })), actress: oc.actress[n].map((w) => ({ person: w.person, title: w.title })) });
// ---- 日本アカデミー賞
const jp = { picture: japan("日本アカデミー賞作品賞.txt", "picture"), director: japan("日本アカデミー賞監督賞.txt", "director"), actor: japan("日本アカデミー賞主演男優賞.txt", "actor"), actress: japan("日本アカデミー賞主演女優賞.txt", "actress") };
jp.director[40] = [{ person: "庵野秀明", titles: ["シン・ゴジラ"] }, { person: "樋口真嗣", titles: ["シン・ゴジラ"] }];
const jpRows = [];
const jpMax = Math.min(...Object.values(jp).map(maxKey));
const flat = (arr) => arr.flatMap((w) => w.titles.map((t, i) => ({ person: P(w.person), title: t })));
for (let n = jpMax; n >= 1; n--) jpRows.push({ n, label: `${n + 1976}年度`, year: n + 1976, picture: jp.picture[n].map((w) => ({ title: w.title, person: P(w.person) })), director: flat(jp.director[n]), actor: flat(jp.actor[n]), actress: flat(jp.actress[n]) });
// ---- 三大映画祭
function fest(file, from) {
  const r = festival(file); const rows = [];
  for (const y of Object.keys(r).map(Number).filter((y) => y >= from).sort((a, b) => b - a)) {
    const wins = [];
    for (const cells of r[y]) {
      if (cells.length < 2) { const c = clean(cells[0] ?? ""); if (c && c.length < 40 && !/[}『]/.test(c)) rows.push({ year: y, label: `${y}年`, note: c, top: [] }); continue; }
      const [t, o = ""] = cells[0].split(/<br\s*\/?>/i);
      const title = clean(t), original = clean(o).replace(/［.*?］/g, "").trim(), person = clean(cells[1]);
      if (!title || title.length > 80 || person.length > 60 || /^\d{4}年$/.test(title)) continue;
      if (title === "-") { rows.push({ year: y, label: `${y}年`, note: "受賞作なし", top: [] }); continue; }
      wins.push({ title, original: original !== title ? original : "", person });
    }
    if (wins.length) rows.push({ year: y, label: `${y}年`, top: wins });
  }
  return rows;
}
const out = {
  updated: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10),
  source: "Wikipedia日本語版の各賞の受賞一覧をもとに作成",
  awards: [
    { id: "academy", name: "アカデミー賞", en: "Academy Awards", place: "アメリカ・ロサンゼルス", note: "アメリカ映画芸術科学アカデミーが選ぶ映画賞。年度はその年に公開された作品の年で、授賞式は翌年に行われます。", cats: [["picture", "作品賞"], ["director", "監督賞"], ["actor", "主演男優賞"], ["actress", "主演女優賞"]], rows: oscarRows },
    { id: "cannes", name: "カンヌ国際映画祭", en: "Festival de Cannes", place: "フランス・カンヌ", note: "最高賞はパルム・ドール（1964〜74年は「グランプリ」の名で授与）。毎年5月に開かれます。", cats: [["top", "パルム・ドール（最高賞）"]], rows: fest("パルム・ドール.txt", 1946) },
    { id: "venice", name: "ヴェネツィア国際映画祭", en: "Venice Film Festival", place: "イタリア・ヴェネツィア", note: "世界最古の国際映画祭。最高賞は金獅子賞（1969〜79年は授与なし）。毎年8〜9月に開かれます。", cats: [["top", "金獅子賞（最高賞）"]], rows: fest("金獅子賞.txt", 1949) },
    { id: "berlin", name: "ベルリン国際映画祭", en: "Berlinale", place: "ドイツ・ベルリン", note: "最高賞は金熊賞。毎年2月に開かれます。", cats: [["top", "金熊賞（最高賞）"]], rows: fest("金熊賞.txt", 1951) },
    { id: "japan-academy", name: "日本アカデミー賞", en: "Japan Academy Film Prize", place: "日本・東京", note: "日本アカデミー賞協会が選ぶ映画賞。ここでは各部門の「最優秀賞」を載せています。年度は対象作品の公開年で、授賞式は翌年に行われます。", cats: [["picture", "最優秀作品賞"], ["director", "最優秀監督賞"], ["actor", "最優秀主演男優賞"], ["actress", "最優秀主演女優賞"]], rows: jpRows },
  ],
};
// ---- 手直し
const NAME = { "李安": "アン・リー", "張芸謀": "チャン・イーモウ", "刁亦男": "ディアオ・イーナン", "謝飛": "シエ・フェイ", "王全安": "ワン・チュアンアン", "ジャファル・パナヒ": "ジャファール・パナヒ" };
const fixPerson = (s) => NAME[s] ?? s.replace(/(タヴィアーニ) (ヴィットリオ)/, "$1、$2").replace(/(クストー) (ルイ)/, "$1、$2").replace(/(イプセン) (ラウ)/, "$1、$2").replace(/(ジャクソン) (ハミルトン)/, "$1、$2").replace(/(ラスク) (クライド)/, "$1、$2");
const byId = Object.fromEntries(out.awards.map((a) => [a.id, a]));
const c26 = byId.cannes.rows.find((r) => r.year === 2026); if (c26) c26.top = [{ title: "フィヨルド", original: "Fjord", person: "クリスティアン・ムンジウ" }];
if (!byId.berlin.rows.find((r) => r.year === 2026)) byId.berlin.rows.unshift({ year: 2026, label: "2026年", top: [{ title: "Yellow Letters", original: "", person: "イルケル・チャタク" }] });
const v69 = byId.venice.rows.find((r) => r.year === 1969); if (v69) { v69.note = "1969〜79年は授与なし"; v69.top = []; }
for (const a of out.awards) for (const r of a.rows) for (const k of Object.keys(r)) if (Array.isArray(r[k])) for (const w of r[k]) if (w.person) w.person = fixPerson(w.person);
// 出そろっていない回を外す
for (const a of out.awards) {
  const cats = a.cats.map(([c]) => c);
  a.rows = a.rows.filter((r) => r.note || (FEST.has(a.id) ? (r.top ?? []).length : complete(r, cats)));
}
// 確認：前回より記録が減っていないか、表の読み取りが崩れていないか
const problems = [];
for (const a of out.awards) {
  const before = prev?.awards.find((x) => x.id === a.id);
  const count = (x) => x.rows.reduce((s, r) => s + x.cats.reduce((t, [c]) => t + (r[c] ?? []).length, 0), 0);
  if (before && count(a) < count(before)) problems.push(`${a.name}: 記録が ${count(before)} → ${count(a)} 件に減った`);
  for (const r of a.rows) for (const [c] of a.cats) for (const w of r[c] ?? []) {
    if (/[|{}\[\]=]|style|rowspan/.test(`${w.title ?? ""}${w.person ?? ""}`)) problems.push(`${a.name} ${r.label}: 読み取りが崩れている（${w.title} / ${w.person}）`);
  }
}
if (problems.length) { console.error("data/awards.json は更新しませんでした：\n" + problems.join("\n")); process.exit(1); }
// 中身が同じなら日付も変えない
const strip = (o) => JSON.stringify({ ...o, updated: "" });
if (prev && strip(prev) === strip(out)) { console.log("変更なし"); process.exit(0); }
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
for (const a of out.awards) { const b = prev?.awards.find((x) => x.id === a.id); console.log(a.name, b ? `${b.rows.length} → ${a.rows.length} 年` : `${a.rows.length} 年`); }
