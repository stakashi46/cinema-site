// /api/ で始まるURLの処理（投稿・チャット・作品の投稿・管理）
import { json, fail, normTitle, sha256, ipHash, hasUrl, hasNgWord, findNgWords, ngMessage, GENRES, toHiragana, jstMonth, questionOf } from "./lib.js";

// よみがなの自動判断：作品名の頭の記号（『「 など）を除き、カタカナをひらがなにする。
// 漢字で始まる作品名だけは読み方が分からないので、入力してもらう。
const stripLead = (s) => String(s).replace(/^[\s「『【（(《〈〔［\["'“‘]+/u, "");
const startsWithKanji = (s) => /^[\p{Script=Han}々〆ヶ]/u.test(stripLead(s));
const autoYomi = (title) => toHiragana(stripLead(title)).slice(0, 120);
import picks from "../data/picks.json";
import { ensureSchema, findMovie, countsByMovie, rowToMovie, allMovies, STAFF_NAME, commonsKey, commonsPhoto } from "./data.js";
import { autoCredit, savedAutoInfo } from "./lookup.js";
import { xAdmin, xCallback } from "./x.js";

// 自動入力と比べる項目（よみがな・ジャンル・点数・ひとこと・レビューは比べない）
export const CHECK_FIELDS = [["title", "作品名"], ["original", "原題"], ["year", "公開年"], ["director", "監督"], ["cast", "主演"],
  ["writer", "脚本"], ["cinematographer", "撮影"], ["music", "音楽"], ["country", "製作国"], ["runtime", "上映時間"],
  ["awards", "受賞歴"], ["synopsis", "あらすじ"]];
const normField = (k, v) => {
  if (v === null || v === undefined) return "";
  if (k === "cast") return (Array.isArray(v) ? v : String(v).split(/[、,，]/)).map((x) => String(x).trim()).filter(Boolean).slice(0, 2).join("、");
  return String(v).replace(/\r\n/g, "\n").split("\n").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
};
// 自動入力のままか、どこを直したか。{ field: { label, auto, sent } }
function diffFromAuto(auto, v) {
  const changes = {};
  for (const [k, label] of CHECK_FIELDS) {
    const a = normField(k, auto[k]);
    const b = normField(k, v[k]);
    if (a !== b) changes[k] = { label, auto: a, sent: b };
  }
  return changes;
}

const KINDS = { trivia: "Fun fact（雑学）", location: "ロケ地", theater: "映画館", link: "おすすめリンク" };
// 今投稿できる種類（「映画館」は廃止。以前の投稿は管理ページでだけ見られる）
const POSTABLE = ["trivia", "location", "link"];
const GENERAL = "general";
const LIMITS = { name: 30, title: 60, area: 60, body: 1000, url: 500, image: 1_500_000, perHour: 5 };

// 投稿されたURLの確認。http(s) の普通のURLだけを受け付け、整えた形で返す（だめなら null）
function cleanUrl(raw) {
  if (!raw || raw.length > LIMITS.url) return null;
  let u;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (!["http:", "https:"].includes(u.protocol) || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (!host.includes(".") || /^[\d.]+$/.test(host) || host.startsWith("[") || host === "localhost" || host.endsWith(".local")) return null;
  return u.href;
}

const field = (form, k) => String(form.get(k) ?? "").trim();
async function readForm(request) {
  try {
    return await request.formData();
  } catch {
    return null;
  }
}

// ---------- Fun fact・ロケ地・リンク ----------
const POST_COLUMNS = "id, movie, kind, name, title, area, body, url, photo_kind, photo_source, image_type IS NOT NULL AS has_image, created_at";

async function withMovieTitles(env, rows) {
  const titles = {};
  for (const slug of new Set(rows.map((r) => r.movie))) {
    if (slug !== GENERAL) titles[slug] = (await findMovie(env, slug))?.title ?? null;
  }
  return rows.map((r) => ({ ...r, has_image: !!r.has_image, movie_title: titles[r.movie] ?? null, kind_label: KINDS[r.kind] }));
}

async function listPosts(env, url) {
  const movie = url.searchParams.get("movie");
  const q = movie
    ? env.DB.prepare(`SELECT ${POST_COLUMNS} FROM posts WHERE status = 'approved' AND kind != 'theater' AND movie = ? ORDER BY id DESC LIMIT 200`).bind(movie)
    : env.DB.prepare(`SELECT ${POST_COLUMNS} FROM posts WHERE status = 'approved' AND kind != 'theater' ORDER BY id DESC LIMIT 60`);
  const { results } = await q.all();
  return json({ posts: await withMovieTitles(env, results) });
}

function imageType(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}
const imageResponse = (row) =>
  new Response(new Uint8Array(row.image), {
    headers: { "content-type": row.image_type, "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'" },
  });

async function createPost(env, request) {
  const form = await readForm(request);
  if (!form) return fail(400, "送信内容を読み取れませんでした。もう一度お試しください。");
  if (field(form, "website")) return json({ ok: true }); // 迷惑投稿対策（見えない欄）
  const movie = field(form, "movie");
  const kind = field(form, "kind");
  const name = field(form, "name") || "名無しの映画好き";
  const title = field(form, "title");
  const area = field(form, "area");
  const body = field(form, "body");
  const rawUrl = field(form, "url");
  const url = rawUrl ? cleanUrl(rawUrl) : "";

  if (movie !== GENERAL && !(await findMovie(env, movie))) return fail(400, "作品を選んでください。");
  if (!POSTABLE.includes(kind)) return fail(400, "投稿の種類を選んでください。");
  if (kind === "trivia" && movie === GENERAL) return fail(400, "Fun fact（雑学）は、どの作品の話かを選んでください。");
  if (kind !== "trivia" && !title) return fail(400, { location: "ロケ地の名前を入力してください。", link: "リンク先の題名を入力してください。" }[kind]);
  if (url === null) return fail(400, "URLは https:// から始まる形で、正しく入力してください。");
  if (kind === "link" && !url) return fail(400, "紹介するページのURLを入力してください。");
  if (!body) return fail(400, "本文を入力してください。");
  if (field(form, "consent") !== "yes") return fail(400, "投稿ガイドラインへの同意が必要です。");
  if (name.length > LIMITS.name) return fail(400, `ニックネームは${LIMITS.name}文字以内にしてください。`);
  if (title.length > LIMITS.title) return fail(400, `名前は${LIMITS.title}文字以内にしてください。`);
  if (area.length > LIMITS.area) return fail(400, `場所は${LIMITS.area}文字以内にしてください。`);
  if (body.length > LIMITS.body) return fail(400, `本文は${LIMITS.body}文字以内にしてください。`);

  let image = null;
  let type = null;
  let photoKind = "";
  let photoSource = "";
  const photo = form.get("photo");
  if (photo && typeof photo === "object" && photo.size > 0) {
    if (photo.size > LIMITS.image) return fail(400, "写真のサイズが大きすぎます。別の写真でお試しください。");
    image = new Uint8Array(await photo.arrayBuffer());
    type = imageType(image);
    if (!type) return fail(400, "写真は JPEG・PNG・WebP 形式にしてください。");
    // 写真の種類：自分で撮影（own）か、著作権法の「引用」（quote）か
    photoKind = field(form, "photo_kind") === "quote" ? "quote" : "own";
    if (photoKind === "own" && field(form, "photo_own_ok") !== "yes") return fail(400, "自分で撮影した写真であることを確認して、チェックを入れてください。");
    if (photoKind === "quote") {
      photoSource = field(form, "photo_source");
      if (!photoSource || photoSource.length > 150) return fail(400, "引用する画像の出典（作品名・権利者・掲載元など）を150文字以内で書いてください。");
      if (body.length < 100) return fail(400, "画像を引用するときは、本文を100文字以上にして、画像について自分の言葉で説明してください（本文が主、画像が従になるようにします）。");
      if (field(form, "quote_ok") !== "yes") return fail(400, "引用のルールを確認して、チェックを入れてください。");
    }
  }
  const ip = await ipHash(request);
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM posts WHERE ip_hash = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 hour')").bind(ip).first();
  if (recent.n >= LIMITS.perHour) return fail(429, "短い時間にたくさん投稿されています。1時間ほど空けてからお試しください。");
  await env.DB.prepare("INSERT INTO posts (movie, kind, name, title, area, body, url, photo_kind, photo_source, image, image_type, ip_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(movie, kind, name, title, area, body, url, photoKind, photoSource, image, type, ip).run();
  return json({ ok: true });
}

// ---------- 作品の投稿 ----------
// 作品情報の入力チェック。get(k) は項目の文字列、getGenres() はジャンルの配列を返す関数。
// 正しければ { values }、間違いがあれば { error } を返す。
function validateMovie(get, getGenres, { requireSynopsis = false } = {}) {
  const f = (k) => String(get(k) ?? "").trim();
  const title = f("title");
  let yomi = toHiragana(f("yomi"));
  const year = Number(f("year"));
  const review = f("review").replace(/\r\n/g, "\n");
  const cast = f("cast").split(/[、,，]/).map((s) => s.trim()).filter(Boolean).slice(0, 2);
  const genres = getGenres().map(String).filter((g) => GENRES.includes(g)).slice(0, 3);
  const scoreRaw = f("score");
  const score = scoreRaw === "" ? null : Number(scoreRaw);
  const runtime = f("runtime") ? Number(f("runtime")) : null;
  const nowYear = new Date().getFullYear();

  if (!title || title.length > 80) return { error: "作品名を80文字以内で入力してください。" };
  if (!yomi) {
    if (startsWithKanji(title)) return { error: "作品名が漢字で始まるので、よみがなを入力してください（例：しちにんのさむらい）。" };
    yomi = autoYomi(title);
  }
  if (yomi.length > 120 || startsWithKanji(yomi)) return { error: "よみがなは、ひらがなで入力してください。" };
  if (!Number.isInteger(year) || year < 1888 || year > nowYear + 1) return { error: "公開年を正しく入力してください（例：1953）。" };
  if (score !== null && !(score >= 0 && score <= 10 && Number.isInteger(score * 2))) return { error: "点数を選び直してください。" };
  if (runtime !== null && !(Number.isInteger(runtime) && runtime > 0 && runtime <= 1000)) return { error: "上映時間は分で入力してください（例：118）。" };
  const synopsis = f("synopsis").replace(/\r\n/g, "\n");
  const awards = f("awards").replace(/\r\n/g, "\n");
  if (requireSynopsis && synopsis.length < 20) return { error: "あらすじを20文字以上で書いてください。" };
  if (synopsis.length > 600) return { error: "あらすじは600文字以内にしてください。" };
  if (awards.length > 400) return { error: "受賞歴は400文字以内にしてください。" };
  if (review.length > 2000) return { error: "レビューは2000文字以内にしてください。" };
  for (const [k, max] of [["original", 120], ["director", 60], ["writer", 60], ["cinematographer", 60], ["music", 60], ["country", 30], ["catch", 40], ["name", 30]]) {
    if (f(k).length > max) return { error: "入力が長すぎる項目があります。" };
  }
  const allText = [title, f("catch"), review, synopsis, awards, f("writer"), f("cinematographer"), f("music"), f("name")].join(" ");
  if (hasUrl(allText)) return { error: "URLは書き込めません。" };
  // どの欄のどの言葉かを返して、投稿画面で赤く印を付けられるようにする
  for (const [k, label] of [["title", "作品名"], ["catch", "ひとこと"], ["review", "レビュー"], ["synopsis", "あらすじ"], ["awards", "受賞歴"], ["writer", "脚本"], ["cinematographer", "撮影"], ["music", "音楽"], ["name", "ニックネーム"]]) {
    const words = findNgWords(k === "title" ? title : k === "review" ? review : k === "synopsis" ? synopsis : k === "awards" ? awards : f(k));
    if (words.length) return { error: ngMessage(words, label), ng: { field: k, words } };
  }

  return {
    values: {
      title, yomi, year, original: f("original"), director: f("director"), cast, country: f("country"),
      runtime, genres, score, catch: f("catch"), review, name: f("name") || "名無しの映画好き",
      synopsis, awards, writer: f("writer"), cinematographer: f("cinematographer"), music: f("music"),
    },
  };
}

async function createMovie(env, request) {
  const form = await readForm(request);
  if (!form) return fail(400, "送信内容を読み取れませんでした。もう一度お試しください。");
  if (field(form, "website")) return json({ ok: true });
  if (field(form, "consent") !== "yes") return fail(400, "投稿ガイドラインへの同意が必要です。");
  const checked = validateMovie((k) => form.get(k), () => form.getAll("genres"), { requireSynopsis: true });
  if (checked.error) return fail(400, checked.error, checked.ng ? { ng: checked.ng } : {});
  const v = checked.values;
  const { title, year } = v;

  // すでにある作品かどうか（管理人の作品・公開中・確認待ちの投稿）
  const norm = normTitle;
  const dup = (await allMovies(env)).find((m) => norm(m.title) === norm(title) && Math.abs(m.year - year) <= 1);
  if (dup) return json({ error: "この作品はすでにサイトにあります。", existing: `/movies/${dup.slug}.html` }, 409);
  const pending = await env.DB.prepare("SELECT id FROM movies WHERE status = 'pending' AND REPLACE(REPLACE(LOWER(title), ' ', ''), '・', '') = ? AND ABS(year - ?) <= 1").bind(norm(title), year).first();
  if (pending) return fail(409, "この作品は、ほかの方が投稿して確認待ちになっています。公開までお待ちください。");

  const ip = await ipHash(request);
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM movies WHERE ip_hash = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 hour')").bind(ip).first();
  if (recent.n >= 10) return fail(429, "1時間に投稿できる作品は10本までです。1時間ほど空けてからお試しください。");

  // 作品名からの自動入力（Wikidata＋AIのあらすじ）を一つも直していなければ、そのまま公開する。
  // 直した項目があれば、運営者が確認してから公開する（どこを直したかを残しておく）
  const qid = field(form, "wikidata");
  const auto = qid ? await savedAutoInfo(env, qid) : null;
  const changes = auto ? diffFromAuto(auto, v) : null;
  const publish = Boolean(auto && auto.synopsis && Object.keys(changes).length === 0);
  const synopsisBy = auto?.synopsis && normField("synopsis", auto.synopsis) === normField("synopsis", v.synopsis) ? "ai" : "user";

  const res = await env.DB.prepare(`INSERT INTO movies (title, yomi, original, year, director, cast_json, country, runtime, genres_json, score, catch, review, name, hue, ip_hash,
      synopsis, writer, cinematographer, music, awards, status, wikidata, changes_json, synopsis_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(v.title, v.yomi, v.original, v.year, v.director, JSON.stringify(v.cast), v.country, v.runtime, JSON.stringify(v.genres),
      v.score, v.catch, v.review, v.name, Math.floor(Math.random() * 360), ip,
      v.synopsis, v.writer, v.cinematographer, v.music, v.awards,
      publish ? "approved" : "pending", auto ? qid : "", changes ? JSON.stringify(changes) : "", synopsisBy)
    .run();
  const id = res.meta?.last_row_id;
  return json({ ok: true, published: publish, url: publish && id ? `/movies/u${id}.html` : null,
    changed: changes ? Object.values(changes).map((c) => c.label) : null });
}

// ---------- チャット ----------
// 返信先（reply_to）のメッセージの名前と冒頭も一緒に返す。返信先が非表示になっていたら中身は出さない
const CHAT_SELECT = `SELECT c.id, c.name, c.body, c.score, c.created_at, c.reply_to,
    CASE WHEN p.hidden = 0 THEN p.name END AS reply_name,
    CASE WHEN p.hidden = 0 THEN substr(p.body, 1, 60) END AS reply_body
  FROM chat c LEFT JOIN chat p ON p.id = c.reply_to`;
async function listChat(env, url) {
  const movie = url.searchParams.get("movie") ?? "";
  const after = Number(url.searchParams.get("after")) || 0;
  const { results } = after
    ? await env.DB.prepare(`${CHAT_SELECT} WHERE c.movie = ? AND c.hidden = 0 AND c.id > ? ORDER BY c.id LIMIT 100`).bind(movie, after).all()
    : await env.DB.prepare(`SELECT * FROM (${CHAT_SELECT} WHERE c.movie = ? AND c.hidden = 0 ORDER BY c.id DESC LIMIT 100) ORDER BY id`).bind(movie).all();
  return json({ messages: results });
}

async function createChat(env, request) {
  const data = await request.json().catch(() => null);
  if (!data) return fail(400, "送信内容を読み取れませんでした。");
  if (data.website) return json({ ok: true });
  const movie = String(data.movie ?? "");
  const name = String(data.name ?? "").trim().slice(0, 20) || "名無しの映画好き";
  const body = String(data.body ?? "").trim();
  if (!(await findMovie(env, movie))) return fail(400, "作品が見つかりません。");
  if (!body) return fail(400, "メッセージを入力してください。");
  // 点数（任意）：0.5〜10点、0.5点きざみ
  const rawScore = data.score === undefined || data.score === null ? "" : String(data.score).trim();
  const score = rawScore === "" ? null : Number(rawScore);
  if (score !== null && !(score >= 0.5 && score <= 10 && Number.isInteger(score * 2))) return fail(400, "点数を選び直してください。");
  if (body.length > 300) return fail(400, "メッセージは300文字以内にしてください。");
  if (hasUrl(body) || hasUrl(name)) return fail(400, "URLは書き込めません。");
  for (const [text, label] of [[body, "メッセージ"], [name, "名前"]]) {
    const words = findNgWords(text);
    if (words.length) return fail(400, ngMessage(words, label));
  }
  // 返信（任意）：同じ作品の、表示中のメッセージにだけ返信できる
  const replyTo = Number(data.reply_to) || null;
  if (replyTo) {
    const parent = await env.DB.prepare("SELECT id FROM chat WHERE id = ? AND movie = ? AND hidden = 0").bind(replyTo, movie).first();
    if (!parent) return fail(400, "返信先のメッセージが見つかりません。削除された可能性があります。");
  }
  const ip = await ipHash(request);
  const r = await env.DB.prepare(`SELECT
      SUM(created_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-10 seconds')) AS burst,
      COUNT(*) AS hour FROM chat WHERE ip_hash = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 hour')`).bind(ip).first();
  if (r.burst > 0) return fail(429, "連続で送信しています。少し待ってから送ってください。");
  if (r.hour >= 40) return fail(429, "短い時間にたくさん送信されています。しばらく待ってからお試しください。");
  const { id } = await env.DB.prepare("INSERT INTO chat (movie, name, body, score, reply_to, ip_hash) VALUES (?, ?, ?, ?, ?, ?) RETURNING id")
    .bind(movie, name, body, score, replyTo, ip).first();
  const row = await env.DB.prepare(`${CHAT_SELECT} WHERE c.id = ?`).bind(id).first();
  return json({ ok: true, message: row });
}

async function reportChat(env, request, id) {
  const ip = await ipHash(request);
  const res = await env.DB.prepare("INSERT OR IGNORE INTO chat_reports (chat_id, ip_hash) VALUES (?, ?)").bind(id, ip).run();
  if (res.meta.changes) {
    await env.DB.prepare("UPDATE chat SET reports = reports + 1, hidden = CASE WHEN reports + 1 >= 3 THEN 1 ELSE hidden END WHERE id = ?").bind(id).run();
  }
  return json({ ok: true });
}

// ---------- 管理 ----------
async function isAdmin(request, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  return (await sha256(given)) === (await sha256(env.ADMIN_PASSWORD));
}

async function admin(env, request, url, parts) {
  if (!env.ADMIN_PASSWORD) return fail(503, "管理用パスワード（ADMIN_PASSWORD）が設定されていません。");
  if (!(await isAdmin(request, env))) return fail(401, "パスワードが違います。");
  const [, , type, idStr] = parts; // api/admin/<type>/<id>
  const id = Number(idStr);
  if (type === "cards") return adminCards(env, request, idStr ? decodeURIComponent(idStr) : "");
  if (type === "card-requests") return adminCardRequests(env, request, idStr ? id : 0);
  if (type === "share-images") return adminShareImages(env, request, idStr ? decodeURIComponent(idStr) : "");
  if (type === "stats") return adminStats(env);
  if (type === "regulars") return adminRegulars(env, request, url, id);
  if (type === "qa") return adminQa(env, request, id);
  if (type === "pick-suggest") return adminPickSuggest(env, request, url, id);
  if (type === "x") return xAdmin(env, request, idStr ?? "");
  const status = url.searchParams.get("status") === "approved" ? "approved" : "pending";
  const body = request.method === "POST" ? await request.json().catch(() => ({})) : {};
  const action = body.action ?? null;

  if (type === "posts") {
    if (request.method === "GET") {
      const { results } = await env.DB.prepare(`SELECT ${POST_COLUMNS}, status, ip_hash FROM posts WHERE status = ? ORDER BY id DESC LIMIT 200`).bind(status).all();
      return json({ items: await withMovieTitles(env, results) });
    }
    if (action === "approve") await env.DB.prepare("UPDATE posts SET status = 'approved' WHERE id = ?").bind(id).run();
    else if (action === "unpublish") await env.DB.prepare("UPDATE posts SET status = 'pending' WHERE id = ?").bind(id).run();
    else if (action === "delete") await env.DB.prepare("DELETE FROM posts WHERE id = ?").bind(id).run();
    else return fail(400, "操作の種類が正しくありません。");
    return json({ ok: true });
  }
  if (type === "images" && request.method === "GET") {
    const row = await env.DB.prepare("SELECT image, image_type FROM posts WHERE id = ? AND image IS NOT NULL").bind(id).first();
    return row ? imageResponse(row) : fail(404, "写真が見つかりません。");
  }
  if (type === "movies") {
    if (request.method === "GET") {
      const { results } = await env.DB.prepare("SELECT * FROM movies WHERE status = ? ORDER BY id DESC LIMIT 200").bind(status).all();
      return json({ items: results.map((r) => ({ ...rowToMovie(r), ip_hash: r.ip_hash })) });
    }
    if (action === "update") {
      const data = body.data ?? {};
      const checked = validateMovie((k) => data[k], () => (Array.isArray(data.genres) ? data.genres : []));
      if (checked.error) return fail(400, checked.error, checked.ng ? { ng: checked.ng } : {});
      const v = checked.values;
      await env.DB.prepare(`UPDATE movies SET title = ?, yomi = ?, original = ?, year = ?, director = ?, cast_json = ?, country = ?,
          runtime = ?, genres_json = ?, score = ?, catch = ?, review = ?, name = ?,
          synopsis = ?, writer = ?, cinematographer = ?, music = ?, awards = ?,
          synopsis_by = CASE WHEN synopsis = ? THEN synopsis_by ELSE 'user' END WHERE id = ?`)
        .bind(v.title, v.yomi, v.original, v.year, v.director, JSON.stringify(v.cast), v.country, v.runtime,
          JSON.stringify(v.genres), v.score, v.catch, v.review, v.name,
          v.synopsis, v.writer, v.cinematographer, v.music, v.awards, v.synopsis, id).run();
      const row = await env.DB.prepare("SELECT * FROM movies WHERE id = ?").bind(id).first();
      return json({ ok: true, item: { ...rowToMovie(row), ip_hash: row.ip_hash } });
    }
    if (action === "approve") await env.DB.prepare("UPDATE movies SET status = 'approved' WHERE id = ?").bind(id).run();
    else if (action === "unpublish") await env.DB.prepare("UPDATE movies SET status = 'pending' WHERE id = ?").bind(id).run();
    else if (action === "delete") {
      const slug = `u${id}`;
      await env.DB.batch([
        env.DB.prepare("DELETE FROM movies WHERE id = ?").bind(id),
        env.DB.prepare("DELETE FROM posts WHERE movie = ?").bind(slug),
        env.DB.prepare("DELETE FROM chat WHERE movie = ?").bind(slug),
        env.DB.prepare("DELETE FROM pops WHERE movie = ?").bind(slug),
      ]);
    } else return fail(400, "操作の種類が正しくありません。");
    return json({ ok: true });
  }
  if (type === "chat") {
    if (request.method === "GET") {
      // 確認待ち＝通報されたもの・非表示のもの、公開中＝新しいメッセージ
      const where = status === "pending" ? "reports > 0 OR hidden = 1" : "hidden = 0";
      const { results } = await env.DB.prepare(`SELECT id, movie, name, body, score, created_at, reports, hidden, ip_hash FROM chat WHERE ${where} ORDER BY id DESC LIMIT 200`).all();
      const titles = Object.fromEntries((await allMovies(env)).map((m) => [m.slug, m.title]));
      return json({ items: results.map((r) => ({ ...r, movie_title: titles[r.movie] ?? null })) });
    }
    if (action === "delete") await env.DB.prepare("DELETE FROM chat WHERE id = ?").bind(id).run();
    else if (action === "hide") await env.DB.prepare("UPDATE chat SET hidden = 1 WHERE id = ?").bind(id).run();
    else if (action === "show") await env.DB.prepare("UPDATE chat SET hidden = 0, reports = 0 WHERE id = ?").bind(id).run();
    else return fail(400, "操作の種類が正しくありません。");
    return json({ ok: true });
  }
  if (type === "pops") {
    if (request.method === "GET") {
      const where = status === "pending" ? "reports > 0 OR hidden = 1" : "hidden = 0";
      const { results } = await env.DB.prepare(`SELECT id, movie, name, body, likes, reports, hidden, seed IS NOT NULL AS staff, created_at, ip_hash FROM pops WHERE ${where} ORDER BY id DESC LIMIT 200`).all();
      const titles = Object.fromEntries((await allMovies(env)).map((m) => [m.slug, m.title]));
      return json({ items: results.map((r) => ({ ...r, movie_title: titles[r.movie] ?? null })) });
    }
    // 店員のポップは消すと次の起動で入れ直されるので、「削除」は非表示にする
    if (action === "delete") await env.DB.prepare("DELETE FROM pops WHERE id = ? AND seed IS NULL").bind(id).run()
      .then(() => env.DB.prepare("UPDATE pops SET hidden = 1 WHERE id = ?").bind(id).run());
    else if (action === "hide") await env.DB.prepare("UPDATE pops SET hidden = 1 WHERE id = ?").bind(id).run();
    else if (action === "show") await env.DB.prepare("UPDATE pops SET hidden = 0, reports = 0 WHERE id = ?").bind(id).run();
    else return fail(400, "操作の種類が正しくありません。");
    if (action === "delete") await env.DB.prepare("DELETE FROM pop_likes WHERE pop_id NOT IN (SELECT id FROM pops)").run();
    return json({ ok: true });
  }
  return fail(404, "見つかりません。");
}

// ---------- 作品カードの写真の申請（投稿者から） ----------
const CARD_SOURCES = { own: "自分で撮影した写真", permitted: "権利者から使用の許可を得た画像", free: "自由に使えるライセンスの画像" };
async function createCardRequest(env, request, ctx) {
  const form = await readForm(request);
  if (!form) return fail(400, "送信内容を読み取れませんでした。もう一度お試しください。");
  if (field(form, "website")) return json({ ok: true });
  const movie = field(form, "movie");
  const kind = field(form, "source_kind");
  let credit = field(form, "credit");
  const source = field(form, "source");
  const name = field(form, "name") || "名無しの映画好き";
  const movieObj = await findMovie(env, movie);
  if (!movieObj) return fail(400, "作品を選んでください。");
  if (!(kind in CARD_SOURCES)) return fail(400, "写真の種類を選んでください。");
  // クレジットが空なら自動で探す。見つからなければ記入してもらう
  if (!credit) credit = (await autoCredit({ kind, movie: movieObj, source, name }, ctx, env)).credit;
  if (!credit) return fail(400, "クレジットを自動で見つけられませんでした。© 表記や撮影者名・ライセンス名を記入してください。");
  if (kind !== "own" && !source) return fail(400, "許可の内容や、画像の入手先（ライセンスのページなど）を書いてください。");
  if (credit.length > 100 || source.length > 300 || name.length > LIMITS.name) return fail(400, "入力が長すぎる項目があります。");
  const ngWords = findNgWords([credit, source, name].join(" "));
  if (ngWords.length) return fail(400, ngMessage(ngWords));
  if (field(form, "consent") !== "yes") return fail(400, "写真のルールを確認して、チェックを入れてください。");
  const photo = form.get("photo");
  if (!photo || typeof photo !== "object" || !photo.size) return fail(400, "写真を選んでください。");
  if (photo.size > LIMITS.image) return fail(400, "写真のサイズが大きすぎます。別の写真でお試しください。");
  const image = new Uint8Array(await photo.arrayBuffer());
  const type = imageType(image);
  if (!type) return fail(400, "写真は JPEG・PNG・WebP 形式にしてください。");
  const ip = await ipHash(request);
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM card_requests WHERE ip_hash = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 hour')").bind(ip).first();
  if (recent.n >= 10) return fail(429, "1時間に申請できる写真は10枚までです。1時間ほど空けてからお試しください。");
  await env.DB.prepare("INSERT INTO card_requests (movie, image, image_type, source_kind, credit, source, name, ip_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(movie, image, type, kind, credit, source, name, ip).run();
  return json({ ok: true });
}

// 管理画面の数字（作品数・投稿数など）。公開ページには出さない
async function adminStats(env) {
  const one = (sql) => env.DB.prepare(sql).first().then((r) => Number(r?.n ?? 0)).catch(() => 0);
  const [all, mApproved, mPending, pApproved, pPending, chat, pops, cardReq, seen, want] = await Promise.all([
    allMovies(env).then((m) => m.length),
    one("SELECT COUNT(*) AS n FROM movies WHERE status = 'approved'"),
    one("SELECT COUNT(*) AS n FROM movies WHERE status = 'pending'"),
    one("SELECT COUNT(*) AS n FROM posts WHERE status = 'approved'"),
    one("SELECT COUNT(*) AS n FROM posts WHERE status = 'pending'"),
    one("SELECT COUNT(*) AS n FROM chat WHERE hidden = 0"),
    one("SELECT COUNT(*) AS n FROM pops WHERE hidden = 0"),
    one("SELECT COUNT(*) AS n FROM card_requests"),
    one("SELECT COUNT(*) AS n FROM marks WHERE kind = 'seen'"),
    one("SELECT COUNT(*) AS n FROM marks WHERE kind = 'want'"),
  ]);
  return json({ all, staff: all - mApproved, mApproved, mPending, pApproved, pPending, chat, pops, cardReq, seen, want });
}

async function adminCardRequests(env, request, id) {
  if (request.method === "GET" && !id) {
    const { results } = await env.DB.prepare("SELECT id, movie, source_kind, credit, source, name, ip_hash, created_at FROM card_requests ORDER BY id DESC LIMIT 100").all();
    const movies = Object.fromEntries((await allMovies(env)).map((m) => [m.slug, m]));
    return json({ items: results.map((r) => ({ ...r, source_label: CARD_SOURCES[r.source_kind] ?? r.source_kind,
      movie_title: movies[r.movie]?.title ?? null, year: movies[r.movie]?.year ?? "", hue: movies[r.movie]?.hue ?? 0, current: !!movies[r.movie]?.photo })) });
  }
  if (request.method === "GET") {
    const row = await env.DB.prepare("SELECT image, image_type FROM card_requests WHERE id = ?").bind(id).first();
    return row ? imageResponse(row) : fail(404, "写真が見つかりません。");
  }
  const { action } = await request.json().catch(() => ({}));
  if (action === "approve") {
    const r = await env.DB.prepare("SELECT movie, image, image_type, credit FROM card_requests WHERE id = ?").bind(id).first();
    if (!r) return fail(404, "申請が見つかりません。");
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO card_images (movie, image, image_type, credit, updated_at) VALUES (?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
          ON CONFLICT(movie) DO UPDATE SET image = excluded.image, image_type = excluded.image_type, credit = excluded.credit, updated_at = excluded.updated_at`)
        .bind(r.movie, r.image, r.image_type, r.credit),
      env.DB.prepare("DELETE FROM card_requests WHERE id = ?").bind(id),
    ]);
  } else if (action === "delete") {
    await env.DB.prepare("DELETE FROM card_requests WHERE id = ?").bind(id).run();
  } else return fail(400, "操作の種類が正しくありません。");
  return json({ ok: true });
}

// ---------- 作品カードの写真（管理人が登録・差し替え） ----------
async function adminCards(env, request, slug) {
  if (request.method === "GET") {
    const { results } = await env.DB.prepare("SELECT movie, credit, updated_at FROM card_images").all();
    const photos = Object.fromEntries(results.map((r) => [r.movie, r]));
    const movies = await allMovies(env);
    const items = movies
      .sort((a, b) => String(b.added).localeCompare(String(a.added)))
      .map((m) => ({ id: m.slug, slug: m.slug, title: m.title, year: m.year, hue: m.hue,
        credit: photos[m.slug]?.credit ?? "", updated_at: photos[m.slug]?.updated_at ?? null }));
    return json({ items });
  }
  if (!slug || !(await findMovie(env, slug))) return fail(404, "作品が見つかりません。");
  const form = await readForm(request);
  if (!form) return fail(400, "送信内容を読み取れませんでした。");
  if (field(form, "action") === "remove") {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM card_images WHERE movie = ?").bind(slug),
      env.DB.prepare("DELETE FROM share_images WHERE movie = ?").bind(slug),
    ]);
    return json({ ok: true });
  }
  const credit = field(form, "credit").slice(0, 100);
  const photo = form.get("photo");
  if (photo && typeof photo === "object" && photo.size > 0) {
    if (photo.size > LIMITS.image) return fail(400, "写真のサイズが大きすぎます。");
    const image = new Uint8Array(await photo.arrayBuffer());
    const type = imageType(image);
    if (!type) return fail(400, "写真は JPEG・PNG・WebP 形式にしてください。");
    await env.DB.prepare(`INSERT INTO card_images (movie, image, image_type, credit, updated_at) VALUES (?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
        ON CONFLICT(movie) DO UPDATE SET image = excluded.image, image_type = excluded.image_type, credit = excluded.credit, updated_at = excluded.updated_at`)
      .bind(slug, image, type, credit).run();
  } else {
    // 写真はそのままで、クレジットだけ直す
    const r = await env.DB.prepare("UPDATE card_images SET credit = ? WHERE movie = ?").bind(credit, slug).run();
    if (!r.meta.changes) return fail(400, "写真を選んでください。");
  }
  return json({ ok: true });
}

// ---------- 写真入りのシェア用カード画像 ----------
// 作るのは管理ページのブラウザ（src/share-card.js）。サーバーは「まだ作っていない作品」を教えて、届いた画像を保存するだけ
async function adminShareImages(env, request, slug) {
  if (request.method === "GET") {
    const { results } = await env.DB.prepare(`SELECT c.movie, c.credit, c.updated_at FROM card_images c
      LEFT JOIN share_images s ON s.movie = c.movie AND s.photo_v = c.updated_at WHERE s.movie IS NULL`).all();
    const movies = Object.fromEntries((await allMovies(env)).map((m) => [m.slug, m]));
    const items = results.filter((r) => movies[r.movie]).map((r) => {
      const m = movies[r.movie];
      return { slug: m.slug, title: m.title, original: m.original ?? "", year: m.year, director: m.director ?? "", genres: (m.genres ?? []).slice(0, 3),
        score: m.score ?? null, hue: Number(m.hue) || 0, credit: r.credit, photo: `/api/card-images/${encodeURIComponent(m.slug)}?v=${encodeURIComponent(r.updated_at)}`, photo_v: r.updated_at };
    });
    // ウィキメディア・コモンズの写真がある作品（カード写真が登録されていないもの）。一度に作るのは60枚まで（残りは次にログインしたとき）
    const own = new Set((await env.DB.prepare("SELECT movie FROM card_images").all()).results.map((r) => r.movie));
    const made = new Map((await env.DB.prepare("SELECT movie, photo_v FROM share_images WHERE photo_v LIKE 'commons:%'").all()).results.map((r) => [r.movie, r.photo_v]));
    // X の投稿待ちに入っている作品を先に作る
    const queued = new Set((await env.DB.prepare("SELECT movie FROM x_queue WHERE status != 'posted'").all().catch(() => ({ results: [] }))).results.map((r) => r.movie));
    const commons = Object.values(movies).filter((m) => !own.has(m.slug) && commonsKey(m.slug) && made.get(m.slug) !== commonsKey(m.slug))
      .sort((x, y) => queued.has(y.slug) - queued.has(x.slug));
    for (const m of commons.slice(0, 60)) {
      const p = commonsPhoto(m.slug);
      items.push({ slug: m.slug, title: m.title, original: m.original ?? "", year: m.year, director: m.director ?? "", genres: (m.genres ?? []).slice(0, 3),
        score: m.score ?? null, hue: Number(m.hue) || 0, credit: "", creditWide: commonsCredit(p), photo: `/api/commons-photo/${encodeURIComponent(m.slug)}`, photo_v: commonsKey(m.slug) });
    }
    return json({ items, rest: Math.max(0, commons.length - 60) });
  }
  const form = await readForm(request);
  const file = form?.get("image");
  if (!file || typeof file !== "object" || !file.size) return fail(400, "画像がありません。");
  if (file.size > LIMITS.image) return fail(400, "画像が大きすぎます。");
  const image = new Uint8Array(await file.arrayBuffer());
  if (imageType(image) !== "image/jpeg") return fail(400, "画像は JPEG にしてください。");
  const photoV = field(form, "photo_v");
  const card = await env.DB.prepare("SELECT updated_at FROM card_images WHERE movie = ?").bind(slug).first();
  if (photoV.startsWith("commons:")) {
    if (card) return fail(409, "この作品にはカード写真が登録されています。");
    if (photoV !== commonsKey(slug)) return fail(409, "写真が変わったので、作り直してください。");
  } else {
    if (!card) return fail(404, "この作品にはカード写真がありません。");
    if (card.updated_at !== photoV) return fail(409, "カード写真が変わったので、作り直してください。");
  }
  await env.DB.prepare(`INSERT INTO share_images (movie, image, photo_v, updated_at) VALUES (?, ?, ?, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
      ON CONFLICT(movie) DO UPDATE SET image = excluded.image, photo_v = excluded.photo_v, updated_at = excluded.updated_at`)
    .bind(slug, image, photoV).run();
  return json({ ok: true });
}

// コモンズの写真のクレジット（シェア用カード画像の左上に入れる）
function commonsCredit(p) {
  const who = p.artist || p.credit || "";
  return `写真：${who ? who + " / " : ""}Wikimedia Commons${p.license ? "（" + p.license + "）" : ""}`;
}
// コモンズの写真を、管理ページのブラウザがカード画像を作るために取り寄せる（data/photos.json にある作品だけ）
async function commonsPhotoProxy(slug) {
  const p = commonsPhoto(slug);
  if (!p) return fail(404, "写真が見つかりません。");
  const headers = { "user-agent": "ScreenSearchBox/1.0 (https://ssb-movie.com)" };
  let res = await fetch(p.photo, { headers });
  if (!res.ok && p.photo.includes("//thumb.wikimedia.org/")) res = await fetch(p.photo.replace("//thumb.wikimedia.org/", "//upload.wikimedia.org/"), { headers });
  const type = res.headers.get("content-type") ?? "";
  if (!res.ok || !type.startsWith("image/")) return fail(502, "写真を取り寄せられませんでした。");
  return new Response(res.body, { headers: { "content-type": type, "cache-control": "public, max-age=86400" } });
}

// ---------- 「観た！」「観たい！」（ログインなし・引き継ぎコード） ----------
// コードは訪問者のブラウザが作る16文字。サーバーにはハッシュだけを保存する。
const MARK_KINDS = ["seen", "want"];
const NOTE_MAX = 2000;
const cleanCode = (c) => String(c ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const validCode = (c) => /^[A-HJ-NP-Z2-9]{16}$/.test(c);
const ownerOf = async (code) => (await sha256(`mark:${code}`)).slice(0, 40);

async function markCounts(env, movie) {
  const { results } = await env.DB.prepare("SELECT kind, COUNT(*) AS n FROM marks WHERE movie = ? GROUP BY kind").bind(movie).all();
  const c = { seen: 0, want: 0 };
  for (const r of results) c[r.kind] = r.n;
  return c;
}

async function myStars(env, owner, movie) {
  const r = await env.DB.prepare("SELECT stars FROM my_ratings WHERE owner = ? AND movie = ?").bind(owner, movie).first();
  return r?.stars || 0;
}
async function myState(env, owner, movie) {
  const { results } = await env.DB.prepare("SELECT kind FROM marks WHERE owner = ? AND movie = ?").bind(owner, movie).all();
  const mine = { seen: false, want: false, stars: await myStars(env, owner, movie) };
  for (const r of results) mine[r.kind] = true;
  return mine;
}

async function handleMarks(env, request, url, sub) {
  // 作品ごとの人数と、自分の状態
  if (sub === "state" && request.method === "POST") {
    const data = await request.json().catch(() => ({}));
    const movie = String(data.movie ?? "");
    const code = cleanCode(data.code);
    const mine = { seen: false, want: false };
    if (validCode(code)) {
      const owner = await ownerOf(code);
      const { results } = await env.DB.prepare("SELECT kind FROM marks WHERE owner = ? AND movie = ?").bind(owner, movie).all();
      for (const r of results) mine[r.kind] = true;
      mine.stars = await myStars(env, owner, movie);
    }
    return json({ counts: await markCounts(env, movie), mine });
  }
  // 付ける・外す
  if (!sub && request.method === "POST") {
    const data = await request.json().catch(() => ({}));
    const code = cleanCode(data.code);
    const movie = String(data.movie ?? "");
    const kind = String(data.kind ?? "");
    if (!validCode(code)) return fail(400, "コードが正しくありません。");
    if (!MARK_KINDS.includes(kind)) return fail(400, "種類が正しくありません。");
    if (!(await findMovie(env, movie))) return fail(400, "作品が見つかりません。");
    const owner = await ownerOf(code);
    const ip = await ipHash(request);
    if (data.on) {
      const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM marks WHERE ip_hash = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 hour')").bind(ip).first();
      if (r.n >= 300) return fail(429, "短い時間にたくさん操作されています。しばらく待ってからお試しください。");
      // 「観た」を付けたら「観たい」は外す（観たいものを観られた、という流れ）
      const stmts = [env.DB.prepare("INSERT OR IGNORE INTO marks (owner, movie, kind, ip_hash) VALUES (?, ?, ?, ?)").bind(owner, movie, kind, ip)];
      if (kind === "seen") stmts.push(env.DB.prepare("DELETE FROM marks WHERE owner = ? AND movie = ? AND kind = 'want'").bind(owner, movie));
      await env.DB.batch(stmts);
    } else {
      const stmts = [env.DB.prepare("DELETE FROM marks WHERE owner = ? AND movie = ? AND kind = ?").bind(owner, movie, kind)];
      // 「観た」を外したら、その作品の★評価も消す
      if (kind === "seen") stmts.push(env.DB.prepare("DELETE FROM my_ratings WHERE owner = ? AND movie = ?").bind(owner, movie));
      // 棚から完全に外れたら、その作品の感想メモも消す
      stmts.push(env.DB.prepare("DELETE FROM my_notes WHERE owner = ? AND movie = ? AND NOT EXISTS (SELECT 1 FROM marks WHERE owner = ? AND movie = ?)").bind(owner, movie, owner, movie));
      await env.DB.batch(stmts);
    }
    return json({ ok: true, counts: await markCounts(env, movie), mine: await myState(env, owner, movie) });
  }
  // 自分だけの★評価（1〜5、0で消す）。★を付けた作品は「観た」にも入れる
  if (sub === "rate" && request.method === "POST") {
    const data = await request.json().catch(() => ({}));
    const code = cleanCode(data.code);
    const movie = String(data.movie ?? "");
    const stars = Number(data.stars);
    if (!validCode(code)) return fail(400, "コードが正しくありません。");
    if (!Number.isInteger(stars) || stars < 0 || stars > 5) return fail(400, "評価は★1〜5で選んでください。");
    if (!(await findMovie(env, movie))) return fail(400, "作品が見つかりません。");
    const owner = await ownerOf(code);
    if (stars === 0) {
      await env.DB.prepare("DELETE FROM my_ratings WHERE owner = ? AND movie = ?").bind(owner, movie).run();
    } else {
      const ip = await ipHash(request);
      const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM marks WHERE ip_hash = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 hour')").bind(ip).first();
      if (r.n >= 300) return fail(429, "短い時間にたくさん操作されています。しばらく待ってからお試しください。");
      await env.DB.batch([
        env.DB.prepare("INSERT OR IGNORE INTO marks (owner, movie, kind, ip_hash) VALUES (?, ?, 'seen', ?)").bind(owner, movie, ip),
        env.DB.prepare("DELETE FROM marks WHERE owner = ? AND movie = ? AND kind = 'want'").bind(owner, movie),
        env.DB.prepare("INSERT INTO my_ratings (owner, movie, stars) VALUES (?, ?, ?) ON CONFLICT (owner, movie) DO UPDATE SET stars = excluded.stars, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')").bind(owner, movie, stars),
      ]);
    }
    return json({ ok: true, counts: await markCounts(env, movie), mine: await myState(env, owner, movie) });
  }
  // 自分だけの感想・批評メモ（空で消す）。棚に入っている作品だけに書ける。ほかの人には一切返さない
  if (sub === "note" && request.method === "POST") {
    const data = await request.json().catch(() => ({}));
    const code = cleanCode(data.code);
    const movie = String(data.movie ?? "");
    const body = String(data.body ?? "").replace(/\r\n?/g, "\n").trim();
    if (!validCode(code)) return fail(400, "コードが正しくありません。");
    if (body.length > NOTE_MAX) return fail(400, `感想は${NOTE_MAX}文字までです。`);
    const owner = await ownerOf(code);
    if (!body) {
      await env.DB.prepare("DELETE FROM my_notes WHERE owner = ? AND movie = ?").bind(owner, movie).run();
      return json({ ok: true, note: "", note_at: null });
    }
    const on = await env.DB.prepare("SELECT 1 AS x FROM marks WHERE owner = ? AND movie = ? LIMIT 1").bind(owner, movie).first();
    if (!on) return fail(400, "マイ棚に入っている作品にだけ感想を書けます。");
    const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM my_notes WHERE owner = ?").bind(owner).first();
    const exists = await env.DB.prepare("SELECT 1 AS x FROM my_notes WHERE owner = ? AND movie = ?").bind(owner, movie).first();
    if (!exists && r.n >= 5000) return fail(429, "感想メモの数が上限に達しました。");
    const row = await env.DB.prepare(`INSERT INTO my_notes (owner, movie, body) VALUES (?, ?, ?)
      ON CONFLICT (owner, movie) DO UPDATE SET body = excluded.body, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
      RETURNING updated_at`).bind(owner, movie, body).first();
    return json({ ok: true, note: body, note_at: row?.updated_at ?? null });
  }
  // 自分の棚（マイ棚）。コードはURLに載せないよう POST で受け取る
  if (sub === "mine" && request.method === "POST") {
    const data = await request.json().catch(() => ({}));
    const code = cleanCode(data.code);
    if (!validCode(code)) return fail(400, "引き継ぎコードが正しくありません。16文字の英数字を確かめてください。");
    const { results } = await env.DB.prepare(`SELECT m.movie, m.kind, m.created_at, r.stars, n.body AS note, n.updated_at AS note_at FROM marks m
      LEFT JOIN my_ratings r ON r.owner = m.owner AND r.movie = m.movie AND m.kind = 'seen'
      LEFT JOIN my_notes n ON n.owner = m.owner AND n.movie = m.movie
      WHERE m.owner = ? ORDER BY m.created_at DESC`).bind(await ownerOf(code)).all();
    const movies = Object.fromEntries((await allMovies(env)).map((m) => [m.slug, m]));
    const items = results.filter((r) => movies[r.movie]).map((r) => {
      const m = movies[r.movie];
      return { kind: r.kind, created_at: r.created_at, slug: m.slug, title: m.title, short: m.short || m.title, year: m.year, hue: m.hue, photo: m.photo ?? null, genres: m.genres ?? [], director: m.director ?? "", runtime: Number(m.runtime) || 0, stars: r.stars || 0, note: r.note || "", note_at: r.note_at || null };
    });
    return json({ items });
  }
  return fail(404, "見つかりません。");
}

// ---------- 推しポップ ----------
const POP_MAX = 40;
const POP_SELECT = "SELECT id, name, body, likes, seed IS NOT NULL AS staff, created_at FROM pops";
async function listPops(env, request, url) {
  const movie = url.searchParams.get("movie") ?? "";
  // 見せるのは、人気の3枚（いいね順）＋新しく貼られた2枚
  const { results: all } = await env.DB.prepare(`${POP_SELECT} WHERE movie = ? AND hidden = 0 ORDER BY likes DESC, id LIMIT 300`).bind(movie).all();
  const top = all.slice(0, 3);
  const fresh = all.slice(3).sort((x, y) => y.id - x.id).slice(0, 2).map((r) => ({ ...r, fresh: true }));
  const results = [...top, ...fresh];
  // 自分がいいねしたポップ（ボタンを「いいね済み」にするため）
  const ids = results.map((r) => r.id);
  let liked = [];
  if (ids.length) {
    const ip = await ipHash(request);
    const { results: l } = await env.DB.prepare(`SELECT pop_id FROM pop_likes WHERE ip_hash = ? AND pop_id IN (${ids.map(() => "?").join(",")})`).bind(ip, ...ids).all();
    liked = l.map((r) => r.pop_id);
  }
  return json({ total: all.length, pops: results.map((r) => ({ ...r, staff: !!r.staff, liked: liked.includes(r.id) })) });
}

async function createPop(env, request) {
  const data = await request.json().catch(() => null);
  if (!data) return fail(400, "送信内容を読み取れませんでした。");
  if (data.website) return json({ ok: true });
  const movie = String(data.movie ?? "");
  const name = String(data.name ?? "").trim().slice(0, 20) || "名無しの映画好き";
  const body = String(data.body ?? "").replace(/\s+/g, " ").trim();
  if (!(await findMovie(env, movie))) return fail(400, "作品が見つかりません。");
  if (!body) return fail(400, "ポップの文章を入力してください。");
  if (body.length > POP_MAX) return fail(400, `ポップは${POP_MAX}文字以内にしてください（いま${body.length}文字）。`);
  if (hasUrl(body) || hasUrl(name)) return fail(400, "URLは書き込めません。");
  if (name.includes(STAFF_NAME) || /店員|運営|管理人/.test(name)) return fail(400, "その名前は使えません。ほかのニックネームにしてください。");
  for (const [text, label] of [[body, "ポップ"], [name, "名前"]]) {
    const words = findNgWords(text);
    if (words.length) return fail(400, ngMessage(words, label), { ng: { field: label === "ポップ" ? "body" : "name", words } });
  }
  const ip = await ipHash(request);
  const r = await env.DB.prepare(`SELECT
      SUM(created_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-10 seconds')) AS burst,
      SUM(created_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 hour')) AS hour,
      SUM(movie = ?) AS same FROM pops WHERE ip_hash = ?`).bind(movie, ip).first();
  if (r.burst > 0) return fail(429, "連続で送信しています。少し待ってから送ってください。");
  if (r.hour >= 10) return fail(429, "短い時間にたくさん書かれています。しばらく待ってからお試しください。");
  if (r.same >= 3) return fail(429, "ひとつの作品に書けるポップは3枚までです。");
  const row = await env.DB.prepare(`INSERT INTO pops (movie, name, body, ip_hash) VALUES (?, ?, ?, ?)
      RETURNING id, name, body, likes, 0 AS staff, created_at`).bind(movie, name, body, ip).first();
  return json({ ok: true, pop: { ...row, staff: false, liked: false } });
}

async function likePop(env, request, id) {
  const pop = await env.DB.prepare("SELECT id, ip_hash FROM pops WHERE id = ? AND hidden = 0").bind(id).first();
  if (!pop) return fail(404, "ポップが見つかりません。");
  const ip = await ipHash(request);
  if (pop.ip_hash === ip) return fail(400, "自分のポップには、いいねできません。");
  const res = await env.DB.prepare("INSERT OR IGNORE INTO pop_likes (pop_id, ip_hash) VALUES (?, ?)").bind(id, ip).run();
  if (res.meta.changes) await env.DB.prepare("UPDATE pops SET likes = likes + 1 WHERE id = ?").bind(id).run();
  const { likes } = await env.DB.prepare("SELECT likes FROM pops WHERE id = ?").bind(id).first();
  return json({ ok: true, likes, liked: true });
}

async function reportPop(env, request, id) {
  const ip = await ipHash(request);
  const res = await env.DB.prepare("INSERT OR IGNORE INTO pop_reports (pop_id, ip_hash) VALUES (?, ?)").bind(id, ip).run();
  if (res.meta.changes) {
    await env.DB.prepare("UPDATE pops SET reports = reports + 1, hidden = CASE WHEN reports + 1 >= 3 AND seed IS NULL THEN 1 ELSE hidden END WHERE id = ?").bind(id).run();
  }
  return json({ ok: true });
}

// ---------- スタンプ（コメントを書かなくても、ワンタップで感想を残せる） ----------
// up と down は、どちらか一方だけ。ほかのスタンプはいくつでも押せる。もう一度押すと取り消し
export const STAMPS = ["up", "down", "cry", "laugh", "scary", "hot", "think", "heart"];
async function stampState(env, movie, ip) {
  const { results } = await env.DB.prepare("SELECT kind, COUNT(*) AS n, SUM(ip_hash = ?) AS mine FROM stamps WHERE movie = ? GROUP BY kind").bind(ip, movie).all();
  const counts = {}, mine = [];
  for (const r of results) { counts[r.kind] = r.n; if (r.mine) mine.push(r.kind); }
  return { counts, mine };
}
async function listStamps(env, request, url) {
  const movie = String(url.searchParams.get("movie") ?? "");
  if (!movie) return fail(400, "作品が見つかりません。");
  return json(await stampState(env, movie, await ipHash(request)));
}
async function toggleStamp(env, request) {
  const data = await request.json().catch(() => ({}));
  const movie = String(data.movie ?? ""), kind = String(data.kind ?? "");
  if (!STAMPS.includes(kind)) return fail(400, "スタンプを選び直してください。");
  if (!(await findMovie(env, movie))) return fail(400, "作品が見つかりません。");
  const ip = await ipHash(request);
  const del = await env.DB.prepare("DELETE FROM stamps WHERE movie = ? AND ip_hash = ? AND kind = ?").bind(movie, ip, kind).run();
  if (!del.meta.changes) {
    const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM stamps WHERE ip_hash = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 hour')").bind(ip).first();
    if (n >= 120) return fail(429, "スタンプを押しすぎです。時間をおいてお試しください。");
    const other = kind === "up" ? "down" : kind === "down" ? "up" : null;
    if (other) await env.DB.prepare("DELETE FROM stamps WHERE movie = ? AND ip_hash = ? AND kind = ?").bind(movie, ip, other).run();
    await env.DB.prepare("INSERT OR IGNORE INTO stamps (movie, ip_hash, kind) VALUES (?, ?, ?)").bind(movie, ip, kind).run();
  }
  return json({ ok: true, ...(await stampState(env, movie, ip)) });
}

// ---------- 来店スタンプと常連さんの棚 ----------
export const REGULAR_DAYS = 15; // 「常連客」になる来店日数。常連さんの棚を作れるようになる
const jstDay = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
async function visitState(env, owner) {
  const r = await env.DB.prepare("SELECT COUNT(*) AS days, COALESCE(SUM(gold), 0) AS gold FROM visits WHERE owner = ?").bind(owner).first();
  const { results } = await env.DB.prepare("SELECT day, gold FROM visits WHERE owner = ? ORDER BY day DESC LIMIT 10").bind(owner).all();
  return { days: Number(r?.days ?? 0), gold: Number(r?.gold ?? 0), today: jstDay(), recent: results.reverse(), regularDays: REGULAR_DAYS };
}
async function handleVisits(env, request) {
  const data = await request.json().catch(() => ({}));
  const code = cleanCode(data.code);
  if (!validCode(code)) return fail(400, "コードが正しくありません。");
  const owner = await ownerOf(code);
  const day = jstDay();
  if (data.stamp !== false) {
    await env.DB.prepare("INSERT OR IGNORE INTO visits (owner, day, gold) VALUES (?, ?, 0)").bind(owner, day).run();
    if (data.quiz) await env.DB.prepare("UPDATE visits SET gold = 1 WHERE owner = ? AND day = ?").bind(owner, day).run();
  }
  return json(await visitState(env, owner));
}
const RS_MAX = { name: 12, title: 30, intro: 200, reason: 120, items: 10, minItems: 3 };
async function handleRegulars(env, request, sub) {
  const data = await request.json().catch(() => ({}));
  const code = cleanCode(data.code);
  if (!validCode(code)) return fail(400, "引き継ぎコードが正しくありません。");
  const owner = await ownerOf(code);
  if (sub === "mine") {
    const r = await env.DB.prepare("SELECT id, name, title, intro, items_json, status, updated_at FROM regular_shelves WHERE owner = ?").bind(owner).first();
    return json({ shelf: r ? { ...r, items: JSON.parse(r.items_json || "[]"), items_json: undefined } : null, ...(await visitState(env, owner)) });
  }
  if (sub) return fail(404, "見つかりません。");
  const st = await visitState(env, owner);
  // 管理人（管理画面にログイン中）は、テストのため来店日数に関係なく作れる
  if (st.days < REGULAR_DAYS && !(await isAdmin(request, env))) return fail(403, `常連さんの棚は、来店${REGULAR_DAYS}日目（常連客）から作れます。あと${REGULAR_DAYS - st.days}日です。`);
  if (data.delete) {
    await env.DB.prepare("DELETE FROM regular_shelves WHERE owner = ?").bind(owner).run();
    return json({ ok: true, shelf: null });
  }
  const one = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const name = one(data.name, RS_MAX.name), title = one(data.title, RS_MAX.title);
  const intro = String(data.intro ?? "").replace(/\r\n?/g, "\n").trim().slice(0, RS_MAX.intro);
  if (!name) return fail(400, "お名前（ニックネーム）を書いてください。");
  if (!title) return fail(400, "棚の名前を書いてください。");
  const movies = new Set((await allMovies(env)).map((m) => m.slug));
  const seen = new Set();
  const items = (Array.isArray(data.items) ? data.items : []).map((it) => ({ slug: String(it?.slug ?? ""), reason: one(it?.reason, RS_MAX.reason) }))
    .filter((it) => movies.has(it.slug) && !seen.has(it.slug) && seen.add(it.slug)).slice(0, RS_MAX.items);
  if (items.length < RS_MAX.minItems) return fail(400, `作品を${RS_MAX.minItems}本以上選んでください。`);
  if (items.some((it) => !it.reason)) return fail(400, "それぞれの作品に「選んだ理由」を書いてください。");
  const all = [name, title, intro, ...items.map((it) => it.reason)].join(" ");
  if (hasUrl(all)) return fail(400, "URLは書けません。");
  const ng = findNgWords(all);
  if (ng.length) return fail(400, ngMessage(ng));
  const ip = await ipHash(request);
  // 書き直したら、もう一度管理人の確認を待つ
  await env.DB.prepare(`INSERT INTO regular_shelves (owner, name, title, intro, items_json, days, status, ip_hash) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)
    ON CONFLICT (owner) DO UPDATE SET name = excluded.name, title = excluded.title, intro = excluded.intro, items_json = excluded.items_json,
      days = excluded.days, status = 'pending', ip_hash = excluded.ip_hash, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')`)
    .bind(owner, name, title, intro, JSON.stringify(items), st.days, ip).run();
  return json({ ok: true, status: "pending" });
}
async function adminRegulars(env, request, url, id) {
  if (request.method === "GET") {
    const status = ["pending", "approved"].includes(url.searchParams.get("status")) ? url.searchParams.get("status") : "pending";
    const { results } = await env.DB.prepare("SELECT id, name, title, intro, items_json, days, status, ip_hash, updated_at FROM regular_shelves WHERE status = ? ORDER BY updated_at DESC LIMIT 100").bind(status).all();
    const movies = Object.fromEntries((await allMovies(env)).map((m) => [m.slug, m]));
    return json({ items: results.map((r) => ({ ...r, items: JSON.parse(r.items_json || "[]").map((it) => ({ ...it, title: movies[it.slug]?.title ?? it.slug, year: movies[it.slug]?.year ?? "" })), items_json: undefined })) });
  }
  const { action } = await request.json().catch(() => ({}));
  if (action === "approve") await env.DB.prepare("UPDATE regular_shelves SET status = 'approved' WHERE id = ?").bind(id).run();
  else if (action === "unpublish") await env.DB.prepare("UPDATE regular_shelves SET status = 'pending' WHERE id = ?").bind(id).run();
  else if (action === "delete") await env.DB.prepare("DELETE FROM regular_shelves WHERE id = ?").bind(id).run();
  else return fail(400, "操作の種類が正しくありません。");
  return json({ ok: true });
}

// ---------- 今月の映画好きへの質問 ----------
async function listQa(env, request, url) {
  const month = /^\d{4}-\d{2}$/.test(url.searchParams.get("month") ?? "") ? url.searchParams.get("month") : jstMonth();
  const ip = await ipHash(request);
  const { results } = await env.DB.prepare(`SELECT q.id, q.name, q.movie, q.body, q.likes, q.created_at,
      EXISTS (SELECT 1 FROM qa_likes l WHERE l.qa_id = q.id AND l.ip_hash = ?) AS liked, (q.ip_hash = ?) AS mine
      FROM qa q WHERE q.month = ? AND q.hidden = 0 ORDER BY q.id DESC LIMIT 500`).bind(ip, ip, month).all();
  const movies = Object.fromEntries((await allMovies(env)).map((m) => [m.slug, m]));
  const items = results.map((r) => ({ ...r, liked: !!r.liked, mine: !!r.mine, movie_title: movies[r.movie]?.title ?? null, year: movies[r.movie]?.year ?? null }));
  return json({ month, question: questionOf(month), open: month === jstMonth(), items });
}
async function createQa(env, request) {
  const data = await request.json().catch(() => null);
  if (!data) return fail(400, "送信内容を読み取れませんでした。");
  if (data.website) return json({ ok: true });
  const month = jstMonth();
  if (data.month && data.month !== month) return fail(400, "この月の質問は締め切りました。今月の質問に答えてください。");
  const name = String(data.name ?? "").replace(/\s+/g, " ").trim().slice(0, 20) || "名無しの映画好き";
  const body = String(data.body ?? "").replace(/\r\n?/g, "\n").trim();
  const movie = String(data.movie ?? "");
  if (!body) return fail(400, "答えを書いてください。");
  if (body.length > 300) return fail(400, "答えは300文字以内にしてください。");
  if (movie && !(await findMovie(env, movie))) return fail(400, "作品が見つかりません。選び直してください。");
  if (hasUrl(body) || hasUrl(name)) return fail(400, "URLは書き込めません。");
  for (const [text, label] of [[body, "答え"], [name, "名前"]]) {
    const words = findNgWords(text);
    if (words.length) return fail(400, ngMessage(words, label));
  }
  const ip = await ipHash(request);
  const r = await env.DB.prepare(`SELECT SUM(created_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-20 seconds')) AS burst, COUNT(*) AS hour
      FROM qa WHERE ip_hash = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 hour')`).bind(ip).first();
  if (r.burst > 0) return fail(429, "連続で送信しています。少し待ってから送ってください。");
  if (r.hour >= 20) return fail(429, "短い時間にたくさん送信されています。しばらく待ってからお試しください。");
  await env.DB.prepare("INSERT INTO qa (month, name, movie, body, ip_hash) VALUES (?, ?, ?, ?, ?)").bind(month, name, movie || null, body, ip).run();
  return json({ ok: true });
}
async function likeQa(env, request, id) {
  const row = await env.DB.prepare("SELECT ip_hash FROM qa WHERE id = ? AND hidden = 0").bind(id).first();
  if (!row) return fail(404, "答えが見つかりません。");
  const ip = await ipHash(request);
  if (row.ip_hash === ip) return fail(400, "自分の答えには押せません。");
  const res = await env.DB.prepare("INSERT OR IGNORE INTO qa_likes (qa_id, ip_hash) VALUES (?, ?)").bind(id, ip).run();
  if (res.meta.changes) await env.DB.prepare("UPDATE qa SET likes = likes + 1 WHERE id = ?").bind(id).run();
  const { likes } = await env.DB.prepare("SELECT likes FROM qa WHERE id = ?").bind(id).first();
  return json({ ok: true, likes });
}
async function reportQa(env, request, id) {
  const ip = await ipHash(request);
  const res = await env.DB.prepare("INSERT OR IGNORE INTO qa_reports (qa_id, ip_hash) VALUES (?, ?)").bind(id, ip).run();
  if (res.meta.changes) await env.DB.prepare("UPDATE qa SET reports = reports + 1, hidden = CASE WHEN reports + 1 >= 3 THEN 1 ELSE hidden END WHERE id = ?").bind(id).run();
  return json({ ok: true });
}
async function adminQa(env, request, id) {
  if (request.method === "GET") {
    const { results } = await env.DB.prepare("SELECT id, month, name, movie, body, likes, reports, hidden, ip_hash, created_at FROM qa ORDER BY id DESC LIMIT 200").all();
    return json({ items: results });
  }
  const { action } = await request.json().catch(() => ({}));
  if (action === "hide") await env.DB.prepare("UPDATE qa SET hidden = 1 WHERE id = ?").bind(id).run();
  else if (action === "show") await env.DB.prepare("UPDATE qa SET hidden = 0, reports = 0 WHERE id = ?").bind(id).run();
  else if (action === "delete") await env.DB.prepare("DELETE FROM qa WHERE id = ?").bind(id).run();
  else return fail(400, "操作の種類が正しくありません。");
  return json({ ok: true });
}

// ---------- 10本特集への「わたしのおすすめ」 ----------
// 投稿は管理人の承認後に公開。今月の投稿に「わたしも推す」で票を入れられ、翌月1日に上位3本が特集の8〜10番目に入る
const SUGGEST_LIMITS = { name: 20, reason: 120, perPickMonth: 3, perHour: 10 };
async function listPickSuggest(env, request, url) {
  const pick = picks.find((p) => p.id === url.searchParams.get("pick"));
  if (!pick) return fail(404, "特集が見つかりません。");
  const month = jstMonth(), ip = await ipHash(request);
  const { results } = await env.DB.prepare(`SELECT s.id, s.slug, s.name, s.reason, s.votes, s.status, s.created_at,
      EXISTS (SELECT 1 FROM pick_votes v WHERE v.sid = s.id AND v.ip_hash = ?) AS voted, (s.ip_hash = ?) AS mine
      FROM pick_suggestions s WHERE s.pick_id = ? AND s.month = ? AND (s.status = 'approved' OR s.ip_hash = ?) ORDER BY s.votes DESC, s.id DESC LIMIT 300`)
    .bind(ip, ip, pick.id, month, ip).all();
  const movies = Object.fromEntries((await allMovies(env)).map((m) => [m.slug, m]));
  return json({ month, items: results.map((r) => ({ ...r, voted: !!r.voted, mine: !!r.mine, title: movies[r.slug]?.title ?? r.slug, year: movies[r.slug]?.year ?? "" })) });
}
async function createPickSuggest(env, request) {
  const data = await request.json().catch(() => null);
  if (!data) return fail(400, "送信内容を読み取れませんでした。");
  if (data.website) return json({ ok: true });
  const pick = picks.find((p) => p.id === data.pick);
  if (!pick) return fail(404, "特集が見つかりません。");
  const slug = String(data.slug ?? "");
  const name = String(data.name ?? "").replace(/\s+/g, " ").trim().slice(0, SUGGEST_LIMITS.name) || "名無しの映画好き";
  const reason = String(data.reason ?? "").replace(/\s+/g, " ").trim();
  if (!slug || !(await findMovie(env, slug))) return fail(400, "作品を選んでください。");
  if (pick.items.some((it) => it.slug === slug)) return fail(400, "その作品は、もうこの10本に入っています。ほかの作品を選んでください。");
  const other = picks.find((p) => p.id !== pick.id && p.items.some((it) => it.slug === slug));
  if (other) return fail(400, `その作品は、別の10本特集「${other.title}」に入っています。特集どうしで作品が被らないよう、ほかの作品を選んでください。`);
  if (!reason) return fail(400, "おすすめする理由を書いてください。");
  if (reason.length > SUGGEST_LIMITS.reason) return fail(400, `理由は${SUGGEST_LIMITS.reason}文字以内にしてください。`);
  if (hasUrl(reason) || hasUrl(name)) return fail(400, "URLは書き込めません。");
  for (const [text, label] of [[reason, "理由"], [name, "名前"]]) {
    const words = findNgWords(text);
    if (words.length) return fail(400, ngMessage(words, label));
  }
  const ip = await ipHash(request), month = jstMonth();
  const r = await env.DB.prepare(`SELECT SUM(pick_id = ? AND month = ?) AS same, SUM(pick_id = ? AND month = ? AND slug = ?) AS dup,
      SUM(created_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-20 seconds')) AS burst,
      SUM(created_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 hour')) AS hour FROM pick_suggestions WHERE ip_hash = ?`)
    .bind(pick.id, month, pick.id, month, slug, ip).first();
  if (r.dup > 0) return fail(400, "その作品は、今月もうおすすめしています。");
  if (r.same >= SUGGEST_LIMITS.perPickMonth) return fail(429, `ひとつの特集におすすめできるのは、1か月に${SUGGEST_LIMITS.perPickMonth}本までです。`);
  if (r.burst > 0) return fail(429, "連続で送信しています。少し待ってから送ってください。");
  if (r.hour >= SUGGEST_LIMITS.perHour) return fail(429, "短い時間にたくさん送信されています。しばらく待ってからお試しください。");
  await env.DB.prepare("INSERT INTO pick_suggestions (pick_id, month, slug, name, reason, ip_hash) VALUES (?, ?, ?, ?, ?, ?)").bind(pick.id, month, slug, name, reason, ip).run();
  return json({ ok: true, status: "pending" });
}
async function votePickSuggest(env, request, id) {
  const row = await env.DB.prepare("SELECT ip_hash, month FROM pick_suggestions WHERE id = ? AND status = 'approved'").bind(id).first();
  if (!row) return fail(404, "おすすめが見つかりません。");
  if (row.month !== jstMonth()) return fail(400, "この月の投票は締め切りました。");
  const ip = await ipHash(request);
  if (row.ip_hash === ip) return fail(400, "自分のおすすめには押せません。");
  const res = await env.DB.prepare("INSERT OR IGNORE INTO pick_votes (sid, ip_hash) VALUES (?, ?)").bind(id, ip).run();
  if (res.meta.changes) await env.DB.prepare("UPDATE pick_suggestions SET votes = votes + 1 WHERE id = ?").bind(id).run();
  const { votes } = await env.DB.prepare("SELECT votes FROM pick_suggestions WHERE id = ?").bind(id).first();
  return json({ ok: true, votes });
}
async function adminPickSuggest(env, request, url, id) {
  if (request.method === "GET") {
    const status = url.searchParams.get("status") === "approved" ? "approved" : "pending";
    const { results } = await env.DB.prepare("SELECT id, pick_id, month, slug, name, reason, votes, status, created_at FROM pick_suggestions WHERE status = ? ORDER BY id DESC LIMIT 200").bind(status).all();
    const movies = Object.fromEntries((await allMovies(env)).map((m) => [m.slug, m]));
    const titles = Object.fromEntries(picks.map((p) => [p.id, p.title]));
    return json({ items: results.map((r) => ({ ...r, title: movies[r.slug]?.title ?? r.slug, year: movies[r.slug]?.year ?? "", pick_title: titles[r.pick_id] ?? r.pick_id })) });
  }
  const { action } = await request.json().catch(() => ({}));
  if (action === "approve") await env.DB.prepare("UPDATE pick_suggestions SET status = 'approved' WHERE id = ?").bind(id).run();
  else if (action === "unpublish") await env.DB.prepare("UPDATE pick_suggestions SET status = 'pending' WHERE id = ?").bind(id).run();
  else if (action === "delete") { await env.DB.prepare("DELETE FROM pick_suggestions WHERE id = ?").bind(id).run(); await env.DB.prepare("DELETE FROM pick_votes WHERE sid = ?").bind(id).run(); }
  else return fail(400, "操作の種類が正しくありません。");
  return json({ ok: true });
}

// ---------- 振り分け ----------
export async function handleApi(request, env, url, ctx) {
  if (!env.DB) return fail(503, "投稿機能は準備中です。もうしばらくお待ちください。");
  await ensureSchema(env.DB);
  const parts = url.pathname.split("/").filter(Boolean); // ["api", ...]
  const [, a, b, c] = parts;
  const m = request.method;
  if (a === "posts" && !b && m === "GET") return listPosts(env, url);
  if (a === "posts" && !b && m === "POST") return createPost(env, request);
  if (a === "images" && b && m === "GET") {
    const row = await env.DB.prepare("SELECT image, image_type FROM posts WHERE id = ? AND status = 'approved' AND image IS NOT NULL").bind(Number(b)).first();
    return row ? imageResponse(row) : fail(404, "写真が見つかりません。");
  }
  if (a === "card-requests" && !b && m === "POST") return createCardRequest(env, request, ctx);
  if (a === "card-images" && b && m === "GET") {
    const row = await env.DB.prepare("SELECT image, image_type FROM card_images WHERE movie = ?").bind(decodeURIComponent(b)).first();
    if (!row) return fail(404, "写真が見つかりません。");
    const res = imageResponse(row);
    res.headers.set("cache-control", "public, max-age=31536000, immutable"); // URL に更新日時が入っているので長く保存してよい
    return res;
  }
  if (a === "share-images" && b && m === "GET") {
    const row = await env.DB.prepare("SELECT image FROM share_images WHERE movie = ?").bind(decodeURIComponent(b)).first();
    if (!row) return fail(404, "画像が見つかりません。");
    const res = imageResponse({ image: row.image, image_type: "image/jpeg" });
    res.headers.set("cache-control", "public, max-age=31536000, immutable"); // URL に作った日時が入っているので長く保存してよい
    return res;
  }
  if (a === "commons-photo" && b && m === "GET") return commonsPhotoProxy(decodeURIComponent(b));
  if (a === "counts" && m === "GET") return json({ counts: await countsByMovie(env) }, 200, "public, max-age=60");
  if (a === "movies" && !b && m === "POST") return createMovie(env, request);
  if (a === "chat" && !b && m === "GET") return listChat(env, url);
  if (a === "chat" && !b && m === "POST") return createChat(env, request);
  if (a === "chat" && b && c === "report" && m === "POST") return reportChat(env, request, Number(b));
  if (a === "stamps" && !b && m === "GET") return listStamps(env, request, url);
  if (a === "stamps" && !b && m === "POST") return toggleStamp(env, request);
  if (a === "marks") return handleMarks(env, request, url, b);
  if (a === "visits" && !b && m === "POST") return handleVisits(env, request);
  if (a === "qa" && !b && m === "GET") return listQa(env, request, url);
  if (a === "qa" && !b && m === "POST") return createQa(env, request);
  if (a === "qa" && b && c === "like" && m === "POST") return likeQa(env, request, Number(b));
  if (a === "qa" && b && c === "report" && m === "POST") return reportQa(env, request, Number(b));
  if (a === "regulars" && m === "POST") return handleRegulars(env, request, b);
  if (a === "pick-suggest" && !b && m === "GET") return listPickSuggest(env, request, url);
  if (a === "pick-suggest" && !b && m === "POST") return createPickSuggest(env, request);
  if (a === "pick-suggest" && b && c === "vote" && m === "POST") return votePickSuggest(env, request, Number(b));
  if (a === "pops" && !b && m === "GET") return listPops(env, request, url);
  if (a === "pops" && !b && m === "POST") return createPop(env, request);
  if (a === "pops" && b && c === "like" && m === "POST") return likePop(env, request, Number(b));
  if (a === "pops" && b && c === "report" && m === "POST") return reportPop(env, request, Number(b));
  if (a === "x" && b === "callback" && m === "GET") return xCallback(env, url);
  if (a === "admin") return admin(env, request, url, parts);
  return fail(404, "見つかりません。");
}
