// ページのHTMLを組み立てる
import config from "../config.json";
import shopItems from "../data/shop.json";
import picks from "../data/picks.json";
import staticMovies from "../data/movies.json";
import peopleYomi from "../data/people-yomi.json";
// あいうえお順の並び（slug の列）。デプロイのとき build.mjs が作っておく（毎回 8000本以上を並べ替えないため）
import yomiSorted from "./gen/yomi-order.json";
import { warehouseTop, warehouseAwardBody, honorsFor, AWARDS } from "./warehouse.js";
import { esc, score, KANA_ROWS, OTHER_ROW, kanaRow, toHiragana, byYomi, yomiKey, decadeOf, GENRES, jaCollator, jstToday, hashStr, jstMonth, questionOf, qaMonths } from "./lib.js";

const KINDS = [["trivia", "Fun fact（雑学）"], ["location", "ロケ地"], ["link", "おすすめリンク"]];
const href = (m) => `/movies/${encodeURIComponent(m.slug)}.html`;
const listHref = (params) => `/list.html?${new URLSearchParams(params)}`;
// 監督・出演者の名前を1人ずつに分ける（「・」は名前の中にも使うので区切りにしない）
// 「庵野秀明（総監督）・樋口真嗣」のように、役割のカッコの後ろの「・」は区切りとみなし、カッコは外す
// 同じ文字列を何度も分けないよう、結果を覚えておく
const peopleCache = new Map();
const peopleOf = (s) => {
  const k = String(s ?? "");
  let v = peopleCache.get(k);
  if (v === undefined) {
    v = k.split(/[、,，\/／]|\s+and\s+|(?<=[）)])\s*・/).map((x) => x.replace(/[（(][^）)]*[）)]/g, "").trim()).filter(Boolean);
    if (peopleCache.size > 60000) peopleCache.clear();
    peopleCache.set(k, v);
  }
  return v;
};
const directorsOf = (m) => peopleOf(m.director);
const castOf = (m) => (m.cast ?? []).flatMap(peopleOf);
// 検索用に、空白や「・」「=」の違いを無視して比べる
// 同じ文字を何度も変換しないよう、結果を覚えておく（作品数×リクエスト数で重くなるため）
const normNameCache = new Map();
const normName = (s) => {
  const k = String(s ?? "");
  let v = normNameCache.get(k);
  if (v === undefined) {
    v = k.normalize("NFKC").toLowerCase().replace(/[\s・･·=.,、。:;!?'"’“”「」『』()\[\]〜~\-‐–—]/g, "");
    if (normNameCache.size > 150000) normNameCache.clear();
    normNameCache.set(k, v);
  }
  return v;
};
// 検索窓の右端に付ける「虫メガネ」の検索ボタン
const searchBtn = `<button class="search-btn" type="submit" aria-label="検索する"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M15.5 15.5 21 21" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>`;
const personLinks = (names, key) => names.map((n) => `<a href="${listHref({ [key]: n })}">${esc(n)}</a>`).join("、");
const lines = (s) => String(s ?? "").split(/\n/).map((x) => x.trim()).filter(Boolean);
const paras = (s) => String(s ?? "").split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
// 作品ページの点数の説明（何人の点数の平均か）
function scoreNote(m) {
  const who = m.source === "user" ? `${esc(m.author)} さん` : "管理人";
  if (!m.votes) return "まだ点数がありません";
  if (!m.chatVotes) return `${who}の点数`;
  return `みんなの平均（${m.votes}人）<br><small>${m.ownScore === null ? "" : `${m.source === "user" ? "投稿者" : "管理人"} ${score(m.ownScore)}・`}語り場 ${m.chatVotes}人</small>`;
}
// 現在の年（Workers では起動時に日時が取れないため、毎回その場で計算する）
const thisYear = () => new Date().getFullYear();

// ---------- 部品 ----------
// ポスター：写真があれば背景に敷き、作品名と公開年は白抜きの文字で重ねる
export const poster = (m, cls = "") =>
  `<div class="poster ${cls}${m.photo ? " has-photo" : ""}" style="--h:${Number(m.hue) || 0}" aria-hidden="true">${m.photo
    ? `<img class="poster-img" src="${esc(m.photo)}" alt="" loading="lazy" decoding="async">${m.photoCredit ? `<span class="poster-credit">${esc(m.photoCredit)}</span>` : ""}` : ""}<span class="poster-title">${esc(cls.includes("poster-lg") ? m.title : cardTitle(m))}</span><span class="poster-year">${esc(m.year)}</span></div>`;
// カードでは短い題名（サブタイトル省略）。作品ページの大きいポスターと見出しは正式な題名
const cardTitle = (m) => m.short || m.title;

// 作品カードの下に出すボタン。投稿がある種類だけ表示し、押すと作品ページの該当する場所へ移動する
function factBadges(m, c = {}) {
  const items = [["trivia", "Fun fact", "ff-trivia"], ["location", "ロケ地", "ff-location"], ["link", "リンク", "ff-link"], ["chat", "語り場", "chat"]]
    .filter(([k]) => c[k] > 0)
    .map(([k, l, anchor]) => `<a class="ff-badge ff-${k}" href="${href(m)}#${anchor}">${l} <b>${c[k]}</b></a>`);
  return items.length ? `<div class="ff-badges" aria-label="『${esc(m.title)}』への投稿">${items.join("")}</div>` : "";
}

const card = (m, counts, rank) => `
      <article class="card${rank ? ` is-ranked${rank <= 3 ? " is-top" : ""}` : ""}">
        <a class="card-link" href="${href(m)}">
        ${rank ? `<span class="rank-badge" aria-label="${rank}位">${rank}<small>位</small></span>` : ""}
        <div class="flip" style="--h:${Number(m.hue) || 0}">
          <div class="flip-inner">
            <div class="flip-front">${poster(m)}</div>
            ${packageBack(m)}
          </div>
        </div>
        ${popNote(m)}
        <h3 class="card-title"${cardTitle(m) !== m.title ? ` title="${esc(m.title)}"` : ""}>${esc(cardTitle(m))}</h3>
        <dl class="card-people">
          ${m.director ? `<div><dt>監督</dt><dd>${esc(m.director)}</dd></div>` : ""}
        </dl>
        <div class="card-meta"><span>${(m.genres ?? []).map(esc).join("・")}</span><span class="score">${score(m.score)}<small>/10</small></span></div>
        </a>
        ${factBadges(m, counts?.[m.slug])}
      </article>`;

// 推しポップ：カードの下に、ナナメに貼った蛍光イエローの手書きポップ
const POP_TILTS = [-3, 2, -2, 3, -1];
function popNote(m) {
  if (!m.pop?.body || !m.popToday) return "";
  const k = Number(m.pop.id) || 0;
  return `<p class="pop-note" style="--tilt:${POP_TILTS[k % POP_TILTS.length]}deg"><span class="sr-only">推しポップ：</span><span class="pop-ul">${esc(m.pop.body)}</span><span class="pop-sign" aria-hidden="true">S.S.B/VIDEO</span></p>`;
}

// パッケージの裏面：あらすじを少しだけ見せる（レンタルビデオの裏パッケージのイメージ）
function packageBack(m) {
  const text = String(m.synopsis || m.catch || m.review?.[0] || "").replace(/\s+/g, " ").trim();
  const short = text.length > 110 ? `${text.slice(0, 108)}…` : text;
  return `<div class="flip-back" aria-hidden="true">
              <p class="pkg-label">STORY</p>
              <p class="pkg-story">${short ? esc(short) : "あらすじはまだありません。"}</p>
              <dl class="pkg-staff">
                ${m.director ? `<div><dt>監督</dt><dd>${esc(m.director)}</dd></div>` : ""}
                ${(m.cast ?? []).length ? `<div><dt>出演</dt><dd>${m.cast.slice(0, 2).map(esc).join("、")}</dd></div>` : ""}
                ${m.runtime ? `<div><dt>時間</dt><dd>${esc(m.runtime)}分</dd></div>` : ""}
              </dl>
              <p class="pkg-go">作品ページへ ›</p>
            </div>`;
}

const grid = (movies, counts) => `<div class="grid">${movies.map((m) => card(m, counts)).join("")}</div>`;
// 最初の n 本だけ見せる棚（残りは「もっと見る」で開く）
const moreGrid = (movies, counts, n = 6) => `<div class="grid" data-more="${n}">${movies.map((m) => card(m, counts)).join("")}</div>`;

// 左袖：五十音・公開年・ジャンルで探す
// 作品の一覧が同じあいだは、集計結果を使い回す（作品数が多く、毎回数えると重いため）
const memoSig = (movies) => `${movies.length}:${movies[0]?.slug}:${movies[movies.length - 1]?.slug}`;
const memo = new Map();
function memoized(key, movies, make) {
  const sig = `${key}|${memoSig(movies)}`;
  if (!memo.has(sig)) {
    for (const k of memo.keys()) if (k.startsWith(`${key}|`)) memo.delete(k);
    memo.set(sig, make());
  }
  return memo.get(sig);
}
// ---------- 「もしかして」：カタカナの表記ゆれを無視して近い名前・作品名を探す ----------
// デヴィッド・リンチ／デビッドリンチ／ディビィットリンチ → どれも同じ「ゆるい形」にそろえる
// ヴ→ブ、小さいァィゥェォ・ッ・ーを消す、濁点・半濁点を外す（ド→ト、パ→ハ）
// 名前によく出る旧字体・異体字も同じ字にそろえる（黒澤＝黒沢、山﨑＝山崎）
const ITAIJI = { "澤": "沢", "﨑": "崎", "嵜": "崎", "髙": "高", "邊": "辺", "邉": "辺", "齋": "斉", "齊": "斉", "斎": "斉", "濱": "浜", "廣": "広", "國": "国", "櫻": "桜", "眞": "真", "惠": "恵", "德": "徳", "藏": "蔵", "龍": "竜", "瀧": "滝", "條": "条", "壽": "寿", "實": "実", "淺": "浅", "槇": "槙", "冨": "富", "峯": "峰", "島": "島", "嶋": "島", "嶌": "島" };
const ITAIJI_RE = new RegExp(`[${Object.keys(ITAIJI).join("")}]`, "g");
const looseCache = new Map();
const looseKey = (str) => {
  const k = String(str ?? "");
  let v = looseCache.get(k);
  if (v === undefined) {
    v = normName(k).replace(ITAIJI_RE, (c) => ITAIJI[c]).replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
      .replace(/ヴァ/g, "バ").replace(/ヴィ/g, "ビ").replace(/ヴェ/g, "ベ").replace(/ヴォ/g, "ボ").replace(/ヴ/g, "ブ")
      .replace(/ヂ/g, "ジ").replace(/ヅ/g, "ズ").replace(/ヲ/g, "オ").replace(/[ァィゥェォッー]/g, "")
      // のばす音の書き方のちがい（デイ＝デ、コウ＝コ）
      .replace(/([エケセテネヘメレゲゼデベペ])イ/g, "$1").replace(/([オコソトノホモヨロゴゾドボポ])ウ/g, "$1")
      .normalize("NFD").replace(/[\u3099\u309a]/g, "").normalize("NFC");
    if (looseCache.size > 80000) looseCache.clear();
    looseCache.set(k, v);
  }
  return v;
};
// 候補の名前（監督・出演者・作品名）と、そのゆるい形。
// 重い下ごしらえなので、「見つからなかった」検索が初めて来たときに1回だけ作り、あとは使い回す
const buildSuggest = (movies) => {
  const people = new Map(); // 名前 → { kind, n }
  const add = (name, kind) => { const x = people.get(name); if (x) x.n++; else people.set(name, { kind, n: 1 }); };
  for (const m of movies) { for (const d of new Set(directorsOf(m))) add(d, "director"); }
  for (const m of movies) { for (const c of new Set(castOf(m))) if (!people.has(c) || people.get(c).kind === "cast") add(c, "cast"); }
  const list = [...people].map(([name, x]) => ({ name, kind: x.kind, n: x.n, key: looseKey(name), ...(yomiOf(name) ? { key2: looseKey(yomiOf(name)) } : {}) }));
  for (const m of movies) list.push({ name: m.title, kind: "movie", n: 0, m, key: looseKey(m.title), key2: looseKey(m.yomi) });
  return list.filter((x) => x.key.length >= 2).map((x) => ({ ...x, norm: normName(x.name) }));
};
// 2つの文字列の「違う文字の数」（max を超えたら打ち切る）
function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < best) best = cur[j];
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
// 検索語に近い候補（そのまま一致するものは除く）。まず「ゆるい形」で含むもの、なければ1〜2文字ちがいのもの
export function suggestFor(movies, q, { limit = 8, fuzzy = true } = {}) {
  const nq = normName(q), lq = looseKey(q);
  if (lq.length < 2) return [];
  const idx = getSuggest();
  const exact = (x) => x.norm.includes(nq);
  // fuzzy=false（作品がもう見つかっている）ときは、名前の書き方ちがい・作品名の書き出しが同じものだけ
  let hits = idx.filter((x) => (fuzzy
    ? x.key.includes(lq) || (x.key2 && x.key2.includes(lq))
    : x.kind === "movie" ? x.key.startsWith(lq) : x.key.includes(lq)) && !exact(x)).map((x) => [0, x]);
  if (!hits.length && fuzzy) {
    const max = lq.length <= 4 ? 1 : 2;
    hits = [];
    for (const x of idx) {
      // 1文字目が同じで、長さが近いものだけ比べる（全部と比べると時間がかかるため）
      const near = (k) => k && k[0] === lq[0] && Math.abs(k.length - lq.length) <= max;
      if (!near(x.key) && !near(x.key2)) continue;
      if (exact(x)) continue;
      const d = Math.min(editDistance(lq, x.key, max), x.key2 ? editDistance(lq, x.key2, max) : max + 1);
      if (d <= max) hits.push([d, x]);
    }
  }
  const order = { director: 0, cast: 1, movie: 2 };
  return hits.sort((a, b) => a[0] - b[0] || order[a[1].kind] - order[b[1].kind] || b[1].n - a[1].n || a[1].key.length - b[1].key.length)
    .slice(0, limit).map(([, x]) => x);
}
let SUGGEST = null;
const getSuggest = () => (SUGGEST ??= buildSuggest(staticMovies));
// 作品ごとの「ゆるい形」の文字（作品名・読み・監督・出演者）。これも初めて使うときに1回だけ作る
const looseText = (m) => [m.title, m.yomi, ...directorsOf(m), ...castOf(m)].map(looseKey).join("\u0001");
let LOOSE_TEXT = null;
const getLooseText = () => (LOOSE_TEXT ??= new Map(staticMovies.map((m) => [m.slug, looseText(m)])));
const suggestHref = (x) => x.kind === "movie" ? href(x.m) : listHref({ [x.kind]: x.name });
const suggestLabel = (x) => x.kind === "movie" ? `『${x.name}』<small>${x.m.year}</small>` : `${esc(x.name)}<small>${x.kind === "director" ? "監督" : "出演"}</small>`;

// 監督名の読み（ひらがな）。「くろさわあきら」「くろさわ」でも黒澤明が見つかるようにする
let YOMI = null;
const yomiOf = (name) => (YOMI ??= new Map(Object.entries(peopleYomi).map(([k, v]) => [normName(k), v]))).get(normName(name)) ?? "";
// ひらがなで打った検索語だけ、人の名前の読みと比べる（カタカナの「トム」が「つとむ」に当たらないように）
const kanaQuery = (q) => { const h = normName(q); return /^[ぁ-ゖー]{2,}$/.test(h) ? h : ""; };
// 読みに kq を含む監督・出演者（正規化した名前の集まり）。読みの一覧を1回なめるだけ
const yomiMatches = (kq) => {
  if (!kq) return new Set();
  yomiOf("");
  const out = new Set();
  for (const [k, y] of YOMI) if (y.includes(kq)) out.add(k);
  return out;
};

// 監督名（表記ゆれを無視）→ その監督の作品
const directorIndex = (movies) => memoized("dir", movies, () => {
  const idx = new Map();
  for (const x of movies) for (const d of directorsOf(x)) { const k = normName(d); if (!idx.has(k)) idx.set(k, []); idx.get(k).push(x); }
  return idx;
});
// 五十音順の順位（作品の slug → 何番目か）。並べ替えのたびに読みを比べ直さずに済むようにする
const yomiRank = (movies) => memoized("yomi", movies, () => new Map(yomiOrder(movies).map((i, r) => [movies[i].slug, r])));
// slug の一覧に当たる作品を、その順番で取り出す（作品を1回なめるだけで済ませる）
const pickSlugs = (movies, slugs) => {
  const want = new Set(slugs), got = new Map();
  for (const m of movies) if (want.has(m.slug)) got.set(m.slug, m);
  return slugs.map((x) => got.get(x)).filter(Boolean);
};
// あいうえお順の並び（作品の番号の列）。並べ替えは起動後に1回だけ
let STATIC_RANK = null;
const yomiOrder = (movies) => memoized("yomiIdx", movies, () => {
  STATIC_RANK ??= new Map(yomiSorted.map((slug, i) => [slug, i]));
  // 前もって並べてある作品は、その順番の場所に置くだけ
  const slots = new Array(yomiSorted.length), extra = [];
  movies.forEach((m, i) => { const r = STATIC_RANK.get(m.slug); if (r === undefined || slots[r] !== undefined) extra.push(i); else slots[r] = i; });
  const known = slots.filter((x) => x !== undefined);
  if (!extra.length) return known;
  // 投稿された作品など、まだ並びに入っていない作品だけ並べて、あとから差し込む
  extra.sort((a, b) => byYomi(movies[a], movies[b]));
  const out = [];
  let k = 0;
  for (const e of extra) {
    while (k < known.length && byYomi(movies[known[k]], movies[e]) <= 0) out.push(known[k++]);
    out.push(e);
  }
  while (k < known.length) out.push(known[k++]);
  return out;
});
const sortYomi = (movies, list) => {
  // 作品の並びが同じあいだは、起動後に1回だけ並べた順番を使い回す（毎回 8000本以上を並べ替えないため）
  const order = yomiOrder(movies);
  const inOrder = order.map((i) => movies[i]);
  if (list === movies) return inOrder;
  const want = new Set(list);
  const out = inOrder.filter((m) => want.has(m));
  return out.length === list.length ? out : [...list].sort(byYomi);
};
const yomiCmp = (movies) => { const r = yomiRank(movies); return (a, b) => (r.get(a.slug) ?? 1e9) - (r.get(b.slug) ?? 1e9) || byYomi(a, b); };
// 検索用に、作品ごとのタイトル・監督・出演者などをまとめて正規化しておく
const searchText = (movies) => memoized("search", movies, () => new Map(movies.map((m) =>
  [m.slug, [m.title, m.yomi, m.original, m.director, ...(m.cast ?? []), m.country].map(normName).join("\u0001")])));

function sidebar(movies, current = {}) {
  const stats = () => memoized("side", movies, () => sideStats(movies));
  if (!Object.values(current).some(Boolean)) return memoized("sidehtml", movies, () => sideHtml(movies, current, stats()));
  return sideHtml(movies, current, stats());
}

function sideStats(movies) {
  const rowCount = {};
  const decadeCount = {};
  const genreCount = {};
  for (const m of movies) {
    rowCount[kanaRow(m.yomi)] = (rowCount[kanaRow(m.yomi)] ?? 0) + 1;
    decadeCount[decadeOf(m.year)] = (decadeCount[decadeOf(m.year)] ?? 0) + 1;
    for (const g of m.genres ?? []) genreCount[g] = (genreCount[g] ?? 0) + 1;
  }
  return { rowCount, decadeCount, genreCount };
}

function sideHtml(movies, current, { rowCount, decadeCount, genreCount }) {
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
  <form class="side-search side-search-pill" action="/list.html" method="get" role="search">
    <label class="sr-only" for="side-q">作品・監督・出演者を検索</label>
    <div class="side-search-row">
      <svg class="side-search-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M15.5 15.5L21 21" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>
      <input class="search" id="side-q" type="search" name="q" value="${esc(current.q ?? "")}" placeholder="作品をさがす" title="作品名・監督・出演者で検索" enterkeyhint="search" autocomplete="off" aria-controls="side-suggest">${searchBtn}
    </div>
    <div class="side-suggest" id="side-suggest" aria-live="polite" hidden></div>
  </form>
  <details class="side-find"${current.kana || current.decade || current.genre ? " open" : ""}>
  <summary class="side-find-more">五十音・年代・ジャンル</summary>
  <div class="side-find-body">
  <details class="side-box side-fold"${current.kana ? " open" : ""}>
    <summary><h2>五十音で探す</h2></summary>
    <div class="kana-grid">${kana}</div>
  </details>
  <details class="side-box side-fold"${current.decade ? " open" : ""}>
    <summary><h2>公開年で探す</h2></summary>
    <ul class="side-list">${decades}</ul>
  </details>
  <details class="side-box side-fold"${current.genre ? " open" : ""}>
    <summary><h2>ジャンルで探す</h2></summary>
    <ul class="side-list">${genres}</ul>
  </details>
  </div>
  </details>
  <section class="side-box side-post">
    <h2>投稿する</h2>
    <a class="btn btn-ghost side-cta" href="/submit.html">作品を投稿する</a>
    <a class="side-sub" href="/card-photo.html">カード写真を投稿する ›</a>
  </section>
  <section class="side-box side-warehouse">
    <h2>Document Warehouse</h2>
    <ul class="side-list">
      <li><a href="/warehouse.html"${current.warehouse === "top" ? ' aria-current="page"' : ""}>映画賞の記録倉庫</a></li>
      ${AWARDS.map((a) => `<li><a href="/warehouse/${a.id}.html"${current.warehouse === a.id ? ' aria-current="page"' : ""}>${esc(a.name)}</a></li>`).join("")}
    </ul>
  </section>
  <section class="side-box side-all">
    <ul class="side-list">
      <li><a href="/quiz.html">映画愛 認定クイズ</a></li>
      <li><a href="/features.html"${current.features ? ' aria-current="page"' : ""}>特集（ジャンル・年代・監督別）</a></li>
      <li><a href="/list.html">すべての作品<span>${movies.length}</span></a></li>
      <li><a href="${listHref({ ff: 1 })}"${current.ff ? ' aria-current="page"' : ""}>Fun fact がある作品</a></li>
    </ul>
  </section>
</aside>`;
}

// ---------- 枠 ----------
// 90年代の手描き風ロゴ：1文字ずつ少し傾けて、ガタガタした感じを出す
const WOBBLE = [-6, 4, -3, 7, -5, 2, -8, 5, -2, 6, -4, 3, -7, 1, 5, -3, 4];
function wobbly(text) {
  let i = 0;
  return [...String(text)].map((ch) => ch === " " ? '<span class="wb-gap"> </span>'
    : `<span class="wb" style="--r:${WOBBLE[i++ % WOBBLE.length]}deg">${esc(ch)}</span>`).join("");
}
function logoTv() {
  return `<svg class="logo-tv" viewBox="0 0 48 44" aria-hidden="true"><path d="M17 9 L11 2 M29 9 L37 1" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" fill="none"/><path d="M4 11 Q3 9 6 9 L43 10 Q46 10 45 13 L44 36 Q44 39 41 39 L7 40 Q4 40 4 37 Z" fill="#ff4f9a" stroke="#120c20" stroke-width="2.6" stroke-linejoin="round"/><path d="M9 15 L35 14 L34 34 L10 35 Z" fill="#3fd0c9" stroke="#120c20" stroke-width="2.2" stroke-linejoin="round"/><path d="M18 19 L28 24.5 L18 30 Z" fill="#f6d743" stroke="#120c20" stroke-width="2" stroke-linejoin="round"/><circle cx="40" cy="19" r="2.2" fill="#120c20"/><circle cx="40" cy="27" r="2.2" fill="#120c20"/><path d="M10 40 L8 43 M38 39 L40 43" stroke="#120c20" stroke-width="2.6" stroke-linecap="round"/></svg>`;
}

// スマホの画面下に固定するメニュー（片手で押せる5つ）
const TAB_BAR = [
  ["/", "トップ", '<path d="M3.5 11 12 4l8.5 7M6 9.5V20h12V9.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>'],
  ["/list.html", "さがす", '<circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M15 15l5 5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>'],
  ["/ranking.html", "ランキング", '<path d="M5 20V12M12 20V5M19 20v-5" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>'],
  ["/quiz.html", "クイズ", '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M9.3 9.4a2.8 2.8 0 1 1 3.9 2.6c-.8.4-1.2 1-1.2 1.9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="17" r="1.3" fill="currentColor"/>'],
  ["/my.html", "マイ棚", '<path d="M4 4h4v16H4zM10 4h4v16h-4zM16.5 5l3.6-.8 3 15.2-3.7.8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" transform="translate(-1 0)"/>'],
];

export function layout({ title, description, current = "", body, path, jsonLd = "", head = "", side = "", ogType = "website", ogImage = null, home = false }) {
  // シェアしたときの画像：作品ページは作品のカード画像（900×473）、それ以外はお店の看板（1200×630）
  const img = ogImage ?? { src: "/og.jpg", w: 1200, h: 630, alt: `${config.siteName}｜空想レンタルビデオ店` };
  const fullTitle = title ? `${title}｜${config.siteName}` : `${config.siteName}｜${config.tagline}`;
  const nav = [["/", "トップ"], ["/list.html", "作品をさがす"], ["/ranking.html", "ランキング"], ["/features.html", "特集"], ["/quiz.html", "クイズ"], ["/posts.html", "みんなの投稿"], ["/my.html", "マイ棚"], ["/submit.html", "作品を投稿"], ["/about.html", "このサイトについて"]]
    .map(([h, label]) => `<a href="${h}"${current === h ? ' aria-current="page"' : ""}>${label}</a>`).join("");
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<script>try{var t=localStorage.getItem("ssb-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}</script>
<title>${esc(fullTitle)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="description" content="${esc(description)}">${config.googleSiteVerification ? `
<meta name="google-site-verification" content="${esc(config.googleSiteVerification)}">` : ""}
<link rel="canonical" href="${esc(config.siteUrl + path)}">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="${ogType}">
<meta property="og:url" content="${esc(config.siteUrl + path)}">
<meta property="og:site_name" content="${esc(config.siteName)}">
<meta property="og:locale" content="ja_JP">
<meta property="og:image" content="${esc(config.siteUrl + img.src)}">
<meta property="og:image:width" content="${img.w}">
<meta property="og:image:height" content="${img.h}">
<meta property="og:image:alt" content="${esc(img.alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(fullTitle)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(config.siteUrl + img.src)}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Dela+Gothic+One&family=Shippori+Mincho:wght@500;700&family=Yusei+Magic&family=Permanent+Marker&family=Noto+Sans+JP:wght@400;500;700;900&family=Zen+Kaku+Gothic+New:wght@500;700;900&family=Bebas+Neue&family=Oswald:wght@500;600&display=swap">
<link rel="stylesheet" href="/style.css">
<script>(function(){function pick(){return String(Math.random()<1/365?${RARE_KEEPER}:Math.floor(Math.random()*${KEEPER_COUNT}));}var k;try{k=sessionStorage.getItem("ssb-keeper");if(k===null){k=pick();sessionStorage.setItem("ssb-keeper",k);}}catch(e){k=pick();}var d=new Date();if(d.getDate()===13&&d.getDay()===5)k="${FRIDAY13_KEEPER}";if(d.getMonth()===9&&d.getDate()>=25)k="${HALLOWEEN_KEEPER}";document.documentElement.dataset.kp=k;})();</script>
<script src="/cards.js" defer></script>
<script src="/search.js" defer></script>
<script src="/share.js" defer></script>
<script src="/visit.js" defer></script>${jsonLd}${head}${config.cloudflareAnalyticsToken && !/^\/(admin\.html|mock\/)/.test(path || "") ? `
<script>(function(){try{if(localStorage.getItem("ssb-owner"))return;}catch(e){}var s=document.createElement("script");s.defer=true;s.src="https://static.cloudflareinsights.com/beacon.min.js";s.setAttribute("data-cf-beacon",${JSON.stringify(JSON.stringify({ token: config.cloudflareAnalyticsToken })).replace(/</g, "\\u003c")});document.head.appendChild(s);})();</script>` : ""}
</head>
<body>
<div class="pr-bar"><div class="wrap">当サイトはアフィリエイト広告（PR）を利用しています。</div></div>
<header class="site-header"><div class="wrap">
  <a class="logo" href="/" aria-label="${esc(config.siteName)}（トップへ）">${logoTv()}<span class="logo-name" aria-hidden="true">${wobbly(config.siteName)}</span><span class="logo-short" aria-hidden="true">${esc(config.siteShort ?? "")}</span></a>
  ${shopKeeper()}
  <div class="theme-switch" role="group" aria-label="背景の色">
    <button type="button" data-theme-set="light" aria-pressed="false">白</button><button type="button" data-theme-set="dark" aria-pressed="false">黒</button>
  </div>
  <nav class="nav" aria-label="メイン">${nav}</nav>
</div></header>
<main><div class="wrap${side ? " with-side" : ""}${home ? " is-home" : ""}">
${side ? `${side}\n<div class="main-col">${body}</div>` : body}
</div></main>
<section class="site-share" aria-label="このサイトをシェア"><div class="wrap">
  <p class="site-share-text">${esc(config.siteName)}を気に入ったら、映画好きの友だちに教えてください。</p>
  ${shareBar(`${config.siteUrl}/`, `${config.siteName}｜${config.tagline}`, "このサイトをシェア")}
</div></section>
<footer class="site-footer"><div class="wrap">
  <span>© ${thisYear()} ${esc(config.siteName)}</span>
  <nav aria-label="フッター"><a href="/guidelines.html">投稿ガイドライン</a><a href="/about.html">運営者情報</a><a href="/about.html#ads">広告について</a><a href="/about.html#privacy">プライバシーポリシー</a></nav>
</div></footer>
<nav class="tab-bar" aria-label="スマホ用メニュー">${TAB_BAR.map(([h, label, icon]) => `<a href="${h}"${current === h ? ' aria-current="page"' : ""}><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${icon}</svg><span>${label}</span></a>`).join("")}</nav>
<button type="button" class="to-top" data-to-top aria-label="ページのいちばん上に戻る" title="上に戻る"><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
<script>
(function () {
  // 作品が多い棚は、最初の数本だけ見せて「もっと見る」で残りを開く
  document.querySelectorAll("[data-more]").forEach(function (g) {
    var n = Number(g.dataset.more) || 6, items = Array.prototype.slice.call(g.children);
    if (items.length <= n) return;
    items.slice(n).forEach(function (el) { el.hidden = true; });
    var b = document.createElement("button");
    b.type = "button"; b.className = "more-btn"; b.textContent = "もっと見る（あと" + (items.length - n) + "本）";
    b.addEventListener("click", function () { items.forEach(function (el) { el.hidden = false; }); b.remove(); });
    g.insertAdjacentElement("afterend", b);
  });
})();
(function () {
  var top = document.querySelector("[data-to-top]");
  if (top) top.addEventListener("click", function () {
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  });
})();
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

// ---------- シェアボタン（X・LINE・Facebook・リンクをコピー。スマホでは「共有…」も出る。動きは /share.js） ----------
export function shareBar(url, text, label = "シェア") {
  const e = encodeURIComponent;
  return `<div class="share-bar" data-share data-share-url="${esc(url)}" data-share-text="${esc(text)}">
    <span class="share-label">${esc(label)}</span>
    <button type="button" class="share-btn share-native" data-share-native>共有…</button>
    <a class="share-btn share-x" href="https://x.com/intent/post?text=${e(text)}&amp;url=${e(url)}" target="_blank" rel="noopener">X</a>
    <a class="share-btn share-line" href="https://social-plugins.line.me/lineit/share?url=${e(url)}&amp;text=${e(text)}" target="_blank" rel="noopener">LINE</a>
    <a class="share-btn share-fb" href="https://www.facebook.com/sharer/sharer.php?u=${e(url)}" target="_blank" rel="noopener">Facebook</a>
    <button type="button" class="share-btn share-copy" data-share-copy>リンクをコピー</button>
  </div>`;
}

// ---------- アフィリエイト ----------
// 作品名を入れた検索ページのURL。affiliate があればそちらを使う（その場合は PR）
function watchLink(s, m) {
  if (s.affiliate) return { url: s.affiliate, pr: true };
  const url = String(s.search).replace("{q}", encodeURIComponent(m.title));
  const amazon = config.affiliate.amazonTag && url.startsWith("https://www.amazon.co.jp/");
  return { url: amazon ? `${url}&tag=${encodeURIComponent(config.affiliate.amazonTag)}` : url, pr: Boolean(amazon) };
}
function watchGrid(list, m) {
  return `<ul class="watch-grid">${list.map((s) => {
    const l = watchLink(s, m);
    return `<li><a href="${esc(l.url)}" target="_blank" rel="${l.pr ? "sponsored " : ""}noopener nofollow"><b>${esc(s.name)}${l.pr ? `<span class="pr">PR</span>` : ""}</b><small>${esc(s.note)}</small></a></li>`;
  }).join("")}</ul>`;
}
function watchBox(m) {
  const w = config.watch ?? {};
  const q = encodeURIComponent(m.title);
  const recent = Number(m.year) >= new Date().getFullYear() - 1;
  return `
    <section class="watch" id="watch" aria-labelledby="watch-h">
      <h2 id="watch-h" class="movie-sub">この作品を観るには</h2>
      <a class="btn watch-main" href="https://www.justwatch.com/jp/%E6%A4%9C%E7%B4%A2?q=${q}" target="_blank" rel="noopener nofollow">配信中のサービスをまとめて調べる <small>（JustWatch）</small></a>
      <p class="watch-note">どのサービスで観られるかを一覧で調べられます。</p>
      ${recent ? `<h3 class="watch-h3">映画館で観る</h3>
      <ul class="watch-grid"><li><a href="https://eiga.com/search/${q}/" target="_blank" rel="noopener nofollow"><b>映画.com</b><small>上映中の映画館をさがす</small></a></li></ul>` : ""}
      <h3 class="watch-h3">配信サービスで探す</h3>
      ${watchGrid(w.services ?? [], m)}
      <h3 class="watch-h3">DVD・ブルーレイで観る</h3>
      ${watchGrid(w.discs ?? [], m)}
      <p class="watch-foot">各サービスで『${esc(m.title)}』を検索したページが開きます。配信していない場合や、見放題ではなくレンタルの場合もあります。料金と最新の配信状況は、各サービスでご確認ください。</p>
    </section>`;
}

// ---------- クイズコーナー（トップページの店内販売コーナーの上） ----------
// アイコンはサイトオリジナル（「QUIZ」と書いた吹き出し。シンプルでひと目でわかる形）
const QUIZ_ICON = `<svg class="quiz-corner-icon" viewBox="0 0 120 120" width="96" height="96" aria-hidden="true">
  <path d="M67.6 97.3A44 44 0 1 1 88.3 87.7L93 111Z" fill="#ffffff" stroke="#f6d743" stroke-width="9" stroke-linejoin="round"/>
  <text x="60" y="64" text-anchor="middle" font-family="'Noto Sans JP','Hiragino Sans',Arial,sans-serif" font-weight="900" font-size="33" fill="#14101f" stroke="#14101f" stroke-width="2" paint-order="stroke">QUIZ</text>
</svg>`;
// トップ用の「今日の5問」の小さな案内（スマホでは今日の1本のすぐ下、いちばん上の方に出す）
function dailyQuizCard() {
  const d = jstToday();
  return `
<section class="daily-quiz" aria-labelledby="dq-h">
  <p class="dq-label"><span id="dq-h">今日の5問</span><small>${d.m}月${d.day}日（${d.w}）</small></p>
  <p class="dq-text">毎日0時に変わる名場面クイズ。1日1回、5問だけの腕だめし。</p>
  <a class="btn dq-btn" href="/quiz.html?start=daily">今日の5問に挑戦する</a>
</section>`;
}
function quizCorner() {
  return `
<section class="quiz-corner" aria-labelledby="quiz-corner-h">
  <a class="quiz-corner-link" href="/quiz.html">${QUIZ_ICON}
    <span class="quiz-corner-text">
      <span class="quiz-corner-title" id="quiz-corner-h">映画クイズ</span>
      <span class="quiz-corner-sub">観た本数より、どれだけ楽しんで観たか。「あの場面、覚えてる？」を試す名場面クイズ。毎日0時に変わる「今日の5問」も。</span>
    </span>
    <span class="btn quiz-corner-btn">挑戦する</span>
  </a>
</section>`;
}

// ---------- 販売コーナー（アフィリエイト・PR） ----------
// data/shop.json の商品を、ビデオ屋の「販売コーナー」風の棚に並べる。genres があれば作品ページで同じジャンルの作品にだけ出す
function shopShelf(items, { heading = "店内販売コーナー", note = "" } = {}) {
  if (!items.length) return "";
  const cards = items.map((it) => `
    <li class="shop-item">
      <a class="shop-img" href="${esc(it.url)}" target="_blank" rel="sponsored noopener nofollow"><img src="${esc(it.img)}" alt="" width="120" height="120" loading="lazy"></a>
      <div class="shop-body">
        ${it.pop ? `<p class="shop-pop">${esc(it.pop)}</p>` : ""}
        <p class="shop-title"><a href="${esc(it.url)}" target="_blank" rel="sponsored noopener nofollow">${esc(it.title)}</a></p>
        ${it.price ? `<p class="shop-price">価格 <b>${Number(it.price).toLocaleString("ja-JP")}円${it.price_from ? "〜" : ""}</b><small>（${esc(it.price_at)}時点）</small></p>` : ""}
        <p class="shop-meta">${it.maker ? `${esc(it.maker)}・` : ""}${esc(it.store)}</p>
        <a class="btn btn-small" href="${esc(it.url)}" target="_blank" rel="sponsored noopener nofollow">${esc(it.store)}で見る</a>
      </div>
      ${it.pixel ? `<img class="shop-px" src="${esc(it.pixel)}" alt="" width="1" height="1" loading="lazy">` : ""}
    </li>`).join("");
  return `
<section class="shop" aria-labelledby="shop-h">
  <h2 class="shop-head" id="shop-h"><span class="pr">PR</span>${esc(heading)}</h2>
  <p class="shop-note">${note ? `${esc(note)} ` : ""}表示している価格は確認した日時点のものです。最新の価格・在庫はリンク先でご確認ください。</p>
  <ul class="shop-list">${cards}</ul>
</section>`;
}
// トップページ用：日本時間の日付ごとに並びが変わる、その日の商品 n 個
const todaysShop = (n) => {
  const key = jstToday().key;
  return [...shopItems].sort((a, b) => hashStr(`shop:${key}:${a.id}`) - hashStr(`shop:${key}:${b.id}`)).slice(0, n);
};
// その作品専用の商品（movies に slug がある）を先に、次に同じジャンル向けの商品を出す
// その作品専用の商品は4つまで全部出す。足りないときだけ同じジャンル向けの商品で2つまで埋める
const shopFor = (m) => {
  const own = shopItems.filter((it) => (it.movies ?? []).includes(m.slug)).slice(0, 4);
  const genre = shopItems.filter((it) => !(it.movies ?? []).length && (it.genres ?? []).some((g) => (m.genres ?? []).includes(g)));
  return [...own, ...genre].slice(0, Math.max(2, own.length));
};

// ---------- 投稿（Fun fact・ロケ地・リンク） ----------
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
<section class="funfact" id="funfact" aria-labelledby="ff-h">
  <span id="ff-trivia" class="anchor"></span><span id="ff-location" class="anchor"></span><span id="ff-link" class="anchor"></span>
  <p class="section-label">Fun fact</p>
  <h2 id="ff-h" class="page-title">Fun fact ＜雑学＞</h2>
  <p class="lead">『${esc(m.title)}』の Fun fact（雑学）や、ロケ地の情報、もっと楽しめるおすすめのページをみんなで集めています。</p>
  ${trivia}
  <div class="community" data-posts data-movie="${esc(m.slug)}">
    <div class="community-head">
      <h3>みんなの投稿</h3>
      <div class="cta-row">
        <a class="btn" href="${q("trivia")}">Fun fact を投稿</a>
        <a class="btn btn-ghost" href="${q("location")}">ロケ地を投稿</a>
        <a class="btn btn-ghost" href="${q("link")}">リンクを紹介</a>
      </div>
    </div>
    ${kindTabs()}
    <p class="empty" data-status>投稿を読み込んでいます…</p>
    <div class="post-list" data-list></div>
  </div>
</section>`;
}

// 推しポップの壁（作品ページ）
function popBox(m) {
  return `
<section class="pops" id="pops" aria-labelledby="pops-h" data-pops data-movie="${esc(m.slug)}" data-title="${esc(m.title)}" data-share-url="${esc(`${config.siteUrl}${href(m)}`)}">
  <p class="section-label">Shop POP</p>
  <h2 id="pops-h" class="page-title">推しポップ</h2>
  <p class="lead">レンタル店の手書きポップのように、この作品の「推しポイント」をひとことで書いてください。<b>いいねがいちばん多いポップ</b>が、作品カードに貼られます（カードに貼られるのは、毎日えらばれる3作品だけ）。ここには人気の3枚と、新しく貼られた2枚を並べます。ネタバレは書かないでください。</p>
  <div class="pop-wall" data-pop-wall aria-live="polite"><p class="empty" data-pop-status>ポップを読み込んでいます…</p></div>
  <p class="pop-more" data-pop-more hidden></p>
  <form class="pop-form" data-pop-form>
    <div class="pop-form-paper">
      <label class="sr-only" for="pop-body">ポップの文章</label>
      <textarea id="pop-body" name="body" rows="2" maxlength="40" placeholder="例：夏休みに観たい冒険映画No.1！" required></textarea>
      <p class="pop-count"><span data-pop-count>0</span>/40</p>
    </div>
    <div class="chat-row">
      <label class="sr-only" for="pop-name">ニックネーム</label>
      <input id="pop-name" name="name" type="text" maxlength="20" placeholder="ニックネーム（任意）" autocomplete="nickname">
      <button class="btn" type="submit">ポップを貼る</button>
    </div>
    <div class="hp" aria-hidden="true"><input name="website" type="text" tabindex="-1" autocomplete="off"></div>
    <p class="hint" data-pop-msg aria-live="polite">40文字まで・ひとつの作品に3枚まで。<a href="/guidelines.html#pops">ポップのルール</a></p>
  </form>
</section>`;
}

// スタンプ（コメントを書かない人も、ワンタップで感想を残せる）
const STAMP_LIST = [
  ["up", "👍", "よかった"], ["down", "👎", "いまいち"], ["cry", "😭", "泣けた"], ["laugh", "😂", "笑えた"],
  ["scary", "😱", "怖かった"], ["hot", "🔥", "アツい"], ["think", "🤔", "考えさせられた"], ["heart", "💗", "キュンとした"],
];
function stampBox(m) {
  return `
<section class="stamps" id="stamps" aria-labelledby="stamps-h" data-stamps data-movie="${esc(m.slug)}">
  <h2 id="stamps-h" class="stamps-h">スタンプで感想</h2>
  <p class="hint">タップするだけで感想を残せます（いくつでも・もう一度で取り消し）。</p>
  <div class="stamp-row">${STAMP_LIST.map(([k, e, l]) => `<button type="button" class="stamp" data-stamp="${k}" aria-pressed="false"><span class="stamp-e" aria-hidden="true">${e}</span><span class="stamp-l">${l}</span><b class="stamp-n" data-n>0</b></button>`).join("")}</div>
  <p class="hint" data-stamp-msg aria-live="polite"></p>
</section>`;
}

function chatBox(m) {
  return `
<section class="chat" id="chat" aria-labelledby="chat-h" data-chat data-movie="${esc(m.slug)}">
  <p class="section-label">Talk</p>
  <h2 id="chat-h" class="page-title">『${esc(m.title)}』好きの語り場</h2>
  <p class="lead">この作品が好きな人同士で、気軽に語り合いましょう。ネタバレを書くときは、最初に「※ネタバレ」と付けてください（タップするまで隠れます）。</p>
  <p class="lead">書き込むときに<b>点数（10点満点）</b>も付けられます。みんなの点数の平均が、作品の点数になります。点数はひとり1つまでで、付け直すと新しい点数に置きかわります。</p>
  ${stampBox(m)}
  <div class="chat-log" data-log aria-live="polite" tabindex="0">
    <p class="empty" data-status>メッセージを読み込んでいます…</p>
  </div>
  <form class="chat-form" data-form>
    <div class="chat-row">
      <label class="sr-only" for="chat-name">ニックネーム</label>
      <input id="chat-name" name="name" type="text" maxlength="20" placeholder="ニックネーム（任意）" autocomplete="nickname">
      <label class="sr-only" for="chat-score">この作品の点数</label>
      <select id="chat-score" name="score" class="chat-score-select">
        <option value="">点数をつけない</option>
        ${Array.from({ length: 20 }, (_, i) => (10 - i * 0.5).toFixed(1)).map((s) => `<option value="${s}">${s}点</option>`).join("")}
      </select>
    </div>
    <div class="chat-replying" data-replying hidden>
      <span data-replying-text></span>
      <button type="button" class="chat-reply-cancel" data-reply-cancel aria-label="返信をやめる">返信をやめる ×</button>
    </div>
    <div class="chat-row chat-send">
      <label class="sr-only" for="chat-body">メッセージ</label>
      <textarea id="chat-body" name="body" rows="2" maxlength="300" placeholder="メッセージを書く（300文字まで）" required></textarea>
      <button class="btn" type="submit">送信</button>
    </div>
    <div class="hp" aria-hidden="true"><input name="website" type="text" tabindex="-1" autocomplete="off"></div>
    <p class="hint" data-msg aria-live="polite">URLは書き込めません（リンクは<a href="/post.html?kind=link">リンクを紹介</a>から）。<a href="/guidelines.html#chat">チャットのルール</a>に合わないメッセージは削除します。</p>
  </form>
</section>`;
}

// ---------- ページ ----------
// いま語られている作品（カード＋最新の書き込みの吹き出し）
// ---------- 今日の1本（くじ引き） ----------
// 日本時間の日付から、その日の1本を決める（同じ日はだれが見ても同じ作品）
const shortText = (s, n) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
const lotItem = (m) => ({
  slug: m.slug, title: m.title, short: cardTitle(m), year: m.year, hue: Number(m.hue) || 0, photo: m.photo ?? null,
  director: directorsOf(m).join("、"), genres: (m.genres ?? []).slice(0, 3), story: shortText(m.synopsis || m.catch, 90),
});
// レア店員（赤ちゃん）の日だけ出す「赤ちゃん映画」の棚。ふだんはCSSで隠しておく
const BABY_SLUGS = ["three-men-and-a-baby", "look-whos-talking", "boss-baby", "babys-day-out", "raising-arizona", "baby-boom",
  "tokyo-godfathers", "broker", "junior", "bringing-up-baby", "baby-driver", "monsters-inc"];
function babyShelf(movies, counts, { limit = 0, exclude = "" } = {}) {
  let list = pickSlugs(movies, BABY_SLUGS).filter((m) => m.slug !== exclude);
  if (limit) list = list.sort(() => Math.random() - .5).slice(0, limit);
  if (!list.length) return "";
  return `
<section class="baby-shelf" aria-labelledby="baby-h">
  <div class="community-head index-head">
    <h2 class="index-title" id="baby-h">本日の店員（バブ）のおすすめ</h2>
    <span class="hint">赤ちゃんが主役の映画しかすすめません。バブ。</span>
  </div>
  ${moreGrid(list, counts)}
</section>`;
}

// 13日の金曜日（店長がホッケーマスクの日）だけ出す「スプラッター・ホラー」の棚。ふだんはCSSで隠しておく
const FRIDAY13_SLUGS = ["friday-the-13th", "the-evil-dead", "evil-dead-ii", "braindead", "the-texas-chain-saw-massacre", "dawn-of-the-dead",
  "the-return-of-the-living-dead", "re-animator", "bad-taste", "zombi-2", "halloween-1978", "a-nightmare-on-elm-street", "the-thing",
  "dead-snow", "evil-dead-rise", "the-hills-have-eyes", "audition", "ichi-the-killer", "x", "the-cabin-in-the-woods", "scream", "saw"];
function friday13Shelf(movies, counts, { limit = 0, exclude = "" } = {}) {
  let list = pickSlugs(movies, FRIDAY13_SLUGS).filter((m) => m.slug !== exclude);
  if (limit) list = list.sort(() => Math.random() - .5).slice(0, limit);
  if (!list.length) return "";
  return `
<section class="f13-shelf" aria-labelledby="f13-h">
  <div class="community-head index-head">
    <h2 class="index-title" id="f13-h">本日の店長（13日の金曜日）のおすすめ</h2>
    <span class="hint">今日はホッケーマスクで店に立つ日。スプラッターとホラーしかすすめません。</span>
  </div>
  ${moreGrid(list, counts)}
</section>`;
}

// 10月最後の週（動く死体が働く週）だけ出す「ゾンビ・ハロウィン映画」の棚。ふだんはCSSで隠しておく
const HALLOWEEN_SLUGS = ["night-of-the-living-dead", "dawn-of-the-dead", "zombi-2", "the-return-of-the-living-dead", "braindead",
  "28-days-later", "shaun-of-the-dead", "zombieland", "train-to-busan", "one-cut-of-the-dead", "rec", "alive", "army-of-the-dead",
  "halloween-1978", "hocus-pocus", "nightmare-before-christmas", "corpse-bride", "paranorman", "coraline", "the-addams-family",
  "beetlejuice", "sleepy-hollow", "casper", "hotel-transylvania"];
function halloweenShelf(movies, counts, { limit = 0, exclude = "" } = {}) {
  let list = pickSlugs(movies, HALLOWEEN_SLUGS).filter((m) => m.slug !== exclude);
  if (limit) list = list.sort(() => Math.random() - .5).slice(0, limit);
  if (!list.length) return "";
  return `
<section class="hw-shelf" aria-labelledby="hw-h">
  <div class="community-head index-head">
    <h2 class="index-title" id="hw-h">ハロウィン週の店員（動く死体）のおすすめ</h2>
    <span class="hint">10月最後の週だけ働く店員です。ゾンビ映画とハロウィン映画しかすすめません。ウ〜…</span>
  </div>
  ${moreGrid(list, counts)}
</section>`;
}

// その日（"2026-12-08" の形）の1本。トップの「今日の1本」とXのおすすめ投稿で同じ作品になる
// 季節に合わせて決め打ちする日（"MM-DD": slug）。ここにない日はくじ引きで決まる
const PICK_OF_DAY_FIXED = {
  "12-31": "the-uchoten-hotel", // 大みそか：年末カウントダウンの映画
  "01-01": "tora-san", // 元日：お正月映画の代名詞『男はつらいよ』
};
function pickOfDay(movies, key) {
  const fixed = PICK_OF_DAY_FIXED[String(key).slice(5)];
  const hit = fixed && movies.find((m) => m.slug === fixed);
  if (hit) return hit;
  const slugs = memoized("slugs", movies, () => movies.map((m) => m.slug).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
  const slug = slugs[hashStr(`ssb:${key}`) % slugs.length];
  return movies.find((m) => m.slug === slug);
}

// ---------- X（旧Twitter）の「今日の1本」投稿文 ----------
// X の文字数の数え方：半角英数などは1、日本語は2、URLはどんな長さでも23。上限は280
const xWeight = (s) => [...String(s)].reduce((n, ch) => {
  const c = ch.codePointAt(0);
  return n + ((c <= 0x10ff || (c >= 0x2000 && c <= 0x200d) || (c >= 0x2010 && c <= 0x201f) || (c >= 0x2032 && c <= 0x2037)) ? 1 : 2);
}, 0);
const xLength = (text) => {
  const urls = text.match(/https?:\/\/\S+/g) ?? [];
  return xWeight(urls.reduce((t, u) => t.replace(u, ""), text)) + urls.length * 23;
};
function xPostText(m, d) {
  const url = config.siteUrl + href(m);
  const tags = [...new Set((m.genres ?? []).slice(0, 2).map((g) => `#${genreNoun(g)}`)), "#今日の1本", "#映画好きな人と繋がりたい"];
  const head = `🎬 今日の1本（${d.m}月${d.day}日）\n『${m.title}』（${m.year}年${m.director ? `／${directorsOf(m).join("・")}監督` : ""}）\n`;
  const tail = `\n\n${tags.join(" ")}\n${url}`;
  // ひとこと（なければあらすじ）を、280の枠に収まる長さに切る
  let story = String(m.catch || m.synopsis || "").replace(/\s+/g, " ").trim();
  if (m.score !== null && m.score !== undefined && m.catch) story += `（${score(m.score)}点）`;
  const room = 280 - xLength(head + tail) - 4;
  while (story && xWeight(story) > room) story = `${[...story].slice(0, -2).join("")}…`.replace(/……$/, "…");
  return head + story + tail;
}
function xPostBox(movies) {
  if (!movies.length) return "";
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() + 9 * 3600 * 1000 + i * 86400000);
    return { key: d.toISOString().slice(0, 10), m: d.getUTCMonth() + 1, day: d.getUTCDate(), w: "日月火水木金土"[d.getUTCDay()] };
  });
  return `
<section class="x-post" aria-labelledby="x-post-h">
  <h2 id="x-post-h">X に「今日の1本」を投稿</h2>
  <p class="hint">トップページの「今日の1本」と同じ作品です。文章は自由に書き直せます。「Xで投稿する」を押すと、文章が入った状態でXの投稿画面が開くので、確認して「ポスト」を押してください。</p>
  ${days.map((d, i) => {
    const m = pickOfDay(movies, d.key);
    return `<details class="x-day"${i === 0 ? " open" : ""}>
    <summary><b>${d.m}月${d.day}日（${d.w}）${i === 0 ? "・今日" : ""}</b>『${esc(m.title)}』</summary>
    <textarea class="x-text" rows="8" data-x-text>${esc(xPostText(m, d))}</textarea>
    <div class="x-actions"><span class="hint" data-x-count></span><button type="button" class="btn" data-x-go>Xで投稿する</button></div>
  </details>`;
  }).join("")}
</section>
<script>
(function () {
  function len(t) {
    var n = 0, urls = t.match(/https?:\\/\\/\\S+/g) || [];
    urls.forEach(function (u) { t = t.replace(u, ""); });
    for (var ch of t) { var c = ch.codePointAt(0); n += (c <= 0x10ff || (c >= 0x2000 && c <= 0x200d) || (c >= 0x2010 && c <= 0x201f) || (c >= 0x2032 && c <= 0x2037)) ? 1 : 2; }
    return n + urls.length * 23;
  }
  document.querySelectorAll(".x-day").forEach(function (box) {
    var ta = box.querySelector("[data-x-text]"), out = box.querySelector("[data-x-count]");
    function show() { var n = len(ta.value); out.textContent = "文字数 " + n + " / 280" + (n > 280 ? "（長すぎます。少し削ってください）" : ""); out.style.color = n > 280 ? "var(--velvet)" : ""; }
    ta.addEventListener("input", show); show();
    box.querySelector("[data-x-go]").addEventListener("click", function () {
      window.open("https://x.com/intent/post?text=" + encodeURIComponent(ta.value), "_blank", "noopener");
    });
  });
})();
</script>`;
}

// ---------- Instagram の「今日の1本」投稿 ----------
// Instagram は文章入りの投稿画面を開くリンクがなく、画像が必ず要る。
// 画像（縦 1080×1350）は管理ページのブラウザで作り（/insta.js）、文章はコピーして貼り付けてもらう
// あらすじ本文と、注意書き（「暴力的な描写があります。」など。必ず別の行に置く）を分ける
const NOTE_RE = /^(暴力的|残酷|性的)な描写があります。$/;
const instaStory = (m) => {
  const lines = String(m.catch || m.synopsis || "").split(/\n+/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  return { text: lines.filter((l) => !NOTE_RE.test(l)).join(" "), notes: lines.filter((l) => NOTE_RE.test(l)) };
};
function instaCaption(m, d) {
  const tags = [...new Set([...(m.genres ?? []).slice(0, 3).map((g) => `#${genreNoun(g)}`), "#今日の1本", "#映画", "#映画好きな人と繋がりたい", "#映画鑑賞", "#おすすめ映画", "#ScreenSearchBox"])];
  const st = instaStory(m);
  const story = [st.text, ...st.notes].filter(Boolean).join("\n");
  const sc = m.score !== null && m.score !== undefined ? `\n⭐ 点数：${score(m.score)}点` : "";
  return `🎬 今日の1本（${d.m}月${d.day}日）\n『${m.title}』\n${m.year}年${m.director ? `／${directorsOf(m).join("・")}監督` : ""}${(m.cast ?? []).length ? `\n出演：${castOf(m).slice(0, 3).join("、")}` : ""}${sc}\n\n${story}\n\n▶ 作品ページ・みんなの点数は、プロフィールのリンク（Screen Search Box）から「${m.title}」で検索してください。\n\n${tags.join(" ")}`;
}
function instaPostBox(movies) {
  if (!movies.length) return "";
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() + 9 * 3600 * 1000 + i * 86400000);
    return { key: d.toISOString().slice(0, 10), m: d.getUTCMonth() + 1, day: d.getUTCDate(), w: "日月火水木金土"[d.getUTCDay()] };
  });
  const dayBox = (d, i) => {
    const m = pickOfDay(movies, d.key);
    const img = m.shareImage || (m.source === "user" ? "" : `/og/${encodeURIComponent(m.slug)}.jpg`);
    const info = { title: m.title, year: m.year, director: directorsOf(m).join("・"), genres: (m.genres ?? []).slice(0, 3), story: instaStory(m).text, notes: instaStory(m).notes, img, file: `ssb-${d.key}-${m.slug}.jpg`, date: `${d.m}月${d.day}日` };
    return `<details class="x-day insta-day"${i === 0 ? " open" : ""} data-insta='${esc(JSON.stringify(info))}'>
    <summary><b>${d.m}月${d.day}日（${d.w}）${i === 0 ? "・今日" : ""}</b>『${esc(m.title)}』</summary>
    <div class="insta-body">
      <div class="insta-preview" data-insta-preview><p class="hint">画像を作っています…</p></div>
      <div class="insta-side">
        <button type="button" class="btn btn-large insta-go" data-insta-go>Instagramに投稿する</button>
        <p class="insta-msg" data-insta-msg aria-live="polite"></p>
        <details class="insta-more">
          <summary>文章を確認・直す</summary>
          <textarea class="x-text" rows="10" data-insta-text>${esc(instaCaption(m, d))}</textarea>
        </details>
        <details class="insta-more">
          <summary>うまくいかないとき</summary>
          <div class="insta-actions">
            <button type="button" class="btn btn-ghost btn-small" data-insta-save>画像だけ保存</button>
            <button type="button" class="btn btn-ghost btn-small" data-insta-copy>文章だけコピー</button>
          </div>
        </details>
      </div>
    </div>
  </details>`;
  };
  return `
<section class="x-post insta-post" aria-labelledby="insta-post-h">
  <h2 id="insta-post-h">Instagram に「今日の1本」を投稿</h2>
  <ol class="insta-steps">
    <li>「<b>Instagramに投稿する</b>」を押す</li>
    <li>Instagram で画像を選んで進む（スマホは、出てきた一覧から Instagram を選ぶ）</li>
    <li>文章の欄を長押しして「<b>ペースト</b>」→ シェア</li>
  </ol>
  ${dayBox(days[0], 0)}
  <details class="insta-later">
    <summary>明日以降の分（6日分）</summary>
    ${days.slice(1).map((d, i) => dayBox(d, i + 1)).join("")}
  </details>
</section>`;
}

// くじ引き用の作品データ（/lottery.json）。トップページに埋め込むと重いので、くじを引くときに読み込む
export function lotteryJson(movies) {
  return memoized("lot", movies, () => JSON.stringify(movies.map(lotItem)));
}
function lotterySection(movies) {
  if (!movies.length) return "";
  const today = jstToday();
  const m = pickOfDay(movies, today.key);
  const it = lotItem(m);
  return `
<section class="lottery" data-lottery aria-labelledby="lot-h">
  <div class="lot-poster" data-lot-poster>${poster(m)}</div>
  <div class="lot-body">
    <p class="lot-label"><span id="lot-h" data-lot-label>今日の1本</span><small data-lot-date>${today.m}月${today.day}日（${today.w}）</small></p>
    <h2 class="lot-title"><a href="${href(m)}" data-lot-link>${esc(it.title)}</a></h2>
    <p class="lot-meta" data-lot-meta>${esc(it.year)}年${it.director ? `・監督 ${esc(it.director)}` : ""}${it.genres.length ? `・${it.genres.map(esc).join("／")}` : ""}</p>
    <p class="lot-story" data-lot-story>${esc(it.story || "あらすじはまだありません。")}</p>
    <div class="lot-actions">
      <button type="button" class="btn lot-draw" data-lot-draw>くじを引く</button>
      <a class="btn btn-ghost btn-small" href="${href(m)}" data-lot-go>作品ページへ</a>
    </div>
    <div class="lot-from" role="group" aria-label="くじを引く棚">
      <button type="button" class="chip" data-lot-from="all" aria-pressed="true">全部の棚から</button>
      <button type="button" class="chip" data-lot-from="want" aria-pressed="false">マイ棚の「観たい」から</button>
    </div>
    <p class="hint lot-msg" data-lot-msg aria-live="polite"></p>
  </div>
</section>`;
}

function trendingSection(movies, counts, trending) {
  const seen = trending.seen ?? [];
  const want = new Set([...trending.map((t) => t.slug), ...seen.map((t) => t.slug)]);
  const bySlug = Object.fromEntries(movies.filter((m) => want.has(m.slug)).map((m) => [m.slug, m]));
  const chatItems = trending.filter((t) => bySlug[t.slug]).map((t) => {
    const m = bySlug[t.slug];
    const body = String(t.last?.body ?? "");
    const said = /^※?ネタバレ/.test(body) ? "※ネタバレを含む書き込み" : (body.length > 40 ? `${body.slice(0, 39)}…` : body);
    return `<div class="trend-item">
      ${card(m, counts)}
      <a class="trend-bubble" href="${href(m)}#chat">
        <span class="trend-count">${t.days}日で <b>${t.n}</b> 件の書き込み</span>
        ${said ? `<span class="trend-said"><b>${esc(t.last?.name ?? "")}</b>「${esc(said)}」</span>` : ""}
      </a>
    </div>`;
  });
  const seenItems = seen.filter((t) => bySlug[t.slug]).slice(0, 4).map((t) => `<div class="trend-item">
      ${card(bySlug[t.slug], counts)}
      <a class="trend-bubble" href="${href(bySlug[t.slug])}"><span class="trend-count">「観た」が <b>${t.n}</b> 人</span></a>
    </div>`);
  if (!chatItems.length && !seenItems.length) return "";
  const tabs = [["chat", "書き込みが多い順", chatItems], ["seen", "「観た」が多い順", seenItems]].filter((t) => t[2].length);
  return `
<section class="trending" aria-labelledby="trend-h" data-trend>
  <div class="community-head index-head">
    <h2 class="index-title" id="trend-h">いま語られている作品</h2>
    ${tabs.length > 1 ? `<div class="chips trend-tabs" role="group" aria-label="並べ方">${tabs.map(([k, label], i) => `<button type="button" class="chip" data-trend-tab="${k}" aria-pressed="${i === 0}">${label}</button>`).join("")}</div>`
      : `<span class="hint">${tabs[0][1]}</span>`}
  </div>
  ${tabs.map(([k, , items], i) => `<div class="grid" data-more="6" data-trend-panel="${k}"${i ? " hidden" : ""}>${items.join("")}</div>`).join("")}
</section>`;
}

// ---------- ヘッダーの看板キャラ：カウンターの向こうで働く店員（オリジナルキャラクター） ----------
// 来るたびに、ちがう店員が働いている（どの店員かは <head> の小さなスクリプトが決める）
const KEEPERS = [
  ["管理人", `
    <!-- からだ：ランニングシャツとお腹 -->
    <path d="M96 120 Q98 86 128 80 L174 80 Q204 86 206 120 Z" fill="#f0c09a"/>
    <path d="M118 120 Q112 98 126 82 Q151 96 176 82 Q190 98 184 120 Z" fill="#f7f7f2"/>
    <ellipse cx="151" cy="112" rx="40" ry="16" fill="#f7f7f2"/>
    <path d="M140 94 Q151 99 162 94" fill="none" stroke-width="1.6"/>
    <!-- 頭（大きめのギャグマンガ顔） -->
    <ellipse cx="114" cy="50" rx="6" ry="9" fill="#f0c09a"/>
    <ellipse cx="188" cy="50" rx="6" ry="9" fill="#f0c09a"/>
    <path d="M114 34 Q114 8 151 8 Q188 8 188 34 L190 58 Q190 88 151 88 Q112 88 112 58 Z" fill="#f0c09a"/>
    <path d="M114 36 Q112 8 151 7 Q190 8 188 36 L184 26 L118 26 Z" fill="#26222e"/>
    <path d="M118 26 H184" stroke-width="2"/>
    <path d="M116 62 Q118 86 151 88 Q184 86 186 62 Q176 72 151 72 Q126 72 116 62 Z" fill="#7f8fb8" fill-opacity=".55" stroke="none"/>
    <path d="M124 36 L144 39 M158 39 L178 36" stroke-width="5"/>
    <circle cx="136" cy="48" r="10" fill="#fff" fill-opacity=".35" stroke-width="3"/>
    <circle cx="166" cy="48" r="10" fill="#fff" fill-opacity=".35" stroke-width="3"/>
    <path d="M146 48 H156 M126 46 L115 44 M176 46 L187 44" fill="none" stroke-width="2.4"/>
    <circle cx="136" cy="49" r="2.4" fill="#120c20" stroke="none"/><circle cx="166" cy="49" r="2.4" fill="#120c20" stroke="none"/>
    <circle cx="151" cy="60" r="5.5" fill="#f5a98a" stroke-width="2.2"/>
    <path d="M131 68 Q151 92 171 68 Z" fill="#7a2228"/>
    <path d="M133 69 H169 L166 74 H136 Z" fill="#fff" stroke-width="1.8"/>
    <path d="M144 82 Q151 86 158 82" stroke="#e86a78" stroke-width="3" fill="none"/>
    <path d="M192 30 Q197 37 194 41 Q189 41 189 37 Q189 34 192 30 Z" fill="#9fe3ff" stroke-width="1.6"/>
    <path d="M100 26 L94 22 M98 38 L90 38 M200 20 L206 14" stroke="#f6d743" stroke-width="2.4"/>
`],
  ["ニット帽の学生バイト", `
    <path d="M100 120 Q102 86 132 80 L170 80 Q200 86 202 120 Z" fill="#8a8fa3"/>
    <path d="M124 80 Q151 98 178 80 L172 74 Q151 88 130 74 Z" fill="#6f7488"/>
    <path d="M141 88 L139 102 M161 88 L163 102" stroke="#f4eefc" stroke-width="2"/>
    <rect x="138" y="70" width="26" height="12" fill="#f3c9a4"/>
    <ellipse cx="120" cy="54" rx="5" ry="8" fill="#f3c9a4"/><ellipse cx="182" cy="54" rx="5" ry="8" fill="#f3c9a4"/>
    <ellipse cx="151" cy="50" rx="32" ry="36" fill="#f3c9a4"/>
    <path d="M120 40 L127 54 L134 42 L142 55 L150 42 L158 55 L166 42 L174 53 L182 40 Z" fill="#4a3424"/>
    <path d="M117 40 Q117 4 151 4 Q185 4 185 40 Z" fill="#e8a33d"/>
    <rect x="114" y="30" width="74" height="13" rx="4" fill="#d38a26"/>
    <path d="M124 31 V42 M134 31 V42 M144 31 V42 M154 31 V42 M164 31 V42 M174 31 V42" stroke-width="1.4"/>
    <path d="M133 58 H147 M155 58 H169" stroke-width="2.6"/>
    <circle cx="140" cy="61" r="2.2" fill="#120c20" stroke="none"/><circle cx="162" cy="61" r="2.2" fill="#120c20" stroke="none"/>
    <path d="M151 63 Q147 69 152 70" fill="none" stroke-width="1.8"/>
    <path d="M146 76 Q151 74 156 76" fill="none" stroke-width="2"/>
    <path d="M183 60 Q186 74 176 90" fill="none" stroke="#f4eefc" stroke-width="1.8"/>
    <text x="196" y="30" font-family="'Permanent Marker', sans-serif" font-size="12" fill="#c9bde6" stroke="none">z z</text>`],
  ["まじめな女の子", `
    <path d="M112 86 Q108 18 151 12 Q194 18 190 86 Z" fill="#1d1a24"/>
    <path d="M104 120 Q106 88 134 82 L168 82 Q196 88 198 120 Z" fill="#2f3a66"/>
    <path d="M136 82 L151 98 L166 82 Z" fill="#fff"/>
    <path d="M146 96 L151 92 L156 96 L151 100 Z" fill="#c8323c" stroke-width="1.6"/>
    <rect x="140" y="72" width="22" height="12" fill="#f6d2b8"/>
    <ellipse cx="151" cy="52" rx="30" ry="34" fill="#f6d2b8"/>
    <path d="M121 46 L121 32 Q130 14 151 14 Q172 14 181 32 L181 46 Z" fill="#1d1a24"/>
    <path d="M121 40 L117 80 L127 80 L126 44 Z M181 40 L185 80 L175 80 L176 44 Z" fill="#1d1a24"/>
    <rect x="166" y="22" width="12" height="4" rx="1.5" fill="#f6d743" stroke-width="1.4" transform="rotate(-20 172 24)"/>
    <circle cx="141" cy="57" r="8" fill="#fff" fill-opacity=".3" stroke-width="1.8"/><circle cx="161" cy="57" r="8" fill="#fff" fill-opacity=".3" stroke-width="1.8"/>
    <path d="M149 57 H153" stroke-width="1.6"/>
    <circle cx="141" cy="58" r="1.9" fill="#120c20" stroke="none"/><circle cx="161" cy="58" r="1.9" fill="#120c20" stroke="none"/>
    <ellipse cx="133" cy="68" rx="5" ry="3" fill="#ff8cc0" fill-opacity=".55" stroke="none"/><ellipse cx="169" cy="68" rx="5" ry="3" fill="#ff8cc0" fill-opacity=".55" stroke="none"/>
    <path d="M147 74 Q151 77 155 74" fill="none" stroke-width="1.8"/>`],
  ["バンドマン", `
    <path d="M116 50 Q112 6 151 6 Q192 6 188 50 L194 98 L178 98 L178 62 L124 62 L124 98 L108 98 Z" fill="#2a2232"/>
    <path d="M98 120 Q100 84 130 78 L172 78 Q202 84 204 120 Z" fill="#1b1b22"/>
    <path d="M136 80 L151 100 L166 80 Z" fill="#c8323c"/>
    <path d="M130 78 L146 104 L140 120 M172 78 L156 104 L162 120" fill="none" stroke="#4a4454" stroke-width="2"/>
    <circle cx="112" cy="94" r="2" fill="#c9c9d6" stroke="none"/><circle cx="118" cy="88" r="2" fill="#c9c9d6" stroke="none"/><circle cx="190" cy="94" r="2" fill="#c9c9d6" stroke="none"/><circle cx="184" cy="88" r="2" fill="#c9c9d6" stroke="none"/>
    <path d="M146 92 L156 92 L151 101 Z" fill="#f6d743" stroke-width="1.4"/>
    <rect x="140" y="70" width="22" height="12" fill="#efc3a0"/>
    <ellipse cx="151" cy="50" rx="30" ry="35" fill="#efc3a0"/>
    <path d="M118 44 Q120 8 151 8 Q184 8 184 46 Q172 30 160 34 Q150 52 134 64 Q132 46 118 44 Z" fill="#2a2232"/>
    <path d="M163 12 Q150 30 140 58" fill="none" stroke="#ff4f9a" stroke-width="3"/>
    <path d="M158 55 L170 53" stroke-width="2.6"/>
    <circle cx="165" cy="57" r="2.2" fill="#120c20" stroke="none"/>
    <path d="M147 73 Q155 75 161 69" fill="none" stroke-width="2"/>
    <circle cx="181" cy="64" r="3" fill="none" stroke="#c9c9d6" stroke-width="1.6"/>`],
  ["感じのいいおばさん", `
    <path d="M98 120 Q100 86 130 80 L172 80 Q202 86 204 120 Z" fill="#b9a3e3"/>
    <path d="M124 92 L178 92 L184 120 L118 120 Z" fill="#ff9fc4"/>
    <path d="M126 92 L134 80 M176 92 L168 80" stroke-width="2"/>
    <circle cx="136" cy="104" r="2.4" fill="#fff" stroke="none"/><circle cx="160" cy="110" r="2.4" fill="#fff" stroke="none"/><circle cx="172" cy="100" r="2.4" fill="#fff" stroke="none"/>
    <rect x="139" y="72" width="24" height="12" fill="#f2c4a2"/>
    <g fill="#7a4a3a"><circle cx="121" cy="42" r="10"/><circle cx="127" cy="25" r="11"/><circle cx="142" cy="14" r="11"/><circle cx="159" cy="13" r="11"/><circle cx="174" cy="21" r="11"/><circle cx="182" cy="38" r="10"/><circle cx="185" cy="54" r="8"/><circle cx="117" cy="56" r="8"/></g>
    <ellipse cx="151" cy="52" rx="33" ry="35" fill="#f2c4a2"/>
    <g fill="#7a4a3a"><circle cx="137" cy="25" r="8"/><circle cx="151" cy="22" r="8"/><circle cx="165" cy="25" r="8"/></g>
    <path d="M134 55 Q140 49 146 55 M156 55 Q162 49 168 55" fill="none" stroke-width="2.6"/>
    <circle cx="132" cy="65" r="5" fill="#ff8cc0" fill-opacity=".6" stroke="none"/><circle cx="170" cy="65" r="5" fill="#ff8cc0" fill-opacity=".6" stroke="none"/>
    <path d="M151 58 Q148 64 152 65" fill="none" stroke-width="1.8"/>
    <path d="M141 70 Q151 84 161 70 Z" fill="#7a2228" stroke-width="2.2"/>
    <circle cx="119" cy="64" r="2.6" fill="#fff" stroke-width="1.2"/><circle cx="183" cy="64" r="2.6" fill="#fff" stroke-width="1.2"/>`],
  // レア店員：365回に1回だけ働いている赤ちゃん（カウンターにやっと届く）
  ["レア店員・赤ちゃん", `
    <path d="M126 104 Q128 88 151 86 Q174 88 176 104 Z" fill="#fff" stroke-width="2.2"/>
    <path d="M131 98 Q151 106 171 98" fill="none" stroke="#ff4f9a" stroke-width="2"/>
    <ellipse cx="122" cy="66" rx="5" ry="7" fill="#ffd9c0"/><ellipse cx="180" cy="66" rx="5" ry="7" fill="#ffd9c0"/>
    <ellipse cx="151" cy="64" rx="30" ry="27" fill="#ffd9c0"/>
    <path d="M150 38 Q143 28 152 25 Q160 25 157 32" fill="none" stroke-width="2.4"/>
    <circle cx="139" cy="64" r="4.2" fill="#120c20" stroke="none"/><circle cx="163" cy="64" r="4.2" fill="#120c20" stroke="none"/>
    <circle cx="140.5" cy="62.5" r="1.4" fill="#fff" stroke="none"/><circle cx="164.5" cy="62.5" r="1.4" fill="#fff" stroke="none"/>
    <circle cx="131" cy="73" r="5" fill="#ff8cc0" fill-opacity=".6" stroke="none"/><circle cx="171" cy="73" r="5" fill="#ff8cc0" fill-opacity=".6" stroke="none"/>
    <ellipse cx="151" cy="78" rx="9" ry="5" fill="#ff9fc4" stroke-width="2"/>
    <circle cx="151" cy="83" r="5" fill="none" stroke="#3fd0c9" stroke-width="2.6"/>
    <circle cx="131" cy="99" r="6" fill="#ffd9c0"/><circle cx="171" cy="99" r="6" fill="#ffd9c0"/>
    <text x="190" y="44" font-family="'Dela Gothic One', sans-serif" font-size="13" fill="#f6d743" stroke="none" transform="rotate(10 190 44)">バブー</text>
    <text x="96" y="30" font-family="'Permanent Marker', sans-serif" font-size="11" fill="#ff4f9a" stroke="none" transform="rotate(-10 96 30)">RARE!</text>
    <path d="M116 44 l3 -7 l3 7 l-7 -4 h8 Z M186 72 l2 -5 l2 5 l-5 -3 h6 Z" fill="#f6d743" stroke="none"/>`],
  // 13日の金曜日だけ：ホッケーマスクをかぶって働く店長（カレンダーで決まる。オリジナルデザイン）
  ["13日の金曜日の店長", `
    <path d="M96 120 Q98 86 128 80 L174 80 Q204 86 206 120 Z" fill="#f0c09a"/>
    <path d="M118 120 Q112 98 126 82 Q151 96 176 82 Q190 98 184 120 Z" fill="#3a3346"/>
    <ellipse cx="151" cy="112" rx="40" ry="16" fill="#3a3346"/>
    <rect x="128" y="86" width="22" height="11" rx="2" fill="#fff" stroke-width="1.6"/>
    <text x="139" y="94.5" text-anchor="middle" font-family="'Noto Sans JP', sans-serif" font-weight="700" font-size="8" fill="#120c20" stroke="none">店長</text>
    <ellipse cx="114" cy="50" rx="6" ry="9" fill="#f0c09a"/>
    <ellipse cx="188" cy="50" rx="6" ry="9" fill="#f0c09a"/>
    <path d="M114 34 Q114 8 151 8 Q188 8 188 34 L190 58 Q190 88 151 88 Q112 88 112 58 Z" fill="#f0c09a"/>
    <path d="M114 36 Q112 8 151 7 Q190 8 188 36 L184 26 L118 26 Z" fill="#26222e"/>
    <path d="M113 44 Q151 36 189 44" fill="none" stroke="#5a5266" stroke-width="3"/>
    <path d="M151 12 Q124 12 120 40 Q118 72 132 82 Q151 92 170 82 Q184 72 182 40 Q178 12 151 12 Z" fill="#f4f1e6"/>
    <path d="M131 20 Q140 15 147 17" fill="none" stroke="#fff" stroke-width="2.4"/>
    <path d="M128 44 Q137 38 145 45 Q137 52 128 44 Z" fill="#120c20" stroke-width="2"/>
    <path d="M157 45 Q165 38 174 44 Q165 52 157 45 Z" fill="#120c20" stroke-width="2"/>
    <circle cx="137" cy="45" r="1.6" fill="#ffe14a" stroke="none"/><circle cx="165" cy="45" r="1.6" fill="#ffe14a" stroke="none"/>
    <g fill="#120c20" stroke="none">
      <circle cx="140" cy="27" r="1.8"/><circle cx="151" cy="24" r="1.8"/><circle cx="162" cy="27" r="1.8"/>
      <circle cx="151" cy="34" r="1.8"/>
      <circle cx="144" cy="60" r="1.8"/><circle cx="158" cy="60" r="1.8"/><circle cx="151" cy="64" r="1.8"/>
      <circle cx="139" cy="70" r="1.8"/><circle cx="151" cy="73" r="1.8"/><circle cx="163" cy="70" r="1.8"/>
      <circle cx="145" cy="79" r="1.8"/><circle cx="157" cy="79" r="1.8"/>
    </g>
    <path d="M149 50 L151 56 L153 50" fill="none" stroke-width="1.6"/>
    <text x="196" y="40" font-family="'Dela Gothic One', sans-serif" font-size="12" fill="#e8262d" stroke="none" transform="rotate(10 196 40)">FRI.13</text>
    <path d="M104 30 l3 -6 l3 6 l-6 -3 h7 Z" fill="#c9bde6" stroke="none"/>`],
  // 10月最後の週（25〜31日）だけ：動く死体の店員（ハロウィン。オリジナルデザイン）
  ["ハロウィン週の店員・動く死体", `
    <path d="M100 120 Q102 86 132 80 L170 80 Q200 86 202 120 Z" fill="#6c5a86"/>
    <path d="M132 80 L140 92 L146 84 L151 96 L157 84 L163 92 L170 80" fill="#9fc48a" stroke-width="2"/>
    <path d="M110 104 L118 98 L114 112 M186 96 L192 106 L182 104" fill="none" stroke="#3a2f4a" stroke-width="2"/>
    <rect x="148" y="86" width="22" height="11" rx="2" fill="#fff" stroke-width="1.6" transform="rotate(14 159 91)"/>
    <text x="159" y="94.5" text-anchor="middle" font-family="'Noto Sans JP', sans-serif" font-weight="700" font-size="8" fill="#120c20" stroke="none" transform="rotate(14 159 91)">店員</text>
    <rect x="140" y="70" width="22" height="12" fill="#9fc48a"/>
    <ellipse cx="120" cy="54" rx="5" ry="8" fill="#9fc48a"/><ellipse cx="182" cy="56" rx="5" ry="7" fill="#9fc48a"/>
    <path d="M121 40 Q120 14 151 12 Q182 14 181 40 L183 62 Q182 86 151 86 Q120 86 119 62 Z" fill="#9fc48a"/>
    <path d="M119 44 Q112 22 126 14 L128 4 L138 12 L146 0 L152 10 L162 2 L166 12 L178 6 L178 18 Q190 26 183 44 Q176 30 166 34 Q156 24 146 32 Q134 26 126 36 Z" fill="#4a3a5c"/>
    <path d="M126 22 L184 34" stroke="#f4f1e6" stroke-width="7"/>
    <path d="M126 22 L184 34" stroke="#d9d3c2" stroke-width="1.2"/>
    <path d="M160 44 L176 47 M164 41 L163 48 M170 42 L169 49" fill="none" stroke="#3a2f4a" stroke-width="1.8"/>
    <circle cx="138" cy="54" r="9" fill="#fffbe6" stroke-width="2.2"/>
    <circle cx="140" cy="56" r="2.2" fill="#120c20" stroke="none"/>
    <path d="M160 52 L170 60 M170 52 L160 60" stroke-width="2.6"/>
    <path d="M151 60 Q148 66 153 67" fill="none" stroke-width="1.8"/>
    <path d="M136 74 L142 71 L148 75 L154 71 L160 75 L166 72" fill="none" stroke-width="2.2"/>
    <path d="M147 74 L149 79 L151 74 Z" fill="#fff" stroke-width="1.2"/>
    <ellipse cx="130" cy="66" rx="5" ry="3" fill="#6f9a5c" fill-opacity=".7" stroke="none"/>
    <ellipse cx="128" cy="100" rx="11" ry="6" fill="#9fc48a"/>
    <path d="M120 98 L116 92 M126 96 L124 89 M132 96 L132 89" stroke-width="2"/>
    <ellipse cx="180" cy="100" rx="11" ry="6" fill="#9fc48a"/>
    <path d="M174 96 L172 89 M180 95 L180 88 M186 96 L188 89" stroke-width="2"/>
    <text x="194" y="30" font-family="'Dela Gothic One', sans-serif" font-size="12" fill="#b6f27a" stroke="none" transform="rotate(10 194 30)">ウ〜…</text>
    <g transform="translate(86 83)">
      <path d="M10 2 Q12 -4 15 -3" fill="none" stroke="#3b4a36" stroke-width="2.4"/>
      <ellipse cx="12" cy="10" rx="12" ry="9" fill="#ff8a1f"/>
      <path d="M12 2 V18 M5 4 Q2 10 5 17 M19 4 Q22 10 19 17" fill="none" stroke="#b85a0a" stroke-width="1.4"/>
      <path d="M6 8 L9 5 L10 9 Z M14 9 L15 5 L18 8 Z" fill="#120c20" stroke="none"/>
      <path d="M6 12 Q12 17 18 12 L15 13 L12 12 L9 13 Z" fill="#120c20" stroke="none"/>
    </g>`],
];
// ふつうの店員は最初の5人。6人目（5番）がレア店員の赤ちゃん、7人目（6番）が13日の金曜日の店長、8人目（7番）が10月最後の週の動く死体
export const KEEPER_COUNT = 5;
export const RARE_KEEPER = 5;
export const FRIDAY13_KEEPER = 6;
export const HALLOWEEN_KEEPER = 7;
function shopKeeper() {
  return `<svg class="hd-keeper" viewBox="0 0 250 120" role="img" aria-label="ネオン看板「VIDEO」の横で、カウンターの向こうで働く店員">
  <defs><filter id="kp-glow" x="-40%" y="-60%" width="180%" height="220%"><feGaussianBlur stdDeviation="2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
  <g>
    <path d="M18 14 V2 M62 14 V2" stroke="#c9bde6" stroke-width="1.5"/>
    <rect x="6" y="14" width="68" height="50" rx="6" fill="#120c20" stroke="#000" stroke-width="2"/>
    <g filter="url(#kp-glow)">
      <rect x="11" y="19" width="58" height="40" rx="4" fill="none" stroke="#3fd0c9" stroke-width="2"/>
      <text x="40" y="42" text-anchor="middle" font-family="'Permanent Marker', sans-serif" font-size="17" fill="#ffd1e6" stroke="#ff4f9a" stroke-width="1.2" paint-order="stroke">VIDEO</text>
      <text x="40" y="54" text-anchor="middle" font-family="'Permanent Marker', sans-serif" font-size="9" fill="#c9fffb">OPEN</text>
    </g>
  </g>
  ${KEEPERS.map(([name, art], i) => `<g class="kp kp-${i}" stroke="#120c20" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"><title>${esc(name)}</title>${art}</g>`).join("\n  ")}
  <!-- カウンター -->
  <g stroke="#120c20" stroke-width="2.6" stroke-linejoin="round">
    <rect x="80" y="100" width="168" height="10" rx="2" fill="#ff4f9a"/>
    <rect x="86" y="110" width="156" height="12" fill="#3fd0c9"/>
    <g class="kp-hand"><ellipse cx="116" cy="100" rx="11" ry="6" fill="#f0c09a"/></g>
    <g transform="rotate(-8 214 88)">
      <rect x="188" y="80" width="50" height="17" rx="2" fill="#1b1b22"/>
      <rect x="195" y="84" width="28" height="8" fill="#f6d743" stroke-width="1.6"/>
    </g>
    <g class="kp-hand"><ellipse cx="194" cy="99" rx="11" ry="6" fill="#f0c09a"/></g>
  </g>
</svg>`;
}

// トップの看板：「・」の前は小さな手書き風サブキャッチ、後ろはビタミンカラーの大きな店名
function heroTagline(text) {
  const i = String(text).indexOf("・");
  if (i < 0) return `<p class="page-title" style="margin-bottom:2px">${esc(text)}</p>`;
  const sub = text.slice(0, i), main = text.slice(i + 1);
  const chars = [...main].map((c, n) => `<span style="--c:var(--vc${n % 5})">${esc(c)}</span>`).join("");
  return `<p class="hero-sub">${esc(sub)}</p>
    <p class="hero-main">${chars}</p>`;
}

// ---------- トップの仮画面（案1：背表紙の棚／案2：小さなアイコン）。押すと作品の情報が開く ----------
const MOCK_COUNT = 60;
function peekData(list) {
  const d = Object.fromEntries(list.map((m) => {
    const syn = String(m.synopsis || "").split("\n")[0];
    return [m.slug, { t: m.title, st: cardTitle(m), y: m.year, c: m.country || "", r: m.runtime || "", d: m.director || "", a: (m.cast ?? []).slice(0, 2).join("、"),
      g: (m.genres ?? []).join("・"), s: syn.length > 90 ? `${syn.slice(0, 88)}…` : syn, p: m.photo || "", h: Number(m.hue) || 0, u: href(m) }];
  }));
  return `<script type="application/json" id="peek-data">${JSON.stringify(d).replace(/</g, "\\u003c")}</script>`;
}
const PEEK_DIALOG = `<dialog class="peek" id="peek" aria-labelledby="peek-t">
  <div class="peek-body">
    <div class="peek-poster" id="peek-poster"></div>
    <div class="peek-info">
      <p class="peek-title" id="peek-t"></p>
      <p class="peek-meta" id="peek-meta"></p>
      <dl class="peek-people" id="peek-people"></dl>
    </div>
  </div>
  <p class="peek-syn" id="peek-syn"></p>
  <div class="peek-actions"><a class="btn" id="peek-go" href="#">作品ページを見る</a><button type="button" class="btn btn-ghost" data-peek-close>閉じる</button></div>
</dialog>`;
function compactShelf(list, mode) {
  const items = list.map((m) => mode === "spine"
    ? `<button type="button" class="spine${m.photo ? " has-photo" : ""}" data-peek="${esc(m.slug)}" style="--h:${Number(m.hue) || 0}">${m.photo ? `<span class="spine-photo"><img src="${esc(m.photo)}" alt="" loading="lazy" decoding="async"></span>` : ""}<span class="spine-title${[...cardTitle(m)].length > (m.photo ? 6 : 10) ? " is-long" : ""}">${esc(cardTitle(m))}</span><span class="spine-year">${esc(m.year)}</span><span class="spine-label">S.S.B</span></button>`
    : `<button type="button" class="icon-item" data-peek="${esc(m.slug)}" aria-label="${esc(m.title)}（${esc(m.year)}）">${poster(m, "poster-mini")}</button>`).join("");
  return `<div class="${mode === "spine" ? "spine-shelf" : "icon-grid"}">${items}</div>
${peekData(list)}
${PEEK_DIALOG}
<script>(()=>{const D=JSON.parse(document.getElementById("peek-data").textContent),dl=document.getElementById("peek"),$=i=>document.getElementById(i),e=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"})[c]);
document.addEventListener("click",ev=>{const b=ev.target.closest("[data-peek]");if(b){const m=D[b.dataset.peek];if(!m)return;
$("peek-poster").innerHTML='<div class="poster'+(m.p?' has-photo':'')+'" style="--h:'+m.h+'">'+(m.p?'<img class="poster-img" src="'+e(m.p)+'" alt="">':'')+'<span class="poster-title">'+e(m.st||m.t)+'</span><span class="poster-year">'+m.y+'</span></div>';
$("peek-t").textContent=m.t;$("peek-meta").textContent=[m.y+"年",m.c,m.r?m.r+"分":"",m.g].filter(Boolean).join("／");
$("peek-people").innerHTML=(m.d?'<div><dt>監督</dt><dd>'+e(m.d)+'</dd></div>':'')+(m.a?'<div><dt>主演</dt><dd>'+e(m.a)+'</dd></div>':'');
$("peek-syn").textContent=m.s;$("peek-go").href=m.u;dl.showModal();return}
if(ev.target.closest("[data-peek-close]")||ev.target===dl)dl.close()})})();</script>`;
}

// トップの入口：「探す」「遊ぶ」「語る」の3つだけを最初に見せる
const DOORS = [
  { n: 1, key: "探す", title: "観る映画を探す", pitch: "今夜の1本が決まらない人へ", go: ["#find", "今日の1本を引く"], subs: [["/picks.html", "迷ったらこの10本"], ["/list.html", "作品名で探す"]] },
  { n: 2, key: "遊ぶ", title: "クイズで遊ぶ", pitch: "あの場面、覚えてる？", go: ["/quiz.html?start=daily", "今日の5問に挑戦"], subs: [["/quiz.html", "クイズ一覧"], ["/ranking.html", "ランキング"]] },
  { n: 3, key: "語る", title: "映画を語る", pitch: "好きな映画を好き勝手に", go: ["/question.html", "今月の質問に答える"], subs: [["/posts.html", "みんなの投稿"], ["/my.html", "マイ棚を作る"]] },
];
function homeDoors() {
  return `
<section class="doors" aria-labelledby="doors-h">
  <h2 class="doors-title" id="doors-h">今日は何して遊ぶ？</h2>
  <div class="doors-grid">${DOORS.map((d) => `
    <div class="door door-${d.n}">
      <p class="door-key"><span class="door-n">${d.n}</span>${esc(d.key)}</p>
      <h3 class="door-title">${esc(d.title)}</h3>
      <p class="door-pitch">${esc(d.pitch)}</p>
      <a class="btn door-go" href="${d.go[0]}">${esc(d.go[1])}</a>
      <p class="door-subs">${d.subs.map(([h, l]) => `<a href="${h}">${esc(l)} ›</a>`).join("")}</p>
    </div>`).join("")}
  </div>
</section>`;
}
const groupHead = (n, key, sub) => `<p class="group-head"><span class="door-n">${n}</span><b>${esc(key)}</b><span>${esc(sub)}</span></p>`;
// ---------- 今月の映画好きへの質問（毎月1テーマ。作品を超えて語り合うコーナー） ----------
const monthLabel = (month) => `${Number(month.slice(0, 4))}年${Number(month.slice(5))}月`;
function questionCard() {
  const q = questionOf(jstMonth());
  if (!q) return "";
  return `
<section class="qa-card" aria-labelledby="qa-card-h">
  <p class="qa-label">${monthLabel(q.month)}の映画好きへの質問</p>
  <h2 class="qa-q" id="qa-card-h"><a href="/question.html">${esc(q.q)}</a></h2>
  <p class="qa-hint">${esc(q.hint)}</p>
  <a class="btn" href="/question.html">みんなの答えを見る・答える</a>
</section>`;
}
export function questionPage(month, movies) {
  const q = questionOf(month);
  if (!q || month > jstMonth()) return null;
  const open = month === jstMonth();
  const path = open ? "/question.html" : `/question/${month}.html`;
  const body = `
<p class="section-label">${monthLabel(month)}の映画好きへの質問</p>
<h1 class="page-title qa-title">${esc(q.q)}</h1>
<p class="lead">${esc(q.hint)}</p>
<p class="hint">毎月1日に新しい質問に変わります。作品はひとつに限らず、思い出や好きな理由も自由にどうぞ。共感した答えには「わかる！」を押してください。</p>
${shareBar(`${config.siteUrl}${path}`, `${monthLabel(month)}の映画好きへの質問「${q.q}」みんなの答えは？｜${config.siteName}`, "この質問をシェア")}
<div class="qa" data-qa data-month="${esc(month)}" data-open="${open ? "1" : ""}">
  ${open ? `<form class="post-form qa-form" data-qa-form>
    <h2 class="movie-sub">答える</h2>
    <label class="field"><span>お名前（任意・20文字まで）</span><input type="text" name="name" maxlength="20" placeholder="名無しの映画好き" autocomplete="nickname"></label>
    <div class="field qa-movie">
      <span>作品（任意・作品名で探して選ぶ）</span>
      <div data-qa-picked hidden></div>
      <input type="search" data-qa-search placeholder="作品名を入れてください" autocomplete="off">
      <ul class="rg-suggest" data-qa-suggest></ul>
    </div>
    <label class="field"><span>答え（300文字まで）</span><textarea name="body" maxlength="300" rows="4" required placeholder="例：〇〇のラスト、主人公が振り返る場面。何度観ても…"></textarea></label>
    <input type="text" name="website" class="sr-only" tabindex="-1" autocomplete="off" aria-hidden="true">
    <p class="hint">ネタバレを含むときは「※ネタバレ」から書き始めてください。URLは書けません。</p>
    <button class="btn" type="submit">答えを送る</button>
    <p class="hint" data-qa-msg aria-live="polite"></p>
  </form>` : `<p class="notice">この質問は締め切りました。<a href="/question.html">今月の質問</a>に答えてみてください。</p>`}
  <section class="qa-top" data-qa-top hidden><h2 class="movie-sub">みんなが挙げた作品</h2><div class="mood-chips" data-qa-top-list></div></section>
  <section class="qa-answers">
    <div class="qa-answers-head"><h2 class="movie-sub">みんなの答え <small data-qa-count></small></h2>
      <div class="chips" role="group" aria-label="並べ方"><button type="button" class="chip" data-qa-sort="new" aria-pressed="true">新しい順</button><button type="button" class="chip" data-qa-sort="likes" aria-pressed="false">「わかる！」順</button></div></div>
    <div data-qa-list><p class="hint">読み込んでいます…</p></div>
  </section>
</div>
<section class="group"><h2 class="group-title">これまでの質問</h2>
  <ul class="qa-past">${qaMonths().map((mo) => `<li><a href="${mo === jstMonth() ? "/question.html" : `/question/${mo}.html`}"${mo === month ? ' aria-current="page"' : ""}><span>${monthLabel(mo)}</span>${esc(questionOf(mo).q)}</a></li>`).join("")}</ul>
</section>`;
  return layout({ ogImage: { src: `/og/page-question-${q.idx}.jpg`, w: 1200, h: 630, alt: q.q }, title: `${q.q}（${monthLabel(month)}の映画好きへの質問）`, path, description: `${monthLabel(month)}の映画好きへの質問「${q.q}」。みんなの答えと、挙げられた作品。`, body, side: sidebar(movies), current: "/posts.html",
    head: `\n<script src="/qa.js" defer></script>` });
}
export function indexPage(movies, counts, trending = [], mode = "", shelfId = "") {
  const newest = mode ? [...movies].sort((a, b) => { const x = String(a.added), y = String(b.added); return x < y ? 1 : x > y ? -1 : 0; }).slice(0, MOCK_COUNT) : [];
  const mockBar = mode ? `<div class="mock-bar"><b>仮画面：${mode === "spine" ? "案1　背表紙の棚" : "案2　小さなアイコン"}</b>（いまは「新しく追加された作品」だけ切り替えています）
  <nav><a href="/mock/spine.html"${mode === "spine" ? ' aria-current="page"' : ""}>案1 背表紙</a><a href="/mock/icons.html"${mode === "icons" ? ' aria-current="page"' : ""}>案2 アイコン</a><a href="/mock/shelf.html">案3 店内の棚</a><a href="/">今のトップ</a></nav></div>` : "";
  const body = `${mockBar}
<section class="hero">
  <div class="hero-text">
    ${heroTagline(config.tagline)}
    <p class="sub-tagline">${esc(config.subTagline)}</p>
  </div>
</section>
${mode ? "" : homeDoors()}
<div class="home-group" id="find">
${groupHead(1, "探す", "今夜の1本を決める")}
${lotterySection(movies)}
${moodCorner(movies)}
${babyShelf(movies, counts)}
${friday13Shelf(movies, counts)}
${halloweenShelf(movies, counts)}
</div>
<div class="home-group" id="play">
${groupHead(2, "遊ぶ", "クイズで映画愛を試す")}
${mode ? "" : dailyQuizCard()}
${quizCorner()}
</div>
<div class="home-group" id="talk">
${groupHead(3, "語る", "好き勝手に語る")}
${mode ? "" : questionCard()}
${trendingSection(movies, counts, trending)}
<details class="house-rules">
  <summary class="house-rules-title">投稿のかんたんルール</summary>
  <ol>
    <li><b>作品ページは「事実」</b>：公開年・監督・主演・あらすじ・脚本・撮影・音楽・受賞歴など、客観的な情報を載せます。</li>
    <li><b>感想と点数は「語り場」へ</b>：点数はひとり1つ。みんなの点数の平均が、作品の点数になります。</li>
    <li><b>ネタバレは「※ネタバレ」から</b>書き始めてください。タップするまで隠れます。</li>
    <li><b>写真は自分で撮ったもの</b>か、引用・使用許可のルールを守ったものだけ。リンクは「リンクを紹介」から投稿できます。</li>
  </ol>
  <a href="/guidelines.html">投稿ガイドラインをくわしく読む ›</a>
</details>
</div>
${shopShelf(todaysShop(6), { note: "店員が選んだ映画グッズ・ソフトです（毎日入れ替え）。" })}
${mode ? `<div class="community-head index-head">
  <h1 class="index-title">新しく追加された作品</h1>
  <a class="btn btn-ghost btn-small" href="/list.html">すべての作品（${movies.length}本）</a>
</div>
<p class="hint">${mode === "spine" ? "背表紙を押すと、写真・監督・あらすじが出ます。最初の2段は、写真がある作品の見本です。" : "アイコンを押すと、写真・監督・あらすじが出ます。"}</p>${compactShelf(mode === "spine" ? [...movies.filter((m) => m.photo).slice(0, 16), ...newest] : newest, mode)}`
  : `<div class="community-head index-head store-head">
  <h1 class="index-title">店内の棚</h1>
  <a class="btn btn-ghost btn-small" href="/list.html">すべての作品（${movies.length}本）</a>
</div>
<p class="hint">いちばん手前は、今月日本で公開された作品の「新作の棚」です。「作品をさがす」から50音・公開年・ジャンルを選ぶか、作品名・監督名・出演者名で探すと、その棚まで歩いて行けます。</p>
${storeSection(movies, shelfId)}`}`;
  return layout({ current: mode ? "" : "/", path: mode ? `/mock/${mode}.html` : "/", description: config.intro, body, side: sidebar(movies), home: !mode,
    head: `\n<script src="/lottery.js" defer></script>${mode ? "" : `\n<script src="/shelf.js" defer></script>`}${mode ? `\n<meta name="robots" content="noindex, nofollow">` : ""}` });
}

const LIST_PER = 120;
const pageLink = (params, n) => {
  const q = new URLSearchParams(params);
  q.delete("page");
  if (Math.floor(n) > 1) q.set("page", String(Math.floor(n)));
  return `/list.html${q.toString() ? `?${q}` : ""}`;
};
// ページ送り（前へ・番号・次へ）。番号は前後2ページと最初・最後だけ出す
function pagerHtml(params, cur, pages) {
  if (pages <= 1) return "";
  const nums = [...new Set([1, cur - 2, cur - 1, cur, cur + 1, cur + 2, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  let prev = 0;
  const items = nums.map((n) => {
    const gap = n - prev > 1 ? `<span class="pager-gap">…</span>` : "";
    prev = n;
    return gap + (n === cur ? `<span class="chip pager-cur" aria-current="page">${n}</span>` : `<a class="chip" href="${esc(pageLink(params, n))}">${n}</a>`);
  }).join("");
  return `<nav class="chips pager" aria-label="ページ送り" style="margin:16px 0">${cur > 1 ? `<a class="chip" href="${esc(pageLink(params, cur - 1))}">‹ 前へ</a>` : ""}${items}${cur < pages ? `<a class="chip" href="${esc(pageLink(params, cur + 1))}">次へ ›</a>` : ""}</nav>`;
}

// 「今日の気分で探す」：作品の情報（時間・ジャンル・年・受賞歴・注意書き）から当てはまる作品を選ぶ
const hasNote = (m) => /描写があります/.test(m.synopsis ?? "");
const FEEL_GOOD = ["コメディ", "家族", "ミュージカル", "音楽"];
const FEEL_BAD = ["ホラー", "戦争", "犯罪", "サスペンス"];
const MOODS = {
  short: { label: "90分以内でサクッと観られる作品", chip: "90分以内でサクッと", test: (m) => m.runtime > 0 && m.runtime <= 90 },
  "2h": { label: "2時間以内で観られる作品", chip: "2時間以内で観たい", test: (m) => m.runtime > 0 && m.runtime <= 120 },
  feelgood: { label: "後味のいい作品（コメディ・家族・音楽）", chip: "後味のいい映画", test: (m) => (m.genres ?? []).some((g) => FEEL_GOOD.includes(g)) && !(m.genres ?? []).some((g) => FEEL_BAD.includes(g)) && !hasNote(m) },
  rental: { label: "レンタル全盛期（1980〜90年代）の作品", chip: "昔観たあの頃の映画", test: (m) => m.year >= 1980 && m.year <= 1999 },
  award: { label: "映画賞を受賞・ノミネートされた作品", chip: "賞を獲った傑作を発掘", test: (m) => (m.awards ?? []).length > 0 },
};
function moodCorner(movies = []) {
  const { todays, rest } = todaysPicks();
  const bySlug = new Map(movies.map((m) => [m.slug, m]));
  const card = (x) => {
    const ms = x.items.slice(0, 3).map((it) => bySlug.get(it.slug)).filter(Boolean);
    return `<li class="pc-item${inSeason(x) ? " is-season" : ""}"><a href="${pickHref(x)}">
      ${inSeason(x) ? `<span class="season-badge">いまの季節</span>` : ""}<b class="pc-title">${esc(x.title)}</b>
      <span class="pc-posters" aria-hidden="true">${ms.map((m) => poster(m)).join("")}</span>
      <span class="pc-more">選んだ理由つきで見る ›</span></a></li>`;
  };
  const row = (list, label) => `<ul class="pc-list" tabindex="0" aria-label="${label}">${list.map(card).join("")}</ul>`;
  return `
<section class="mood-corner" aria-labelledby="mood-h">
  <div class="community-head index-head">
    <h2 class="index-title" id="mood-h">迷ったらこの10本</h2>
    <span class="hint">選んだ理由つき。テーマは毎日入れ替わります</span>
  </div>
  ${row(todays, "今日の10本特集（横にスクロール）")}
  <details class="pick-more-themes">
    <summary>ほかのテーマも見る（${rest.length}）</summary>
    ${row(rest, "ほかの10本特集（横にスクロール）")}
    <div class="mood-chips"><a class="mood-chip" href="/picks.html">10本特集の一覧へ</a><a class="mood-chip" href="/regulars.html">常連さんの棚</a></div>
  </details>
</section>`;
}

// ---------- 選んだ理由つきの「10本特集」（data/picks.json） ----------
const pickHref = (x) => `/picks/${x.id}.html`;
// 季節の特集（months に今の月＝日本時間が入っているもの）を先頭に。季節外れの季節特集は後ろへ
const inSeason = (x) => (x.months ?? []).includes(jstToday().m);
// トップに出す4テーマ（日替わり）。今の季節の特集から1つ＋季節に関係ない特集から3つを、日付で順番に回す
const TODAY_PICKS = 4;
function todaysPicks() {
  const day = Math.floor(Date.parse(jstToday().key) / 86400000);
  const season = picks.filter(inSeason), always = picks.filter((x) => !x.months);
  const take = (arr, n, start) => Array.from({ length: Math.min(n, arr.length) }, (_, i) => arr[(start + i) % arr.length]);
  const s = season.length ? take(season, 1, day) : [];
  const todays = [...s, ...take(always, TODAY_PICKS - s.length, day * (TODAY_PICKS - s.length))];
  const shown = new Set(todays);
  return { todays, rest: picksBySeason().filter((x) => !shown.has(x)) };
}
const picksBySeason = () => [...picks.filter(inSeason), ...picks.filter((x) => !x.months), ...picks.filter((x) => x.months && !inSeason(x))];
// 毎月1日に入れ替わる「みんなのおすすめ」枠の数（10本のうち後ろの3本）
export const PICK_USER_SLOTS = 3;
export function pickPage(id, movies, promos = []) {
  const x = picks.find((p) => p.id === id);
  if (!x) return null;
  const bySlug = new Map(movies.map((m) => [m.slug, m]));
  const base = x.items.map((it) => ({ ...it, m: bySlug.get(it.slug) })).filter((it) => it.m);
  // 先月の上位（ほかの10本特集に入っている作品は、なるべく被らないように外す）
  const elsewhere = new Set(picks.flatMap((p) => p.items.map((it) => it.slug)));
  const users = promos.filter((u) => bySlug.has(u.slug) && !elsewhere.has(u.slug)).slice(0, PICK_USER_SLOTS)
    .map((u) => ({ slug: u.slug, reason: u.reason, m: bySlug.get(u.slug), user: u }));
  const list = [...base.slice(0, base.length - users.length), ...users];
  const month = jstMonth(), mLabel = `${Number(month.slice(5))}月`;
  const others = picks.filter((p) => p.id !== id);
  const body = `
<nav class="crumbs" aria-label="パンくず"><a href="/picks.html">10本特集</a> ／ ${esc(x.title)}</nav>
<p class="section-label">迷ったらこの10本</p>
<h1 class="page-title">${esc(x.title)}</h1>
<p class="lead">${esc(x.lead)}</p>
${shareBar(`${config.siteUrl}${pickHref(x)}`, `${x.title}｜${config.siteName}`, "この特集をシェア")}
${users.length ? `<p class="pick-user-note"><span class="season-badge">みんなのおすすめ</span>${users.length > 1 ? `${esc(base.length - users.length + 1)}〜${esc(list.length)}番目` : `${esc(list.length)}番目`}は、先月みなさんから集まったおすすめの上位${esc(users.length)}本です（毎月1日に入れ替わります）。</p>` : ""}
${pickListHtml(list)}
${x.more ? `<p class="pick-more"><a class="btn btn-ghost" href="${esc(x.more.href)}">${esc(x.more.label)} ›</a></p>` : ""}
<section class="pick-suggest" data-pick-suggest data-pick="${esc(x.id)}" data-taken="${esc([...elsewhere].join(" "))}" aria-labelledby="ps-h">
  <h2 class="group-title" id="ps-h">あなたのおすすめを教えてください</h2>
  <p class="hint">「この10本に入れるなら、これ！」という作品と理由を投稿してください。店員が確認してから載せます。${esc(mLabel)}中に集まったおすすめは「わたしも推す」の数で順位がつき、<b>来月1日に上位${PICK_USER_SLOTS}本がこの特集の8〜10番目に入ります</b>（毎月入れ替わります）。</p>
  <form class="post-form qa-form" data-ps-form>
    <div class="field qa-movie">
      <span class="field-label">おすすめする作品</span>
      <div data-ps-picked hidden></div>
      <input type="search" data-ps-search placeholder="作品名を入れてください" autocomplete="off" aria-label="おすすめする作品を検索">
      <ul class="rg-suggest" data-ps-suggest></ul>
    </div>
    <label class="field"><span class="field-label">おすすめする理由（${120}文字まで・ネタバレなしで）</span><textarea name="reason" maxlength="120" rows="3" required placeholder="例：観終わったあと、誰かと話したくなる1本です。"></textarea></label>
    <label class="field"><span class="field-label">お名前（ニックネーム・なくても可）</span><input name="name" maxlength="20" placeholder="名無しの映画好き"></label>
    <div class="hp" aria-hidden="true"><input name="website" type="text" tabindex="-1" autocomplete="off"></div>
    <button class="btn" type="submit">おすすめを送る</button>
    <p class="hint" data-ps-msg aria-live="polite"></p>
  </form>
  <h3 class="movie-sub">${esc(mLabel)}に集まったおすすめ <small data-ps-count></small></h3>
  <div data-ps-list><p class="hint">読み込んでいます…</p></div>
</section>
<section class="group"><h2 class="group-title">ほかの10本特集</h2>
  <div class="mood-chips">${others.map((p) => `<a class="mood-chip" href="${pickHref(p)}">${esc(p.title)}</a>`).join("")}</div>
</section>`;
  const jsonLd = `
<script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org", "@type": "ItemList", name: x.title,
    itemListElement: list.map(({ m }, i) => ({ "@type": "ListItem", position: i + 1, url: config.siteUrl + href(m), name: m.title })),
  }).replace(/</g, "\\u003c")}</script>`;
  return layout({ title: x.title, path: pickHref(x), description: `${x.lead.slice(0, 90)}`, body, jsonLd, side: sidebar(movies), current: "/features.html",
    ogImage: { src: `/og/page-pick-${x.id}.jpg`, w: 1200, h: 630, alt: x.title }, head: `\n<script src="/pick-suggest.js" defer></script>` });
}
function pickListHtml(list) {
  return `<div class="pick-swipe"><button type="button" class="pick-nav" data-pick-nav="-1" aria-label="前の作品へ">‹</button><span class="hint">横にスクロールして${list.length}本を見る</span><button type="button" class="pick-nav" data-pick-nav="1" aria-label="次の作品へ">›</button></div>
<ol class="pick-list" tabindex="0" aria-label="${list.length}本の一覧（横にスクロール）">${list.map(({ m, reason, user }, i) => `
  <li class="pick-item${user ? " is-user" : ""}">
    <a class="pick-poster" href="${href(m)}" aria-hidden="true" tabindex="-1">${poster(m)}</a>
    <div class="pick-head">
      <p class="pick-no">${i + 1}<small> / ${list.length}</small></p>
      <h2 class="pick-title"><a href="${href(m)}">${esc(m.title)}</a></h2>
      <p class="pick-meta">${[`${esc(m.year)}年`, m.director ? `監督 ${esc(directorsOf(m).join("、"))}` : "", m.runtime ? `${esc(m.runtime)}分` : "", (m.genres ?? []).slice(0, 2).map(esc).join("・")].filter(Boolean).join("／")}</p>
    </div>
      ${user ? `<p class="pick-reason"><span class="pick-why pick-why-user">みんなのおすすめ</span>${esc(reason)}<small class="pick-by">── ${esc(user.name)} さん（推し${esc(user.votes + user.people)}）</small></p>`
        : `<p class="pick-reason"><span class="pick-why">選んだ理由</span>${esc(reason)}</p>`}
      <a class="btn btn-ghost btn-small" href="${href(m)}">作品ページへ（あらすじ・観る方法）</a>
  </li>`).join("")}
</ol>`;
}
// ---------- 常連さんの棚（来店15日目からの常連客が作る、理由つきのおすすめ棚。管理人の承認後に公開） ----------
const regularHref = (r) => `/regulars/${r.id}.html`;
export function regularShelfPage(r, movies) {
  const bySlug = new Map(movies.map((m) => [m.slug, m]));
  const list = r.items.map((it) => ({ ...it, m: bySlug.get(it.slug) })).filter((it) => it.m);
  const body = `
<nav class="crumbs" aria-label="パンくず"><a href="/regulars.html">常連さんの棚</a> ／ ${esc(r.title)}</nav>
<p class="section-label">常連さんの棚</p>
<h1 class="page-title">${esc(r.title)}</h1>
<p class="regular-by"><span class="season-badge">常連さん</span>${esc(r.name)} さんの棚${r.days ? `（来店${esc(r.days)}日の常連）` : ""}</p>
${r.intro ? `<p class="lead">${esc(r.intro).replace(/\n/g, "<br>")}</p>` : ""}
${shareBar(`${config.siteUrl}${regularHref(r)}`, `${r.name}さんの棚「${r.title}」｜${config.siteName}`, "この棚をシェア")}
${pickListHtml(list)}
<p class="hint">この棚は、${esc(config.siteName)}の常連さん（来店15日以上）が作り、店員が確認して公開しています。「選んだ理由」は常連さん本人の言葉です。</p>
<p class="pick-more"><a class="btn btn-ghost" href="/regulars.html">ほかの常連さんの棚を見る ›</a> <a class="btn btn-ghost" href="/my.html#regular">自分の棚を作るには ›</a></p>`;
  return layout({ ogImage: { src: "/og/page-regulars.jpg", w: 1200, h: 630, alt: "常連さんの棚" }, title: `${r.title}（${r.name}さんの棚）`, path: regularHref(r), description: (r.intro || `${r.name}さんが選んだ、理由つきのおすすめ${list.length}本。`).slice(0, 90), body, side: sidebar(movies), current: "/features.html" });
}
export function regularsIndexPage(shelves, movies) {
  const body = `
<p class="section-label">常連さんの棚</p>
<h1 class="page-title">常連さんの棚</h1>
<p class="lead">来店スタンプを15日分ためた常連さんが、自分で選んで「選んだ理由」をつけたおすすめの棚です。店員の10本特集とはひと味ちがう、常連さんの趣味をのぞいてみてください。</p>
${shelves.length ? `<ul class="pick-index">${shelves.map((r) => `<li><a href="${regularHref(r)}"><b>${esc(r.title)}</b><span>${esc(r.name)} さん・${r.items.length}本${r.intro ? `｜${esc(r.intro.length > 40 ? `${r.intro.slice(0, 38)}…` : r.intro)}` : ""}</span></a></li>`).join("")}</ul>`
    : `<p class="empty-state">まだ公開中の棚はありません。最初の常連さんの棚を作ってみませんか？</p>`}
<section class="group"><h2 class="group-title">自分の棚を作るには</h2>
<ol class="regular-howto">
  <li>サイトに来るたびに、来店スタンプが1日1個たまります（毎日でなくても大丈夫）。</li>
  <li>来店15日目で「常連客」になると、マイ棚のページで自分の棚を作れるようになります。</li>
  <li>3〜10本の作品と「選んだ理由」を書いて送ると、店員が確認してから公開します。</li>
</ol>
<p><a class="btn" href="/my.html#regular">マイ棚で会員証と来店スタンプを見る</a></p>
</section>`;
  return layout({ ogImage: { src: "/og/page-regulars.jpg", w: 1200, h: 630, alt: "常連さんの棚" }, title: "常連さんの棚", path: "/regulars.html", description: "常連さんが選んだ、理由つきのおすすめ映画の棚。", body, side: sidebar(movies), current: "/features.html" });
}
function picksList() {
  return `<ul class="pick-index">${picksBySeason().map((x) => `<li><a href="${pickHref(x)}"${inSeason(x) ? ' class="is-season"' : ""}><b>${inSeason(x) ? `<span class="season-badge">いまの季節</span>` : ""}${esc(x.title)}</b><span>${esc(x.lead.length > 60 ? `${x.lead.slice(0, 58)}…` : x.lead)}</span></a></li>`).join("")}</ul>`;
}
export function picksIndexPage(movies) {
  const body = `
<p class="section-label">迷ったらこの10本</p>
<h1 class="page-title">10本特集</h1>
<p class="lead">何を観るか迷ったときのために、テーマごとに10本だけ選び、それぞれ「選んだ理由」をつけました。まずは気になるテーマをひとつ開いてみてください。</p>
${picksList()}
<p class="hint" style="margin-top:24px">常連さんが自分で選んだ棚は<a href="/regulars.html">常連さんの棚</a>に、ジャンル・年代・監督ごとに点数順で並べた特集は、<a href="/features.html">特集の一覧</a>にあります。</p>`;
  return layout({ ogImage: { src: "/og/page-picks.jpg", w: 1200, h: 630, alt: "選んだ理由つき 10本特集" }, title: "10本特集（選んだ理由つき）", path: "/picks.html", description: "何を観るか迷ったときの、選んだ理由つき10本特集。90分以内で後味のいい映画、80年代ホラーの入口、映画初心者に薦める名作など。", body, side: sidebar(movies), current: "/features.html" });
}

export function listPage(movies, counts, params) {
  const p = Object.fromEntries(["kana", "decade", "year", "genre", "director", "cast", "q", "ff", "mood"].map((k) => [k, params.get(k) ?? ""]));
  const pageNo = Math.max(1, Number.parseInt(params.get("page") ?? "1", 10) || 1);
  const ycmp = yomiCmp(movies);
  let shown = [...movies];
  let heading = "すべての作品";
  let groups = null; // [[見出し, movies]]
  // 監督・出演者・検索の結果は「あいうえお順」と「年代順」を切り替えられる
  const canSort = Boolean(p.director || p.cast || p.q);
  let suggestions = [], looseHit = false, people = [];
  const sortBy = canSort ? (["yomi", "year"].includes(params.get("sort")) ? params.get("sort") : (p.q ? "yomi" : "year")) : "";
  if (p.kana) {
    shown = sortYomi(movies, shown.filter((m) => kanaRow(m.yomi) === p.kana));
    heading = p.kana === OTHER_ROW ? "英数字・その他で始まる作品" : `「${p.kana}」行の作品`;
  } else if (p.year) {
    shown = sortYomi(movies, shown.filter((m) => String(m.year) === p.year));
    heading = `${p.year}年公開の作品`;
  } else if (p.decade) {
    shown = shown.filter((m) => String(decadeOf(m.year)) === p.decade).sort((a, b) => b.year - a.year || ycmp(a, b));
    heading = `${p.decade}年代の作品`;
    const years = [...new Set(shown.map((m) => m.year))];
    groups = years.map((y) => [`${y}年`, shown.filter((m) => m.year === y), y]);
  } else if (p.genre) {
    shown = sortYomi(movies, shown.filter((m) => (m.genres ?? []).includes(p.genre)));
    heading = `ジャンル「${p.genre}」の作品`;
  } else if (p.director || p.cast) {
    const key = p.director ? "director" : "cast";
    const want = normName(p[key]);
    const names = (m) => (key === "director" ? directorsOf(m) : castOf(m)).map(normName);
    // 名前が一致する作品。なければ名前の一部が合う作品
    let hit = shown.filter((m) => names(m).includes(want));
    if (!hit.length && want) hit = shown.filter((m) => names(m).some((n) => n.includes(want)));
    shown = sortBy === "yomi" ? sortYomi(movies, hit) : hit.sort((a, b) => b.year - a.year || ycmp(a, b));
    heading = `${key === "director" ? "監督" : "出演"}「${p[key]}」の作品`;
  } else if (p.q) {
    // 「・」や空白、全角・半角の違いを無視して比べる（ピンクフラミンゴ → ピンク・フラミンゴ）
    const t = normName(p.q);
    const st = searchText(movies);
    shown = shown.filter((m) => (st.get(m.slug) ?? [m.title, m.yomi, m.original, m.director, ...(m.cast ?? []), m.country].map(normName).join("\u0001")).includes(t));
    // ひらがなの監督名（くろさわあきら）：読みが合う監督の作品も加える
    const ym0 = yomiMatches(kanaQuery(p.q));
    if (ym0.size) {
      const di = directorIndex(movies), have = new Set(shown.map((m) => m.slug));
      const ci = castIndex(movies);
      for (const k of ym0) for (const m of [...(di.get(k) ?? []), ...(ci.get(k)?.list ?? [])]) if (!have.has(m.slug)) { have.add(m.slug); shown.push(m); }
    }
    const exactCount = shown.length;
    // 見つからないときは、表記ゆれを無視した「近い名前」の作品を出す
    if (!shown.length && looseKey(p.q).length >= 2) {
      const lq = looseKey(p.q);
      const lt = getLooseText();
      shown = movies.filter((m) => (lt.get(m.slug) ?? looseText(m)).includes(lq));
      looseHit = shown.length > 0;
    }
    // そのままの書き方で作品が見つからなかったときだけ「もしかして」を出す（見つかったときは今までどおり速く）
    if (!exactCount) suggestions = suggestFor(movies, p.q);
    // 名前が当てはまる監督・出演者（押すとその人の作品一覧）
    if (exactCount && t.length >= 2) {
      const kq = kanaQuery(p.q), ym = yomiMatches(kq);
      // 当てはまる名前は、見つかった作品の監督・出演者の中にしかない。まずそこから探し、いなければ索引は作らない
      const hitName = (k) => k.includes(t) || ym.has(k);
      const dWant = new Set(), cWant = new Set();
      for (const m of shown) {
        for (const d of directorsOf(m)) { const k = normName(d); if (hitName(k)) dWant.add(k); }
        for (const c of castOf(m)) { const k = normName(c); if (k && hitName(k)) cWant.add(k); }
      }
      const pick = (idx, kind) => [...(kind === "director" ? dWant : cWant)].filter((k) => idx.has(k)).map((k) => [k, idx.get(k)]).map(([k, v]) => ({ kind, name: Array.isArray(v) ? directorsOf(v[0]).find((d) => normName(d) === k) ?? k : v.name, n: Array.isArray(v) ? v.length : v.list.length, exact: k === t || (kq !== "" && yomiOf(k) === kq) }))
        .sort((a, b) => b.exact - a.exact || b.n - a.n).slice(0, 6);
      people = [...(dWant.size ? pick(directorIndex(movies), "director") : []), ...(cWant.size ? pick(castIndex(movies), "cast") : [])];
    }
    shown = sortBy === "year" ? shown.sort((a, b) => b.year - a.year || ycmp(a, b)) : sortYomi(movies, shown);
    heading = `「${p.q}」の検索結果`;
  } else if (p.mood && MOODS[p.mood]) {
    shown = sortYomi(movies, shown.filter(MOODS[p.mood].test));
    heading = MOODS[p.mood].label;
  } else if (p.ff) {
    shown = sortYomi(movies, shown.filter((m) => counts[m.slug]?.trivia > 0));
    heading = "Fun fact がある作品";
  } else {
    shown = sortYomi(movies, shown);
  }
  // 作品が多いときは、LIST_PER 本ずつのページに分ける
  const total = shown.length;
  const pages = Math.max(1, Math.ceil(total / LIST_PER));
  const cur = Math.min(pageNo, pages);
  const all = shown;
  shown = shown.slice((cur - 1) * LIST_PER, cur * LIST_PER);
  if (groups) groups = groups.map(([label, list, id]) => [label, list.filter((m) => shown.includes(m)), id]).filter(([, list]) => list.length);
  if (!groups && sortBy === "year") {
    // 年代順：1990年代…の見出しでまとめる（新しい年から）
    const map = new Map();
    for (const m of shown) { const d = decadeOf(m.year); if (!map.has(d)) map.set(d, []); map.get(d).push(m); }
    groups = [...map.entries()].map(([d, list]) => [`${d}年代`, list]);
  }
  if (!groups && (p.kana || !Object.values(p).some(Boolean) || p.genre || p.q || p.ff || p.mood || sortBy === "yomi")) {
    // 五十音の見出しでまとめる
    const map = new Map();
    for (const m of shown) {
      const k = p.kana ? baseChar(toHiragana(String(m.yomi || "").trim()).charAt(0)) : kanaRow(m.yomi);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(m);
    }
    groups = [...map.entries()].map(([k, list]) => [k === OTHER_ROW ? "英数字・その他" : k, list, p.kana ? `c-${k}` : undefined]);
  }
  groups ??= [[heading, shown]];
  const yearLinks = p.decade
    ? `<div class="chips" style="margin-bottom:24px">${Array.from({ length: 10 }, (_, i) => Number(p.decade) + i).filter((y) => all.some((m) => m.year === y))
      .map((y) => `<a class="chip" href="${shown.some((m) => m.year === y) ? "" : pageLink(params, all.findIndex((m) => m.year === y) / LIST_PER + 1)}#y${y}">${y}年</a>`).join("")}</div>` : "";
  // 50音の行では「あ・い・う・え・お」の1文字ずつに飛べるボタンを出す（別のページにある字は、そのページへ）
  const charLinks = p.kana && p.kana !== OTHER_ROW ? (() => {
    const first = new Map();
    all.forEach((m, i) => { const c = baseChar(toHiragana(String(m.yomi || "").trim()).charAt(0)); if (!first.has(c)) first.set(c, i); });
    return `<div class="chips char-chips" role="group" aria-label="1文字で探す">${[...first].map(([c, i]) => {
      const pg = Math.floor(i / LIST_PER) + 1;
      return `<a class="chip" href="${pg === cur ? "" : pageLink(params, pg)}#c-${encodeURIComponent(c)}">${esc(c)}</a>`;
    }).join("")}</div>`;
  })() : "";
  const pager = pagerHtml(params, cur, pages);
  const content = shown.length
    ? groups.map(([label, list, id]) => `
<section class="group">
  <h2 class="group-title"${id ? ` id="${String(id).startsWith("c-") ? esc(id) : `y${id}`}"` : ""}>${esc(label)}<span>${list.length}本</span></h2>
  ${grid(list, counts)}
</section>`).join("")
    : suggestions.length ? `<p class="empty">ぴったりの作品は見つかりませんでした。上の「もしかして」の候補を押してみてください。</p>`
    : `<p class="empty">該当する作品はまだありません。<a href="/submit.html">作品を投稿</a>してみませんか？</p>`;
  const body = `
<p class="section-label">作品をさがす</p>
<h1 class="page-title">${esc(heading)}<span class="count-badge">${total}本</span></h1>
${pages > 1 ? `<p class="hint">${(cur - 1) * LIST_PER + 1}〜${(cur - 1) * LIST_PER + shown.length}本目を表示しています（全${pages}ページ）</p>` : ""}
${looseHit ? `<p class="notice notice-warn maybe-note">「${esc(p.q)}」と同じ書き方は見つかりませんでした。書き方のちがう近い名前の作品を出しています。</p>` : ""}
${people.length ? `<div class="people-hit"><p class="people-hit-h">名前が当てはまる人：</p><div class="chips">${people.map((x) => `<a class="chip" href="${listHref({ [x.kind]: x.name })}">${esc(x.name)}<small>${x.kind === "director" ? "監督" : "出演"} ${x.n}本</small></a>`).join("")}</div></div>` : ""}
${suggestions.length ? `<div class="maybe"><p class="maybe-h">もしかして：</p><div class="chips">${suggestions.map((x) => `<a class="chip" href="${suggestHref(x)}">${suggestLabel(x)}</a>`).join("")}</div></div>` : ""}
${yearLinks}${charLinks}
${canSort && total > 1 ? `<div class="chips sort-chips" role="group" aria-label="並べ方">${[["yomi", "あいうえお順"], ["year", "年代順"]].map(([k, label]) => {
    const q = new URLSearchParams(params); q.delete("page"); q.set("sort", k);
    return `<a class="chip" href="/list.html?${q}"${sortBy === k ? ' aria-current="true"' : ""}>${label}</a>`;
  }).join("")}</div>` : ""}
${pager}
${content}
${pager}`;
  return layout({ title: heading, current: "/list.html", path: `/list.html${params.toString() ? `?${params}` : ""}`,
    description: `${heading}の一覧。${config.siteName}`, body, side: sidebar(movies, p) });
}

export function rankingPage(movies, counts) {
  const byScore = movies.filter((m) => m.score !== null && m.score !== undefined)
    .sort((a, b) => b.score - a.score || b.year - a.year).slice(0, 50);
  // 同じ点数は同じ順位にする（例：1位、2位、2位、4位）
  const rankOf = (m) => 1 + byScore.filter((x) => x.score > m.score).length;
  const body = `
<p class="section-label">ランキング</p>
<h1 class="page-title">点数の高い順</h1>
<p class="lead">作品の点数（10点満点）が高い順に、上位50作品を並べています。点数は、管理人または作品の投稿者の点数と、語り場でみんなが付けた点数の平均です。点数が付くたびに順位も変わります。同じ点数の作品は同じ順位で、新しい作品から並べています。</p>
<ol class="grid rank-grid">${byScore.map((m) => `<li>${card(m, counts, rankOf(m))}</li>`).join("")}
</ol>`;
  return layout({ title: "映画ランキング", current: "/ranking.html", path: "/ranking.html", description: `${config.siteName}の点数が高い映画ランキング`, body, side: sidebar(movies) });
}

export function moviePage(m, movies) {
  const dirs = directorsOf(m);
  const byDir = directorIndex(movies);
  const sameDir = [...new Map(dirs.flatMap((d) => byDir.get(normName(d)) ?? []).map((x) => [x.slug, x])).values()]
    .filter((x) => x.slug !== m.slug).sort((a, b) => a.year - b.year).slice(0, 8);
  const shown = new Set(sameDir.map((x) => x.slug));
  const decade = Math.floor(m.year / 10);
  const g0 = new Set(m.genres ?? []);
  // 関連作品：ジャンルが重なる作品から点数の高い4本（全部を並べ替えず、上位4本だけを残す）
  const top = [];
  for (const x of movies) {
    if (x.slug === m.slug || shown.has(x.slug)) continue;
    const gs = x.genres ?? [];
    let same = 0;
    for (const g of gs) if (g0.has(g)) same++;
    if (!same) continue;
    const sc = same * 2 + (Math.floor(x.year / 10) === decade ? 2 : 0) + (x.country && x.country === m.country ? 1 : 0) + (Number(x.score) || 0) / 10;
    if (top.length < 4 || sc > top[top.length - 1][1]) {
      let k = top.length < 4 ? top.length : 3;
      while (k > 0 && top[k - 1][1] < sc) { if (k < 4) top[k] = top[k - 1]; k--; }
      top[k] = [x, sc];
      if (top.length > 4) top.length = 4;
    }
  }
  const related = top.map(([x]) => x);
  const summary = [`${m.year}年`, m.country, m.runtime ? `${m.runtime}分` : "", (m.genres ?? []).join("・")].filter(Boolean);
  const jumps = [m.synopsis && ["#story", "あらすじ"], ["#watch", "観る方法"], ["#pops", "推しポップ"], ["#funfact", "Fun fact"], ["#chat", "語り場"],
    (sameDir.length || related.length) && ["#related", "関連作品"]].filter(Boolean);
  const jsonLd = `
<script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org", "@type": "Movie", name: m.title, dateCreated: String(m.year),
    url: config.siteUrl + href(m),
    ...(m.original ? { alternateName: m.original } : {}),
    ...(m.director ? { director: directorsOf(m).map((n) => ({ "@type": "Person", name: n })) } : {}),
    ...(castOf(m).length ? { actor: castOf(m).map((n) => ({ "@type": "Person", name: n })) } : {}),
    ...((m.genres ?? []).length ? { genre: m.genres } : {}),
    ...(m.country ? { countryOfOrigin: { "@type": "Country", name: m.country } } : {}),
    ...(m.runtime ? { duration: `PT${Number(m.runtime)}M` } : {}),
    ...(m.synopsis ? { description: m.synopsis } : {}),
    ...(m.votes ? { aggregateRating: { "@type": "AggregateRating", ratingValue: m.score, ratingCount: m.votes, bestRating: 10, worstRating: 0 } } : {}),
  }).replace(/</g, "\\u003c")}</script>`;
  const row = kanaRow(m.yomi);
  const body = `
<nav class="crumbs" aria-label="パンくず"><a href="/list.html">作品をさがす</a> ／ <a href="${listHref({ kana: row })}">${row === OTHER_ROW ? "英数" : `${row}行`}</a> ／ ${esc(m.title)}</nav>
<header class="movie-head">
  <h1>${esc(m.title)}</h1>
  ${m.original ? `<p class="original">${esc(m.original)}</p>` : ""}
  <p class="movie-summary">${summary.map((t) => `<span>${esc(t)}</span>`).join("")}</p>
  <nav class="movie-jump" aria-label="このページの中を移動">${jumps.map(([h, l]) => `<a href="${h}">${l}</a>`).join("")}</nav>
  ${shareBar(`${config.siteUrl}${href(m)}`, `『${m.title}』（${m.year}年）｜${config.siteName}`, "この作品をシェア")}
</header>
<article class="movie">
  <div class="movie-side">
    ${poster(m, "poster-lg")}
    ${m.photoPage ? `<p class="photo-credit">写真：${m.photoArtist ? `${esc(m.photoArtist)}／` : ""}${esc(m.photoLicense)}<br><a href="${esc(m.photoPage)}" target="_blank" rel="noopener">ウィキメディア・コモンズで見る</a></p>` : ""}
    <a class="card-photo-link" href="/card-photo.html?movie=${encodeURIComponent(m.slug)}">${m.photo ? "カード写真の差し替えを申請" : "この作品のカード写真を投稿"}</a>
    <div class="score-box"><span class="score">${score(m.score)}</span><span>/ 10点<br>${scoreNote(m)}</span></div>
    <div class="mark-box" data-marks data-movie="${esc(m.slug)}">
      <button type="button" class="mark-btn" data-mark="seen" aria-pressed="false"><span class="mark-icon" aria-hidden="true">✓</span>観た！<b data-count="seen">–</b></button>
      <button type="button" class="mark-btn" data-mark="want" aria-pressed="false"><span class="mark-icon" aria-hidden="true">＋</span>観たい！<b data-count="want">–</b></button>
      <div class="my-rate" data-my-rate hidden>
        <span class="my-rate-label">あなたの評価</span>
        <span class="stars" role="group" aria-label="あなたの評価（自分だけに見えます）">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="star" data-star="${n}" aria-pressed="false" aria-label="★${n}">★</button>`).join("")}</span>
      </div>
      <p class="hint mark-msg" data-mark-msg aria-live="polite">押すと<a href="/my.html">マイ棚</a>に入ります（ログイン不要）。</p>
    </div>
    <a class="btn btn-ghost btn-small rate-link" href="#chat">語り場で点数をつける</a>
  </div>
  <div style="min-width:0">
    <dl class="facts">
      <dt>公開</dt><dd><a href="${listHref({ year: m.year })}">${esc(m.year)}年</a></dd>
      ${m.director ? `<dt>監督</dt><dd>${personLinks(directorsOf(m), "director")}</dd>` : ""}
      ${(m.cast ?? []).length ? `<dt>主演</dt><dd>${personLinks(castOf(m), "cast")}</dd>` : ""}
      ${m.writer ? `<dt>脚本</dt><dd>${esc(m.writer)}</dd>` : ""}
      ${m.cinematographer ? `<dt>撮影</dt><dd>${esc(m.cinematographer)}</dd>` : ""}
      ${m.music ? `<dt>音楽</dt><dd>${esc(m.music)}</dd>` : ""}
      ${m.runtime ? `<dt>上映時間</dt><dd>${esc(m.runtime)}分</dd>` : ""}
      ${m.country ? `<dt>製作国</dt><dd>${esc(m.country)}</dd>` : ""}
      ${(m.genres ?? []).length ? `<dt>ジャンル</dt><dd>${m.genres.map((g) => `<a href="${listHref({ genre: g })}">${esc(g)}</a>`).join("、")}</dd>` : ""}
      ${honorsFor(movies, m.slug).length ? `<dt>映画賞の記録</dt><dd class="wh-honors">${honorsFor(movies, m.slug).map((h) => `<a href="/warehouse/${h.award}.html#${h.anchor}">${esc(h.label)}（${esc(h.yearLabel)}）</a>`).join("<br>")}<br><small><a href="/warehouse.html">Document Warehouse で見る ›</a></small></dd>` : ""}
      ${m.awards ? `<dt>受賞歴</dt><dd>${lines(m.awards).map(esc).join("<br>")}</dd>` : ""}
    </dl>
    ${m.synopsis ? `<h2 class="movie-sub" id="story">あらすじ</h2><div class="synopsis">${paras(m.synopsis).map((p) => `<p>${esc(p)}</p>`).join("")}</div>
    ${m.synopsisBy === "ai" ? `<p class="hint ai-note">このあらすじは、公開されている情報をもとにAIが作成しました。間違いに気づいたら、語り場で教えてください。</p>` : ""}` : ""}
    ${watchBox(m)}
    ${m.source === "user" ? `<p class="reviewer">この作品は <b>${esc(m.author)}</b> さんが投稿しました</p>` : ""}
    ${m.catch || m.review.length ? `<h2 class="movie-sub">${m.source === "user" ? `${esc(m.author)} さんのレビュー` : "管理人のレビュー"}</h2>` : ""}
    ${m.catch ? `<p class="catch">${esc(m.catch)}</p>` : ""}
    ${m.review.length ? `<div class="review">${m.review.map((p) => `<p>${esc(p)}</p>`).join("")}</div>` : ""}
    ${shopShelf(shopFor(m), { heading: "店内販売コーナー" })}
    ${(m.recommend ?? []).length ? `<h2 style="font-size:17px;margin:0">こんな人におすすめ</h2>
    <ul class="recommend">${m.recommend.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}
  </div>
</article>
${sameDir.length ? `<section class="related" id="related" aria-labelledby="dir-h"><p class="section-label" id="dir-h">同じ監督の作品（${dirs.map(esc).join("、")}）</p>${grid(sameDir.slice(0, 4))}${sameDir.length > 4 ? `<p class="more-link"><a href="${listHref({ director: dirs[0] })}">${esc(dirs[0])}監督の作品をすべて見る ›</a></p>` : ""}</section>` : ""}
${popBox(m)}
${funFact(m)}
${chatBox(m)}
<section class="related" aria-labelledby="feat-h"><p class="section-label" id="feat-h">この作品が載っている特集</p>${featureChips(featuresFor(m, movies))}</section>
${related.length ? `<section class="related"${sameDir.length ? "" : ` id="related"`} aria-labelledby="rel-h"><p class="section-label" id="rel-h">似ている作品</p>${grid(related)}</section>` : ""}
${babyShelf(movies, {}, { limit: 4, exclude: m.slug })}
${friday13Shelf(movies, {}, { limit: 4, exclude: m.slug })}
${halloweenShelf(movies, {}, { limit: 4, exclude: m.slug })}`;
  return layout({
    title: `${m.title}（${m.year}）のレビュー・評価`, path: href(m), ogType: "video.movie",
    // 投稿作品（u＋数字）にはカード画像がないので、お店の看板を使う
    // 写真入りのカード画像があればそれを、なければ色のポスターのカード画像（投稿作品はお店の看板）
    ogImage: m.shareImage ? { src: m.shareImage, w: 900, h: 473, alt: `${m.title}（${m.year}）のカード` }
      : m.source === "user" ? null : { src: `/og/${encodeURIComponent(m.slug)}.jpg`, w: 900, h: 473, alt: `${m.title}（${m.year}）のカード` },
    description: `${m.title}（${m.year}年${m.director ? `・${m.director}監督` : ""}）の作品情報・あらすじ・みんなの点数と Fun fact。${m.catch ?? ""}`, body, jsonLd,
    head: `\n<script src="/posts.js" defer></script>\n<script src="/chat.js" defer></script>\n<script src="/marks.js" defer></script>\n<script src="/pops.js" defer></script>\n<script src="/stamps.js" defer></script>`,
  });
}

// お問い合わせ先（メールアドレスならメールのリンク、URLならページへのリンク）
function contactHtml() {
  const c = String(config.contact ?? "").trim();
  if (!c) return "（ここに問い合わせフォームのURLかメールアドレスを書きます）";
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)) return `<a href="mailto:${esc(c)}">${esc(c)}</a>`;
  if (/^https?:\/\//.test(c)) return `<a href="${esc(c)}" target="_blank" rel="noopener">お問い合わせフォーム</a>`;
  return esc(c);
}

// 来店スタンプのランク（src/visit.js・src/member.js と同じ内容）
export const MEMBER_RANKS = [
  { days: 1, name: "新規のお客さん", perk: "" },
  { days: 5, name: "顔なじみ", perk: "店員のあいさつが変わります" },
  { days: 15, name: "常連客", perk: "「常連さんの棚」を作って公開できます" },
  { days: 30, name: "ゴールド会員", perk: "会員証がゴールドになります" },
  { days: 60, name: "映画番長", perk: "会員証が番長仕様になります" },
  { days: 100, name: "伝説の常連", perk: "会員証が伝説仕様になります" },
];
export function myPage() {
  const body = `
<p class="section-label">マイ棚</p>
<h1 class="page-title">マイ棚</h1>
<p class="lead">作品ページの「観た！」「観たい！」を押した作品が、押した日ごとに並びます。これまで観た作品と、これから観たい作品を作品名で振り返れます。観た作品には、自分だけの★評価もつけられます。「作品名の一覧」では、作品ごとに感想・批評を書いておけます（★評価も感想も、あなただけに見えます）。ログインは不要です。</p>
<div data-my>
  <div class="my-stats">
    <div class="my-stat"><b data-total="seen">0</b><span>観た作品</span></div>
    <div class="my-stat"><b data-total="want">0</b><span>観たい作品</span></div>
  </div>
  <section class="my-profile" data-my-profile hidden aria-labelledby="profile-h">
    <h2 id="profile-h" class="movie-sub">あなたの映画データ</h2>
    <dl class="my-facts">
      <div><dt>観た作品の合計時間</dt><dd data-fact="time">—</dd></div>
      <div><dt>よく観るジャンル</dt><dd data-fact="genre">—</dd></div>
      <div><dt>よく観る年代</dt><dd data-fact="decade">—</dd></div>
      <div><dt>いちばん古い作品</dt><dd data-fact="oldest">—</dd></div>
      <div><dt>あなたの平均評価</dt><dd data-fact="avg">—</dd></div>
      <div><dt>★5をつけた作品</dt><dd data-fact="best">—</dd></div>
    </dl>
  </section>
  <p class="empty" data-my-status>読み込んでいます…</p>
  <div class="my-controls" data-my-tabs hidden>
    <div class="chips" role="group" aria-label="表示する棚">
      <button type="button" class="chip" data-shelf="seen" aria-pressed="true">観た</button>
      <button type="button" class="chip" data-shelf="want" aria-pressed="false">観たい</button>
    </div>
    <div class="chips" role="group" aria-label="表示のしかた">
      <button type="button" class="chip" data-view="list" aria-pressed="true">作品名の一覧</button>
      <button type="button" class="chip" data-view="grid" aria-pressed="false">ポスター</button>
    </div>
  </div>
  <div data-my-list></div>

  <section class="member" id="member" data-member data-site-url="${esc(config.siteUrl)}" aria-labelledby="member-h">
    <h2 id="member-h" class="movie-sub">会員証と来店スタンプ</h2>
    <div class="member-card" data-member-card>
      <p class="member-shop">S.S.B 空想レンタルビデオ店　会員証</p>
      <p class="member-rank"><span data-member-rank>新規のお客さん</span></p>
      <p class="member-days">来店 <b data-member-days>0</b> 日<small>（うち金スタンプ <span data-member-gold>0</span> 日）</small></p>
      <div class="member-stamps" data-member-stamps aria-label="スタンプ台紙"></div>
      <p class="member-next" data-member-next></p>
    </div>
    <p class="hint">サイトに来ると1日1個スタンプがたまります（日本時間0時で次の日）。「今日の5問」を解いた日は<b>金のスタンプ</b>になります。毎日でなくても大丈夫、休んでも減りません。</p>
    <details class="member-ranks"><summary>ランクの一覧と、ためるといいこと</summary>
      <table class="member-rank-table"><tbody>
        ${MEMBER_RANKS.map((r) => `<tr><th>${r.days}日</th><td><b>${esc(r.name)}</b>${r.perk ? `<br><small>${esc(r.perk)}</small>` : ""}</td></tr>`).join("")}
      </tbody></table>
    </details>
    <div class="member-image">
      <label class="field si-name"><span>会員証に入れる名前（任意・12文字まで）</span><input type="text" data-mc-name maxlength="12" placeholder="例：ボンクラ太郎" autocomplete="nickname"></label>
      <button type="button" class="btn" data-mc-make>会員証の画像を作る</button>
      <img class="si-preview" data-mc-preview alt="会員証の画像のプレビュー" hidden>
      <div class="si-actions" data-mc-actions hidden>
        <button type="button" class="btn" data-mc-share hidden>画像をシェア</button>
        <a class="btn btn-ghost" data-mc-save download="ssb-member-card.png" href="#">画像を保存</a>
        <a class="btn btn-ghost" data-mc-x target="_blank" rel="noopener" href="#">X に投稿する（画像は保存して添えてください）</a>
      </div>
    </div>
  </section>

  <section class="regular-edit" id="regular" data-regular aria-labelledby="regular-h">
    <h2 id="regular-h" class="movie-sub">常連さんの棚を作る</h2>
    <p class="hint">来店15日目（常連客）から、自分だけのおすすめの棚を作って<a href="/regulars.html">「常連さんの棚」</a>で公開できます。3〜10本の作品に「選んだ理由」をつけて送ってください。店員が確認してから公開します（書き直したときも、もう一度確認します）。</p>
    <p class="regular-lock" data-rg-lock>来店スタンプを読み込んでいます…</p>
    <form class="post-form regular-form" data-rg-form hidden>
      <p class="hint" data-rg-status></p>
      <label class="field"><span>お名前（ニックネーム・12文字まで）</span><input type="text" name="name" maxlength="12" required autocomplete="nickname"></label>
      <label class="field"><span>棚の名前（30文字まで）</span><input type="text" name="title" maxlength="30" required placeholder="例：雨の日の午後に観たいB級SF"></label>
      <label class="field"><span>ひとこと紹介（任意・200文字まで）</span><textarea name="intro" maxlength="200" rows="3"></textarea></label>
      <div class="rg-items" data-rg-items></div>
      <div class="field rg-add">
        <span>作品を追加する（作品名で探して選ぶ）</span>
        <input type="search" data-rg-search placeholder="作品名を入れてください" autocomplete="off">
        <ul class="rg-suggest" data-rg-suggest></ul>
      </div>
      <p class="hint">結末やネタバレは書かないでください。URLは書けません。</p>
      <button class="btn" type="submit">この内容で送る</button>
      <button class="btn btn-ghost btn-small" type="button" data-rg-delete hidden>棚を取り下げる</button>
      <p class="hint" data-rg-msg aria-live="polite"></p>
    </form>
  </section>

  <section class="shelf-image" id="share-shelf" data-shelf-image data-site-url="${esc(config.siteUrl)}" aria-labelledby="si-h">
    <h2 id="si-h" class="movie-sub">「私の棚」を画像にしてシェア</h2>
    <p class="hint">観た作品・観たい作品を、ビデオ屋の棚のような1枚の画像（縦長・1080×1350）にします。あなたの好きなジャンルや年代も入るので、趣味を見せたいときにどうぞ。<b>引き継ぎコードや感想は画像に入りません。</b></p>
    <div class="si-options">
      <div class="chips" role="group" aria-label="画像にする棚">
        <button type="button" class="chip" data-si-shelf="seen" aria-pressed="true">観た</button>
        <button type="button" class="chip" data-si-shelf="want" aria-pressed="false">観たい</button>
      </div>
      <div class="chips" role="group" aria-label="並べる順番" data-si-orders>
        <button type="button" class="chip" data-si-order="stars" aria-pressed="true">★が高い順</button>
        <button type="button" class="chip" data-si-order="new" aria-pressed="false">新しく入れた順</button>
      </div>
      <label class="field si-name"><span>画像に入れる名前（任意・12文字まで）</span><input type="text" data-si-name maxlength="12" placeholder="例：ボンクラ太郎（空なら「私の棚」）" autocomplete="nickname"></label>
      <button type="button" class="btn" data-si-make>画像を作る</button>
    </div>
    <p class="hint" data-si-msg aria-live="polite">いちばん上の15本が並びます。</p>
    <img class="si-preview" data-si-preview alt="マイ棚の画像のプレビュー" hidden>
    <div class="si-actions" data-si-actions hidden>
      <button type="button" class="btn" data-si-share hidden>画像をシェア</button>
      <a class="btn btn-ghost" data-si-save download="ssb-my-shelf.png" href="#">画像を保存</a>
      <a class="btn btn-ghost" data-si-x target="_blank" rel="noopener" href="#">X に投稿する（画像は保存して添えてください）</a>
    </div>
  </section>

  <section class="my-code" aria-labelledby="code-h">
    <h2 id="code-h" class="movie-sub">引き継ぎコード</h2>
    <p class="hint">マイ棚は、このブラウザに保存されています。<b>別のスマホやパソコンでも同じ棚を使うときや、機種変更のとき</b>は、このコードを入れてください。スクリーンショットやメモで控えておくと安心です。</p>
    <div class="code-row">
      <code class="code-value" data-code-value>まだありません（「観た！」か「観たい！」を押すと作られます）</code>
      <button type="button" class="btn btn-ghost btn-small" data-code-show hidden>表示する</button>
      <button type="button" class="btn btn-ghost btn-small" data-code-copy hidden>コピー</button>
    </div>
    <p class="hint">このコードを知っている人は、あなたの棚を見たり変えたりできます。<b>ほかの人には教えないでください。</b></p>
    <form class="code-form" data-code-form>
      <label class="field"><span>ほかの端末のコードを入れる</span><input type="text" name="code" maxlength="19" placeholder="例：ABCD-EFGH-JKLM-NPQR" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
      <button class="btn btn-small" type="submit">この棚を使う</button>
      <p class="hint" data-code-msg aria-live="polite"></p>
    </form>
  </section>
</div>`;
  return layout({ title: "マイ棚", current: "/my.html", path: "/my.html", description: "観た作品・観たい作品の棚。", body,
    head: `\n<script src="/marks.js" defer></script>\n<script src="/shelf-image.js" defer></script>\n<script src="/member.js" defer></script>` });
}

export function aboutPage() {
  const body = `
<div class="prose">
<p class="section-label">このサイトについて</p>
<h1 class="page-title">運営者情報・ポリシー</h1>
<p>${esc(config.intro)}</p>

<h2>運営者</h2>
<p id="contact">運営：${esc(config.author)}<br>お問い合わせ：${contactHtml()}</p>
<p class="hint">投稿の削除依頼、広告・掲載に関するご連絡はこちらへお送りください。返信までお時間をいただくことがあります。</p>

<h2 id="ads">広告について</h2>
<p>当サイトはアフィリエイトプログラムに参加しており、記事内のリンクから商品やサービスを購入・登録すると、当サイトに報酬が支払われることがあります。リンクには「PR」と表示しています。報酬の有無によって作品の評価を変えることはありません。</p>

<h2 id="privacy">プライバシーポリシー</h2>
<p>当サイトでは、アクセス解析や広告配信のためにCookieを使用する場合があります。Cookieはブラウザの設定で無効にできます。取得した情報は、サイトの改善と広告の配信以外には使用しません。</p>
<p>「観た！」「観たい！」の記録は、ブラウザが作る引き継ぎコードにひもづけて保存します。サーバーにはコードを元に作った識別用の文字列だけを保存し、氏名やメールアドレスなどの個人情報は扱いません。</p>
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
      <li>投稿できるのは、<b>あなた自身が撮影した写真</b>か、著作権法の<b>「引用」のルールを守った画像</b>（作品の場面写真・ポスターなど）です。</li>
      <li>引用のときは、本文があくまで主役です。画像は本文の説明に必要なもの1枚だけにし、<b>出典を必ず書いてください</b>。画像の加工（切り抜き・文字入れ・色の変更など）はできません。</li>
      <li>公開されていない画像（流出・試写会での撮影など）、ほかの人の写真作品・イラスト、ネタバレになる場面は引用できません。</li>
      <li>上映中の映画館の中で、スクリーンを撮影することは法律で禁止されています。</li>
      <li>知らない人の顔がはっきり写っている写真や、車のナンバー・個人の家が特定できる写真は避けてください。</li>
    </ul>
    <p>くわしくは<a href="/guidelines.html">投稿ガイドライン</a>をご覧ください。ルールに合わない投稿は、公開せずに削除します。</p>
  </div>`;

export function cardPhotoPage(movies) {
  const options = sortYomi(movies, movies).map((m) => `<option value="${esc(m.slug)}">${esc(m.title)}（${esc(m.year)}）${m.photo ? "・写真あり" : ""}</option>`).join("");
  const body = `
<div class="form-page">
<p class="section-label">カード写真</p>
<h1 class="page-title">作品カードの写真を投稿する</h1>
<p class="lead">トップやランキングに並ぶ作品カードの背景に使う写真を募集しています。届いた写真は管理人が確認してから、カードに使います。作品名と公開年は、写真の上に白い文字で重ねて表示されます。</p>

<form id="card-form" class="post-form" novalidate>
  <div class="field">
    <label for="c-movie">作品 <em>必須</em></label>
    <select id="c-movie" name="movie" required>
      <option value="">作品を選んでください</option>
      ${options}
    </select>
    <p class="hint">すでに写真がある作品は、差し替えの申請になります。</p>
  </div>

  <div class="notice notice-warn" role="note">
    <strong>カード写真に使えるのは、使ってよい写真だけです</strong>
    <ul>
      <li><b>自分で撮影した写真</b>（ロケ地の風景、作品にゆかりのある場所など）</li>
      <li><b>権利者から使用の許可を得た画像</b>（配給会社から許可をもらった宣伝用の画像など）</li>
      <li><b>自由に使えるライセンスの画像</b>（パブリックドメイン、CC0、商用利用できるクリエイティブ・コモンズなど）</li>
    </ul>
    <p>カードの写真は文章のない「見せるための画像」なので、<b>著作権法の「引用」にはあたりません</b>。許可のない場面写真・ポスター・配信画面のスクリーンショット、ほかのサイトやSNSから保存した画像は投稿できません。</p>
  </div>

  <fieldset class="field">
    <legend>この写真は？ <em>必須</em></legend>
    <div class="kind-picker">
      <label class="kind-option"><input type="radio" name="source_kind" value="own" checked><span>自分で撮影した写真</span></label>
      <label class="kind-option"><input type="radio" name="source_kind" value="permitted"><span>権利者の許可を得た画像</span></label>
      <label class="kind-option"><input type="radio" name="source_kind" value="free"><span>自由に使えるライセンスの画像</span></label>
    </div>
  </fieldset>

  <div class="field">
    <label for="c-photo">写真 <em>必須</em></label>
    <input id="c-photo" name="photo" type="file" accept="image/*" required>
    <p class="hint" id="c-photo-msg" aria-live="polite">カードは縦長です。縦長の写真がおすすめです（横長の写真は左右が切れます）。</p>
    <div class="card-preview" id="c-preview" hidden></div>
  </div>

  <div data-rights hidden>
    <div class="field">
      <label for="c-source">許可の内容・画像の入手先 <em>必須</em></label>
      <textarea id="c-source" name="source" rows="3" maxlength="300" placeholder="例：○○配給の宣伝部から、このサイトでの使用許可をメールでもらいました。／ウィキメディア・コモンズの画像ページのURL"></textarea>
      <p class="hint">管理人の確認に使い、サイトには表示しません。ウィキメディア・コモンズの画像なら、そのページのURLを入れると作者とライセンスを自動で探します。</p>
    </div>
  </div>

  <div class="field">
    <label for="c-credit">クレジット（自動で入力します）</label>
    <div class="lookup-row">
      <input id="c-credit" name="credit" type="text" maxlength="100" placeholder="例：© 2019 ○○／撮影：○○／作者名 / CC BY 4.0" autocomplete="off">
      <button type="button" class="btn btn-ghost" data-credit-auto>自動で探し直す</button>
    </div>
    <p class="hint" data-credit-how aria-live="polite">カードの左上に小さく表示されます。自動で見つからないときは、記入してください。</p>
  </div>

  <div class="field">
    <label for="c-name">ニックネーム（任意）</label>
    <input id="c-name" name="name" type="text" maxlength="30" placeholder="空欄の場合は「名無しの映画好き」になります" autocomplete="nickname">
  </div>
  <div class="hp" aria-hidden="true"><input name="website" type="text" tabindex="-1" autocomplete="off"></div>
  <label class="consent"><input type="checkbox" name="consent" value="yes" required>
    <span>この写真を使う権利があることを確認しました。権利者から依頼があった場合は、写真が削除されることに同意します。</span></label>
  <div class="notice" data-result role="status" hidden></div>
  <button class="btn btn-large" type="submit">写真を申請する</button>
</form>
</div>`;
  return layout({ title: "カード写真を投稿", current: "/submit.html", path: "/card-photo.html",
    description: "作品カードの背景に使う写真を募集しています。", body,
    head: `\n<script src="/card-photo.js" defer></script>` });
}

export function postPage(movies) {
  const options = sortYomi(movies, movies).map((m) => `<option value="${esc(m.slug)}">${esc(m.title)}（${esc(m.year)}）</option>`).join("");
  const body = `
<div class="form-page">
<p class="section-label">投稿する</p>
<h1 class="page-title">Fun fact・ロケ地・リンクを投稿する</h1>
<p class="lead">好きな映画の Fun fact（雑学）や、訪れたロケ地、映画がもっと楽しくなるおすすめのページを教えてください。管理人が内容を確認してから公開します。</p>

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
      <option value="general">特定の作品なし（映画全般のページの紹介など）</option>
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
    <label for="url" id="url-label">参考にしたページのURL（任意）</label>
    <input id="url" name="url" type="url" inputmode="url" maxlength="500" placeholder="https://" autocomplete="off">
    <p class="hint" id="url-hint">情報のもとになった記事などがあれば入れてください。</p>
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
    <fieldset class="photo-kind" data-photo-kind hidden>
      <legend>この写真は？</legend>
      <label class="kind-option"><input type="radio" name="photo_kind" value="own" checked><span>自分で撮影した写真</span></label>
      <label class="kind-option"><input type="radio" name="photo_kind" value="quote"><span>作品の画像を引用する</span></label>
    </fieldset>
    <label class="consent" data-own-box hidden><input type="checkbox" name="photo_own_ok" value="yes">
      <span>この写真は、自分で撮影したものです（上映中のスクリーンの撮影ではありません）。</span></label>
    <div class="quote-box" data-quote-box hidden>
      <div class="field">
        <label for="photo_source">出典 <em>必須</em></label>
        <input id="photo_source" name="photo_source" type="text" maxlength="150" placeholder="例：『ローマの休日』（1953年／パラマウント映画）公式サイトより" autocomplete="off">
        <p class="hint">作品名・権利者（映画会社など）・どこに掲載されていた画像かを書いてください。</p>
      </div>
      <div class="notice" role="note">
        <strong>引用のルール（著作権法 第32条）</strong>
        <ol>
          <li><b>本文が主、画像が従</b>：本文を100文字以上書き、画像についての自分の考察や説明を中心にしてください。画像を見せることが目的の投稿はできません。</li>
          <li><b>必要な1枚だけ</b>：本文の説明に本当に必要な画像だけにしてください。</li>
          <li><b>加工しない</b>：切り抜き・文字入れ・色の変更などはしないでください（サイズの縮小は自動で行います）。</li>
          <li><b>出典を書く</b>：上の「出典」欄に必ず書いてください。画像には「引用」と表示されます。</li>
          <li><b>公開済みのもの</b>：公式に公開されている画像だけにしてください。流出画像や試写会での撮影はできません。</li>
        </ol>
      </div>
      <label class="consent"><input type="checkbox" name="quote_ok" value="yes">
        <span>引用のルールを読み、守っていることを確認しました。権利者から削除の依頼があった場合は、削除されることに同意します。</span></label>
    </div>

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
    <span><a href="/guidelines.html" target="_blank">投稿ガイドライン</a>を読み、写真の著作権のルールを守っていることを確認しました。</span></label>

  <div class="notice" id="post-result" role="status" hidden></div>
  <button class="btn btn-large" id="post-submit" type="submit">投稿する</button>
</form>
</div>`;
  return layout({ title: "Fun fact・ロケ地・リンクを投稿", current: "/posts.html", path: "/post.html",
    description: "映画の Fun fact（雑学）、ロケ地、おすすめリンクを投稿できます。", body,
    head: `\n<script src="/post-form.js" defer></script>` });
}

export function submitPage() {
  const genres = GENRES.map((g) => `<label class="check-chip"><input type="checkbox" name="genres" value="${esc(g)}"><span>${esc(g)}</span></label>`).join("");
  const body = `
<div class="form-page">
<p class="section-label">作品を投稿</p>
<h1 class="page-title">観た映画を投稿する</h1>
<p class="lead">サイトにまだない映画を投稿してください。作品ページには、公開年・監督・あらすじなどの<b>客観的な情報</b>を載せます。</p>
<ol class="flow-steps">
  <li><b>作品名を入れて「作品情報を自動で入力」</b>を押すと、あらすじまで自動で入ります。</li>
  <li><b>そのまま投稿</b>すると、すぐに作品ページとして公開されます。</li>
  <li>内容を<b>直して投稿</b>した場合は、どこを直したかを運営者が確認してから公開します。</li>
</ol>

<form id="submit-form" class="post-form" data-endpoint="/api/movies" novalidate>
  <input type="hidden" name="wikidata" value="">
  <h2 class="form-section">作品の情報</h2>
  <div class="field">
    <label for="m-title">作品名 <em>必須</em></label>
    <div class="lookup-row">
      <input id="m-title" name="title" type="text" maxlength="80" required placeholder="例：ローマの休日">
      <button type="button" class="btn" data-lookup>作品情報を自動で入力</button>
    </div>
    <p class="hint">作品名を入れてボタンを押すと、分かる範囲で公開年・監督・主演・脚本・撮影・音楽・受賞歴・あらすじを自動で入力します。入力された内容は自由に書き換えられます（書き換えた場合は、運営者の確認後に公開）。</p>
    <div class="lookup-box" data-lookup-box hidden aria-live="polite"></div>
    <p class="hint" data-yomi-toggle-wrap>読み方は作品名から自動で判断します。読み方が特殊な作品は<button type="button" class="link-button" data-yomi-toggle>こちらから読み方を入力</button>してください。</p>
  </div>
  <div class="field" data-yomi-field hidden>
    <label for="m-yomi">よみがな <em data-yomi-required hidden>必須</em></label>
    <input id="m-yomi" name="yomi" type="text" maxlength="120" placeholder="例：しちにんのさむらい">
    <p class="hint" data-yomi-hint>ひらがなで入力してください。五十音順の並びに使います。</p>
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
  <div class="field-pair">
    <div class="field">
      <label for="m-writer">脚本</label>
      <input id="m-writer" name="writer" type="text" maxlength="60" placeholder="例：ダルトン・トランボ">
    </div>
    <div class="field">
      <label for="m-cinematographer">撮影</label>
      <input id="m-cinematographer" name="cinematographer" type="text" maxlength="60" placeholder="例：フランツ・プラナー">
    </div>
  </div>
  <div class="field-pair">
    <div class="field">
      <label for="m-music">音楽</label>
      <input id="m-music" name="music" type="text" maxlength="60" placeholder="例：ジョルジュ・オーリック">
    </div>
    <div class="field"></div>
  </div>
  <fieldset class="field">
    <legend>ジャンル（3つまで）</legend>
    <div class="check-chips">${genres}</div>
  </fieldset>
  <div class="field">
    <label for="m-synopsis">あらすじ <em>必須</em></label>
    <textarea id="m-synopsis" name="synopsis" rows="5" minlength="20" maxlength="600" required placeholder="例：ヨーロッパを訪れた某国の王女アンは、窮屈な日程に嫌気がさして大使館を抜け出す。ローマの街で新聞記者ジョーと出会い、一日だけの自由を楽しむが……"></textarea>
    <p class="hint"><span data-count-for="m-synopsis">0 / 600</span>　<b>結末は書かないでください。</b>公式サイトやほかのサイトの文章をそのまま写さず、自分の言葉でまとめてください。自動入力のあらすじは、公開情報をもとにAIが作った文章です。</p>
  </div>
  <div class="field">
    <label for="m-awards">受賞歴（任意）</label>
    <textarea id="m-awards" name="awards" rows="3" maxlength="400" placeholder="1行に1つ書いてください。&#10;例：第26回アカデミー賞 主演女優賞"></textarea>
  </div>

  <h2 class="form-section">あなたの点数と感想（任意）</h2>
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
    <label for="m-review">レビュー（任意）</label>
    <textarea id="m-review" name="review" rows="7" maxlength="2000" placeholder="どこが良かったかを、ネタバレなしで書いてください。段落を分けるときは、空行を入れてください。"></textarea>
    <p class="hint"><span data-count-for="m-review">0 / 2000</span>　ネタバレは書かないでください。</p>
  </div>
  <div class="field">
    <label for="m-name">ニックネーム（任意）</label>
    <input id="m-name" name="name" type="text" maxlength="30" placeholder="空欄の場合は「名無しの映画好き」になります" autocomplete="nickname">
  </div>
  <div class="hp" aria-hidden="true"><input name="website" type="text" tabindex="-1" autocomplete="off"></div>
  <label class="consent"><input type="checkbox" name="consent" value="yes" required>
    <span><a href="/guidelines.html" target="_blank">投稿ガイドライン</a>を読み、自分で書いたあらすじやレビューは、自分の言葉で書いたものであることを確認しました。</span></label>
  <div class="publish-status" data-publish-status aria-live="polite" hidden></div>
  <div class="notice" data-result role="status" hidden></div>
  <button class="btn btn-large" type="submit">作品を投稿する</button>
</form>
</div>`;
  return layout({ title: "作品を投稿", current: "/submit.html", path: "/submit.html",
    description: "観た映画を、作品情報・あらすじと一緒に投稿できます。", body,
    head: `\n<script src="/submit.js" defer></script>` });
}

export function postsPage() {
  const body = `
<p class="section-label">みんなの投稿</p>
<h1 class="page-title">みんなの Fun fact・ロケ地・リンク</h1>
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
    description: "映画の Fun fact（雑学）、ロケ地、おすすめリンクについてのみんなの投稿。", body,
    head: `\n<script src="/posts.js" defer></script>` });
}

export function guidelinesPage() {
  const body = `
<div class="prose">
<p class="section-label">投稿ガイドライン</p>
<h1 class="page-title">投稿ガイドライン</h1>
<p>${esc(config.siteName)}は、映画好きのみなさんが作品のレビューや Fun fact（雑学）、ロケ地の情報を持ち寄り、語り合う場所です。気持ちよく使っていただくために、次のルールを守ってください。</p>

<h2>作品・レビューの投稿</h2>
<ul>
  <li>作品ページには、公開年・監督・主演・脚本・撮影・音楽・受賞歴・あらすじなど、<b>客観的な情報</b>を載せます。分かる範囲で正確に書いてください。</li>
  <li>あらすじは結末を書かず、自分の言葉でまとめてください。公式サイトやほかのサイトの文章をそのまま写すことはできません。</li>
  <li>レビューは、あなた自身が観て、自分の言葉で書いたものにしてください。ほかのサイトや雑誌の文章の丸写しはできません。</li>
  <li>ネタバレは書かないでください。</li>
  <li>すでにサイトにある作品は、新しく投稿できません。その作品のページのチャットや Fun fact で感想を共有してください。</li>
</ul>

<h2 id="pops">推しポップ</h2>
<ul>
  <li>作品の「ここが好き！」「こんな時に観てほしい」を、<b>40文字以内のひとこと</b>で書いてください。</li>
  <li><b>ネタバレは禁止</b>です。結末や犯人、どんでん返しの中身は書かないでください。</li>
  <li>悪口や、ほかの人・作品をけなす内容は書けません。通報が3件たまったポップは自動で非表示になります。</li>
  <li>いいねがいちばん多いポップが、その作品のカードに貼られます（カードに貼られるのは、毎日えらばれる3作品だけです）。いいねはひとつのポップにつき1回までです。</li>
  <li>「S.S.B店員」のポップは、運営が最初に貼ったものです。</li>
</ul>

<h2>投稿できる写真</h2>
<ul>
  <li>あなた自身が撮影した写真</li>
  <li>ロケ地の風景など、撮影が許可されている場所の写真</li>
  <li>著作権法の「引用」のルールを守った、作品の場面写真・ポスターなどの画像（下の「画像の引用」を参照）</li>
</ul>

<h2 id="card-photo">作品カードの写真</h2>
<ul>
  <li>作品カードの背景に使う写真は、作品ページの「この作品のカード写真を投稿」から申請できます。管理人が確認してから使います。</li>
  <li>使えるのは、自分で撮影した写真、権利者から使用の許可を得た画像、自由に使えるライセンス（パブリックドメイン・CC0 など）の画像だけです。</li>
  <li>カードの写真には文章がないため、「引用」にはあたりません。許可のない場面写真・ポスターは使えません。</li>
</ul>

<h2 id="quote">画像の引用（場面写真・ポスターなど）</h2>
<p>著作権法 第32条の「引用」にあたる場合に限り、作品の画像を投稿できます。次のすべてを守ってください。</p>
<ul>
  <li><b>本文が主、画像が従</b>：本文を100文字以上書き、その画像について自分の考察や説明を中心にしてください。画像を見せること自体が目的の投稿はできません。</li>
  <li><b>必要な範囲だけ</b>：本文の説明に必要な画像1枚だけにしてください。</li>
  <li><b>はっきり区別する</b>：引用した画像には、サイトが自動で「引用」と表示します。</li>
  <li><b>出典を書く</b>：作品名・権利者・掲載元を必ず書いてください。</li>
  <li><b>加工しない</b>：切り抜き・文字入れ・色の変更などはできません。</li>
  <li><b>公開済みのものだけ</b>：公式に公開された画像に限ります。流出画像、試写会や上映中の撮影、公開前の画像はできません。</li>
  <li>ネタバレになる場面の画像は引用しないでください。</li>
</ul>
<p>引用にあたるかどうかは、最終的には個別に判断されます。管理人が「引用」にあたらないと判断した投稿は公開しません。また、権利者から依頼があった場合は削除します。</p>

<h2>投稿できない写真</h2>
<ul>
  <li>「引用」のルールを守っていない場面写真・ポスター・パンフレット・配信画面のスクリーンショットなど</li>
  <li>ほかの人が撮影した写真や、イラストなどの作品（映画会社が公開している画像は、引用のルールを守れば投稿できます）</li>
  <li>上映中の映画館内でスクリーンを撮影した写真（映画盗撮防止法で禁止されています）</li>
  <li>撮影が禁止されている場所で撮った写真</li>
  <li>知らない人の顔がはっきり分かる写真、車のナンバーや個人の住まいが特定できる写真</li>
</ul>

<h2 id="links">リンク（URL）の紹介</h2>
<ul>
  <li>インタビュー記事、公式の予告編、ロケ地の紹介、作品の解説など、その映画をもっと楽しめるページを紹介してください。</li>
  <li>どんなページか、どこがおすすめかを、自分の言葉でひとこと添えてください。</li>
  <li>YouTube の動画のURLを紹介すると、作品ページでそのまま再生できます。紹介できるのは、映画会社・配給会社の公式チャンネルの予告編や、作った本人が公開している動画だけです。</li>
  <li>違法にアップロードされた動画・漫画・映画、海賊版サイト、ネタバレだけのまとめ、アダルト・出会い系・ギャンブルのサイト、ウイルスや詐欺が疑われるサイトは紹介できません。</li>
  <li>自分のお店・ブログ・商品の宣伝や、アフィリエイトのリンクは投稿できません。</li>
  <li>リンク先の内容は、それぞれのサイトの責任で公開されています。当サイトは、リンク先の内容を保証しません。</li>
  <li>チャットには、URLは書き込めません。リンクは「投稿する」ページから紹介してください。</li>
</ul>

<h2 id="score">点数のつけ方</h2>
<ul>
  <li>作品の点数（10点満点）は、管理人または作品の投稿者が付けた点数と、語り場でみんなが付けた点数の平均です。</li>
  <li>語り場に書き込むときに、点数を選んで付けられます（0.5点きざみ）。</li>
  <li>点数はひとり1作品につき1つです。付け直すと、新しい点数に置きかわります。</li>
  <li>ルール違反で非表示・削除されたメッセージの点数は、集計から外れます。順位を不自然に動かす目的の書き込みは削除します。</li>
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
<p>作品・Fun fact・ロケ地・リンクの投稿は、管理人が内容を確認してから公開します。チャットはすぐに表示されますが、ルールに合わないものは削除します。</p>

<h2>投稿の扱い</h2>
<p>投稿の著作権は投稿者にありますが、投稿された文章と写真を当サイト内で表示することを許可していただいたものとします。写真は送信前に縮小され、撮影位置などの情報は取り除かれます。</p>

<h2 id="takedown">削除のご依頼</h2>
<p>ご自身の権利を侵害している投稿や、自分の投稿を削除したい場合は、<a href="/about.html#contact">運営者情報</a>のお問い合わせ先までご連絡ください。投稿のページと内容をお知らせいただければ、確認のうえ対応します。</p>
</div>`;
  return layout({ title: "投稿ガイドライン", path: "/guidelines.html",
    description: `${config.siteName}への投稿とチャットのルール、写真の著作権についての注意。`, body });
}

export function adminPage(movies = []) {
  const body = `
<p class="section-label">管理</p>
<h1 class="page-title">投稿の管理</h1>
<form id="login" class="post-form admin-login" action="/admin.html" method="post">
  <!-- iPhone などのパスワード自動入力が、保存したパスワードを見つけやすいように、ユーザー名の欄を見えない形で置く -->
  <input class="sr-only" type="text" name="username" autocomplete="username" value="admin" tabindex="-1" aria-hidden="true">
  <div class="field">
    <label for="admin-password">管理用パスワード</label>
    <input id="admin-password" name="password" type="password" autocomplete="current-password" required>
  </div>
  <p class="hint" id="login-msg" aria-live="polite"></p>
  <button class="btn" type="submit">ログイン</button>
</form>
<div id="admin-main" hidden>
  <section class="admin-stats" aria-labelledby="stats-h">
    <h2 id="stats-h" class="movie-sub">サイトの数字</h2>
    <div class="admin-stat-grid" id="admin-stats"><p class="hint">読み込んでいます…</p></div>
  </section>
  <section class="admin-regulars" data-admin-qa aria-labelledby="aq-h">
    <h2 id="aq-h" class="movie-sub">今月の質問の答え</h2>
    <p class="hint">答えはすぐ公開されます（3人から通報されると自動で非表示）。気になる答えはここで非表示・削除できます。</p>
    <div data-aq-list></div>
  </section>
  <section class="admin-regulars" data-admin-picksuggest aria-labelledby="aps-h">
    <h2 id="aps-h" class="movie-sub">10本特集への「わたしのおすすめ」</h2>
    <p class="hint">承認すると特集ページに載り、「わたしも推す」を集められます。毎月1日に、先月の上位3本がその特集の8〜10番目に入ります。</p>
    <div class="chips" role="group" aria-label="表示するおすすめ">
      <button type="button" class="chip" data-aps-tab="pending" aria-pressed="true">確認待ち</button>
      <button type="button" class="chip" data-aps-tab="approved" aria-pressed="false">公開中</button>
    </div>
    <div data-aps-list></div>
  </section>
  <section class="admin-regulars" data-admin-regulars aria-labelledby="ar-h">
    <h2 id="ar-h" class="movie-sub">常連さんの棚</h2>
    <div class="chips" role="group" aria-label="表示する棚">
      <button type="button" class="chip" data-ar-tab="pending" aria-pressed="true">確認待ち</button>
      <button type="button" class="chip" data-ar-tab="approved" aria-pressed="false">公開中</button>
    </div>
    <div data-ar-list></div>
  </section>
  <div class="chips admin-tabs" role="group" aria-label="管理する内容">
    <button type="button" class="chip" data-type-tab="movies" aria-pressed="true">作品の投稿</button>
    <button type="button" class="chip" data-type-tab="posts" aria-pressed="false">Fun fact・ロケ地・リンク</button>
    <button type="button" class="chip" data-type-tab="chat" aria-pressed="false">チャット</button>
    <button type="button" class="chip" data-type-tab="pops" aria-pressed="false">推しポップ</button>
    <button type="button" class="chip" data-type-tab="cards" aria-pressed="false">カード写真</button>
  </div>
  <p class="hint" id="share-msg" aria-live="polite" hidden></p>
  <section class="x-post x-auto" id="x-auto" aria-labelledby="x-auto-h" hidden>
    <h2 id="x-auto-h">X 自動投稿</h2>
    <p class="hint">「承認」した文章を、毎日20時（日本時間）に1件ずつ投稿します。写真がある作品（📷）は写真を添付して投稿し、優先して先に投稿します（その中では古い順）。「今すぐ投稿」で、すぐに投稿することもできます。</p>
    <div class="x-auto-status" data-xa-status><p class="hint">読み込んでいます…</p></div>
    <details class="x-add">
      <summary><b>新しい文章を追加</b></summary>
      <form class="post-form" data-xa-add>
        <label class="field"><span>作品名（または作品ページのアドレスの最後の部分。例：cagliostro）</span><input name="movie" required maxlength="120"></label>
        <label class="field"><span>文章（URL とハッシュタグは自動で付きます）</span><textarea name="text" rows="5" required maxlength="400"></textarea></label>
        <label class="field"><span>ハッシュタグ（# なし・空白区切り。空欄でも可）</span><input name="tags" maxlength="80"></label>
        <p class="hint" data-xa-add-msg aria-live="polite"></p>
        <button class="btn" type="submit">下書きに追加</button>
      </form>
    </details>
    <div data-xa-list></div>
  </section>
  ${xPostBox(movies)}
  ${instaPostBox(movies)}
  <div class="chips" role="group" aria-label="表示する投稿" id="status-tabs">
    <button type="button" class="chip" data-status-tab="pending" aria-pressed="true">確認待ち</button>
    <button type="button" class="chip" data-status-tab="approved" aria-pressed="false">公開中</button>
  </div>
  <p class="empty" id="admin-msg" hidden></p>
  <div class="notice notice-warn" id="cards-note" role="note" hidden>
    <strong>カード写真に使えるのは、使ってよい写真だけです</strong>
    <ul>
      <li>自分で撮影した写真（ロケ地など）、または配給会社などから使用の許可を得た宣伝用の画像を使ってください。</li>
      <li>カードの写真は文章のない「見せるための画像」なので、著作権法の「引用」にはあたりません。許可のない場面写真・ポスターは使えません。</li>
      <li>「申請（確認待ち）」では、投稿者から届いた写真を確認できます。「許可を得た」「ライセンス」の申請は、許可の内容や入手先を読んで、納得できるものだけ公開してください。</li>
      <li>許可の条件でクレジット（© 表記）が必要な場合は、「クレジット」に入力してください。カードの左上に小さく表示されます。</li>
    </ul>
  </div>
  <div class="post-list" id="admin-list"></div>
</div>`;
  return layout({ title: "投稿の管理", path: "/admin.html", description: "管理ページ", body,
    head: `\n<meta name="robots" content="noindex, nofollow">\n<script src="/share-card.js" defer></script>\n<script src="/insta.js" defer></script>\n<script src="/admin.js" defer></script>\n<script src="/xauto.js" defer></script>\n<script src="/admin-regulars.js" defer></script>` });
}

// Document Warehouse（映画賞の記録倉庫）
export function warehousePage(movies) {
  return layout({ title: "Document Warehouse（映画賞の記録倉庫）", current: "/warehouse.html", path: "/warehouse.html",
    description: "アカデミー賞・カンヌ・ヴェネツィア・ベルリン国際映画祭・日本アカデミー賞の歴代受賞作品と受賞者の一覧。", body: warehouseTop(movies), side: sidebar(movies, { warehouse: "top" }) });
}
export function warehouseAwardPage(id, movies) {
  const page = warehouseAwardBody(id, movies);
  if (!page) return null;
  return layout({ title: page.title, current: "/warehouse.html", path: `/warehouse/${id}.html`, description: page.description, body: page.body, side: sidebar(movies, { warehouse: id }) });
}

export function notFoundPage() {
  const body = `
<p class="section-label">404</p>
<h1 class="page-title">ページが見つかりません</h1>
<p class="lead">URLが間違っているか、ページが削除された可能性があります。</p>
<p><a class="btn" href="/">トップページへ</a>　<a class="btn btn-ghost" href="/list.html">作品をさがす</a></p>`;
  return layout({ title: "ページが見つかりません", path: "/404", description: "ページが見つかりません", body });
}

// ---------- 特集ページ（検索で見つけてもらうための、ジャンル・年代・監督ごとのページ） ----------
// URL：/features.html（一覧）、/genre/horror.html、/decade/1980s.html、/genre/horror-1980s.html、/director/黒澤明.html
const GENRE_SLUGS = { "ドラマ": "drama", "コメディ": "comedy", "アクション": "action", "SF": "sf", "ファンタジー": "fantasy", "ホラー": "horror",
  "サスペンス": "suspense", "ミステリー": "mystery", "恋愛": "romance", "アニメ": "anime", "ミュージカル": "musical", "時代劇": "jidaigeki",
  "戦争": "war", "ドキュメンタリー": "documentary", "家族": "family", "青春": "youth", "音楽": "music", "犯罪": "crime", "西部劇": "western" };
const SLUG_GENRES = Object.fromEntries(Object.entries(GENRE_SLUGS).map(([g, s]) => [s, g]));
// 「ホラー映画」のように呼ぶ。時代劇・西部劇はそのまま
const genreNoun = (g) => (["時代劇", "西部劇"].includes(g) ? g : `${g}映画`);
const COMBO_MIN = 6;    // 年代×ジャンルの特集を作る最低本数
const DIRECTOR_MIN = 3; // 監督の特集を作る最低本数
const genreHref = (g, d) => `/genre/${GENRE_SLUGS[g]}${d ? `-${d}s` : ""}.html`;
const decadeHref = (d) => `/decade/${d}s.html`;
const directorHref = (n) => `/director/${encodeURIComponent(n)}.html`;
// 点数の高い順。点数のない作品は後ろに、新しい順で並べる
const byScore = (a, b) => (b.score ?? -1) - (a.score ?? -1) || b.year - a.year || byYomi(a, b);
const hasGenre = (m, g) => (m.genres ?? []).includes(g);

// 作品データから、作れる特集の一覧を数える
function featureIndex(movies) {
  return memoized("feat", movies, () => makeFeatureIndex(movies));
}
function makeFeatureIndex(movies) {
  const genres = new Map(), decades = new Map(), combos = new Map(), dirs = new Map();
  for (const m of movies) {
    const d = decadeOf(m.year);
    decades.set(d, (decades.get(d) ?? 0) + 1);
    for (const g of m.genres ?? []) {
      if (!GENRE_SLUGS[g]) continue;
      genres.set(g, (genres.get(g) ?? 0) + 1);
      combos.set(`${g}|${d}`, (combos.get(`${g}|${d}`) ?? 0) + 1);
    }
    for (const n of new Set(directorsOf(m))) {
      const k = normName(n);
      const e = dirs.get(k) ?? { name: n, n: 0 };
      e.n++;
      dirs.set(k, e);
    }
  }
  return {
    genres: [...genres].sort((a, b) => b[1] - a[1]).map(([g, n]) => ({ g, n })),
    decades: [...decades].sort((a, b) => b[0] - a[0]).map(([d, n]) => ({ d, n })),
    combos: [...combos].filter(([, n]) => n >= COMBO_MIN).map(([k, n]) => { const [g, d] = k.split("|"); return { g, d: Number(d), n }; })
      .sort((a, b) => b.d - a.d || b.n - a.n),
    directors: [...dirs.values()].filter((e) => e.n >= DIRECTOR_MIN).sort((a, b) => b.n - a.n || jaCollator.compare(a.name, b.name)),
  };
}

// 作品が載っている特集（作品ページの下に出す）
function featuresFor(m, movies) {
  const idx = featureIndex(movies);
  const d = decadeOf(m.year);
  const out = [];
  for (const g of m.genres ?? []) {
    if (idx.combos.some((c) => c.g === g && c.d === d)) out.push([genreHref(g, d), `${d}年代の${genreNoun(g)}`]);
    if (GENRE_SLUGS[g]) out.push([genreHref(g), `${genreNoun(g)}のおすすめ`]);
  }
  for (const n of directorsOf(m)) {
    const e = idx.directors.find((x) => normName(x.name) === normName(n));
    if (e) out.push([directorHref(e.name), `${e.name}監督の映画`]);
  }
  out.push([decadeHref(d), `${d}年代の映画`]);
  return out;
}

function featureChips(links) {
  return `<div class="chips">${links.map(([h, l, n]) => `<a class="chip" href="${h}">${esc(l)}${n ? `<small> ${n}本</small>` : ""}</a>`).join("")}</div>`;
}

// 一覧の中で多い監督・ジャンル・年代を、紹介文用に数える
const topOf = (list) => {
  const c = new Map();
  for (const x of list) c.set(x, (c.get(x) ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1])[0];
};

const FEATURE_MAX = 120;
function featureBody({ label, kind, list, counts, crumbs, related, intro, moreHref = "" }) {
  const best = list[0];
  const years = list.map((m) => m.year);
  const hasScore = (m) => m.score !== null && m.score !== undefined && m.score !== "";
  const facts = hasScore(best) ? [`いちばん点数が高いのは『${best.title}』（${best.year}年・${score(best.score)}点）です。`] : [];
  if (kind !== "decade" && kind !== "combo") facts.push(`公開年は${Math.min(...years)}年から${Math.max(...years)}年まで。`);
  if (kind !== "director") {
    const td = topOf(list.flatMap(directorsOf));
    if (td && td[1] >= 2) facts.push(`この中で作品が多い監督は、${td[0]}（${td[1]}本）です。`);
  } else {
    const tg = topOf(list.flatMap((m) => m.genres ?? []));
    if (tg) facts.push(`いちばん多いジャンルは「${tg[0]}」（${tg[1]}本）です。`);
  }
  const top = list.slice(0, 5);
  return `
<nav class="crumbs" aria-label="パンくず"><a href="/features.html">特集</a> ／ ${crumbs}</nav>
<p class="section-label">特集</p>
<h1 class="page-title">${esc(label)}<span class="count-badge">${list.length}本</span></h1>
<p class="lead">${esc(intro)}${esc(facts.join(""))}</p>
<section class="feat-top" aria-labelledby="feat-top-h">
  <h2 class="group-title" id="feat-top-h">まずはこの${top.length}本</h2>
  <ol class="feat-picks">${top.map((m) => `
    <li><a href="${href(m)}"><b>${esc(m.title)}</b><span>（${esc(m.year)}年${m.director ? `・${esc(m.director)}監督` : ""}）</span></a>
      ${hasScore(m) ? `<span class="feat-score">${score(m.score)}点</span>` : ""}${m.catch ? `<p>${esc(m.catch)}</p>` : ""}</li>`).join("")}
  </ol>
</section>
<section class="group">
  <h2 class="group-title">点数の高い順に${Math.min(list.length, FEATURE_MAX)}本<span>${list.length}本</span></h2>
  <ol class="grid rank-grid">${list.slice(0, FEATURE_MAX).map((m, i) => `<li>${card(m, counts, i + 1)}</li>`).join("")}</ol>
  ${list.length > FEATURE_MAX && moreHref ? `<p class="hint" style="margin-top:16px"><a href="${esc(moreHref)}">残りの${list.length - FEATURE_MAX}本も見る（一覧ページへ） ›</a></p>` : ""}
</section>
${related.length ? `<section class="group"><h2 class="group-title">ほかの特集</h2>${featureChips(related)}</section>` : ""}
<p class="hint" style="margin-top:24px"><a href="/features.html">特集の一覧へ ›</a></p>`;
}

function featureLayout({ label, description, path, body, movies, list }) {
  const jsonLd = `
<script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org", "@type": "ItemList", name: label,
    itemListElement: list.slice(0, 20).map((m, i) => ({ "@type": "ListItem", position: i + 1, url: config.siteUrl + href(m), name: m.title })),
  }).replace(/</g, "\\u003c")}</script>`;
  return layout({ title: label, path, description, body, jsonLd, side: sidebar(movies), current: "/features.html" });
}

export function genreFeaturePage(slug, decade, movies, counts) {
  const g = SLUG_GENRES[slug];
  if (!g) return null;
  const idx = featureIndex(movies);
  if (decade) {
    const d = Number(decade);
    const list = movies.filter((m) => hasGenre(m, g) && decadeOf(m.year) === d).sort(byScore);
    if (list.length < COMBO_MIN) return null;
    const label = `${d}年代の${genreNoun(g)}おすすめ${list.length}本`;
    const related = [
      ...idx.combos.filter((c) => c.g === g && c.d !== d).map((c) => [genreHref(c.g, c.d), `${c.d}年代の${genreNoun(c.g)}`, c.n]),
      ...idx.combos.filter((c) => c.d === d && c.g !== g).map((c) => [genreHref(c.g, c.d), `${c.d}年代の${genreNoun(c.g)}`, c.n]),
      [genreHref(g), `${genreNoun(g)}（全年代）`], [decadeHref(d), `${d}年代の映画（全ジャンル）`],
    ];
    const body = featureBody({ label, kind: "combo", list, counts, related, moreHref: listHref({ genre: g }),
      crumbs: `<a href="${genreHref(g)}">${esc(genreNoun(g))}</a> ／ ${d}年代`,
      intro: `${d}年代（${d}〜${d + 9}年）に公開された${genreNoun(g)}${list.length}本を、点数の高い順に紹介します。` });
    return featureLayout({ label, path: genreHref(g, d), body, movies, list,
      description: `${d}年代の${genreNoun(g)}のおすすめ名作${list.length}本を点数順に紹介。1位は『${list[0].title}』。あらすじ・レビュー・みんなの点数つき。` });
  }
  const list = movies.filter((m) => hasGenre(m, g)).sort(byScore);
  if (!list.length) return null;
  const label = `${genreNoun(g)}のおすすめ名作${list.length}本`;
  const related = [
    ...idx.combos.filter((c) => c.g === g).map((c) => [genreHref(c.g, c.d), `${c.d}年代の${genreNoun(c.g)}`, c.n]),
    ...idx.genres.filter((x) => x.g !== g).map((x) => [genreHref(x.g), genreNoun(x.g), x.n]),
  ];
  const body = featureBody({ label, kind: "genre", list, counts, related, moreHref: listHref({ genre: g }), crumbs: esc(genreNoun(g)),
    intro: `${config.siteName}に並んでいる${genreNoun(g)}${list.length}本を、点数の高い順に紹介します。` });
  return featureLayout({ label, path: genreHref(g), body, movies, list,
    description: `${genreNoun(g)}のおすすめ名作${list.length}本を点数順に紹介。1位は『${list[0].title}』。年代別の特集もあります。` });
}

export function decadeFeaturePage(decade, movies, counts) {
  const d = Number(decade);
  const list = movies.filter((m) => decadeOf(m.year) === d).sort(byScore);
  if (!list.length) return null;
  const idx = featureIndex(movies);
  const label = `${d}年代の映画おすすめ名作${list.length}本`;
  const related = [
    ...idx.combos.filter((c) => c.d === d).map((c) => [genreHref(c.g, c.d), `${c.d}年代の${genreNoun(c.g)}`, c.n]),
    ...idx.decades.filter((x) => x.d !== d).map((x) => [decadeHref(x.d), `${x.d}年代の映画`, x.n]),
  ];
  const body = featureBody({ label, kind: "decade", list, counts, related, moreHref: listHref({ decade: d }), crumbs: `${d}年代`,
    intro: `${d}年代（${d}〜${d + 9}年）に公開された映画${list.length}本を、点数の高い順に紹介します。` });
  return featureLayout({ label, path: decadeHref(d), body, movies, list,
    description: `${d}年代の映画のおすすめ名作${list.length}本を点数順に紹介。1位は『${list[0].title}』。ジャンル別の特集もあります。` });
}

export function directorFeaturePage(name, movies, counts) {
  const want = normName(name);
  const list = movies.filter((m) => directorsOf(m).map(normName).includes(want)).sort(byScore);
  if (list.length < DIRECTOR_MIN) return null;
  const idx = featureIndex(movies);
  const shown = idx.directors.find((x) => normName(x.name) === want)?.name ?? name;
  const label = `${shown}監督の映画${list.length}本（おすすめ順）`;
  const genres = [...new Set(list.flatMap((m) => m.genres ?? []))].filter((g) => GENRE_SLUGS[g]);
  const related = [
    ...genres.map((g) => [genreHref(g), genreNoun(g)]),
    ...idx.directors.filter((x) => normName(x.name) !== want).slice(0, 24).map((x) => [directorHref(x.name), `${x.name}監督`, x.n]),
  ];
  const body = featureBody({ label, kind: "director", list, counts, related, crumbs: `<a href="/features.html#directors">監督</a> ／ ${esc(shown)}`,
    intro: `${shown}監督の作品${list.length}本を、点数の高い順に紹介します。` });
  return featureLayout({ label, path: directorHref(shown), body, movies, list,
    description: `${shown}監督の映画${list.length}本をおすすめ順に紹介。1位は『${list[0].title}』。あらすじ・レビュー・みんなの点数つき。` });
}

export function featuresPage(movies) {
  const idx = featureIndex(movies);
  const byDecade = idx.decades.map(({ d }) => [d, idx.combos.filter((c) => c.d === d)]).filter(([, l]) => l.length);
  const body = `
<p class="section-label">特集</p>
<h1 class="page-title">特集</h1>
<p class="lead">ジャンル・年代・監督ごとに、おすすめの作品を点数の高い順に並べた特集ページです。作品が増えると、特集も自動で増えます。迷ったときは、まず「選んだ理由つきの10本特集」からどうぞ。</p>
<section class="group"><h2 class="group-title">迷ったらこの10本（選んだ理由つき）</h2>${picksList()}</section>
<section class="group"><h2 class="group-title">ジャンル別</h2>${featureChips(idx.genres.map((x) => [genreHref(x.g), genreNoun(x.g), x.n]))}</section>
<section class="group"><h2 class="group-title">年代別</h2>${featureChips(idx.decades.map((x) => [decadeHref(x.d), `${x.d}年代の映画`, x.n]))}</section>
<section class="group"><h2 class="group-title">年代 × ジャンル</h2>
${byDecade.map(([d, l]) => `<h3 class="feat-sub">${d}年代</h3>${featureChips(l.map((c) => [genreHref(c.g, c.d), genreNoun(c.g), c.n]))}`).join("")}
</section>
<section class="group" id="directors"><h2 class="group-title">監督別</h2>${featureChips(idx.directors.map((x) => [directorHref(x.name), x.name, x.n]))}</section>`;
  return layout({ title: "特集（ジャンル・年代・監督別のおすすめ映画）", current: "/features.html", path: "/features.html",
    description: `ジャンル・年代・監督ごとのおすすめ映画特集。${idx.genres.length}ジャンル、${idx.decades.length}年代、${idx.directors.length}人の監督の特集があります。`, body, side: sidebar(movies) });
}

export function featureUrls(movies) {
  const idx = featureIndex(movies);
  return ["/question.html", "/features.html", "/picks.html", "/regulars.html", ...picks.map(pickHref), ...idx.genres.map((x) => genreHref(x.g)), ...idx.decades.map((x) => decadeHref(x.d)),
    ...idx.combos.map((c) => genreHref(c.g, c.d)), ...idx.directors.map((x) => directorHref(x.name))];
}

export function sitemap(movies) {
  const urls = ["/", "/list.html", "/warehouse.html", ...AWARDS.map((a) => `/warehouse/${a.id}.html`), "/ranking.html", "/quiz.html", "/posts.html", "/submit.html", "/post.html", "/guidelines.html", "/about.html", ...featureUrls(movies), ...movies.map(href)];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${esc(config.siteUrl + u)}</loc></url>`).join("\n")}
</urlset>
`;
}

// ---------- 仮画面：店内を歩いて回る棚（ジャンル別・監督別）。/mock/shelf.html ----------
// どの棚も、あいうえお順。行（あ行・か行…）が変わるところに仕切り板を立てる
const SHELF_CHUNK = 48; // 1回に並べる本数（続きは「続きを見る」で足す）
const shelfGenres = (movies) => memoized("shelfG", movies, () => shelfGenresRaw(movies));
function shelfGenresRaw(movies) {
  const g = {};
  for (const m of movies) for (const x of m.genres ?? []) g[x] = (g[x] ?? 0) + 1;
  return GENRES.filter((x) => g[x]).map((x) => ({ id: `g:${x}`, name: x, n: g[x] }));
}
// 50音の棚（あ行…わ行・英数字）
const shelfKanaRows = [...KANA_ROWS.map(([r]) => r), OTHER_ROW];
const firstChar = (m) => {
  const c = toHiragana(String(m.yomi ?? "").trim()).charAt(0);
  return yomiKey(m.yomi).row === OTHER_ROW ? (/[a-z]/i.test(c) ? c.toUpperCase() : "英数") : c;
};
// 濁点・小さい字をのぞいた「もとの字」（が → か、ぉ → お）。50音の中の1文字で探すときに使う
const SMALL_KANA = { "ぁ": "あ", "ぃ": "い", "ぅ": "う", "ぇ": "え", "ぉ": "お", "っ": "つ", "ゃ": "や", "ゅ": "ゆ", "ょ": "よ", "ゎ": "わ", "ゔ": "う" };
const baseChar = (c) => { const h = SMALL_KANA[c] ?? c; return h.normalize("NFD").charAt(0); };
const shelfKana = (movies) => memoized("shelfK", movies, () => {
  const c = {};
  for (const m of movies) { const r = yomiKey(m.yomi).row; c[r] = (c[r] ?? 0) + 1; }
  return shelfKanaRows.map((r) => ({ id: `k:${r}`, name: r === OTHER_ROW ? "英数字" : `${r}行`, label: r === OTHER_ROW ? "英数" : r, n: c[r] ?? 0 }));
});
// 出演者名（表記ゆれを無視）→ { 名前, 作品 }。出演者の棚と検索に使う
const castIndex = (movies) => memoized("cast", movies, () => {
  const idx = new Map();
  for (const m of movies) for (const c of new Set(castOf(m))) {
    const k = normName(c);
    if (!k) continue;
    if (!idx.has(k)) idx.set(k, { name: c, list: [] });
    idx.get(k).list.push(m);
  }
  return idx;
});
// 検索の候補：入力した文字を含む作品・監督・出演者
export function shelfSearch(movies, q) {
  const want = normName(q);
  if (!want) return { movies: [], directors: [], cast: [] };
  const kq = kanaQuery(q), ym = yomiMatches(kq);
  const exactKey = (k) => k === want || (kq !== "" && yomiOf(k) === kq);
  const cast = [...castIndex(movies)].filter(([k]) => k.includes(want) || ym.has(k))
    .sort((a, b) => exactKey(b[0]) - exactKey(a[0]) || b[1].list.length - a[1].list.length || jaCollator.compare(a[1].name, b[1].name))
    .slice(0, 12).map(([k, x]) => ({ id: `c:${x.name}`, name: x.name, n: x.list.length, exact: exactKey(k) }));
  const c = new Map();
  for (const m of movies) for (const d of new Set(directorsOf(m))) { const nd = normName(d); if (nd.includes(want) || ym.has(nd)) c.set(d, (c.get(d) ?? 0) + 1); }
  const isExact = (d) => normName(d) === want || (kq !== "" && yomiOf(d) === kq);
  const directors = [...c].sort((a, b) => isExact(b[0]) - isExact(a[0]) || b[1] - a[1] || jaCollator.compare(a[0], b[0]))
    .slice(0, 12).map(([name, n]) => ({ id: `d:${name}`, name, n, exact: isExact(name) }));
  const rank = (m) => { const t = normName(m.title); return t === want ? 0 : t.startsWith(want) ? 1 : t.includes(want) ? 2 : 3; };
  const hit = movies.filter((m) => [m.title, m.yomi, m.original].some((x) => x && normName(x).includes(want)) && (m.genres ?? []).length);
  const found = hit.map((m) => [rank(m), m]).sort((a, b) => a[0] - b[0] || (yomiKey(a[1].yomi).key < yomiKey(b[1].yomi).key ? -1 : 1)).slice(0, 12)
    .map(([r, m]) => ({ k: m.slug, t: m.title, y: m.year, g: m.genres[0], exact: r === 0 }));
  if (found.length || directors.length || cast.length) return { movies: found, directors, cast };
  // 見つからないときは「もしかして」：表記ゆれを無視した近い監督名・出演者名・作品名
  const near = suggestFor(movies, q, { limit: 16 });
  const dirIdx = directorIndex(movies);
  const maybeDirs = near.filter((x) => x.kind === "director").slice(0, 6)
    .map((x) => ({ id: `d:${x.name}`, name: x.name, n: dirIdx.get(normName(x.name))?.length ?? x.n, exact: false }));
  const maybeMovies = near.filter((x) => x.kind === "movie" && (x.m.genres ?? []).length).slice(0, 8)
    .map((x) => ({ k: x.m.slug, t: x.m.title, y: x.m.year, g: x.m.genres[0], exact: false }));
  const cIdx = castIndex(movies);
  const maybeCast = near.filter((x) => x.kind === "cast" && cIdx.has(normName(x.name))).slice(0, 6)
    .map((x) => ({ id: `c:${x.name}`, name: x.name, n: cIdx.get(normName(x.name)).list.length, exact: false }));
  return { movies: maybeMovies, directors: maybeDirs, cast: maybeCast, maybe: maybeDirs.length + maybeMovies.length + maybeCast.length > 0 };
}
export function shelfJson(movies, id = "", offset = 0, at = "") {
  const genres = shelfGenres(movies);
  let shelf, all;
  if (id === "new" || /^new:\d{4}-\d{2}$/.test(String(id))) {
    // 新作の棚は、日本の公開日の順（仕切り板なし）。「new」は今月、「new:2026-11」はその月。
    // 横にスワイプすると、前の月・次の月の新作の棚に切り替わる（今月より先へは行かない）
    const thisYm = jstToday().key.slice(0, 7);
    let ym = id === "new" ? thisYm : id.slice(4);
    if (ym > thisYm) ym = thisYm;
    const first = memoized("jpFirst", movies, () => movies.reduce((a, x) => (x.jp && String(x.jp).slice(0, 7) < a ? String(x.jp).slice(0, 7) : a), thisYm));
    if (ym < first) ym = first;
    const shift = (k) => { const [y, mo] = ym.split("-").map(Number); const d = new Date(Date.UTC(y, mo - 1 + k, 1)); return d.toISOString().slice(0, 7); };
    all = memoized(`shelfNew:${ym}`, movies, () => movies.filter((x) => String(x.jp ?? "").startsWith(ym))
      .map((x) => [x.jp + yomiKey(x.yomi).key, x]).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map((x) => x[1]));
    const label = (k) => `${Number(k.slice(5))}月`;
    const prev = ym > first ? shift(-1) : null, next = ym < thisYm ? shift(1) : null;
    shelf = { id: ym === thisYm ? "new" : `new:${ym}`, name: `${ym.slice(0, 4) === thisYm.slice(0, 4) ? "" : `${ym.slice(0, 4)}年`}${label(ym)}の新作`, kind: "new",
      month: { cur: ym === thisYm, prev: prev && { id: `new:${prev}`, label: label(prev) }, next: next && { id: next === thisYm ? "new" : `new:${next}`, label: label(next) } } };
  } else if (String(id).startsWith("d:")) {
    const want = normName(id.slice(2));
    all = movies.filter((m) => directorsOf(m).some((d) => normName(d) === want));
    const name = all.length ? directorsOf(all[0]).find((d) => normName(d) === want) : id.slice(2);
    shelf = { id: `d:${name}`, name, kind: "director" };
  } else if (String(id).startsWith("c:")) {
    const x = castIndex(movies).get(normName(id.slice(2)));
    all = x ? [...x.list] : [];
    const name = x?.name ?? id.slice(2);
    shelf = { id: `c:${name}`, name, kind: "cast" };
  } else if (String(id).startsWith("k:") && shelfKanaRows.includes(id.slice(2))) {
    const r = id.slice(2);
    all = movies.filter((m) => yomiKey(m.yomi).row === r);
    shelf = { id, name: r === OTHER_ROW ? "英数字" : `${r}行`, kind: "kana" };
  } else if (/^y:\d{4}$/.test(String(id))) {
    const d = Number(id.slice(2));
    all = movies.filter((m) => decadeOf(m.year) === d);
    shelf = { id: `y:${d}`, name: `${d}年代`, kind: "decade" };
  } else {
    const g = genres.find((x) => x.id === id) ?? genres[0];
    all = movies.filter((m) => (m.genres ?? []).includes(g.name));
    shelf = { id: g.id, name: g.name, kind: "genre" };
  }
  // あいうえお順（英数字で始まる作品は棚の最後）。軽い並べ替えの目印を使う
  // 年代の棚は、公開年の古い順。同じ年の中はあいうえお順。仕切り板は年ごと
  const byYear = shelf.kind === "decade";
  if (shelf.kind !== "new") all = all.map((m) => [yomiKey(m.yomi).key, m]).sort(byYear
    ? (a, b) => a[1].year - b[1].year || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)
    : (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1].year - b[1].year)).map((x) => x[1]);
  // 50音の棚は、最初の1文字ごとに仕切り板を立てる
  const rowOf = (m) => (shelf.kind === "new" ? "" : byYear ? `${m.year}年` : shelf.kind === "kana" ? firstChar(m) : yomiKey(m.yomi).row);
  // at（作品の slug）があれば、その作品が入っている段から並べる
  const atIdx = at ? all.findIndex((m) => m.slug === at) : -1;
  const o = atIdx >= 0 ? Math.floor(atIdx / SHELF_CHUNK) * SHELF_CHUNK : Math.max(0, Math.min(Number(offset) || 0, all.length));
  const chunk = all.slice(o, o + SHELF_CHUNK);
  let lastFace = -99;
  let prevRow = o > 0 ? rowOf(all[o - 1]) : "";
  const items = chunk.map((m, i) => {
    const syn = String(m.synopsis || "").split("\n")[0];
    const face = (m.pop || m.photo) && i - lastFace >= 10 ? (lastFace = i, true) : false;
    const row = rowOf(m);
    const divider = row !== prevRow ? row : "";
    prevRow = row;
    return { k: m.slug, t: m.title, st: cardTitle(m), y: m.year, h: Number(m.hue) || 0, p: m.photo || "", c: m.country || "", r: m.runtime || "",
      d: m.director || "", a: (m.cast ?? []).slice(0, 2).join("、"), g: (m.genres ?? []).join("・"),
      s: syn.length > 90 ? `${syn.slice(0, 88)}…` : syn, u: href(m), f: face, row: divider,
      pop: m.pop ? { b: m.pop.body, n: m.pop.name } : null };
  });
  // 50音の棚：「あ・い・う・え・お」など1文字ずつの入口（その字で始まる最初の作品）
  let chars;
  if (shelf.kind === "kana") {
    const seen = new Map();
    for (const m of all) { const c = baseChar(firstChar(m)); if (!seen.has(c)) seen.set(c, m.slug); }
    chars = [...seen].map(([c, k]) => ({ c, k }));
  }
  return { ...shelf, chars, total: all.length, offset: o, prev: o > 0 ? Math.max(0, o - SHELF_CHUNK) : null, next: o + chunk.length < all.length ? o + chunk.length : null, items };
}
// 店内の棚（トップページと仮画面の両方で使う）。id は最初に出す棚
export function storeSection(movies, id = "") {
  // 棚の中身はページが表示されたあとに読み込む（ページを作る時間を短くするため）
  const first = { id: id || "new" };
  const j = (v) => JSON.stringify(v).replace(/</g, "\\u003c");
  return `<section class="store" id="store" aria-label="店内の棚">
  <form class="store-dir" id="store-dir" autocomplete="off" role="search">
    <label class="store-map-h" for="store-dir-q">作品名・監督名・出演者名で探す</label>
    <div class="store-dir-row"><input type="search" id="store-dir-q" class="store-filter" placeholder="例：七人の侍、スピルバーグ、三船敏郎" enterkeyhint="go"><button type="submit" class="btn btn-small">探す</button></div>
    <div id="store-dir-hits"></div>
  </form>
  <div class="store-new"><button type="button" class="btn btn-small" data-go="new" data-name="今月の新作">今月の新作の棚へ</button></div>
  <details class="store-kana">
    <summary class="store-map-h">50音で探す</summary>
    <div class="store-kana-grid">${shelfKana(movies).map((k) => k.n
      ? `<button type="button" class="kana-link" data-go="${esc(k.id)}" data-name="${esc(k.name)}" title="${esc(k.name)}（${k.n}本）">${esc(k.label)}</button>`
      : `<span class="kana-link is-empty">${esc(k.label)}</span>`).join("")}</div>
  </details>
  <div class="store-bar">
    <label class="store-fx"><input type="checkbox" id="store-fx" checked> 歩くマンガ</label>
  </div>
  <div class="shelf-sign"><span class="shelf-kind" id="shelf-kind"></span><h2 id="shelf-name"></h2><span class="shelf-count" id="shelf-count"></span><button type="button" class="month-btn month-prev" id="month-prev" hidden></button><button type="button" class="month-btn month-next" id="month-next" hidden></button></div>
  <div class="store-chars" id="store-chars" role="group" aria-label="この棚の中を1文字で探す" hidden></div>
  <p class="hint">背表紙や表紙を押すと、写真・監督・あらすじが出ます。棚は、あいうえお順です（新作の棚は、日本で公開された日の順。右にスワイプすると前の月の新作が出ます）。</p>
  <button type="button" class="btn btn-ghost store-more" id="store-prev" hidden></button>
  <div class="store-shelf-wrap"><div class="spine-shelf store-shelf" id="store-shelf"></div></div>
  <button type="button" class="btn btn-ghost store-more" id="store-more" hidden></button>
</section>
<div class="walk" id="walk" hidden>
  <div class="manga" aria-hidden="true">
    <div class="manga-lines"></div>
    <div class="manga-shelves"></div>
    <p class="manga-sfx">テクテク</p>
    <div class="manga-sign"><span id="walk-to"></span></div>
    <div class="manga-walker">
      <p class="manga-bubble b1" id="walk-say1"></p>
      <p class="manga-bubble b2" id="walk-say2"></p>
      <svg class="manga-guy" viewBox="0 0 80 150" width="80" height="150">
        <defs><pattern id="tone" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill="#fff"/><circle cx="2" cy="2" r="1" fill="#111"/></pattern></defs>
        <g class="leg leg-b"><path d="M40 88 L40 136" /><path class="shoe" d="M34 140 L48 140 L48 134 L38 134 Z" /></g>
        <g class="arm arm-b"><path d="M40 50 L40 82" /></g>
        <path class="body" id="walk-body" d="M27 48 Q40 40 53 48 L56 92 L24 92 Z" />
        <g class="leg leg-f"><path d="M40 88 L40 136" /><path class="shoe" d="M34 140 L48 140 L48 134 L38 134 Z" /></g>
        <circle class="head" cx="40" cy="26" r="15" />
        <path class="hair" id="walk-hair" d="M25 24 Q26 8 42 9 Q56 10 56 24 Q50 16 40 17 Q30 17 25 24 Z" />
        <circle class="eye" cx="47" cy="27" r="1.8" />
        <path class="mouth" d="M48 34 Q51 35 52 33" />
        <g class="arm arm-f"><path d="M40 50 L40 82" /><circle class="hand" cx="40" cy="84" r="3" /></g>
      </svg>
    </div>
  </div>
  <button type="button" class="walk-skip" data-walk-skip>スキップ（Enter）</button>
</div>
${PEEK_DIALOG}
<script type="application/json" id="shelf-first">${j(first)}</script>`;
}
export function shelfPage(movies, id = "") {
  const body = `<div class="mock-bar"><b>仮画面：案3　店内を歩く棚</b>（トップページにも入っています）
  <nav><a href="/mock/shelf.html" aria-current="page">案3 店内の棚</a><a href="/mock/spine.html">案1 背表紙</a><a href="/">今のトップ</a></nav></div>
${storeSection(movies, id)}`;
  return layout({ path: "/mock/shelf.html", description: config.intro, body, title: "店内の棚（仮画面）",
    head: `\n<meta name="robots" content="noindex, nofollow">\n<script src="/shelf.js" defer></script>` });
}
