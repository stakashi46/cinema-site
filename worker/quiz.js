// 映画クイズ（/quiz.html と /quiz.json）
// 問題はサイトの作品データ（監督・出演者・公開年・製作国・受賞記録・コモンズの写真）から、毎回ランダムに作ります。
// それに加えて、手で書いた雑学問題（TRIVIA）を少しまぜます。
// 1回20問。前半はやさしく、後半ほど難しくなります。正解数でカルト度を認定します。
import { warehouseIndex, AWARDS } from "./warehouse.js";
import seedPops from "../data/pops.json";
import commonsPhotos from "../data/photos.json";
import trailerList from "../data/trailers.json";
import catchCopy from "../data/quiz-catch.json";

// ---------- 手書きの雑学問題（level 1=やさしい 2=ふつう 3=むずかしい） ----------
// a が正解。選択肢は表示するときに並べ替えます。
const TRIVIA = [
  { level: 1, q: "『タイタニック』（1997年）の監督は誰？", a: "ジェームズ・キャメロン", w: ["スティーヴン・スピルバーグ", "クリストファー・ノーラン", "リドリー・スコット"] },
  { level: 1, q: "『となりのトトロ』を作ったアニメスタジオは？", a: "スタジオジブリ", w: ["東映アニメーション", "サンライズ", "京都アニメーション"] },
  { level: 1, q: "映画『ジョーズ』で、海水浴客をおそう生き物は？", a: "サメ", w: ["ワニ", "タコ", "クジラ"] },
  { level: 1, q: "『E.T.』（1982年）の監督は誰？", a: "スティーヴン・スピルバーグ", w: ["ジョージ・ルーカス", "ロン・ハワード", "ロバート・ゼメキス"] },
  { level: 1, q: "『バック・トゥ・ザ・フューチャー』で、タイムマシンに改造される車は？", a: "デロリアン", w: ["ミニクーパー", "フォルクスワーゲン・ビートル", "フォード・マスタング"] },
  { level: 1, q: "1954年の『ゴジラ』を作った映画会社は？", a: "東宝", w: ["松竹", "大映", "日活"] },
  { level: 1, q: "『ハリー・ポッター』シリーズで、主人公ハリーを演じた俳優は？", a: "ダニエル・ラドクリフ", w: ["ルパート・グリント", "トム・フェルトン", "エディ・レッドメイン"] },
  { level: 1, q: "『ローマの休日』で、王女アンを演じた女優は？", a: "オードリー・ヘプバーン", w: ["グレース・ケリー", "マリリン・モンロー", "エリザベス・テイラー"] },
  { level: 1, q: "アカデミー賞の受賞者に贈られる金色の像の愛称は？", a: "オスカー", w: ["エミー", "グラミー", "トニー"] },
  { level: 1, q: "『007』シリーズの主人公のスパイの名前は？", a: "ジェームズ・ボンド", w: ["イーサン・ハント", "ジェイソン・ボーン", "ジャック・ライアン"] },
  { level: 1, q: "『千と千尋の神隠し』がアカデミー賞で受賞した部門は？", a: "長編アニメーション映画賞", w: ["作品賞", "外国語映画賞", "視覚効果賞"] },
  { level: 2, q: "英語以外の言葉の映画で、初めてアカデミー作品賞をとった『パラサイト 半地下の家族』の監督は？", a: "ポン・ジュノ", w: ["パク・チャヌク", "ナ・ホンジン", "イ・チャンドン"] },
  { level: 2, q: "『七人の侍』（1954年）の監督は？", a: "黒澤明", w: ["小津安二郎", "溝口健二", "成瀬巳喜男"] },
  { level: 2, q: "『ムーンライト』や『ミッドサマー』をアメリカで配給した映画会社は？", a: "A24", w: ["NEON", "パラマウント", "ライオンズゲート"] },
  { level: 2, q: "『2001年宇宙の旅』の監督は？", a: "スタンリー・キューブリック", w: ["アーサー・C・クラーク", "リドリー・スコット", "フランシス・フォード・コッポラ"] },
  { level: 2, q: "『サイコ』（1960年）の監督は？", a: "アルフレッド・ヒッチコック", w: ["オーソン・ウェルズ", "ビリー・ワイルダー", "ウィリアム・ワイラー"] },
  { level: 2, q: "『東京物語』（1953年）の監督は？", a: "小津安二郎", w: ["黒澤明", "木下惠介", "成瀬巳喜男"] },
  { level: 2, q: "『ゴッドファーザー』（1972年）で、ドン・ヴィトー・コルレオーネを演じた俳優は？", a: "マーロン・ブランド", w: ["アル・パチーノ", "ロバート・デ・ニーロ", "ジェームズ・カーン"] },
  { level: 2, q: "『カサブランカ』の舞台になった都市がある国は？", a: "モロッコ", w: ["エジプト", "アルジェリア", "チュニジア"] },
  { level: 2, q: "カンヌ国際映画祭の最高賞の名前は？", a: "パルム・ドール", w: ["金熊賞", "金獅子賞", "金の貝殻賞"] },
  { level: 2, q: "ヴェネツィア国際映画祭の最高賞の名前は？", a: "金獅子賞", w: ["金熊賞", "パルム・ドール", "金の豹賞"] },
  { level: 2, q: "『ドライブ・マイ・カー』（2021年）の監督は？", a: "濱口竜介", w: ["是枝裕和", "黒沢清", "深田晃司"] },
  { level: 2, q: "是枝裕和監督の『万引き家族』がパルム・ドールをとったのは何年？", a: "2018年", w: ["2016年", "2017年", "2019年"] },
  { level: 3, q: "『市民ケーン』の冒頭で、主人公ケーンがつぶやく謎の言葉は？", a: "バラのつぼみ", w: ["雪の城", "金のりんご", "青い鳥"] },
  { level: 3, q: "アカデミー賞で史上最多の11部門をとった3本に入っていないのは？", a: "ウエスト・サイド物語", w: ["ベン・ハー", "タイタニック", "ロード・オブ・ザ・リング／王の帰還"] },
  { level: 3, q: "1895年にパリで、お客さんからお金をとる世界初の映画上映会を開いたのは？", a: "リュミエール兄弟", w: ["トーマス・エジソン", "ジョルジュ・メリエス", "D・W・グリフィス"] },
  { level: 3, q: "カンヌ国際映画祭のパルム・ドールを2回とった日本人監督は？", a: "今村昌平", w: ["黒澤明", "是枝裕和", "大島渚"] },
  { level: 3, q: "長編の「トーキー（音の出る映画）」の始まりとして知られる、1927年の映画は？", a: "ジャズ・シンガー", w: ["雨に唄えば", "メトロポリス", "キートンの大列車追跡"] },
  { level: 3, q: "『月世界旅行』（1902年）を作った、フランスの映画監督は？", a: "ジョルジュ・メリエス", w: ["ルイ・リュミエール", "ジャン・ルノワール", "アベル・ガンス"] },
  { level: 3, q: "第1回アカデミー賞で、作品賞（当時は最優秀作品賞）をとった映画は？", a: "つばさ", w: ["サンライズ", "第七天国", "ジャズ・シンガー"] },
  { level: 3, q: "日本映画で初めてヴェネツィア国際映画祭の金獅子賞をとった作品は？", a: "羅生門", w: ["七人の侍", "雨月物語", "西鶴一代女"] },
  { level: 3, q: "『アラビアのロレンス』（1962年）の監督は？", a: "デヴィッド・リーン", w: ["キャロル・リード", "ウィリアム・ワイラー", "ジョン・フォード"] },
  { level: 3, q: "アルフレッド・ヒッチコックがアカデミー監督賞をとった回数は？", a: "0回", w: ["1回", "2回", "3回"] },
  { level: 3, q: "アカデミー主演男優賞を、ただ1人3回とった俳優は？", a: "ダニエル・デイ＝ルイス", w: ["ジャック・ニコルソン", "トム・ハンクス", "ウォルター・ブレナン"] },
  { level: 3, q: "『戦艦ポチョムキン』（1925年）の監督は？", a: "セルゲイ・エイゼンシュテイン", w: ["アンドレイ・タルコフスキー", "ジガ・ヴェルトフ", "フセヴォロド・プドフキン"] },
  { level: 3, q: "1954年の『ゴジラ』の監督は？", a: "本多猪四郎", w: ["円谷英二", "黒澤明", "福田純"] },
  { level: 3, q: "1950年代の終わりに「ヌーヴェル・ヴァーグ（新しい波）」と呼ばれる映画の動きが起きた国は？", a: "フランス", w: ["イタリア", "ドイツ", "イギリス"] },
];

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
    m._fame = fame;
    // やさしい：おすすめ作品・クイズ用キャッチコピーのある作品・公式予告編のある作品、
    // それに1975年以降のアカデミー賞／日本アカデミー賞の「作品賞」と「監督賞」の作品
    const top = honors.some((h) => (h.award === "academy" || h.award === "japan-academy") && /作品賞|監督賞/.test(h.label));
    const known = seedPops[m.slug] || catchCopy[m.slug] || m.catch || TRAILER_SLUGS.has(m.slug);
    const easy = known || (top && m.year >= 1975 && us);
    // ふつう：アカデミー賞・日本アカデミー賞・三大映画祭の最高賞などの記録がある1960年以降の作品
    const big = honors.some((h) => h.award !== "academy" && h.award !== "japan-academy" ? /パルム|金獅子|金熊/.test(h.label) : true);
    fame = easy ? 9 : big && m.year >= 1960 ? 4 : Math.min(fame, 2);
    m._fame = fame;
    m._tier = easy ? 1 : fame >= 4 ? 2 : 3;
    tiers[m._tier].push(m);
    m._honors = honors;
  }
  // 知らない作品ばかりにならないよう、「むずかしい」も有名な作品（ふつう）から出す
  tiers[3] = tiers[2];
  const directors = [[], [], [], []], cast = [[], [], [], []];
  for (const t of [1, 2, 3]) {
    directors[t] = [...new Set(tiers[t].flatMap((m) => people(m.director)))];
    cast[t] = [...new Set(tiers[t].flatMap((m) => (m.cast ?? []).slice(0, 3)))];
  }
  const photos = film.filter((m) => commonsPhotos[m.slug]?.photo);
  POOL = { sig, tiers, directors, cast, photos, all: film, bySlug: new Map(film.map((m) => [m.slug, m])) };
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
function qCast(P, level, used) {
  const m = pick(P.tiers[level].filter((x) => !used.has(x.slug) && (x.cast ?? []).length >= 2));
  if (!m) return null;
  const mine = (m.cast ?? []).map(clean);
  const correct = pick(mine.slice(0, 2));
  // 同じ国の作品に出ている俳優から、紛らわしい候補を選ぶ
  const home = countries(m.country)[0] ?? "";
  const near = P.all.filter((x) => (x.country ?? "").startsWith(home) && x.slug !== m.slug).slice(0, 4000);
  const cand = [...new Set(shuffle(near).slice(0, 60).flatMap((x) => (x.cast ?? []).slice(0, 2).map(clean)))];
  const c = choices(correct, cand, (n) => mine.includes(n) || people(m.director).includes(n));
  return c && { kind: "出演者", film: m, q: `『${m.title}』（${m.year}年）に出演しているのは誰？`, choices: c, answer: correct };
}
function qYear(P, level, used) {
  const m = pick(P.tiers[level].filter((x) => !used.has(x.slug) && x.year >= 1900));
  if (!m) return null;
  const d = decade(m.year);
  const now = decade(new Date().getFullYear());
  const cand = [];
  for (let x = d - 40; x <= d + 40; x += 10) if (x >= 1890 && x <= now && x !== d) cand.push(`${x}年代`);
  const near = cand.sort((a, b) => Math.abs(parseInt(a) - d) - Math.abs(parseInt(b) - d)).slice(0, 4);
  const c = choices(`${d}年代`, near);
  return c && { kind: "公開年", film: m, q: `『${m.title}』（監督：${people(m.director)[0]}）が公開されたのはいつ？`, choices: c, answer: `${d}年代`, explain: `${m.year}年の作品です。` };
}
const COUNTRY_POOL = ["アメリカ", "イギリス", "フランス", "イタリア", "ドイツ", "日本", "韓国", "中国", "香港", "台湾", "スペイン", "スウェーデン", "デンマーク", "ロシア", "ソビエト連邦", "インド", "メキシコ", "ブラジル", "カナダ", "オーストラリア", "イラン", "ポーランド"];
function qCountry(P, level, used) {
  const m = pick(P.tiers[level].filter((x) => !used.has(x.slug) && countries(x.country).length === 1 && COUNTRY_POOL.includes(countries(x.country)[0])));
  if (!m) return null;
  const correct = countries(m.country)[0];
  const c = choices(correct, COUNTRY_POOL);
  return c && { kind: "製作国", film: m, q: `『${m.title}』（${m.year}年・監督：${people(m.director)[0]}）は、どこの国の映画？`, choices: c, answer: correct };
}
function qOldest(P, level, used) {
  const films = [];
  for (const m of shuffle(P.tiers[level])) {
    if (used.has(m.slug)) continue;
    if (films.some((f) => Math.abs(f.year - m.year) < 4 || f.title === m.title)) continue;
    films.push(m);
    if (films.length === 4) break;
  }
  if (films.length < 4) return null;
  const old = films.reduce((a, b) => (a.year <= b.year ? a : b));
  return { kind: "公開年", film: old, q: "この中で、いちばん古い映画はどれ？", choices: shuffle(films.map((f) => f.title)), answer: old.title,
    explain: films.slice().sort((a, b) => a.year - b.year).map((f) => `${f.title}（${f.year}年）`).join("、") };
}
// 受賞クイズ：アカデミー賞・カンヌ・ヴェネツィア・ベルリン・日本アカデミー賞の最高賞
function qAward(P, level, used) {
  const ids = level === 1 ? ["academy", "japan-academy"] : level === 2 ? ["academy", "cannes", "venice", "berlin", "japan-academy"] : ["cannes", "venice", "berlin", "academy"];
  const a = AWARDS.find((x) => x.id === pick(ids));
  if (!a) return null;
  const [cat, catName] = a.cats[0];
  const ok = (r) => !r.note && (r[cat] ?? []).length === 1 && r[cat][0].title;
  const rows = a.rows.filter((r) => ok(r) && (level === 1 ? r.year >= 1985 : level === 2 ? r.year >= 1965 : r.year < 1990));
  const r = pick(rows);
  if (!r) return null;
  const correct = r[cat][0].title;
  const near = a.rows.filter((x) => ok(x) && x !== r && Math.abs(x.year - r.year) <= 12).map((x) => x[cat][0].title);
  const c = choices(correct, near);
  if (!c) return null;
  const film = P.all.find((m) => m.title === correct && Math.abs(m.year - r.year) <= 2);
  if (film && used.has(film.slug)) return null;
  return { kind: "受賞", film: film ?? null, q: `${r.label}の${a.name}で、${catName.replace(/（.*）/, "")}をとった作品は？`, choices: c, answer: correct };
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
  if (level <= 1 && (m.cast ?? []).length) {
    const mine = (m.cast ?? []).map(clean);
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
  const years = [m.year - 2, m.year - 1, m.year + 1, m.year + 2, m.year - 3, m.year + 3].filter((y) => y <= new Date().getFullYear());
  const c = choices(`${m.year}年`, years.map((y) => `${y}年`));
  return c && { kind: "予告編", film: m, q: `予告編の映画${name}。公開されたのは何年？`, choices: c, answer: `${m.year}年`, video,
    explain: `${name}は${m.year}年の作品です。` };
}
function qTrivia(level, usedTrivia) {
  const list = TRIVIA.filter((t) => t.level === level && !usedTrivia.has(t.q));
  const t = pick(list);
  if (!t) return null;
  usedTrivia.add(t.q);
  return { kind: "雑学", film: null, q: t.q, choices: shuffle([t.a, ...t.w]), answer: t.a };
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
    const other = P.all.filter((x) => x.slug !== m.slug && x._tier <= 2 && people(x.director).includes(d)).sort((x, y) => (y._fame ?? 0) - (x._fame ?? 0)).slice(0, 2);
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
  [1, "catch"], [1, "duelOld"], [1, "trailer"], [1, "synopsis"],
  [2, "trivia"], [2, "photo"], [2, "trailer"], [2, "catch"],
  [3, "synopsis"], [3, "director"],
];
// 今日の5問：日付で決まる問題。みんな同じ問題に挑戦する
const DAILY_PLAN = [[1, "catch"], [1, "duelOld"], [2, "trailer"], [2, "synopsis"], [3, "duelLong"]];
const MAKERS = { director: qDirector, cast: qCast, year: qYear, country: qCountry, oldest: qOldest, award: qAward, photo: qPhoto, trailer: qTrailer,
  catch: qCatch, synopsis: qSynopsis, duelOld: qDuelOld, duelLong: qDuelLong };
const FALLBACK = ["catch", "synopsis", "duelOld", "director", "duelLong"];
// 制限時間（秒）。予告編は動画を見る時間、あらすじは読む時間を足す
const TIME = { "予告編": 30, "あらすじ": 25, "キャッチコピー": 20 };

// 日本時間の今日の日付（YYYY-MM-DD）
export function todayJst() {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

export function quizJson(movies, opts = {}) {
  const daily = !!opts.daily;
  const date = todayJst();
  RAND = daily ? seeded("ssb-daily-" + date) : Math.random;
  try {
    const P = pool(movies);
    const used = new Set(), usedTrivia = new Set();
    const questions = [];
    (daily ? DAILY_PLAN : PLAN).forEach(([level, kind], i) => {
      let q = null;
      for (let t = 0; t < 8 && !q; t++) {
        const k = t < 4 ? kind : FALLBACK[(t + i) % FALLBACK.length];
        q = k === "trivia" ? qTrivia(level, usedTrivia) : MAKERS[k](P, level, used);
      }
      if (!q) return;
      if (q.film) used.add(q.film.slug);
      for (const f of q.films ?? []) used.add(f.slug);
      questions.push({ n: questions.length + 1, level, kind: q.kind, q: q.q, quote: q.quote ?? "", choices: q.choices, answer: q.answer,
        explain: q.explain ?? "", film: q.film ? filmRef(q.film) : null, photo: q.photo ?? null, video: q.video ?? null,
        mame: mame(P, q.film), time: TIME[q.kind] ?? 15 });
    });
    return JSON.stringify({ daily, date, questions });
  } finally {
    RAND = Math.random;
  }
}

// ---------- カルト度の認定 ----------
export const RANKS = [
  [0, "映画ビギナー", "これから観る映画がたくさん待っています！"],
  [700, "映画ファン", "映画の楽しさを知っている人。次は古い名作にも挑戦を！"],
  [1400, "シネフィル", "映画通の仲間入り。友だちに映画をすすめる係に任命します。"],
  [2100, "映画マニア", "かなりの映画好き。レンタル店の棚を全部覚えているタイプ。"],
  [2800, "カルト映画マスター", "おそれいりました。あなたこそ S.S.B の名誉店長です。"],
];

export function quizBody() {
  return `
<section class="quiz" data-quiz>
  <div class="quiz-start" data-quiz-start>
    <p class="section-label">QUIZ CORNER</p>
    <h1 class="page-title">映画クイズ</h1>
    <div class="quiz-modes">
      <div class="quiz-mode quiz-mode-daily">
        <h2>今日の5問</h2>
        <p>毎日0時に問題が変わります。<b>挑戦できるのは1日1回</b>。みんな同じ問題です。結果は絵文字でシェアできます。</p>
        <button type="button" class="btn btn-large" data-quiz-daily>今日の5問に挑戦</button>
        <div class="quiz-daily-done" data-quiz-daily-done hidden></div>
      </div>
      <div class="quiz-mode">
        <h2>映画カルト度 認定クイズ</h2>
        <p>全10問。キャッチコピー、あらすじ、予告編、どっちが古い？など、いろいろな問題が出ます。問題は毎回変わります。</p>
        <button type="button" class="btn btn-large btn-ghost" data-quiz-go>認定クイズをはじめる</button>
      </div>
    </div>
    <h2 class="quiz-rules-h">遊び方</h2>
    <ul class="quiz-rules">
      <li>1問ごとに<b>制限時間</b>があります（ふつうは15秒。予告編・あらすじの問題は長め）。</li>
      <li>正解すると100点。<b>早く答えるほどボーナス</b>（最大100点）がつきます。</li>
      <li>続けて正解すると<b>コンボ</b>！2連続で+50点、3連続で+100点…（最大+200点）。</li>
      <li>答えたあとの「豆知識」ボタンで、その映画のちょっとした話が読めます。</li>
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
