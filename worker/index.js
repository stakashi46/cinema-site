// Screen Search Box（Cloudflare Workers）
// ページはアクセスのたびに、作品データ（data/movies.json＋データベースの投稿作品）から組み立てます。
// style.css や *.js などのファイルは dist/ から配信します。
//
// 必要な設定（Cloudflare の管理画面）
//   - D1 データベース : wrangler.jsonc の d1_databases（binding 名は DB）
//   - ADMIN_PASSWORD   : 管理ページのパスワード。「変数とシークレット」に「シークレット」として登録
//   - X_CLIENT_ID / X_CLIENT_SECRET : X への自動投稿（worker/x.js）。同じく「シークレット」として登録
import { html, fail, normTitle, jstMonth } from "./lib.js";
import { allMovies, countsByMovie, findMovie, trendingMovies, regularShelves, pickPromotions } from "./data.js";
import * as page from "./render.js";
import { handleApi } from "./api.js";
import { handleLookup, autoCredit } from "./lookup.js";
import { quizJson, quizBody } from "./quiz.js";
import { scheduledPost } from "./x.js";
import config from "../config.json";

const PAGES = {
  "/": async (env, url) => page.indexPage(await allMovies(env), await countsByMovie(env), await trendingMovies(env), "", url.searchParams.get("s") ?? ""),
  "/index.html": async (env, url) => page.indexPage(await allMovies(env), await countsByMovie(env), await trendingMovies(env), "", url.searchParams.get("s") ?? ""),
  "/mock/spine.html": async (env) => page.indexPage(await allMovies(env), await countsByMovie(env), await trendingMovies(env), "spine"),
  "/mock/shelf.html": async (env, url) => page.shelfPage(await allMovies(env), url.searchParams.get("s") ?? ""),
  "/mock/icons.html": async (env) => page.indexPage(await allMovies(env), await countsByMovie(env), await trendingMovies(env), "icons"),
  "/list.html": async (env, url) => page.listPage(await allMovies(env), await countsByMovie(env), url.searchParams),
  "/warehouse.html": async (env) => page.warehousePage(await allMovies(env)),
  "/ranking.html": async (env) => page.rankingPage(await allMovies(env), await countsByMovie(env)),
  "/posts.html": async () => page.postsPage(),
  "/post.html": async (env) => page.postPage(await allMovies(env)),
  "/card-photo.html": async (env) => page.cardPhotoPage(await allMovies(env)),
  "/submit.html": async () => page.submitPage(),
  "/guidelines.html": async () => page.guidelinesPage(),
  "/about.html": async () => page.aboutPage(),
  "/my.html": async () => page.myPage(),
  "/admin.html": async (env) => page.adminPage(await allMovies(env)),
  "/features.html": async (env) => page.featuresPage(await allMovies(env)),
  "/quiz.html": async () => page.layout({ ogImage: { src: "/og/page-quiz.jpg", w: 1200, h: 630, alt: "今日の5問、何問わかる？ 映画クイズ" }, title: "映画クイズ", current: "/quiz.html", path: "/quiz.html", description: "観た本数より、どれだけ楽しんで観たか。「あの場面、覚えてる？」を試す映画愛のクイズ。毎日変わる「今日の5問」と、全10問の映画愛 認定クイズ。", body: quizBody() }),
};

export default {
  // 定時実行（wrangler.jsonc の triggers.crons）：承認済みの X 投稿を1件ずつ投稿する
  async scheduled(event, env, ctx) {
    ctx.waitUntil(scheduledPost(env).catch((e) => console.error(e)));
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    // 独自ドメインに移ったら（config.json の siteUrl を変えたら）、古い workers.dev のアドレスは
    // 新しいアドレスへ恒久的に転送する（検索の評価を引き継ぐため）。
    // /api/ は X 連携の戻り先などで使うので転送しない。
    const home = new URL(config.siteUrl);
    if (url.hostname.endsWith(".workers.dev") && url.hostname !== home.hostname && !path.startsWith("/api/") && (request.method === "GET" || request.method === "HEAD")) {
      return Response.redirect(`${home.origin}${path}${url.search}`, 301);
    }
    try {
      if (path === "/api/lookup" && request.method === "GET") {
        const res = await handleLookup(url, ctx, env, request);
        if (!res.ok || url.searchParams.get("id")) return res;
        // すでにサイトにある作品には印を付ける
        const data = await res.json();
        const norm = normTitle;
        const movies = await allMovies(env);
        for (const r of data.results) {
          const hit = movies.find((m) => norm(m.title) === norm(r.title) && (!r.year || Math.abs(m.year - r.year) <= 1));
          if (hit) r.existing = `/movies/${hit.slug}.html`;
        }
        return new Response(JSON.stringify(data), { headers: { "content-type": "application/json; charset=utf-8" } });
      }
      if (path === "/api/card-credit" && request.method === "GET") {
        const p = url.searchParams;
        const movie = await findMovie(env, p.get("movie") ?? "");
        const r = await autoCredit({ kind: p.get("kind"), movie, source: (p.get("source") ?? "").slice(0, 300), name: (p.get("name") ?? "").slice(0, 30) }, ctx, env);
        return new Response(JSON.stringify(r), { headers: { "content-type": "application/json; charset=utf-8" } });
      }
      if (path === "/shelf.json" || path === "/mock/shelf.json") {
        const p = url.searchParams;
        const movies = await allMovies(env);
        const out = p.has("q") ? page.shelfSearch(movies, p.get("q").slice(0, 40)) : page.shelfJson(movies, p.get("s") ?? "", p.get("o"), p.get("at") ?? "");
        return new Response(JSON.stringify(out), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
      }
      if (path === "/quiz.json") {
        return new Response(quizJson(await allMovies(env), { daily: url.searchParams.get("daily") === "1" }), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
      }
      if (path === "/lottery.json") {
        return new Response(page.lotteryJson(await allMovies(env)), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=300" } });
      }
      if (path.startsWith("/api/")) return await handleApi(request, env, url, ctx);
      if (request.method !== "GET" && request.method !== "HEAD") return fail(405, "この操作はできません。");
      if (PAGES[path]) return html(await PAGES[path](env, url));
      const movieSlug = /^\/movies\/([A-Za-z0-9-]+)\.html$/.exec(path)?.[1];
      if (movieSlug) {
        const m = await findMovie(env, movieSlug);
        return m ? html(page.moviePage(m, await allMovies(env))) : html(page.notFoundPage(), 404);
      }
      const whId = /^\/warehouse\/([a-z-]+)\.html$/.exec(path)?.[1];
      if (whId) {
        const out = page.warehouseAwardPage(whId, await allMovies(env));
        return out ? html(out) : html(page.notFoundPage(), 404);
      }
      // 選んだ理由つきの10本特集
      if (path === "/picks.html") return html(page.picksIndexPage(await allMovies(env)));
      const qm = path === "/question.html" ? "current" : /^\/question\/(\d{4}-\d{2})\.html$/.exec(path)?.[1];
      if (qm) {
        const out = page.questionPage(qm === "current" ? jstMonth() : qm, await allMovies(env));
        return out ? html(out) : html(page.notFoundPage(), 404);
      }
      if (path === "/regulars.html") return html(page.regularsIndexPage(await regularShelves(env), await allMovies(env)));
      const rg = /^\/regulars\/(\d+)\.html$/.exec(path);
      if (rg) {
        const [shelf] = await regularShelves(env, Number(rg[1]));
        return shelf ? html(page.regularShelfPage(shelf, await allMovies(env))) : html(page.notFoundPage(), 404);
      }
      const pk = /^\/picks\/([a-z0-9-]+)\.html$/.exec(path);
      if (pk) {
        const out = page.pickPage(pk[1], await allMovies(env), await pickPromotions(env, pk[1], jstMonth()).catch(() => []));
        return out ? html(out) : html(page.notFoundPage(), 404);
      }
      // 特集ページ（ジャンル・年代・監督）
      const fg = /^\/genre\/([a-z]+)(?:-(\d{4})s)?\.html$/.exec(path);
      const fd = /^\/decade\/(\d{4})s\.html$/.exec(path);
      const fp = /^\/director\/([^/]+)\.html$/.exec(path);
      if (fg || fd || fp) {
        let name = "";
        if (fp) { try { name = decodeURIComponent(fp[1]); } catch { name = ""; } }
        const movies = await allMovies(env), counts = await countsByMovie(env);
        const out = fg ? page.genreFeaturePage(fg[1], fg[2], movies, counts)
          : fd ? page.decadeFeaturePage(fd[1], movies, counts)
          : name ? page.directorFeaturePage(name, movies, counts) : null;
        return out ? html(out) : html(page.notFoundPage(), 404);
      }
      if (path === "/sitemap.xml") {
        return new Response(page.sitemap(await allMovies(env)), { headers: { "content-type": "application/xml; charset=utf-8" } });
      }
      const asset = await env.ASSETS.fetch(request);
      return asset.status === 404 ? html(page.notFoundPage(), 404) : asset;
    } catch (e) {
      console.error(e);
      return path.startsWith("/api/")
        ? fail(500, "サーバーでエラーが起きました。時間をおいてもう一度お試しください。")
        : html("<!doctype html><meta charset=utf-8><title>エラー</title><p style='font-family:sans-serif;padding:24px'>エラーが起きました。時間をおいて再読み込みしてください。</p>", 500);
    }
  },
};
