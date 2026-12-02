// Screen Search Box の投稿API（Cloudflare Workers）
// 静的なページは dist/ から配信し、/api/ で始まるURLだけをここで処理します。
//
// 必要な設定（Cloudflare の管理画面）
//   - D1 データベース  : wrangler.jsonc の d1_databases（binding 名は DB）
//   - ADMIN_PASSWORD    : 管理ページ（/admin.html）のパスワード。「変数とシークレット」に「シークレット」として登録
import movies from "../data/movies.json";

const KINDS = { trivia: "Fun fact（雑学）", location: "ロケ地", theater: "映画館" };
const GENERAL = "general"; // 作品を指定しない投稿（映画館の紹介など）
const titles = Object.fromEntries(movies.map((m) => [m.slug, m.title]));
const LIMITS = { name: 30, title: 60, area: 60, body: 1000, image: 1_500_000, perHour: 5 };

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
const fail = (status, message) => json({ error: message }, status);

// ---------- データベース ----------
let schemaReady = null;
function ensureSchema(db) {
  schemaReady ??= db
    .batch([
      db.prepare(`CREATE TABLE IF NOT EXISTS posts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        movie TEXT NOT NULL,
        kind TEXT NOT NULL,
        name TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        area TEXT NOT NULL DEFAULT '',
        body TEXT NOT NULL,
        image BLOB,
        image_type TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        ip_hash TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
      )`),
      db.prepare("CREATE INDEX IF NOT EXISTS idx_posts_movie ON posts (movie, status, id)"),
      db.prepare("CREATE INDEX IF NOT EXISTS idx_posts_status ON posts (status, id)"),
    ])
    .catch((e) => {
      schemaReady = null;
      throw e;
    });
  return schemaReady;
}

const PUBLIC_COLUMNS = "id, movie, kind, name, title, area, body, image_type IS NOT NULL AS has_image, created_at";
const toPost = (r) => ({ ...r, has_image: !!r.has_image, movie_title: titles[r.movie] ?? null, kind_label: KINDS[r.kind] });

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function imageType(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

function imageResponse(row) {
  return new Response(new Uint8Array(row.image), {
    headers: {
      "content-type": row.image_type,
      "cache-control": "public, max-age=86400",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'",
    },
  });
}

// ---------- 公開API ----------
async function listPosts(db, url) {
  const movie = url.searchParams.get("movie");
  if (movie) {
    if (!(movie in titles) && movie !== GENERAL) return fail(404, "作品が見つかりません。");
    const { results } = await db
      .prepare(`SELECT ${PUBLIC_COLUMNS} FROM posts WHERE status = 'approved' AND movie = ? ORDER BY id DESC LIMIT 200`)
      .bind(movie)
      .all();
    return json({ posts: results.map(toPost) });
  }
  const { results } = await db
    .prepare(`SELECT ${PUBLIC_COLUMNS} FROM posts WHERE status = 'approved' ORDER BY id DESC LIMIT 60`)
    .all();
  return json({ posts: results.map(toPost) });
}

async function countPosts(db) {
  const { results } = await db
    .prepare("SELECT movie, kind, COUNT(*) AS n FROM posts WHERE status = 'approved' AND movie != ? GROUP BY movie, kind")
    .bind(GENERAL)
    .all();
  const counts = {};
  for (const r of results) (counts[r.movie] ??= { trivia: 0, location: 0, theater: 0 })[r.kind] = r.n;
  return new Response(JSON.stringify({ counts }), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60" },
  });
}

async function createPost(db, request) {
  let form;
  try {
    form = await request.formData();
  } catch {
    return fail(400, "送信内容を読み取れませんでした。もう一度お試しください。");
  }
  const field = (k) => String(form.get(k) ?? "").trim();

  // 迷惑投稿対策：人には見えない入力欄に何か入っていたら、受け付けたふりをして捨てる
  if (field("website")) return json({ ok: true });

  const movie = field("movie");
  const kind = field("kind");
  const name = field("name") || "名無しの映画好き";
  const title = field("title");
  const area = field("area");
  const body = field("body");

  if (!(movie in titles) && movie !== GENERAL) return fail(400, "作品を選んでください。");
  if (!(kind in KINDS)) return fail(400, "投稿の種類を選んでください。");
  if (kind === "trivia" && movie === GENERAL) return fail(400, "Fun fact（雑学）は、どの作品の話かを選んでください。");
  if (kind !== "trivia" && !title) return fail(400, kind === "location" ? "ロケ地の名前を入力してください。" : "映画館の名前を入力してください。");
  if (!body) return fail(400, "本文を入力してください。");
  if (field("consent") !== "yes") return fail(400, "投稿ガイドラインへの同意が必要です。");
  if (name.length > LIMITS.name) return fail(400, `ニックネームは${LIMITS.name}文字以内にしてください。`);
  if (title.length > LIMITS.title) return fail(400, `名前は${LIMITS.title}文字以内にしてください。`);
  if (area.length > LIMITS.area) return fail(400, `場所は${LIMITS.area}文字以内にしてください。`);
  if (body.length > LIMITS.body) return fail(400, `本文は${LIMITS.body}文字以内にしてください。`);

  let image = null;
  let type = null;
  const photo = form.get("photo");
  if (photo && typeof photo === "object" && photo.size > 0) {
    if (photo.size > LIMITS.image) return fail(400, "写真のサイズが大きすぎます。別の写真でお試しください。");
    image = new Uint8Array(await photo.arrayBuffer());
    type = imageType(image);
    if (!type) return fail(400, "写真は JPEG・PNG・WebP 形式にしてください。");
  }

  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const ipHash = (await sha256(`ssb:${ip}`)).slice(0, 32);
  const recent = await db
    .prepare("SELECT COUNT(*) AS n FROM posts WHERE ip_hash = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 hour')")
    .bind(ipHash)
    .first();
  if (recent.n >= LIMITS.perHour) return fail(429, "短い時間にたくさん投稿されています。1時間ほど空けてからお試しください。");

  await db
    .prepare("INSERT INTO posts (movie, kind, name, title, area, body, image, image_type, ip_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(movie, kind, name, title, area, body, image, type, ipHash)
    .run();
  return json({ ok: true });
}

async function publicImage(db, id) {
  const row = await db.prepare("SELECT image, image_type FROM posts WHERE id = ? AND status = 'approved' AND image IS NOT NULL").bind(id).first();
  return row ? imageResponse(row) : fail(404, "写真が見つかりません。");
}

// ---------- 管理API ----------
async function isAdmin(request, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  return (await sha256(given)) === (await sha256(env.ADMIN_PASSWORD));
}

async function admin(db, request, env, url, parts) {
  if (!env.ADMIN_PASSWORD) return fail(503, "管理用パスワード（ADMIN_PASSWORD）が設定されていません。");
  if (!(await isAdmin(request, env))) return fail(401, "パスワードが違います。");

  // GET /api/admin/posts?status=pending|approved
  if (parts[2] === "posts" && !parts[3] && request.method === "GET") {
    const status = url.searchParams.get("status") === "approved" ? "approved" : "pending";
    const { results } = await db
      .prepare(`SELECT ${PUBLIC_COLUMNS}, status, ip_hash FROM posts WHERE status = ? ORDER BY id DESC LIMIT 200`)
      .bind(status)
      .all();
    return json({ posts: results.map(toPost) });
  }
  // GET /api/admin/images/:id
  if (parts[2] === "images" && parts[3] && request.method === "GET") {
    const row = await db.prepare("SELECT image, image_type FROM posts WHERE id = ? AND image IS NOT NULL").bind(Number(parts[3])).first();
    return row ? imageResponse(row) : fail(404, "写真が見つかりません。");
  }
  // POST /api/admin/posts/:id  { action: "approve" | "unpublish" | "delete" }
  if (parts[2] === "posts" && parts[3] && request.method === "POST") {
    const id = Number(parts[3]);
    const { action } = await request.json().catch(() => ({}));
    if (action === "approve") await db.prepare("UPDATE posts SET status = 'approved' WHERE id = ?").bind(id).run();
    else if (action === "unpublish") await db.prepare("UPDATE posts SET status = 'pending' WHERE id = ?").bind(id).run();
    else if (action === "delete") await db.prepare("DELETE FROM posts WHERE id = ?").bind(id).run();
    else return fail(400, "操作の種類が正しくありません。");
    return json({ ok: true });
  }
  return fail(404, "見つかりません。");
}

// ---------- 入口 ----------
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);

    if (!env.DB) return fail(503, "投稿機能は準備中です。もうしばらくお待ちください。");
    try {
      await ensureSchema(env.DB);
      const parts = url.pathname.split("/").filter(Boolean); // ["api", ...]
      if (parts[1] === "posts" && !parts[2]) {
        if (request.method === "GET") return await listPosts(env.DB, url);
        if (request.method === "POST") return await createPost(env.DB, request);
      }
      if (parts[1] === "counts" && request.method === "GET") return await countPosts(env.DB);
      if (parts[1] === "images" && parts[2] && request.method === "GET") return await publicImage(env.DB, Number(parts[2]));
      if (parts[1] === "admin") return await admin(env.DB, request, env, url, parts);
      return fail(404, "見つかりません。");
    } catch (e) {
      console.error(e);
      return fail(500, "サーバーでエラーが起きました。時間をおいてもう一度お試しください。");
    }
  },
};
