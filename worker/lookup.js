// 作品情報の自動入力（Wikidata から取得）
// Wikidata のデータは CC0（自由に使える）なので、そのまま入力の候補にできます。
// あらすじは文章の著作権があるため取得せず、投稿者に自分の言葉で書いてもらいます。
import { json, fail, cleanTitle, toHiragana, GENRES, ipHash } from "./lib.js";
import { ensureSchema } from "./data.js";

let API = "https://www.wikidata.org/w/api.php"; // 試験のときだけ env.WIKIDATA_API で差し替え
let COMMONS = "https://commons.wikimedia.org/w/api.php"; // 試験のときだけ env.COMMONS_API で差し替え
const UA = "ScreenSearchBox/1.0 (https://cinema-site.ssb-video.workers.dev)";

// 「映画」とみなす種類（instance of）
const FILM_TYPES = new Set(["Q11424", "Q202866", "Q24869", "Q229390", "Q93204", "Q20650540", "Q506240", "Q24862", "Q17123180", "Q118189123"]);

// 国名を短く
const COUNTRY = { "アメリカ合衆国": "アメリカ", "大韓民国": "韓国", "中華人民共和国": "中国", "グレートブリテン及び北アイルランド連合王国": "イギリス", "中華民国": "台湾" };

// Wikidata のジャンル名 → このサイトのジャンル
const GENRE_RULES = [
  [/アニメ|animated|anime/i, "アニメ"], [/コメディ|comedy/i, "コメディ"], [/アクション|action/i, "アクション"],
  [/SF|サイエンス・?フィクション|science fiction/i, "SF"], [/ファンタジー|fantasy/i, "ファンタジー"], [/ホラー|horror/i, "ホラー"],
  [/サスペンス|スリラー|thriller|suspense/i, "サスペンス"], [/ミステリー|推理|mystery/i, "ミステリー"],
  [/恋愛|ロマンス|ロマンティック|romance|romantic/i, "恋愛"], [/ミュージカル|musical/i, "ミュージカル"],
  [/時代劇|jidaigeki|chanbara/i, "時代劇"], [/戦争|war film/i, "戦争"], [/ドキュメンタリー|documentary/i, "ドキュメンタリー"],
  [/家族|ファミリー|family/i, "家族"], [/青春|coming-of-age|teen/i, "青春"], [/音楽映画|music film/i, "音楽"],
  [/犯罪|クライム|crime|gangster|ギャング/i, "犯罪"], [/西部劇|western/i, "西部劇"], [/ドラマ|drama/i, "ドラマ"],
];

const wd = (params, ctx) => getJson(API, params, ctx);
async function getJson(base, params, ctx) {
  const url = `${base}?${new URLSearchParams({ ...params, format: "json", formatversion: "2" })}`;
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const key = new Request(url);
  const hit = cache && (await cache.match(key));
  if (hit) return hit.json();
  const res = await fetch(url, { headers: { "user-agent": UA, "api-user-agent": UA, accept: "application/json" } });
  const text = await res.text();
  if (!res.ok || !text.startsWith("{")) throw new Error("wikidata unavailable");
  if (cache) ctx?.waitUntil?.(cache.put(key, new Response(text, { headers: { "content-type": "application/json", "cache-control": "public, max-age=86400" } })));
  return JSON.parse(text);
}

const label = (e) => cleanTitle(e?.labels?.ja?.value ?? e?.labels?.en?.value ?? "");
const ids = (e, p) => (e.claims?.[p] ?? []).filter((c) => c.rank !== "deprecated").map((c) => c.mainsnak?.datavalue?.value?.id).filter(Boolean);
const firstYear = (e) => {
  const years = (e.claims?.P577 ?? []).map((c) => Number(/^[+-]?(\d{4})/.exec(c.mainsnak?.datavalue?.value?.time ?? "")?.[1])).filter(Boolean);
  return years.length ? Math.min(...years) : null;
};
const isFilm = (e) => ids(e, "P31").some((id) => FILM_TYPES.has(id)) || /映画|film/i.test(e.descriptions?.ja?.value ?? e.descriptions?.en?.value ?? "");

// 候補の一覧：作品名で検索し、映画だけを返す
async function search(q, ctx) {
  const found = await wd({ action: "wbsearchentities", search: q, language: "ja", uselang: "ja", type: "item", limit: "12" }, ctx);
  const qids = (found.search ?? []).map((s) => s.id);
  if (!qids.length) return [];
  const { entities } = await wd({ action: "wbgetentities", ids: qids.join("|"), props: "labels|descriptions|claims", languages: "ja|en" }, ctx);
  return qids.map((id) => entities[id]).filter((e) => e && isFilm(e)).slice(0, 6).map((e) => ({
    id: e.id,
    title: label(e),
    year: firstYear(e),
    description: e.descriptions?.ja?.value ?? e.descriptions?.en?.value ?? "",
  }));
}

// 1作品の情報
async function details(id, ctx) {
  const { entities } = await wd({ action: "wbgetentities", ids: id, props: "labels|descriptions|claims|sitelinks", sitefilter: "jawiki|enwiki", languages: "ja|en" }, ctx);
  const e = entities?.[id];
  if (!e || e.missing !== undefined || !isFilm(e)) return null;

  const director = ids(e, "P57").slice(0, 2);
  const cast = ids(e, "P161").slice(0, 2);
  const writer = ids(e, "P58").slice(0, 3);
  const dop = ids(e, "P344").slice(0, 2);
  const music = ids(e, "P86").slice(0, 2);
  const country = ids(e, "P495").slice(0, 2);
  const genre = ids(e, "P136").slice(0, 10);
  const awardClaims = (e.claims?.P166 ?? []).filter((c) => c.rank !== "deprecated" && c.mainsnak?.datavalue).slice(0, 10);
  const awardIds = awardClaims.map((c) => c.mainsnak.datavalue.value.id);

  const need = [...new Set([...director, ...cast, ...writer, ...dop, ...music, ...country, ...genre, ...awardIds])];
  const names = {};
  for (let i = 0; i < need.length; i += 50) {
    const r = await wd({ action: "wbgetentities", ids: need.slice(i, i + 50).join("|"), props: "labels", languages: "ja|en" }, ctx);
    for (const [k, v] of Object.entries(r.entities ?? {})) names[k] = label(v);
  }
  const join = (list) => list.map((x) => names[x]).filter(Boolean).join("、");

  const original = (e.claims?.P1476 ?? []).map((c) => c.mainsnak?.datavalue?.value).find((v) => v && v.language !== "ja")?.text ?? "";
  const kana = (e.claims?.P1814 ?? [])[0]?.mainsnak?.datavalue?.value ?? "";
  const minutes = (e.claims?.P2047 ?? []).map((c) => c.mainsnak?.datavalue?.value).find((v) => v && /Q7727$/.test(v.unit));
  const genres = [];
  for (const g of genre.map((x) => names[x] ?? "")) {
    const hit = GENRE_RULES.find(([re]) => re.test(g))?.[1];
    if (hit && !genres.includes(hit) && GENRES.includes(hit)) genres.push(hit);
  }
  if (ids(e, "P31").some((x) => ["Q202866", "Q20650540"].includes(x)) && !genres.includes("アニメ")) genres.unshift("アニメ");
  const awards = awardClaims.map((c) => {
    const name = names[c.mainsnak.datavalue.value.id];
    const year = /^[+-]?(\d{4})/.exec(c.qualifiers?.P585?.[0]?.datavalue?.value?.time ?? "")?.[1];
    return name ? `${name}${year ? `（${year}年）` : ""}` : "";
  }).filter(Boolean);

  return {
    source: `https://www.wikidata.org/wiki/${e.id}`,
    title: label(e),
    yomi: kana ? toHiragana(kana).replace(/\s+/g, "") : "",
    original,
    year: firstYear(e),
    director: join(director),
    cast: join(cast),
    writer: join(writer),
    cinematographer: join(dop),
    music: join(music),
    country: country.map((x) => COUNTRY[names[x]] ?? names[x]).filter(Boolean).join("・"),
    runtime: minutes ? Math.round(Number(minutes.amount)) : null,
    genres: genres.slice(0, 3),
    awards: awards.join("\n"),
    wiki: { ja: e.sitelinks?.jawiki?.title ?? "", en: e.sitelinks?.enwiki?.title ?? "" },
  };
}

// ---------- あらすじの自動作成 ----------
// Wikipedia の「あらすじ」の節を資料にして、AI が自分の言葉で短くまとめる。
// 資料の文をそのまま写さない（著作権）・結末は書かない（ネタバレ）・資料がなければ作らない（でたらめ防止）。
const WIKI = { ja: "https://ja.wikipedia.org/w/api.php", en: "https://en.wikipedia.org/w/api.php" };
const PLOT_HEAD = { ja: /^(あらすじ|ストーリー|物語|プロット|内容)/, en: /^(plot|synopsis|premise|story)/i };

async function plotText(lang, title, ctx) {
  if (!title) return "";
  const data = await getJson(WIKI[lang], { action: "query", prop: "extracts", explaintext: "1", exsectionformat: "wiki", titles: title, redirects: "1" }, ctx);
  const text = data.query?.pages?.[0]?.extract ?? "";
  // 「== あらすじ ==」から、同じかそれより大きい見出しまでを取り出す
  const parts = text.split(/\n(?=={2,}\s*[^=\n]+?\s*={2,}\s*\n)/);
  for (let i = 0; i < parts.length; i++) {
    const m = /^(={2,})\s*([^=\n]+?)\s*={2,}/.exec(parts[i]);
    if (!m || !PLOT_HEAD[lang].test(m[2])) continue;
    let body = parts[i].slice(m[0].length);
    for (let j = i + 1; j < parts.length; j++) {
      const n = /^(={2,})/.exec(parts[j]);
      if (n && n[1].length <= m[1].length) break;
      body += "\n" + parts[j].replace(/^={2,}[^\n]*={2,}/, "");
    }
    body = body.replace(/\n{2,}/g, "\n").trim();
    if (body.length >= 80) return body.slice(0, 3500);
  }
  return "";
}

// 資料と10文字以上同じ並びが何か所あるか（長い引き写しを見つける）
function copiedRun(out, src) {
  const a = out.replace(/[\s、。「」『』（）()・]/g, "");
  const b = src.replace(/[\s、。「」『』（）()・]/g, "");
  let longest = 0;
  for (let i = 0; i < a.length; i++) {
    for (let len = Math.max(longest + 1, 8); i + len <= a.length; len++) {
      if (b.includes(a.slice(i, i + len))) longest = len; else break;
    }
  }
  return longest;
}

// Cloudflare Workers AI（無料枠あり）。使えるモデルは時期で変わるので、順番に試す
const AI_MODELS = ["@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/qwen/qwen3-30b-a3b-fp8", "@cf/google/gemma-3-12b-it", "@cf/meta/llama-3.1-8b-instruct"];

async function askAi(env, messages) {
  if (env.AI_STUB) return env.AI_STUB; // 手元の試験用
  if (!env.AI) return "";
  for (const model of AI_MODELS) {
    try {
      const r = await env.AI.run(model, { messages, max_tokens: 700, temperature: 0.4 });
      const text = r?.response ?? r?.choices?.[0]?.message?.content ?? r?.result?.response ?? "";
      if (typeof text === "string" && text.trim()) return text;
    } catch (e) {
      console.error("ai", model, e?.message);
    }
  }
  return "";
}

async function writeSynopsis(env, movie, ctx) {
  let source = "";
  try {
    source = (await plotText("ja", movie.wiki.ja, ctx)) || (await plotText("en", movie.wiki.en, ctx));
  } catch (e) {
    console.error("wiki", e?.message);
  }
  if (!source) return "";
  const prompt = `次の資料をもとに、映画『${movie.title}』（${movie.year ?? ""}年${movie.director ? `、監督：${movie.director}` : ""}）のあらすじを日本語で書いてください。

条件：
- 120〜180字。文末は「〜する。」「〜だった。」のような常体で書く
- 物語の始まり（時代や場所、主人公、事件の発端）だけを書き、結末や大きなどんでん返しは書かない
- 資料の文章をそのまま写さず、自分の言葉で言い換える（10文字以上同じ並びにしない）
- 資料に書かれていないことは書かない
- あらすじの本文だけを出力する（見出し・前置き・注釈は不要）

資料：
${source}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    let out = await askAi(env, [
      { role: "system", content: "あなたは映画紹介サイトの編集者です。事実に忠実に、ネタバレをせず、短く分かりやすい日本語で書きます。" },
      { role: "user", content: prompt },
    ]);
    out = String(out).replace(/<think>[\s\S]*?<\/think>/g, "").replace(/^[\s\S]*?あらすじ[:：]\s*/, "").replace(/\s+/g, "").replace(/^[「『"]|[」』"]$/g, "").trim();
    if (out.length < 60 || out.length > 300 || !/[ぁ-ん]/.test(out)) continue;
    if (copiedRun(out, source) >= 20) continue; // 引き写しが長いものは使わない
    return out;
  }
  return "";
}

// 自動入力の内容（D1に保存して使い回す）。新しく作るのは1時間に30本まで
async function autoInfo(id, request, ctx, env) {
  if (!env.DB) return details(id, ctx);
  await ensureSchema(env.DB);
  const hit = await env.DB.prepare("SELECT movie_json FROM auto_info WHERE qid = ?").bind(id).first();
  if (hit) return JSON.parse(hit.movie_json);
  const ip = await ipHash(request);
  const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM auto_info WHERE ip_hash = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 hour')").bind(ip).first();
  const movie = await details(id, ctx);
  if (!movie) return null;
  movie.synopsis = r.n < 30 ? await writeSynopsis(env, movie, ctx) : "";
  delete movie.wiki;
  movie.qid = id;
  await env.DB.prepare("INSERT OR REPLACE INTO auto_info (qid, movie_json, ip_hash) VALUES (?, ?, ?)").bind(id, JSON.stringify(movie), ip).run();
  return movie;
}

// 投稿の照合用：保存してある自動入力の内容
export async function savedAutoInfo(env, qid) {
  if (!/^Q\d{1,12}$/.test(String(qid))) return null;
  const hit = await env.DB.prepare("SELECT movie_json FROM auto_info WHERE qid = ?").bind(qid).first();
  return hit ? JSON.parse(hit.movie_json) : null;
}

// ---------- カード写真のクレジットを自動で作る ----------
// 映画の権利表記の候補：「© 公開年 製作会社」（Wikidata の製作会社、なければ配給会社）
async function filmCopyright(movie, ctx) {
  let hit = null;
  for (const q of [movie.title, movie.original].filter(Boolean)) {
    hit = (await search(q, ctx)).find((r) => r.year && Math.abs(r.year - movie.year) <= 1);
    if (hit) break;
  }
  if (!hit) return "";
  const { entities } = await wd({ action: "wbgetentities", ids: hit.id, props: "claims", languages: "ja|en" }, ctx);
  const e = entities?.[hit.id];
  if (!e) return "";
  const who = ids(e, "P272").length ? ids(e, "P272").slice(0, 2) : ids(e, "P750").slice(0, 2);
  if (!who.length) return "";
  const r = await wd({ action: "wbgetentities", ids: who.join("|"), props: "labels", languages: "ja|en" }, ctx);
  const names = who.map((x) => label(r.entities?.[x])).filter(Boolean);
  return names.length ? `© ${movie.year} ${names.join("・")}` : "";
}

// ウィキメディア・コモンズの画像なら、作者とライセンスを読む
function commonsFile(source) {
  const s = String(source ?? "");
  const page = /commons\.wikimedia\.org\/wiki\/((?:File|ファイル):[^?#\s]+)/i.exec(s)?.[1];
  if (page) return decodeURIComponent(page).replace(/^ファイル:/, "File:").replace(/_/g, " ");
  const up = /upload\.wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?#\s]+)/i.exec(s)?.[1];
  return up ? `File:${decodeURIComponent(up).replace(/_/g, " ")}` : null;
}
const stripHtml = (h) => String(h ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
async function commonsCredit(source, ctx) {
  const file = commonsFile(source);
  if (!file) return "";
  const r = await getJson(COMMONS, { action: "query", titles: file, prop: "imageinfo", iiprop: "extmetadata" }, ctx);
  const md = r.query?.pages?.[0]?.imageinfo?.[0]?.extmetadata;
  if (!md) return "";
  const artist = stripHtml(md.Artist?.value).slice(0, 50);
  const license = stripHtml(md.LicenseShortName?.value).slice(0, 30);
  if (!artist && !license) return "";
  return [artist, license].filter(Boolean).join(" / ") + "（Wikimedia Commons）";
}

// { credit, how }。見つからなければ credit は空
export async function autoCredit({ kind, movie, source, name }, ctx, env = {}) {
  if (env.WIKIDATA_API) API = env.WIKIDATA_API;
  if (env.COMMONS_API) COMMONS = env.COMMONS_API;
  if (kind === "own") return { credit: `撮影：${(name || "名無しの映画好き").slice(0, 30)}`, how: "自分で撮影した写真なので、ニックネームを撮影者として表示します。" };
  try {
    if (kind === "free") {
      const credit = await commonsCredit(source, ctx);
      return credit
        ? { credit, how: "ウィキメディア・コモンズの画像のページから、作者とライセンスを読み取りました。" }
        : { credit: "", how: source ? "入手先から作者とライセンスを見つけられませんでした。作者名とライセンス名（例：CC BY 4.0）を記入してください。" : "入手先にウィキメディア・コモンズの画像ページのURLを入れると、作者とライセンスを自動で探します。" };
    }
    if (kind === "permitted" && movie) {
      const credit = await filmCopyright(movie, ctx);
      return credit
        ? { credit, how: "作品の製作会社から作った表記です。許可をもらったときに表記の指定があれば、そのとおりに書き換えてください。" }
        : { credit: "", how: "権利表記を自動で見つけられませんでした。許可をもらったときに指定された表記（例：© 2019 ○○）を記入してください。" };
    }
  } catch (e) {
    console.error(e);
    return { credit: "", how: "今は自動で探せませんでした。クレジットを記入してください。" };
  }
  return { credit: "", how: "" };
}

export async function handleLookup(url, ctx, env = {}, request = null) {
  if (env.WIKIDATA_API) API = env.WIKIDATA_API;
  if (env.WIKIPEDIA_JA_API) WIKI.ja = env.WIKIPEDIA_JA_API;
  if (env.WIKIPEDIA_EN_API) WIKI.en = env.WIKIPEDIA_EN_API;
  const id = url.searchParams.get("id");
  const q = (url.searchParams.get("q") ?? "").trim();
  try {
    if (id) {
      if (!/^Q\d{1,12}$/.test(id)) return fail(400, "作品の指定が正しくありません。");
      const movie = request ? await autoInfo(id, request, ctx, env) : await details(id, ctx);
      return movie ? json({ movie }) : fail(404, "作品の情報が見つかりませんでした。");
    }
    if (!q || q.length > 80) return fail(400, "作品名を入力してください。");
    return json({ results: await search(q, ctx) });
  } catch (e) {
    console.error(e);
    return fail(503, "今は作品情報を自動で取得できません。少し時間をおいてもう一度試すか、そのまま手で入力してください。");
  }
}
