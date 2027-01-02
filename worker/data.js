// データベース（Cloudflare D1）と作品データの読み込み
import staticMovies from "../data/movies.json";
import seedPops from "../data/pops.json";
import commonsPhotos from "../data/photos.json";
import { cleanTitle, normTitle, jstToday, hashStr } from "./lib.js";
import { shortTitle, franchiseSet } from "./short.js";

export const STAFF_NAME = "S.S.B店員";

let schemaReady = null;
export function ensureSchema(db) {
  schemaReady ??= db
    .batch([
      // Fun fact・ロケ地・リンクの投稿（以前は映画館もあった）
      db.prepare(`CREATE TABLE IF NOT EXISTS posts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        movie TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '', area TEXT NOT NULL DEFAULT '', body TEXT NOT NULL,
        url TEXT NOT NULL DEFAULT '',
        photo_kind TEXT NOT NULL DEFAULT '', photo_source TEXT NOT NULL DEFAULT '',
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
        synopsis TEXT NOT NULL DEFAULT '', writer TEXT NOT NULL DEFAULT '', cinematographer TEXT NOT NULL DEFAULT '',
        music TEXT NOT NULL DEFAULT '', awards TEXT NOT NULL DEFAULT '',
        name TEXT NOT NULL, hue INTEGER NOT NULL DEFAULT 200,
        status TEXT NOT NULL DEFAULT 'pending', ip_hash TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))`),
      db.prepare("CREATE INDEX IF NOT EXISTS idx_movies_status ON movies (status, id)"),
      // 作品名から自動で作った情報（Wikidata＋AIのあらすじ）。同じ作品は作り直さずに使い回す
      db.prepare(`CREATE TABLE IF NOT EXISTS auto_info (
        qid TEXT PRIMARY KEY, movie_json TEXT NOT NULL, ip_hash TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))`),
      // 作品ごとのチャット
      db.prepare(`CREATE TABLE IF NOT EXISTS chat (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        movie TEXT NOT NULL, name TEXT NOT NULL, body TEXT NOT NULL,
        ip_hash TEXT, reports INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0, score REAL, reply_to INTEGER,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))`),
      db.prepare("CREATE INDEX IF NOT EXISTS idx_chat_movie ON chat (movie, hidden, id)"),
      db.prepare("CREATE INDEX IF NOT EXISTS idx_chat_rater ON chat (movie, ip_hash, id)"),
      // 作品カードの写真（管理人が登録）。movie は作品の slug
      db.prepare(`CREATE TABLE IF NOT EXISTS card_images (
        movie TEXT PRIMARY KEY, image BLOB NOT NULL, image_type TEXT NOT NULL,
        credit TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))`),
      // シェア用カード画像（写真入り）。管理ページのブラウザが作って保存する。photo_v は元にした写真の updated_at
      db.prepare(`CREATE TABLE IF NOT EXISTS share_images (
        movie TEXT PRIMARY KEY, image BLOB NOT NULL, photo_v TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))`),
      // 作品カードの写真の申請（投稿者から。管理人が承認すると card_images に入る）
      db.prepare(`CREATE TABLE IF NOT EXISTS card_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        movie TEXT NOT NULL, image BLOB NOT NULL, image_type TEXT NOT NULL,
        source_kind TEXT NOT NULL, credit TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT '',
        name TEXT NOT NULL, ip_hash TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))`),
      // 「観た！」「観たい！」。owner は引き継ぎコードのハッシュ（コードそのものは保存しない）
      db.prepare(`CREATE TABLE IF NOT EXISTS marks (
        owner TEXT NOT NULL, movie TEXT NOT NULL, kind TEXT NOT NULL, ip_hash TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
        PRIMARY KEY (owner, movie, kind))`),
      db.prepare("CREATE INDEX IF NOT EXISTS idx_marks_movie ON marks (movie, kind)"),
      // 自分だけの★評価（1〜5）。「観た」作品に付ける。ほかの人には見せない
      db.prepare(`CREATE TABLE IF NOT EXISTS my_ratings (
        owner TEXT NOT NULL, movie TEXT NOT NULL, stars INTEGER NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
        PRIMARY KEY (owner, movie))`),
      // 自分だけの感想・批評（マイ棚。引き継ぎコードを知っている本人にだけ返す）
      db.prepare(`CREATE TABLE IF NOT EXISTS my_notes (
        owner TEXT NOT NULL, movie TEXT NOT NULL, body TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
        PRIMARY KEY (owner, movie))`),
      // 推しポップ（レンタル店の手書きポップ風のひとこと）。いいねがいちばん多いものがカードに貼られる
      db.prepare(`CREATE TABLE IF NOT EXISTS pops (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        movie TEXT NOT NULL, name TEXT NOT NULL, body TEXT NOT NULL,
        likes INTEGER NOT NULL DEFAULT 0, reports INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0,
        seed TEXT UNIQUE, ip_hash TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))`),
      db.prepare("CREATE INDEX IF NOT EXISTS idx_pops_movie ON pops (movie, hidden, likes)"),
      db.prepare(`CREATE TABLE IF NOT EXISTS pop_likes (
        pop_id INTEGER NOT NULL, ip_hash TEXT NOT NULL, PRIMARY KEY (pop_id, ip_hash))`),
      db.prepare(`CREATE TABLE IF NOT EXISTS pop_reports (
        pop_id INTEGER NOT NULL, ip_hash TEXT NOT NULL, PRIMARY KEY (pop_id, ip_hash))`),
      // スタンプ（コメントなしで気軽に残せる感想）。ひとりが同じスタンプを押せるのは1回
      db.prepare(`CREATE TABLE IF NOT EXISTS stamps (
        movie TEXT NOT NULL, ip_hash TEXT NOT NULL, kind TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
        PRIMARY KEY (movie, ip_hash, kind))`),
      // 来店スタンプ（1日1回。gold は「今日の5問」を解いた日）。owner は引き継ぎコードのハッシュ
      db.prepare(`CREATE TABLE IF NOT EXISTS visits (
        owner TEXT NOT NULL, day TEXT NOT NULL, gold INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (owner, day))`),
      // 常連さんの棚（常連客になった人が作る、理由つきのおすすめ棚。管理人が承認すると公開）
      db.prepare(`CREATE TABLE IF NOT EXISTS regular_shelves (
        id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL, title TEXT NOT NULL, intro TEXT NOT NULL DEFAULT '', items_json TEXT NOT NULL,
        days INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'pending', ip_hash TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))`),
      // 今月の映画好きへの質問（月ごとに1テーマ。作品は任意）
      db.prepare(`CREATE TABLE IF NOT EXISTS qa (
        id INTEGER PRIMARY KEY AUTOINCREMENT, month TEXT NOT NULL, name TEXT NOT NULL, movie TEXT, body TEXT NOT NULL,
        likes INTEGER NOT NULL DEFAULT 0, reports INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0, ip_hash TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))`),
      db.prepare("CREATE INDEX IF NOT EXISTS idx_qa_month ON qa (month, hidden)"),
      db.prepare(`CREATE TABLE IF NOT EXISTS qa_likes (qa_id INTEGER NOT NULL, ip_hash TEXT NOT NULL, PRIMARY KEY (qa_id, ip_hash))`),
      db.prepare(`CREATE TABLE IF NOT EXISTS qa_reports (qa_id INTEGER NOT NULL, ip_hash TEXT NOT NULL, PRIMARY KEY (qa_id, ip_hash))`),
      // 10本特集への「わたしのおすすめ」投稿（管理人の承認後に公開。先月の上位3本が、翌月その特集の8〜10番目に入る）
      db.prepare(`CREATE TABLE IF NOT EXISTS pick_suggestions (
        id INTEGER PRIMARY KEY AUTOINCREMENT, pick_id TEXT NOT NULL, month TEXT NOT NULL, slug TEXT NOT NULL,
        name TEXT NOT NULL, reason TEXT NOT NULL, votes INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'pending', ip_hash TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))`),
      db.prepare("CREATE INDEX IF NOT EXISTS idx_pick_sg ON pick_suggestions (pick_id, month, status)"),
      db.prepare(`CREATE TABLE IF NOT EXISTS pick_votes (sid INTEGER NOT NULL, ip_hash TEXT NOT NULL, PRIMARY KEY (sid, ip_hash))`),
      db.prepare(`CREATE TABLE IF NOT EXISTS chat_reports (
        chat_id INTEGER NOT NULL, ip_hash TEXT NOT NULL, PRIMARY KEY (chat_id, ip_hash))`),
    ])
    // 以前に作った表には、あとから増やした欄がないので、なければ追加する
    .then(async () => {
      const ADDED = {
        posts: { url: "TEXT NOT NULL DEFAULT ''", photo_kind: "TEXT NOT NULL DEFAULT ''", photo_source: "TEXT NOT NULL DEFAULT ''" },
        movies: { synopsis: "TEXT NOT NULL DEFAULT ''", writer: "TEXT NOT NULL DEFAULT ''", cinematographer: "TEXT NOT NULL DEFAULT ''", music: "TEXT NOT NULL DEFAULT ''", awards: "TEXT NOT NULL DEFAULT ''",
          wikidata: "TEXT NOT NULL DEFAULT ''", changes_json: "TEXT NOT NULL DEFAULT ''", synopsis_by: "TEXT NOT NULL DEFAULT ''" },
        chat: { score: "REAL", reply_to: "INTEGER" },
      };
      for (const [table, cols] of Object.entries(ADDED)) {
        const { results } = await db.prepare(`PRAGMA table_info(${table})`).all();
        for (const [col, type] of Object.entries(cols)) {
          if (!results.some((c) => c.name === col)) await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`).run();
        }
      }
      // 店員（運営）の最初のポップ。一度入れたものは seed で見分けて、二重に入れない（削除したものも戻さない）
      const { results: done } = await db.prepare("SELECT seed FROM pops WHERE seed IS NOT NULL").all();
      const have = new Set(done.map((r) => r.seed));
      const todo = Object.entries(seedPops).filter(([slug]) => !have.has(`v1:${slug}`));
      if (todo.length) await db.batch(todo.map(([slug, body]) =>
        db.prepare("INSERT OR IGNORE INTO pops (movie, name, body, seed) VALUES (?, ?, ?, ?)").bind(slug, STAFF_NAME, body, `v1:${slug}`)));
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
    title: cleanTitle(r.title),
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
    synopsis: r.synopsis ?? "",
    writer: r.writer ?? "",
    cinematographer: r.cinematographer ?? "",
    music: r.music ?? "",
    awards: r.awards ?? "",
    wikidata: r.wikidata ?? "",
    changes: (() => { try { const v = JSON.parse(r.changes_json || "null"); return v && typeof v === "object" && !Array.isArray(v) ? v : null; } catch { return null; } })(),
    synopsisBy: r.synopsis_by ?? "",
    recommend: [],
    trivia: [],
    author: r.name,
    status: r.status,
    created_at: r.created_at,
  };
}

// ウィキメディア・コモンズの自由に使える写真（data/photos.json）。投稿で登録したカード写真があれば、そちらが優先される
const commonsOf = (slug) => {
  const p = commonsPhotos[slug];
  return p ? { photo: p.photo, photoCredit: p.credit, photoPage: p.page, photoLicense: p.license, photoArtist: p.artist } : {};
};
// コモンズの写真から作ったシェア用カード画像の「元の写真」の印（写真が変わったら作り直すため）
export const commonsKey = (slug) => (commonsPhotos[slug] ? `commons:${commonsPhotos[slug].photo}` : null);
export const commonsPhoto = (slug) => commonsPhotos[slug] ?? null;
// カードに出す短い題名は、起動時に1回だけ計算しておく（毎回の表示で計算すると、無料プランの計算時間を超えるため）
const ADMIN_FRANCHISE = franchiseSet(staticMovies.map((m) => m.title));
const ADMIN_MOVIES = staticMovies.map((m) => ({ ...m, ...commonsOf(m.slug), source: "admin", short: shortTitle(m.title, ADMIN_FRANCHISE) }));

// ---------- 点数の集計 ----------
// 語り場で付けられた点数を、作品ごとに集計する。ひとり（同じ投稿者ID）につき最新の1つだけを数え、
// 非表示・削除されたメッセージの点数は数えない。 { slug: { n, total } }
async function chatRatings(env, slug) {
  const { results } = await env.DB.prepare(`SELECT movie, COUNT(*) AS n, SUM(score) AS total FROM chat c
      WHERE hidden = 0 AND score IS NOT NULL ${slug ? "AND movie = ?1" : ""}
        AND id = (SELECT MAX(id) FROM chat c2 WHERE c2.movie = c.movie AND c2.ip_hash = c.ip_hash AND c2.hidden = 0 AND c2.score IS NOT NULL)
      GROUP BY movie`).bind(...(slug ? [slug] : [])).all();
  return Object.fromEntries(results.map((r) => [r.movie, r]));
}

// 作品の点数 ＝（管理人または作品投稿者の点数＋語り場のみんなの点数）の平均
function withRatings(m, r) {
  const own = m.score === null || m.score === undefined || m.score === "" ? null : Number(m.score);
  const chatVotes = r?.n ?? 0;
  const votes = chatVotes + (own === null ? 0 : 1);
  const total = (r?.total ?? 0) + (own ?? 0);
  return { ...m, ownScore: own, chatVotes, votes, score: votes ? Math.round((total / votes) * 10) / 10 : null };
}

// 作品カードの写真 { slug: { photo, photoCredit } }
async function cardPhotos(env, slug) {
  // 写真入りのシェア用カード画像は、いまの写真から作ったもの（photo_v が一致）だけ使う
  const sql = `SELECT c.movie, c.credit, c.updated_at, s.updated_at AS share_v FROM card_images c
    LEFT JOIN share_images s ON s.movie = c.movie AND s.photo_v = c.updated_at`;
  const q = slug ? env.DB.prepare(`${sql} WHERE c.movie = ?`).bind(slug) : env.DB.prepare(sql);
  const { results } = await q.all();
  // コモンズの写真から作ったシェア用カード画像（カード写真が登録されていない作品だけ。写真の情報はコモンズのものをそのまま使う）
  const cq = slug ? env.DB.prepare("SELECT movie, photo_v, updated_at FROM share_images WHERE photo_v LIKE 'commons:%' AND movie = ?").bind(slug)
    : env.DB.prepare("SELECT movie, photo_v, updated_at FROM share_images WHERE photo_v LIKE 'commons:%'");
  const own = new Set(results.map((r) => r.movie));
  const commons = (await cq.all()).results.filter((r) => !own.has(r.movie) && r.photo_v === commonsKey(r.movie))
    .map((r) => [r.movie, { shareImage: `/api/share-images/${encodeURIComponent(r.movie)}?v=${encodeURIComponent(r.updated_at)}` }]);
  return Object.fromEntries([...commons, ...results.map((r) => [r.movie, {
    photo: `/api/card-images/${encodeURIComponent(r.movie)}?v=${encodeURIComponent(r.updated_at)}`,
    photoCredit: r.credit,
    photoPage: null, photoLicense: null, photoArtist: null,
    shareImage: r.share_v ? `/api/share-images/${encodeURIComponent(r.movie)}?v=${encodeURIComponent(r.share_v)}` : null,
  }])]);
}


// 作品ごとに、いちばん「いいね」が多い推しポップ（同じなら先に書かれたもの）{ slug: { id, name, body, likes } }
async function topPops(env) {
  const { results } = await env.DB.prepare(`SELECT id, movie, name, body, likes FROM pops p WHERE hidden = 0
      AND id = (SELECT id FROM pops q WHERE q.movie = p.movie AND q.hidden = 0 ORDER BY likes DESC, id LIMIT 1)`).all();
  return Object.fromEntries(results.map((r) => [r.movie, { id: r.id, name: r.name, body: r.body, likes: r.likes }]));
}

// 公開中の全作品（管理人の作品＋承認済みの投稿作品）
// 点数・写真・ポップのない作品は、起動時に作っておいた同じものを使い回す（毎回 8000本以上を作り直すと重いため）
const ADMIN_BASE = ADMIN_MOVIES.map((m) => ({ ...withRatings(m), pop: null, popToday: false }));
const ADMIN_NORM = ADMIN_MOVIES.map((m) => normTitle(m.title));
export async function allMovies(env) {
  if (!env.DB) return ADMIN_BASE.slice();
  await ensureSchema(env.DB);
  const { results } = await env.DB.prepare("SELECT * FROM movies WHERE status = 'approved' ORDER BY id").all();
  const [ratings, photos, pops] = await Promise.all([chatRatings(env), cardPhotos(env), topPops(env)]);
  const users = results.map(rowToMovie);
  // 投稿者がすでに載せている作品と同じものは、管理人側のカードを出さない（投稿者の作品を優先）
  const taken = users.map((m) => [normTitle(m.title), Number(m.year)]);
  const list = [];
  ADMIN_MOVIES.forEach((a, i) => {
    if (taken.length && taken.some(([t, y]) => t === ADMIN_NORM[i] && Math.abs(y - a.year) <= 1)) return;
    const r = ratings[a.slug], ph = photos[a.slug], po = pops[a.slug];
    list.push(r || ph || po ? { ...withRatings(a, r), ...ph, pop: po ?? null, popToday: false } : ADMIN_BASE[i]);
  });
  for (const u of users) list.push({ ...withRatings(u, ratings[u.slug]), ...photos[u.slug], pop: pops[u.slug] ?? null, popToday: false, short: shortTitle(u.title, ADMIN_FRANCHISE) });
  // カードにポップを貼るのは、その日の厳選3作品だけ（日本時間の日付で決まる。同じ日はだれが見ても同じ）
  // ポップのある作品は毎回新しく作ったものなので、ここで書き換えても使い回しの作品には影響しない
  const day = jstToday().key;
  const withPop = list.filter((m) => m.pop);
  const picks = new Set(withPop.map((m) => m.slug).sort((x, y) => hashStr(`${day}:${x}`) - hashStr(`${day}:${y}`)).slice(0, 3));
  for (const m of withPop) m.popToday = picks.has(m.slug);
  return list;
}

export async function findMovie(env, slug) {
  let m = ADMIN_MOVIES.find((x) => x.slug === slug);
  if (!env.DB) return m ? withRatings(m) : null;
  await ensureSchema(env.DB);
  if (!m) {
    const id = /^u(\d+)$/.exec(slug)?.[1];
    if (!id) return null;
    const r = await env.DB.prepare("SELECT * FROM movies WHERE id = ? AND status = 'approved'").bind(Number(id)).first();
    if (!r) return null;
    m = rowToMovie(r);
  }
  const [ratings, photos] = await Promise.all([chatRatings(env, slug), cardPhotos(env, slug)]);
  return { ...withRatings(m, ratings[slug]), ...photos[slug] };
}

// 作品ごとの投稿数 { slug: { trivia, location, link, chat } }
export async function countsByMovie(env) {
  const counts = {};
  const get = (slug) => (counts[slug] ??= { trivia: 0, location: 0, link: 0, chat: 0 });
  for (const m of ADMIN_MOVIES) if (m.trivia?.length) get(m.slug).trivia += m.trivia.length;
  if (!env.DB) return counts;
  await ensureSchema(env.DB);
  const [posts, chat] = await env.DB.batch([
    env.DB.prepare("SELECT movie, kind, COUNT(*) AS n FROM posts WHERE status = 'approved' AND kind != 'theater' AND movie != 'general' GROUP BY movie, kind"),
    env.DB.prepare("SELECT movie, COUNT(*) AS n FROM chat WHERE hidden = 0 GROUP BY movie"),
  ]);
  for (const r of posts.results) get(r.movie)[r.kind] += r.n;
  for (const r of chat.results) get(r.movie).chat = r.n;
  return counts;
}

// いま語られている作品：最近（7日、なければ30日）の語り場の書き込みが多い順
// [{ slug, n, days, last: { name, body } }]
export async function trendingMovies(env, limit = 4) {
  if (!env.DB) return [];
  await ensureSchema(env.DB);
  const chat = await trendingByChat(env, limit);
  // 切り替え用：マイ棚で「観た」を押した人が多い作品
  const { results: seen } = await env.DB.prepare(`SELECT movie AS slug, COUNT(*) AS n, MAX(created_at) AS last FROM marks
      WHERE kind = 'seen' GROUP BY movie ORDER BY n DESC, last DESC LIMIT ?`).bind(limit * 3).all();
  chat.seen = seen;
  return chat;
}
async function trendingByChat(env, limit) {
  for (const days of [7, 30]) {
    const { results } = await env.DB.prepare(`SELECT movie, COUNT(*) AS n, MAX(id) AS last_id FROM chat
        WHERE hidden = 0 AND created_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now', ?)
        GROUP BY movie ORDER BY n DESC, last_id DESC LIMIT ?`).bind(`-${days} days`, limit).all();
    if (!results.length) continue;
    const ids = results.map((r) => r.last_id);
    const { results: last } = await env.DB.prepare(`SELECT id, name, body FROM chat WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all();
    const byId = Object.fromEntries(last.map((r) => [r.id, r]));
    return results.map((r) => ({ slug: r.movie, n: r.n, days, last: byId[r.last_id] }));
  }
  return [];
}

// 公開中（承認済み）の常連さんの棚
export async function regularShelves(env, id = 0) {
  if (!env.DB) return [];
  await ensureSchema(env.DB);
  const sql = "SELECT id, name, title, intro, items_json, days, updated_at FROM regular_shelves WHERE status = 'approved'" + (id ? " AND id = ?" : " ORDER BY updated_at DESC LIMIT 200");
  const st = env.DB.prepare(sql);
  const { results } = await (id ? st.bind(id) : st).all();
  return results.map((r) => ({ ...r, items: JSON.parse(r.items_json || "[]") }));
}

// 先月（日本時間）の月。"2027-01" → "2026-12"
export function prevMonth(month) {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}
// 10本特集の「みんなのおすすめ」：先月に公開された投稿を作品ごとにまとめ、（推し数＋投稿した人数）の多い順に返す
export async function pickPromotions(env, pickId, month) {
  if (!env.DB) return [];
  await ensureSchema(env.DB);
  const { results } = await env.DB.prepare("SELECT id, slug, name, reason, votes FROM pick_suggestions WHERE pick_id = ? AND month = ? AND status = 'approved' ORDER BY votes DESC, id ASC")
    .bind(pickId, prevMonth(month)).all();
  const by = new Map();
  for (const r of results) {
    const g = by.get(r.slug) ?? { slug: r.slug, name: r.name, reason: r.reason, votes: 0, people: 0, first: r.id };
    g.votes += r.votes; g.people += 1; by.set(r.slug, g);
  }
  return [...by.values()].sort((a, b) => (b.votes + b.people) - (a.votes + a.people) || a.first - b.first);
}
