// 映画クイズ（/quiz.html と /quiz.json）
// コンセプトは「知識を試すクイズ」ではなく「映画愛を試すクイズ」。
// 中心は、手で書いた「名場面」の問題（data/quiz-scenes.json）。観た人なら場面が頭に浮かぶ問題です。
// それに、クイズ用キャッチコピー（data/quiz-catch.json）の問題を少しまぜます。
// 認定クイズは1回10問（前半はやさしく、後半ほど難しい）。点数で映画愛を認定します。「今日の5問」は日付で決まる5問。
// 名場面の問題を足すときの決まり：事実は必ず確かめる・結末のネタバレはしない・解説には映画の魅力を書く。
import { warehouseIndex } from "./warehouse.js";
import { jstToday } from "./lib.js";
import seedPops from "../data/pops.json";
import commonsPhotos from "../data/photos.json";
import trailerList from "../data/trailers.json";
import catchCopy from "../data/quiz-catch.json";
import scenes from "../data/quiz-scenes.json";

// ---------- 予告編クイズ（YouTube の公式予告編を埋め込んで出題） ----------
// 動画はコピーせず、YouTube の埋め込みで表示します。公式の配給会社などが出している予告編だけを使います。
// YouTube の画面には動画の題名が出るので、題名そのものではなく、主演・監督・公開年などを聞きます。
// start・end（秒）を書くと、予告編のその部分だけを再生します（最後の題名が出る場面を避けるのにも使えます）。
const TRAILERS = [
  { slug: "spirited-away", yt: "ByXuk9QqQkk", start: 15, end: 25, channel: "Crunchyroll ANZ（オーストラリア・ニュージーランドの公式配給）",
    level: 2, q: "予告編の映画『千と千尋の神隠し』。監督は誰？", a: "宮崎駿", w: ["高畑勲", "細田守", "新海誠"],
    explain: "『千と千尋の神隠し』（2001年）。ベルリン国際映画祭の金熊賞と、アカデミー長編アニメーション映画賞をとりました。" },
];

// ---------- 道具 ----------
// 「今日の5問」は日付から決まる乱数で作るので、同じ日はみんな同じ問題になる
let RAND = Math.random;
function seeded(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rnd = (n) => Math.floor(RAND() * n);
const TRAILER_SLUGS = new Set(trailerList.map((t) => t.slug));
const pick = (arr) => arr[rnd(arr.length)];
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const clean = (n) => String(n ?? "").replace(/[（(][^）)]*[）)]/g, "").trim();
const people = (s) => String(s ?? "").split(/[、,]/).map((x) => x.trim()).filter(Boolean);
const countries = (s) => String(s ?? "").split(/[・、]/).map((x) => x.trim()).filter(Boolean);
const decade = (y) => Math.floor(y / 10) * 10;
// 正解と、正解と違う候補3つから選択肢を作る
function choices(answer, pool, isBad = () => false) {
  const out = [answer];
  for (const c of shuffle(pool)) {
    if (out.length >= 4) break;
    if (!c || out.includes(c) || isBad(c)) continue;
    out.push(c);
  }
  return out.length === 4 ? shuffle(out) : null;
}
const filmRef = (m) => ({ slug: m.slug, title: m.title, year: m.year });

// ---------- 作品の「有名さ」で3段階に分ける ----------
// 有名：おすすめ作品・大きな賞の受賞作・アメリカ／日本の1975年以降の作品など
let POOL = null;
function pool(movies) {
  const sig = `${movies.length}:${movies[0]?.slug}:${movies[movies.length - 1]?.slug}`;
  if (POOL?.sig === sig) return POOL;
  const { bySlug } = warehouseIndex(movies);
  const tiers = [[], [], [], []]; // 1..3 を使う
  const thisYear = new Date().getFullYear();
  const film = movies.filter((m) => m.source !== "user" && m.title && m.year && m.director && m.year <= thisYear);
  for (const m of film) {
    const honors = bySlug.get(m.slug) ?? [];
    const us = /アメリカ|日本/.test(m.country ?? "");
    const oscar = honors.some((h) => h.award === "academy" || h.award === "japan-academy");
    let fame = 0;
    if (seedPops[m.slug]) fame += 6;
    if (oscar) fame += 3;
    fame += Math.min(honors.length, 3);
    if (m.year >= 1975) fame += 1;
    if (m.year >= 1995) fame += 1;
    if (us) fame += 1;
    // やさしい：おすすめ作品・クイズ用キャッチコピーのある作品・公式予告編のある作品、
    // それに1975年以降のアカデミー賞／日本アカデミー賞の「作品賞」と「監督賞」の作品
    const top = honors.some((h) => (h.award === "academy" || h.award === "japan-academy") && /作品賞|監督賞/.test(h.label));
    const known = seedPops[m.slug] || catchCopy[m.slug] || m.catch || TRAILER_SLUGS.has(m.slug);
    const easy = known || (top && m.year >= 1975 && us);
    // ふつう：アカデミー賞・日本アカデミー賞・三大映画祭の最高賞などの記録がある1960年以降の作品
    const big = oscar || honors.some((h) => /パルム|金獅子|金熊/.test(h.label));
    fame = easy ? 9 : big && m.year >= 1960 ? 4 : Math.min(fame, 2);
    m._fame = fame;
    m._tier = easy ? 1 : fame >= 4 ? 2 : 3;
    tiers[m._tier].push(m);
    m._honors = honors;
  }
  // 知らない作品ばかりにならないよう、「むずかしい」も有名な作品（ふつう）から出す
  tiers[3] = tiers[2];
  const directors = [[], [], [], []], cast = [[], [], [], []];
  for (const t of [1, 2]) {
    directors[t] = [...new Set(tiers[t].flatMap((m) => people(m.director)))];
    cast[t] = [...new Set(tiers[t].flatMap((m) => (m.cast ?? []).slice(0, 3)))];
  }
  directors[3] = directors[2]; cast[3] = cast[2];
  // 豆知識の「監督のほかの作品」用：監督名 → 有名な順の作品（やさしい・ふつうの作品だけ）
  const byDirector = new Map();
  for (const m of film) {
    if (m._tier > 2) continue;
    for (const d of people(m.director)) { if (!byDirector.has(d)) byDirector.set(d, []); byDirector.get(d).push(m); }
  }
  for (const list of byDirector.values()) list.sort((x, y) => (y._fame ?? 0) - (x._fame ?? 0));
  const photos = film.filter((m) => commonsPhotos[m.slug]?.photo);
  POOL = { sig, thisYear, tiers, directors, cast, photos, byDirector, all: film, bySlug: new Map(film.map((m) => [m.slug, m])) };
  return POOL;
}

// ---------- 問題の種類 ----------
function qDirector(P, level, used) {
  const m = pick(P.tiers[level].filter((x) => !used.has(x.slug)));
  if (!m) return null;
  const mine = people(m.director);
  // 同じ国の、同じくらい有名な作品の監督から候補を選ぶ
  const home = countries(m.country)[0] ?? "";
  const near = [];
  for (let t = 1; t <= level; t++) for (const x of P.tiers[t]) if ((x.country ?? "").startsWith(home)) near.push(x);
  const cand = [...new Set(shuffle(near).slice(0, 80).flatMap((x) => people(x.director)))];
  const c = choices(mine[0], cand.length >= 6 ? cand : P.directors[level], (d) => mine.includes(d));
  return c && { kind: "監督", film: m, q: `『${m.title}』（${m.year}年）の監督は誰？`, choices: c, answer: mine[0] };
}
// 写真クイズ：ウィキメディア・コモンズの自由に使える写真（古いポスターや場面写真）
function qPhoto(P, level, used) {
  const list = P.photos.filter((m) => !used.has(m.slug));
  const m = pick(level <= 2 ? list.filter((x) => x._fame >= 3).concat(list.filter((x) => x._fame >= 3).length ? [] : list) : list);
  if (!m) return null;
  const p = commonsPhotos[m.slug];
  const near = P.photos.filter((x) => x.slug !== m.slug && Math.abs(x.year - m.year) <= 15).map((x) => x.title);
  const c = choices(m.title, near.length >= 3 ? near : P.photos.map((x) => x.title));
  return c && { kind: "写真", film: m, q: "この写真の映画はどれ？", choices: c, answer: m.title,
    photo: { src: p.photo, page: p.page, license: p.license || "", artist: p.artist || "", credit: p.credit || "" } };
}
// 予告編クイズ：手書きの TRAILERS と、data/trailers.json（ウィキデータに公式チャンネルつきで登録された予告編）から出題。
// 予告編は約10秒だけ（start〜end）再生します。最後に題名が出る場面は避けています。
function qTrailer(P, level, used) {
  const hand = TRAILERS.filter((x) => !used.has(x.slug) && x.level === level);
  if (hand.length && rnd(4) === 0) {
    const t = pick(hand);
    const film = P.all.find((m) => m.slug === t.slug) ?? null;
    return { kind: "予告編", film, q: t.q, choices: shuffle([t.a, ...t.w]), answer: t.a, explain: t.explain,
      video: { id: t.yt, channel: t.channel, start: t.start ?? 0, end: t.end ?? 0 } };
  }
  const bySlug = P.bySlug;
  const list = trailerList.filter((t) => !used.has(t.slug) && bySlug.has(t.slug) && (level >= 3 ? bySlug.get(t.slug)._fame >= 2 : bySlug.get(t.slug)._tier <= 2));
  const t = pick(list);
  if (!t) return null;
  const m = bySlug.get(t.slug);
  const video = { id: t.yt, channel: t.ch, start: t.start ?? 30, end: t.end ?? 40 };
  // YouTube の画面には動画の題名が出るので、映画の題名は問題文で先に見せて、主演・監督・公開年を聞く
  const name = `『${m.title}』`;
  const home = countries(m.country)[0] ?? "";
  const near = shuffle(P.all.filter((x) => x.slug !== m.slug && (x.country ?? "").startsWith(home) && Math.abs(x.year - m.year) <= 15 && x._tier <= 2)).slice(0, 80);
  const cast = (m.cast ?? []).map(clean);
  if (level <= 1 && cast.length) {
    const mine = cast;
    const cand = [...new Set(near.flatMap((x) => (x.cast ?? []).slice(0, 2).map(clean)))];
    const c = choices(mine[0], cand, (n) => mine.includes(n) || people(m.director).includes(n));
    if (c) return { kind: "予告編", film: m, q: `予告編の映画${name}。主演は誰？`, choices: c, answer: mine[0], video,
      explain: `${name}（${m.year}年）の主演は${mine[0]}です。` };
  }
  if (level <= 2) {
    const mine = people(m.director);
    const cand = [...new Set(near.flatMap((x) => people(x.director)))];
    const c = choices(mine[0], cand, (d) => mine.includes(d));
    if (c) return { kind: "予告編", film: m, q: `予告編の映画${name}。監督は誰？`, choices: c, answer: mine[0], video,
      explain: `${name}（${m.year}年）の監督は${mine[0]}です。` };
  }
  // むずかしい：公開年をぴったり当てる
  const years = [m.year - 2, m.year - 1, m.year + 1, m.year + 2, m.year - 3, m.year + 3].filter((y) => y <= P.thisYear);
  const c = choices(`${m.year}年`, years.map((y) => `${y}年`));
  return c && { kind: "予告編", film: m, q: `予告編の映画${name}。公開されたのは何年？`, choices: c, answer: `${m.year}年`, video,
    explain: `${name}は${m.year}年の作品です。` };
}
// 名場面の問題：その難しさの問題が残っていなければ、近い難しさから出す
function qScene(P, level, used) {
  for (const lv of [level, level - 1, level + 1, level - 2, level + 2]) {
    const t = pick(scenes.filter((x) => x.level === lv && !used.has(x.slug)));
    if (!t) continue;
    const film = P.bySlug.get(t.slug) ?? P.all.find((m) => m.slug === t.slug) ?? null;
    // 問題文に作品名がなければ、頭に『作品名』をつける（長い副題は省く）
    const name = film ? film.title.split(/[/／]| 〜/)[0].trim() : "";
    const q = name && !t.q.includes("『") ? `『${name}』 ${t.q}` : t.q;
    return { kind: "名場面", film, slug: t.slug, q, choices: shuffle([t.a, ...t.w]), answer: t.a, explain: t.explain };
  }
  return null;
}

// ---------- キャッチコピー・あらすじ・2択の問題 ----------
// キャッチコピー：data/quiz-catch.json（クイズ用に書いたもの）と、作品データの catch
function catchList(P) {
  if (P.catchList) return P.catchList;
  const out = [];
  for (const m of P.all) {
    const c = catchCopy[m.slug] ?? m.catch;
    if (c) out.push([m, c]);
  }
  P.catchList = out;
  return out;
}
function nearTitles(P, m, level, sameGenre) {
  const g = (m.genres ?? [])[0];
  const pool = P.all.filter((x) => x.slug !== m.slug && x._tier <= (level <= 1 ? 1 : 2) && x.title !== m.title &&
    (!sameGenre || !g || (x.genres ?? []).includes(g)) && Math.abs(x.year - m.year) <= (level >= 2 ? 12 : 30));
  return (pool.length >= 3 ? pool : P.tiers[2]).map((x) => x.title);
}
function qCatch(P, level, used) {
  const list = catchList(P).filter(([m]) => !used.has(m.slug));
  const hit = pick(list);
  if (!hit) return null;
  const [m, copy] = hit;
  const c = choices(m.title, nearTitles(P, m, level, level >= 2), (t) => t === m.title);
  return c && { kind: "キャッチコピー", film: m, q: "このキャッチコピーの映画はどれ？", quote: copy, choices: c, answer: m.title };
}
// あらすじ：サイトのあらすじから、題名に入っている言葉を「〇〇」で隠して出す
function maskTitle(text, m) {
  let t = text;
  const words = new Set();
  for (const name of [m.title, m.original, ...(m.aka ?? [])]) {
    if (!name) continue;
    words.add(name);
    for (const w of String(name).split(/[\s・：:／/〜~\-－!！?？、。「」『』()（）]+/)) if (w.length >= 2) words.add(w);
  }
  for (const w of [...words].sort((x, y) => y.length - x.length)) t = t.split(w).join("〇〇");
  return t;
}
function qSynopsis(P, level, used) {
  const list = P.tiers[level <= 1 ? 1 : 2].filter((m) => !used.has(m.slug) && (m.synopsis ?? "").length >= 60);
  const m = pick(list);
  if (!m) return null;
  const body = String(m.synopsis).split("\n").filter((l) => !/描写があります。$/.test(l)).join("");
  const sents = body.match(/[^。]+。/g) ?? [body];
  let text = "";
  for (const x of sents) { if (text && (text + x).length > 120) break; text += x; }
  const c = choices(m.title, nearTitles(P, m, level, true), (t) => t === m.title);
  return c && { kind: "あらすじ", film: m, q: "このあらすじの映画はどれ？", quote: maskTitle(text, m), choices: c, answer: m.title };
}
// 2択の対決：「公開が古いのはどっち？」「上映時間が長いのはどっち？」
function qDuel(P, level, used, type) {
  const base = P.tiers[1].filter((m) => !used.has(m.slug) && (type === "old" || m.runtime));
  for (let t = 0; t < 30; t++) {
    const a = pick(base), b = pick(base);
    if (!a || !b || a.title === b.title) continue;
    if (type === "old") {
      const gap = Math.abs(a.year - b.year);
      if (gap < (level <= 1 ? 8 : 3) || gap > 40) continue;
      const ans = a.year < b.year ? a : b;
      return { kind: "どっち？", film: ans, q: "公開が古いのはどっち？", choices: shuffle([a.title, b.title]), answer: ans.title,
        explain: `『${a.title}』は${a.year}年、『${b.title}』は${b.year}年の作品です。`, films: [a, b] };
    }
    const gap = Math.abs(a.runtime - b.runtime);
    if (gap < (level <= 1 ? 30 : 15)) continue;
    const ans = a.runtime > b.runtime ? a : b;
    return { kind: "どっち？", film: ans, q: "上映時間が長いのはどっち？", choices: shuffle([a.title, b.title]), answer: ans.title,
      explain: `『${a.title}』は${a.runtime}分、『${b.title}』は${b.runtime}分です。`, films: [a, b] };
  }
  return null;
}
const qDuelOld = (P, level, used) => qDuel(P, level, used, "old");
const qDuelLong = (P, level, used) => qDuel(P, level, used, "long");

// ---------- 豆知識（答えたあとに「豆知識」ボタンで見られる） ----------
function mame(P, m) {
  if (!m) return [];
  const out = [];
  for (const t of m.trivia ?? []) out.push(t);
  const h = (m._honors ?? []).slice(0, 2).map((x) => `${x.yearLabel ?? x.year + "年"}の${x.label}`);
  if (h.length) out.push(`${h.join("、")}に選ばれています。`);
  const d = people(m.director)[0];
  if (d) {
    const other = (P.byDirector.get(d) ?? []).filter((x) => x.slug !== m.slug).slice(0, 2);
    if (other.length) out.push(`監督の${d}は、${other.map((x) => `『${x.title}』（${x.year}年）`).join("や")}も手がけています。`);
  }
  if (m.original && m.original !== m.title && /[A-Za-z]/.test(m.original)) out.push(`原題は「${m.original}」です。`);
  if (m.runtime >= 150) out.push(`上映時間は${m.runtime}分。約${Math.floor(m.runtime / 60)}時間${m.runtime % 60}分の大作です。`);
  else if (m.runtime && m.runtime <= 85) out.push(`上映時間は${m.runtime}分。気軽に観られる短めの作品です。`);
  const c = (m.cast ?? []).map(clean).slice(0, 2);
  if (c.length && out.length < 3) out.push(`出演は${c.join("、")}など。`);
  return out.slice(0, 3);
}

// ---------- 問題のセットを作る ----------
// 認定クイズ：10問。1〜4問目やさしい、5〜8問目ふつう、9〜10問目むずかしい
const PLAN = [
  // 中心は名場面の問題。キャッチコピーの問題を2問まぜる
  // 予告編（動画）・写真・監督・どっち？などの問題は MAKERS に残してある（予告編は、うまく動かないことがあるため休止中）
  [1, "scene"], [1, "scene"], [1, "catch"], [1, "scene"],
  [2, "scene"], [2, "scene"], [2, "catch"], [2, "scene"],
  [3, "scene"], [3, "scene"],
];
// 今日の5問：日付で決まる問題。みんな同じ問題に挑戦する
const DAILY_PLAN = [[1, "scene"], [1, "scene"], [2, "scene"], [2, "scene"], [3, "scene"]];
const MAKERS = { scene: qScene, director: qDirector, photo: qPhoto, trailer: qTrailer, catch: qCatch, synopsis: qSynopsis, duelOld: qDuelOld, duelLong: qDuelLong };
const FALLBACK = ["scene", "catch", "synopsis", "duelOld", "director"];
// 制限時間（秒）。予告編は動画を見る時間、あらすじは読む時間を足す
const TIME = { "予告編": 30, "あらすじ": 25, "キャッチコピー": 20, "名場面": 20 };

let DAILY = null; // { key, json }：今日の5問（日付と作品データが同じなら作り直さない）
export function quizJson(movies, opts = {}) {
  const daily = !!opts.daily;
  const date = jstToday().key;
  const P = pool(movies);
  if (daily && DAILY?.key === date + P.sig) return DAILY.json;
  RAND = daily ? seeded("ssb-daily-" + date) : Math.random;
  try {
    const used = new Set();
    const questions = [];
    (daily ? DAILY_PLAN : PLAN).forEach(([level, kind], i) => {
      let q = null;
      for (let t = 0; t < 8 && !q; t++) {
        const k = t < 4 ? kind : FALLBACK[(t + i) % FALLBACK.length];
        q = MAKERS[k](P, level, used);
      }
      if (!q) return;
      if (q.film) used.add(q.film.slug);
      if (q.slug) used.add(q.slug);
      for (const f of q.films ?? []) used.add(f.slug);
      questions.push({ n: questions.length + 1, level, kind: q.kind, q: q.q, quote: q.quote ?? "", choices: q.choices, answer: q.answer,
        explain: q.explain ?? "", film: q.film ? filmRef(q.film) : null, photo: q.photo ?? null, video: q.video ?? null,
        mame: mame(P, q.film), time: TIME[q.kind] ?? 15 });
    });
    const json = JSON.stringify({ date, questions });
    if (daily) DAILY = { key: date + P.sig, json };
    return json;
  } finally {
    RAND = Math.random;
  }
}

// ---------- 映画愛の認定 ----------
export const RANKS = [
  [0, "映画のつぼみ", "これから、たくさんの名場面に出会えます。答えを見て気になった作品から観てみて！"],
  [700, "映画ファン", "好きな場面がちゃんと心に残っている人。次は少し古い名作にも挑戦を！"],
  [1400, "シネフィル", "観るたびに新しい発見をする人。友だちに映画をすすめる係に任命します。"],
  [2100, "名場面コレクター", "あの場面の、あの小道具まで覚えている人。映画を心から楽しんでいます。"],
  [2800, "映画愛の伝道師", "おそれいりました。あなたこそ S.S.B の名誉店長です。"],
];

export function quizBody() {
  return `
<section class="quiz" data-quiz>
  <div class="quiz-start" data-quiz-start>
    <p class="section-label">QUIZ CORNER</p>
    <h1 class="page-title">映画クイズ</h1>
    <p class="quiz-lead">観た本数より、<b>どれだけ楽しんで観たか</b>。「あの場面、覚えてる？」を試す、映画愛のクイズです。</p>
    <div class="quiz-modes">
      <div class="quiz-mode quiz-mode-daily">
        <h2>今日の5問</h2>
        <p>毎日0時に問題が変わります。<b>挑戦できるのは1日1回</b>。みんな同じ問題です。結果は絵文字でシェアできます。</p>
        <button type="button" class="btn btn-large" data-quiz-daily>今日の5問に挑戦</button>
        <div class="quiz-daily-done" data-quiz-daily-done hidden></div>
      </div>
      <div class="quiz-mode">
        <h2>映画愛 認定クイズ</h2>
        <p>全10問。名場面の問題を中心に、キャッチコピーの問題も出ます。問題は毎回変わります。</p>
        <button type="button" class="btn btn-large btn-ghost" data-quiz-go>認定クイズをはじめる</button>
      </div>
    </div>
    <h2 class="quiz-rules-h">遊び方</h2>
    <ul class="quiz-rules">
      <li>1問ごとに<b>制限時間</b>があります（名場面の問題は20秒）。</li>
      <li>正解すると100点。<b>早く答えるほどボーナス</b>（最大100点）がつきます。</li>
      <li>続けて正解すると<b>コンボ</b>！2連続で+50点、3連続で+100点…（最大+200点）。</li>
      <li>答えたあとに、その場面の見どころを紹介します。「豆知識」ボタンでは、その映画のちょっとした話も読めます。</li>
    </ul>
    <ul class="quiz-ranks">
      ${RANKS.map(([min, name], i) => `<li><b>${name}</b><span>${min}点${RANKS[i + 1] ? "〜" + (RANKS[i + 1][0] - 1) + "点" : "以上"}</span></li>`).join("")}
    </ul>
    <p class="hint" data-quiz-msg aria-live="polite"></p>
  </div>
  <div class="quiz-play" data-quiz-play hidden>
    <div class="quiz-top">
      <span class="quiz-count" data-quiz-count></span>
      <span class="quiz-level" data-quiz-level></span>
      <span class="quiz-combo" data-quiz-combo hidden></span>
      <span class="quiz-score" data-quiz-score></span>
    </div>
    <div class="quiz-bar" aria-hidden="true"><span data-quiz-bar></span></div>
    <div class="quiz-timer" data-quiz-timer><span data-quiz-tbar></span><b data-quiz-tnum></b></div>
    <figure class="quiz-photo" data-quiz-photo hidden><img alt="クイズの写真" data-quiz-img><figcaption data-quiz-credit></figcaption></figure>
    <div class="quiz-video" data-quiz-video hidden><div class="post-video" data-quiz-vbox></div><p class="quiz-vcredit" data-quiz-vcredit></p></div>
    <h2 class="quiz-q" data-quiz-q></h2>
    <blockquote class="quiz-quote" data-quiz-quote hidden></blockquote>
    <div class="quiz-choices" data-quiz-choices></div>
    <div class="quiz-feedback" data-quiz-feedback aria-live="polite"></div>
    <button type="button" class="btn" data-quiz-next hidden>次の問題へ</button>
  </div>
  <div class="quiz-result" data-quiz-result hidden>
    <p class="section-label" data-quiz-result-label>認定結果</p>
    <div class="quiz-daily-result" data-quiz-daily-result hidden></div>
    <canvas class="quiz-cert" width="1080" height="1080" data-quiz-cert aria-label="認定証の画像"></canvas>
    <p class="quiz-result-text" data-quiz-result-text></p>
    <div class="quiz-actions">
      <button type="button" class="btn" data-quiz-share>認定証をシェア</button>
      <a class="btn btn-ghost" data-quiz-x target="_blank" rel="noopener">Xでポストする</a>
      <button type="button" class="btn btn-ghost" data-quiz-copy hidden>結果をコピー</button>
      <button type="button" class="btn btn-ghost" data-quiz-save>画像を保存</button>
      <button type="button" class="btn btn-ghost" data-quiz-again>認定クイズに挑戦する</button>
    </div>
    <h2 class="quiz-review-h">答え合わせ</h2>
    <ol class="quiz-review" data-quiz-review></ol>
  </div>
</section>
<script>window.SSB_QUIZ_RANKS=${JSON.stringify(RANKS)};</script>
<script src="/quiz.js" defer></script>`;
}
