import questions from "../data/questions.json";
// 共通の小さな道具
export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const json = (data, status = 200, cache = "no-store") =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache },
  });
// 「ねらわれた学園 (1981年の映画)」のような、Wikipedia式の見分け用のかっこを取る
export const cleanTitle = (s) => String(s ?? "").replace(/\s*[（(][^（）()]*(?:映画|film)[^（）()]*[)）]\s*$/i, "").trim();
// 同じ作品かどうかを比べるための形（空白・中黒・見分け用のかっこを無視）
export const normTitle = (s) => cleanTitle(s).replace(/[\s・　]/g, "").toLowerCase();

export const fail = (status, message, extra = {}) => json({ ...extra, error: message }, status);

export const html = (body, status = 200) =>
  new Response(body, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=0, must-revalidate" },
  });

export async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const ipHash = async (request) => (await sha256(`ssb:${request.headers.get("cf-connecting-ip") ?? "unknown"}`)).slice(0, 32);

export const score = (n) => (n === null || n === undefined || n === "" ? "–" : Number(n).toFixed(1));

// ---------- 五十音 ----------
export const KANA_ROWS = [
  ["あ", "あいうえおぁぃぅぇぉゔ"],
  ["か", "かきくけこがぎぐげご"],
  ["さ", "さしすせそざじずぜぞ"],
  ["た", "たちつてとだぢづでどっ"],
  ["な", "なにぬねの"],
  ["は", "はひふへほばびぶべぼぱぴぷぺぽ"],
  ["ま", "まみむめも"],
  ["や", "やゆよゃゅょ"],
  ["ら", "らりるれろ"],
  ["わ", "わをんゎ"],
];
export const OTHER_ROW = "英数";
export const toHiragana = (s) => String(s ?? "").replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
export function kanaRow(yomi) {
  const first = toHiragana(String(yomi ?? "").trim()).charAt(0);
  for (const [row, chars] of KANA_ROWS) if (chars.includes(first)) return row;
  return OTHER_ROW;
}
// 並べ替えは件数が多いので、比較用の Collator を1つだけ作って使い回す
export const jaCollator = new Intl.Collator("ja");
const hiraCache = new Map();
const hira = (s) => {
  const k = String(s ?? "");
  let v = hiraCache.get(k);
  if (v === undefined) { v = toHiragana(k); hiraCache.set(k, v); }
  return v;
};
export const byYomi = (a, b) => jaCollator.compare(hira(a.yomi), hira(b.yomi)) || a.year - b.year;
// 件数がとても多い棚用の、軽い並べ替えの目印（ひらがなの文字コード順。Collator より何十倍も速い）
// 英数字で始まる作品は最後にまとめる。結果は読みがなごとに覚えておく
const yomiKeyCache = new Map();
// 「ー」は文字コードでは最後に来てしまうので、前の文字の母音に置きかえる（おーる → おおる）
const VOWEL_OF = {};
for (const [v, chars] of [["あ", "あかさたなはまやらわがざだばぱぁゃゎ"], ["い", "いきしちにひみりぎじぢびぴぃ"], ["う", "うくすつぬふむゆるぐずづぶぷぅゅっゔ"], ["え", "えけせてねへめれげぜでべぺぇ"], ["お", "おこそとのほもよろをごぞどぼぽぉょ"]])
  for (const c of chars) VOWEL_OF[c] = v;
const longVowel = (s) => s.replace(/ー/g, (_, i) => VOWEL_OF[s[i - 1]] ?? "う");
export const yomiKey = (yomi) => {
  const k = String(yomi ?? "");
  let v = yomiKeyCache.get(k);
  if (v === undefined) {
    const row = kanaRow(k);
    v = { key: (row === OTHER_ROW ? "\uffff" : "") + longVowel(hira(k)), row };
    yomiKeyCache.set(k, v);
  }
  return v;
};
export const decadeOf = (year) => Math.floor(Number(year) / 10) * 10;

// 投稿で選べるジャンル
export const GENRES = ["ドラマ", "コメディ", "アクション", "SF", "ファンタジー", "ホラー", "サスペンス", "ミステリー", "恋愛", "アニメ", "ミュージカル", "時代劇", "戦争", "ドキュメンタリー", "家族", "青春", "音楽", "犯罪", "西部劇"];

// チャットや投稿に書かせない言葉（必要に応じて追加してください）
// 悪口・脅しの言葉。「殺す」だけだと、あらすじ（例：犯人が人を殺す）で困るので、脅し文句の形だけにしている
export const NG_WORDS = ["死ね", "しねよ", "殺すぞ", "ころすぞ", "殺してやる", "きもい", "キモい", "キモイ", "うざい", "ウザい", "ウザイ"];
export const hasUrl = (s) => /(https?:\/\/|www\.|\.(com|net|jp|xyz|info|ru|cn)\b)/i.test(s);
export const findNgWords = (s) => NG_WORDS.filter((w) => String(s ?? "").includes(w));
export const hasNgWord = (s) => findNgWords(s).length > 0;
export const ngMessage = (words, label) =>
  `${label ? `「${label}」に、` : ""}使えない言葉「${words.join("」「")}」が入っています。この部分の表現を変えてください。`;

// 日本時間の今日（key は YYYY-MM-DD）。「今日の1本」「今日の5問」「店内販売の入れ替え」などで共通に使う
export function jstToday() {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return { key: d.toISOString().slice(0, 10), m: d.getUTCMonth() + 1, day: d.getUTCDate(), w: "日月火水木金土"[d.getUTCDay()] };
}
// 文字列から決まる数（FNV-1a）。日付ごとの並べ替えなど、同じ日はだれが見ても同じ結果にしたいときに使う
export function hashStr(s) {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
  return h;
}

// ---------- 今月の映画好きへの質問（data/questions.json を2027年1月から順番に。1年たつと1つずつずれる） ----------
export const QA_START = "2027-01";
export const jstMonth = () => jstToday().key.slice(0, 7);
export function questionOf(month) {
  const [y, m] = month.split("-").map(Number), [sy, sm] = QA_START.split("-").map(Number);
  const n = (y - sy) * 12 + (m - sm);
  if (!(n >= 0)) return null;
  const i = (n + Math.floor(n / 12)) % questions.length;
  return { month, idx: i, ...questions[i] };
}
export function qaMonths() {
  const out = [], now = jstMonth();
  for (let [y, m] = QA_START.split("-").map(Number); `${y}-${String(m).padStart(2, "0")}` <= now; m === 12 ? (y++, m = 1) : m++) out.push(`${y}-${String(m).padStart(2, "0")}`);
  return out.reverse();
}
