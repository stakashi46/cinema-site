// データベース（Cloudflare D1）と作品データの読み込み
import staticMovies from "../data/movies.json";

let schemaReady = null;
export function ensureSchema(db) {
  schemaReady ??= db
    .batch([
      // Fun fact・ロケ地・映画館の投稿
      db.prepare(`CREATE TABLE IF NOT EXISTS posts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        movie TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '', area TEXT NOT NULL DEFAULT '', body TEXT NOT NULL,
        url TEXT NOT NULL DEFAULT '',
        image BLOB, image_type TEXT,
        status TEXT NOT NULL DEFAULT 'pending', ip_hash TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))`),
      db.prepare("CREATE INDEX IF NOT EXISTS idx_posts_movie ON posts (movie, status, id)"),
      db.prepare("CREATE INDEX IF NOT EXISTS idx_posts_status ON posts (status, id)"),
      // 訪問者が投稿した作品（レビュー付き）
      db.prepare(`CREATE TABLE IF NOT EXISTS movies (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL, yomi TEXT NOT NULL, original TEXT NOT NULL DEFAULT '',
        year INTEGER NOT NULL, director TEXT NOT NULL DEFAULT '', cast_json TEXT NOT NULL DEFAULT '[]',
        country TEXT NOT NULL DEFAULT '', runtime INTEGER, genres_json TEXT NOT NULL DEFAULT '[]',
        score REAL, catch TEXT NOT NULL DEFAULT '', review TEXT NOT NULL,
        name TEXT NOT NULL, hue INTEGER NOT NULL DEFAULT 200,
        status TEXT NOT NULL DEFAULT 'pending', ip_hash TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))`),
      db.prepare("CREATE INDEX IF NOT EXISTS idx_movies_status ON movies (status, id)"),
      // 作品ごとのチャット
      db.prepare(`CREATE TABLE IF NOT EXISTS chat (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        movie TEXT NOT NULL, name TEXT NOT NULL, body TEXT NOT NULL,
        ip_hash TEXT, reports INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))`),
      db.prepare("CREATE INDEX IF NOT EXISTS idx_chat_movie ON chat (movie, hidden, id)"),
      db.prepare(`CREATE TABLE IF NOT EXISTS chat_reports (
        chat_id INTEGER NOT NULL, ip_hash TEXT NOT NULL, PRIMARY KEY (chat_id, ip_hash))`),
    ])
    // 以前に作った posts 表には url 欄がないので、なければ追加する
    .then(async () => {
      const { results } = await db.prepare("PRAGMA table_info(posts)").all();
      if (!results.some((c) => c.name === "url")) await db.prepare("ALTER TABLE posts ADD COLUMN url TEXT NOT NULL DEFAULT ''").run();
    })
    .catch((e) => {
      schemaReady = null;
      throw e;
    });
  return schemaReady;
}

const parseJson = (s, fallback) => {
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v : fallback;
  } catch {
    return fallback;
  }
};

// 投稿された作品の行を、movies.json と同じ形にそろえる
export function rowToMovie(r) {
  return {
    slug: `u${r.id}`,
    id: r.id,
    source: "user",
    title: r.title,
    yomi: r.yomi,
    original: r.original,
    year: r.year,
    director: r.director,
    cast: parseJson(r.cast_json, []),
    country: r.country,
    runtime: r.runtime,
    genres: parseJson(r.genres_json, []),
    score: r.score,
    hue: r.hue,
    added: r.created_at.slice(0, 10),
    catch: r.catch,
    review: String(r.review).split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean),
    recommend: [],
    trivia: [],
    author: r.name,
    status: r.status,
    created_at: r.created_at,
  };
}

const ADMIN_MOVIES = staticMovies.map((m) => ({ ...m, source: "admin" }));

// 公開中の全作品（管理人の作品＋承認済みの投稿作品）
export async function allMovies(env) {
  if (!env.DB) return ADMIN_MOVIES;
  await ensureSchema(env.DB);
  const { results } = await env.DB.prepare("SELECT * FROM movies WHERE status = 'approved' ORDER BY id").all();
  return [...ADMIN_MOVIES, ...results.map(rowToMovie)];
}

export async function findMovie(env, slug) {
  const m = ADMIN_MOVIES.find((x) => x.slug === slug);
  if (m) return m;
  const id = /^u(\d+)$/.exec(slug)?.[1];
  if (!id || !env.DB) return null;
  await ensureSchema(env.DB);
  const r = await env.DB.prepare("SELECT * FROM movies WHERE id = ? AND status = 'approved'").bind(Number(id)).first();
  return r ? rowToMovie(r) : null;
}

// 作品ごとの投稿数 { slug: { trivia, location, theater, link, chat } }
export async function countsByMovie(env) {
  const counts = {};
  const get = (slug) => (counts[slug] ??= { trivia: 0, location: 0, theater: 0, link: 0, chat: 0 });
  for (const m of ADMIN_MOVIES) if (m.trivia?.length) get(m.slug).trivia += m.trivia.length;
  if (!env.DB) return counts;
  await ensureSchema(env.DB);
  const [posts, chat] = await env.DB.batch([
    env.DB.prepare("SELECT movie, kind, COUNT(*) AS n FROM posts WHERE status = 'approved' AND movie != 'general' GROUP BY movie, kind"),
    env.DB.prepare("SELECT movie, COUNT(*) AS n FROM chat WHERE hidden = 0 GROUP BY movie"),
  ]);
  for (const r of posts.results) get(r.movie)[r.kind] += r.n;
  for (const r of chat.results) get(r.movie).chat = r.n;
  return counts;
}
