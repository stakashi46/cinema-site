// X（旧Twitter）への自動投稿
// - 管理ページの「Xと連携する」で一度だけ X にログインして許可すると、投稿用の鍵（トークン）を D1 に保存します
// - 投稿したい文章は「投稿待ち」に並べ、管理人が「承認」したものだけを、毎日決まった時間に1件ずつ投稿します
// 必要な設定（Cloudflare の「変数とシークレット」に「シークレット」として登録）
//   - X_CLIENT_ID     : X 開発者コンソールのクライアントID
//   - X_CLIENT_SECRET : X 開発者コンソールのクライアントシークレット
import { json, fail } from "./lib.js";
import { allMovies, findMovie } from "./data.js";
import seedPosts from "../sns/x-posts.json";

const SITE = "https://cinema-site.ssb-video.workers.dev";
const REDIRECT = `${SITE}/api/x/callback`;
const SCOPES = "tweet.read tweet.write users.read offline.access";
const API = "https://api.x.com/2";

let ready = null;
export function ensureXSchema(db) {
  ready ??= db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS x_auth (k TEXT PRIMARY KEY, v TEXT NOT NULL)"),
    db.prepare(`CREATE TABLE IF NOT EXISTS x_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      movie TEXT NOT NULL, text TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft', tweet_id TEXT, error TEXT, seed TEXT UNIQUE, posted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))`),
  ]).then(async () => {
    // sns/x-posts.json の下書きを「投稿待ち（下書き）」に入れる。一度入れたものは seed で見分けて二重に入れない
    const stmts = (seedPosts.posts ?? []).map((p) => db.prepare("INSERT OR IGNORE INTO x_queue (movie, text, tags, seed) VALUES (?, ?, ?, ?)")
      .bind(p.slug, p.text, (p.tags ?? []).join(" "), `v1:${p.slug}:${p.text.slice(0, 20)}`));
    if (stmts.length) await db.batch(stmts);
  }).catch((e) => { ready = null; throw e; });
  return ready;
}

const getKV = async (env, k) => (await env.DB.prepare("SELECT v FROM x_auth WHERE k = ?").bind(k).first())?.v ?? null;
const setKV = (env, k, v) => env.DB.prepare("INSERT INTO x_auth (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(k, v).run();
const delKV = (env, k) => env.DB.prepare("DELETE FROM x_auth WHERE k = ?").bind(k).run();

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const randomStr = (n = 48) => b64url(crypto.getRandomValues(new Uint8Array(n)));
const basic = (env) => "Basic " + btoa(`${env.X_CLIENT_ID}:${env.X_CLIENT_SECRET}`);

// X の文字数の数え方（URLは23文字、日本語などは2文字）
export function xLength(t) {
  let s = String(t ?? "");
  const urls = s.match(/https?:\/\/\S+/g) ?? [];
  for (const u of urls) s = s.replace(u, "");
  let n = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    n += c <= 0x10ff || (c >= 0x2000 && c <= 0x200d) || (c >= 0x2010 && c <= 0x201f) || (c >= 0x2032 && c <= 0x2037) ? 1 : 2;
  }
  return n + urls.length * 23;
}
// 実際に投稿する文章（本文＋作品ページのURL＋ハッシュタグ）
export const fullText = (row) =>
  `${row.text}\n${SITE}/movies/${row.movie}.html${row.tags ? " " + row.tags.split(/\s+/).filter(Boolean).map((t) => "#" + t.replace(/^#/, "")).join(" ") : ""}`;

async function saveTokens(env, d) {
  await setKV(env, "access_token", d.access_token);
  if (d.refresh_token) await setKV(env, "refresh_token", d.refresh_token);
  await setKV(env, "expires_at", String(Date.now() + (Number(d.expires_in) || 7200) * 1000));
}

async function tokenRequest(env, params) {
  const res = await fetch(`${API}/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", authorization: basic(env) },
    body: new URLSearchParams(params),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`X の認証でエラーが起きました（${res.status} ${d.error_description || d.error || d.title || ""}）`);
  return d;
}

// 期限切れが近ければ作り直して、使えるアクセストークンを返す
async function accessToken(env) {
  const tok = await getKV(env, "access_token");
  const exp = Number(await getKV(env, "expires_at")) || 0;
  if (tok && exp - Date.now() > 120_000) return tok;
  const refresh = await getKV(env, "refresh_token");
  if (!refresh) throw new Error("X と連携していません。管理ページの「Xと連携する」を押してください。");
  const d = await tokenRequest(env, { grant_type: "refresh_token", refresh_token: refresh, client_id: env.X_CLIENT_ID });
  await saveTokens(env, d);
  return d.access_token;
}

async function postTweet(env, text) {
  const res = await fetch(`${API}/tweets`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${await accessToken(env)}` },
    body: JSON.stringify({ text }),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) {
    const why = res.status === 402 ? "X APIのクレジット残高が足りません" : res.status === 429 ? "投稿の回数制限にかかりました" : res.status === 403 ? "投稿が許可されませんでした（権限・重複・内容を確認してください）" : "投稿できませんでした";
    throw new Error(`${why}（${res.status} ${d.detail || d.title || ""}）`);
  }
  return d.data?.id ?? "";
}

// 1件を投稿して、結果を記録する
async function postRow(env, row) {
  try {
    const id = await postTweet(env, fullText(row));
    await env.DB.prepare("UPDATE x_queue SET status = 'posted', tweet_id = ?, error = NULL, posted_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?").bind(id, row.id).run();
    return { ok: true, tweet_id: id };
  } catch (e) {
    await env.DB.prepare("UPDATE x_queue SET error = ? WHERE id = ?").bind(String(e.message).slice(0, 300), row.id).run();
    return { ok: false, error: e.message };
  }
}

// 作品に写真があるか（管理人が登録したカード写真、またはウィキメディア・コモンズの写真）
const hasPhoto = async (env, slug) => Boolean((await findMovie(env, slug))?.photo);

// 次に投稿する1件：承認済みのうち、写真がある作品を優先し、その中で古い順
async function nextRow(env) {
  const { results } = await env.DB.prepare("SELECT * FROM x_queue WHERE status = 'approved' ORDER BY id").all();
  for (const r of results) if (await hasPhoto(env, r.movie)) return r;
  return results[0] ?? null;
}

// 定時実行（wrangler.jsonc の triggers.crons）：次の1件を投稿
export async function scheduledPost(env) {
  if (!env.DB || !env.X_CLIENT_ID || !env.X_CLIENT_SECRET) return;
  await ensureXSchema(env.DB);
  const row = await nextRow(env);
  if (row) await postRow(env, row);
}

// ---------- X からの戻り先（ブラウザが開くページ） ----------
export async function xCallback(env, url) {
  await ensureXSchema(env.DB);
  const back = (q) => Response.redirect(`${SITE}/admin.html?x=${q}`, 302);
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code") ?? "";
  const saved = await getKV(env, "oauth_state");
  const verifier = await getKV(env, "oauth_verifier");
  const until = Number(await getKV(env, "oauth_until")) || 0;
  await delKV(env, "oauth_state");
  await delKV(env, "oauth_verifier");
  if (url.searchParams.get("error")) return back("denied");
  if (!code || !saved || state !== saved || Date.now() > until) return back("expired");
  try {
    const d = await tokenRequest(env, { grant_type: "authorization_code", code, redirect_uri: REDIRECT, code_verifier: verifier, client_id: env.X_CLIENT_ID });
    await saveTokens(env, d);
    const me = await fetch(`${API}/users/me`, { headers: { authorization: `Bearer ${d.access_token}` } }).then((r) => r.json()).catch(() => ({}));
    if (me.data?.username) await setKV(env, "username", me.data.username);
    return back("ok");
  } catch (e) {
    console.error(e);
    return back("error");
  }
}

// ---------- 管理ページから使う API（/api/admin/x/...。パスワードの確認は呼び出し側で済ませる） ----------
export async function xAdmin(env, request, sub) {
  await ensureXSchema(env.DB);
  const configured = Boolean(env.X_CLIENT_ID && env.X_CLIENT_SECRET);
  if (sub === "status" && request.method === "GET") {
    const { results } = await env.DB.prepare("SELECT * FROM x_queue ORDER BY CASE status WHEN 'approved' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END, id DESC LIMIT 100").all();
    const items = [];
    const next = await nextRow(env);
    for (const r of results) {
      const m = await findMovie(env, r.movie);
      items.push({ ...r, title: m?.title ?? "（作品が見つかりません）", photo: Boolean(m?.photo), next: r.id === next?.id, full: fullText(r), length: xLength(fullText(r)) });
    }
    // 表示順：承認済み → 下書き → 投稿済み。同じ中では写真がある作品を先に
    const rank = { approved: 0, draft: 1, posted: 2 };
    items.sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3) || (a.status === "posted" ? 0 : b.photo - a.photo) || (a.status === "posted" ? b.id - a.id : a.id - b.id));
    return json({ configured, connected: Boolean(await getKV(env, "refresh_token")), username: await getKV(env, "username"), items });
  }
  if (request.method !== "POST") return fail(404, "見つかりません。");
  const body = await request.json().catch(() => ({}));

  if (sub === "connect") {
    if (!configured) return fail(400, "X_CLIENT_ID と X_CLIENT_SECRET が Cloudflare に登録されていません。");
    const state = randomStr(24), verifier = randomStr(48);
    const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    await setKV(env, "oauth_state", state);
    await setKV(env, "oauth_verifier", verifier);
    await setKV(env, "oauth_until", String(Date.now() + 10 * 60_000));
    const q = new URLSearchParams({ response_type: "code", client_id: env.X_CLIENT_ID, redirect_uri: REDIRECT, scope: SCOPES,
      state, code_challenge: challenge, code_challenge_method: "S256" });
    return json({ url: `https://x.com/i/oauth2/authorize?${q}` });
  }
  if (sub === "disconnect") {
    for (const k of ["access_token", "refresh_token", "expires_at", "username"]) await delKV(env, k);
    return json({ ok: true });
  }
  if (sub === "queue") {
    const id = Number(body.id) || 0;
    const action = body.action;
    if (action === "add" || action === "save") {
      const text = String(body.text ?? "").trim();
      const tags = String(body.tags ?? "").replace(/[#＃]/g, "").trim();
      if (!text) return fail(400, "文章を書いてください。");
      let movie = String(body.movie ?? "").trim();
      if (action === "add") {
        const found = (await findMovie(env, movie)) ?? (await allMovies(env)).find((m) => m.title === movie);
        if (!found) return fail(400, "作品が見つかりません。作品名を正確に入れるか、作品ページのアドレスの最後の部分（例：cagliostro）を入れてください。");
        movie = found.slug;
      } else {
        movie = (await env.DB.prepare("SELECT movie FROM x_queue WHERE id = ?").bind(id).first())?.movie ?? "";
      }
      const n = xLength(fullText({ movie, text, tags }));
      if (n > 280) return fail(400, `長すぎます（URLとハッシュタグ込みで ${n} / 280）。少し削ってください。`);
      if (action === "add") await env.DB.prepare("INSERT INTO x_queue (movie, text, tags) VALUES (?, ?, ?)").bind(movie, text, tags).run();
      else await env.DB.prepare("UPDATE x_queue SET text = ?, tags = ? WHERE id = ? AND status != 'posted'").bind(text, tags, id).run();
      return json({ ok: true });
    }
    if (action === "approve") await env.DB.prepare("UPDATE x_queue SET status = 'approved' WHERE id = ? AND status = 'draft'").bind(id).run();
    else if (action === "unapprove") await env.DB.prepare("UPDATE x_queue SET status = 'draft' WHERE id = ? AND status = 'approved'").bind(id).run();
    else if (action === "delete") await env.DB.prepare("DELETE FROM x_queue WHERE id = ? AND status != 'posted'").bind(id).run();
    else if (action === "post_now") {
      const row = await env.DB.prepare("SELECT * FROM x_queue WHERE id = ? AND status != 'posted'").bind(id).first();
      if (!row) return fail(404, "投稿が見つかりません。");
      const r = await postRow(env, row);
      return r.ok ? json(r) : fail(502, r.error);
    } else return fail(400, "操作の種類が正しくありません。");
    return json({ ok: true });
  }
  return fail(404, "見つかりません。");
}
