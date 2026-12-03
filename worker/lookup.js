// 作品情報の自動入力（Wikidata から取得）
// Wikidata のデータは CC0（自由に使える）なので、そのまま入力の候補にできます。
// あらすじは文章の著作権があるため取得せず、投稿者に自分の言葉で書いてもらいます。
import { json, fail, toHiragana, GENRES } from "./lib.js";

let API = "https://www.wikidata.org/w/api.php"; // 試験のときだけ env.WIKIDATA_API で差し替え
const UA = "ScreenSearchBox/1.0 (https://cinema-site.stakashi46.workers.dev)";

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

async function wd(params, ctx) {
  const url = `${API}?${new URLSearchParams({ ...params, format: "json", formatversion: "2" })}`;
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

const label = (e) => e?.labels?.ja?.value ?? e?.labels?.en?.value ?? "";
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
  const { entities } = await wd({ action: "wbgetentities", ids: id, props: "labels|descriptions|claims", languages: "ja|en" }, ctx);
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
  };
}

export async function handleLookup(url, ctx, env = {}) {
  if (env.WIKIDATA_API) API = env.WIKIDATA_API;
  const id = url.searchParams.get("id");
  const q = (url.searchParams.get("q") ?? "").trim();
  try {
    if (id) {
      if (!/^Q\d{1,12}$/.test(id)) return fail(400, "作品の指定が正しくありません。");
      const movie = await details(id, ctx);
      return movie ? json({ movie }) : fail(404, "作品の情報が見つかりませんでした。");
    }
    if (!q || q.length > 80) return fail(400, "作品名を入力してください。");
    return json({ results: await search(q, ctx) });
  } catch (e) {
    console.error(e);
    return fail(503, "今は作品情報を自動で取得できません。少し時間をおいてもう一度試すか、そのまま手で入力してください。");
  }
}
