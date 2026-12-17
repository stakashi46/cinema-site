// Document Warehouse：映画賞（アカデミー賞・三大映画祭・日本アカデミー賞）の歴代受賞の一覧
// 一覧の作品・人名は、サイトにある作品（S.S.B の作品群）と照らし合わせてリンクする
import data from "../data/awards.json";
import { esc } from "./lib.js";

export const AWARDS = data.awards;
const FESTIVAL_IDS = new Set(["cannes", "venice", "berlin"]);

// 題名・人名を比べるときは、記号や空白の違いを無視する
// アクセント記号（é・ș など）の有無も無視する
const normTitle = (s) => String(s ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").normalize("NFKC").toLowerCase()
  .replace(/[\s・･=.、,!?:;'"’“”「」『』()\[\]〈〉《》〜~\-–—―\/★☆&＆]/g, "");
const normName = (s) => String(s ?? "").normalize("NFKC").toLowerCase().replace(/[\s・･=.]/g, "");
const splitPeople = (s) => String(s ?? "").split(/[、,]|(?<=[）)])\s*・/).map((x) => x.replace(/[（(][^）)]*[）)]/g, "").trim()).filter(Boolean);
const peopleOf = (s) => String(s ?? "").split(/[、,，\/／]|\s+and\s+|(?<=[）)])\s*・/).map((x) => x.replace(/[（(][^）)]*[）)]/g, "").trim()).filter(Boolean);

// 年の許容幅：アカデミー賞・日本アカデミー賞は「作品の公開年」、映画祭は「開催年」（作品はその年か前年が多い）
const yearOk = (award, y, m) => FESTIVAL_IDS.has(award) ? m.year >= y - 2 && m.year <= y + 1 : Math.abs(m.year - y) <= 1;

// サイトの作品と人名の索引を作る（作品数が変わったときだけ作り直す）
let cache = { key: "", value: null };
export function warehouseIndex(movies) {
  const key = `${movies.length}:${movies[0]?.slug}:${movies[movies.length - 1]?.slug}`;
  if (cache.key === key) return cache.value;
  const byTitle = new Map();
  const add = (k, m) => { if (!k) return; if (!byTitle.has(k)) byTitle.set(k, []); byTitle.get(k).push(m); };
  for (const m of movies) { add(normTitle(m.title), m); add(normTitle(m.original), m); for (const t of m.aka ?? []) add(normTitle(t), m); }
  const directors = new Map();
  const cast = new Map();
  for (const m of movies) {
    for (const n of peopleOf(m.director)) if (!directors.has(normName(n))) directors.set(normName(n), n);
    for (const n of (m.cast ?? []).flatMap(peopleOf)) if (!cast.has(normName(n))) cast.set(normName(n), n);
  }
  const findFilm = (award, title, original, y) => {
    const near = (list) => (list ?? []).filter((m) => yearOk(award, y, m)).sort((a, b) => Math.abs(a.year - y) - Math.abs(b.year - y) || (a.source === "user") - (b.source === "user"))[0];
    const t = normTitle(title);
    // 「原題（読み）」のような括弧書きは、括弧を外した題名でも探す
    const bare = normTitle(String(title ?? "").replace(/[（(][^）)]*[）)]\s*$/, ""));
    let hit = near(byTitle.get(t)) ?? near(byTitle.get(normTitle(original))) ?? near(byTitle.get(bare));
    if (!hit && t.length >= 4) {
      // 副題の有無が違うだけのとき（例：「ロッキー」と「ロッキー（字幕版）」）
      hit = near(movies.filter((m) => { const s = normTitle(m.title); return s.length >= 4 && (s.startsWith(t) || t.startsWith(s)); }));
    }
    return hit ?? null;
  };
  // すべての受賞記録に、サイトの作品と人のリンク先を付ける
  const bySlug = new Map();
  const awards = AWARDS.map((a) => ({
    ...a,
    rows: a.rows.map((r) => {
      const out = { ...r, ssb: false };
      for (const [cat, catName] of a.cats) {
        out[cat] = (r[cat] ?? []).map((w) => {
          const film = w.title ? findFilm(a.id, w.title, w.original, r.year) : null;
          const people = splitPeople(w.person).map((n) => {
            const k = normName(n);
            const role = (cat === "actor" || cat === "actress") ? (cast.has(k) ? "cast" : directors.has(k) ? "director" : null) : (directors.has(k) ? "director" : cast.has(k) ? "cast" : null);
            return { name: n, role, as: role ? (role === "director" ? directors.get(k) : cast.get(k)) : null };
          });
          if (film) {
            out.ssb = true;
            if (!bySlug.has(film.slug)) bySlug.set(film.slug, []);
            const list = bySlug.get(film.slug);
            const label = `${a.name} ${catName.replace(/（.*）/, "")}`;
            if (!list.some((x) => x.label === label && x.year === r.year)) list.push({ award: a.id, label, year: r.year, yearLabel: r.label, anchor: `y${r.year}` });
          }
          return { ...w, film, people };
        });
      }
      return out;
    }),
  }));
  const value = { awards, bySlug };
  cache = { key, value };
  return value;
}

// ---------- 表示用の部品 ----------
const movieHref = (m) => `/movies/${encodeURIComponent(m.slug)}.html`;
const personHref = (p) => `/list.html?${new URLSearchParams({ [p.role]: p.as })}`;
const personHtml = (people) => people.map((p) => p.role
  ? `<a class="wh-person" href="${personHref(p)}" title="S.S.B の${p.role === "director" ? "監督" : "出演"}作品を見る">${esc(p.name)}</a>`
  : esc(p.name)).join("、");
const titleHtml = (w) => w.film
  ? `<a class="wh-film is-ssb" href="${movieHref(w.film)}" title="S.S.B の作品ページへ">『${esc(w.title)}』<span class="wh-badge">SSB</span></a>`
  : `<span class="wh-film">『${esc(w.title)}』</span>`;

function cell(cat, list, note) {
  if (!list.length) return note ? `<span class="wh-none">${esc(note)}</span>` : "<span class=\"wh-none\">—</span>";
  return list.map((w) => {
    if (cat === "picture") return `<div class="wh-entry">${titleHtml(w)}${w.people.length ? `<span class="wh-sub">監督 ${personHtml(w.people)}</span>` : ""}</div>`;
    if (cat === "top" || cat === "grand") return `<div class="wh-entry">${titleHtml(w)}${w.original ? `<span class="wh-orig">${esc(w.original)}</span>` : ""}${w.people.length ? `<span class="wh-sub">監督 ${personHtml(w.people)}</span>` : ""}</div>`;
    return `<div class="wh-entry">${w.prize ? `<span class="wh-prize">${esc(w.prize)}</span>` : ""}<span class="wh-name">${personHtml(w.people)}</span>${w.title ? `<span class="wh-sub">${titleHtml(w)}</span>` : ""}</div>`;
  }).join("");
}

const counts = (a) => {
  const films = new Set();
  let records = 0;
  for (const r of a.rows) for (const [cat] of a.cats) for (const w of r[cat] ?? []) { records++; if (w.film) films.add(w.film.slug); }
  return { records, films: films.size };
};
const span = (a) => { const ys = a.rows.map((r) => r.year); return `${Math.min(...ys)}〜${Math.max(...ys)}`; };

// 倉庫の入口（トップ）
export function warehouseTop(movies) {
  const { awards } = warehouseIndex(movies);
  const shelves = awards.map((a, i) => {
    const c = counts(a);
    return `<a class="wh-shelf" href="/warehouse/${a.id}.html">
      <span class="wh-shelf-no">棚 ${String.fromCharCode(65 + i)}</span>
      <span class="wh-shelf-name">${esc(a.name)}</span>
      <span class="wh-shelf-en">${esc(a.en)}</span>
      <span class="wh-shelf-cats">${a.cats.map(([, n]) => esc(n.replace(/（.*）/, ""))).join(" / ")}</span>
      <span class="wh-shelf-meta"><b>${span(a)}年</b>・記録 ${c.records}件</span>
      <span class="wh-shelf-ssb">S.S.B に所蔵 <b>${c.films}</b> 作品</span>
    </a>`;
  }).join("");
  return `
<nav class="crumbs" aria-label="パンくず"><a href="/index.html">トップ</a> ／ Document Warehouse</nav>
<section class="wh-hero">
  <p class="wh-stencil" aria-hidden="true">DOCUMENT WAREHOUSE</p>
  <h1 class="page-title">Document Warehouse<br><small>映画賞の記録倉庫</small></h1>
  <p class="wh-lead">世界の主な映画賞の、歴代の受賞作品・受賞者を一覧表にして保管しています。<span class="wh-badge">SSB</span> の印がある作品は、このサイトに作品ページがあります。名前のリンクからは、その監督・俳優の S.S.B にある作品を探せます。</p>
</section>
<div class="wh-shelves">${shelves}</div>
<p class="hint wh-source">出典：${esc(data.source)}（${esc(data.updated)} 時点）。賞の名前や作品の邦題は、資料によって表記が異なることがあります。</p>`;
}

// 賞ごとの一覧表
export function warehouseAwardBody(id, movies) {
  const { awards } = warehouseIndex(movies);
  const a = awards.find((x) => x.id === id);
  if (!a) return null;
  const c = counts(a);
  const decades = [...new Set(a.rows.map((r) => Math.floor(r.year / 10) * 10))];
  const seen = new Set();
  const rows = a.rows.map((r) => {
    const anchor = `y${r.year}`;
    const idAttr = seen.has(anchor) ? "" : ` id="${anchor}"`;
    seen.add(anchor);
    const dec = Math.floor(r.year / 10) * 10;
    const decAttr = seen.has(`d${dec}`) ? "" : ` data-dec="${dec}"`;
    seen.add(`d${dec}`);
    const sub = a.id === "academy" ? `第${r.n}回` : a.id === "japan-academy" ? `第${r.n}回` : "";
    const isNote = r.note && !a.cats.some(([cat]) => (r[cat] ?? []).length);
    // スマホでは年の見出しを押すと開く。閉じているときは、最初の部門の作品名をちらっと見せる
    const first = (r[a.cats[0][0]] ?? [])[0];
    const peek = isNote ? "" : first ? (first.title ? `『${first.title}』` : first.person ?? "") : "";
    const yearCell = `<th scope="row" class="wh-year"${decAttr ? ` id="d${dec}"` : ""}>${isNote
      ? `${esc(r.label)}${sub ? `<small>${sub}</small>` : ""}`
      : `<button type="button" class="wh-year-btn" aria-expanded="false" data-wh-toggle><span class="wh-year-label">${esc(r.label)}${sub ? `<small>${sub}</small>` : ""}</span>${peek ? `<span class="wh-peek">${esc(peek)}${r.ssb ? '<span class="wh-badge">SSB</span>' : ""}</span>` : ""}<span class="wh-chev" aria-hidden="true"></span></button>`}</th>`;
    const cells = isNote
      ? `<td colspan="${a.cats.length}" class="wh-note">${esc(r.note)}</td>`
      : a.cats.map(([cat, name]) => `<td data-label="${esc(name)}">${cell(cat, r[cat] ?? [], cat === a.cats[0][0] ? r.note : "")}</td>`).join("");
    return `<tr${idAttr}${r.ssb ? ' class="is-ssb"' : ""}>${yearCell}${cells}</tr>`;
  }).join("");
  const others = awards.filter((x) => x.id !== id).map((x) => `<a href="/warehouse/${x.id}.html">${esc(x.name)}</a>`).join("");
  return {
    title: `${a.name} 歴代受賞一覧`,
    description: `${a.name}（${a.cats.map(([, n]) => n.replace(/（.*）/, "")).join("・")}）の歴代受賞作品・受賞者の一覧（${span(a)}年）。${a.note}`,
    body: `
<nav class="crumbs" aria-label="パンくず"><a href="/index.html">トップ</a> ／ <a href="/warehouse.html">Document Warehouse</a> ／ ${esc(a.name)}</nav>
<section class="wh-hero wh-hero-sm">
  <p class="wh-stencil" aria-hidden="true">${esc(a.en.toUpperCase())}</p>
  <h1 class="page-title">${esc(a.name)}<br><small>歴代受賞一覧（${span(a)}年）</small></h1>
  <p class="wh-lead">${esc(a.note)}</p>
  <p class="wh-stats">記録 <b>${c.records}</b> 件 ／ S.S.B に所蔵 <b>${c.films}</b> 作品</p>
</section>
<nav class="wh-other" aria-label="ほかの賞">${others}</nav>
<div class="wh-tools">
  <nav class="wh-decades" aria-label="年代へ移動">${decades.map((d) => `<a href="#d${d}">${d}年代</a>`).join("")}</nav>
  <label class="wh-filter"><input type="checkbox" data-wh-filter> S.S.B にある作品の年だけ表示</label>
  <div class="wh-openall"><button type="button" class="btn btn-ghost btn-small" data-wh-all="open">すべて開く</button><button type="button" class="btn btn-ghost btn-small" data-wh-all="close">すべて閉じる</button></div>
</div>
<div class="wh-table-wrap">
<table class="wh-table" data-wh-table>
  <thead><tr><th scope="col">${FESTIVAL_IDS.has(a.id) ? "開催年" : "年度"}</th>${a.cats.map(([, n]) => `<th scope="col">${esc(n)}</th>`).join("")}</tr></thead>
  <tbody>${rows}</tbody>
</table>
</div>
<p class="hint wh-source">出典：${esc(data.source)}（${esc(data.updated)} 時点）。<span class="wh-badge">SSB</span> はこのサイトに作品ページがある作品です。同じ年に複数あるのは同時受賞です。</p>
<script>
(function () {
  var box = document.querySelector("[data-wh-filter]"), table = document.querySelector("[data-wh-table]");
  if (!box || !table) return;
  try { box.checked = localStorage.getItem("ssb-wh-filter") === "1"; } catch (e) {}
  function apply() { table.classList.toggle("only-ssb", box.checked); try { localStorage.setItem("ssb-wh-filter", box.checked ? "1" : "0"); } catch (e) {} }
  box.addEventListener("change", apply); apply();
  // スマホ：年を押すと開き、もう一度押すまで開いたまま（いくつでも同時に開ける）
  function setOpen(tr, open) {
    tr.classList.toggle("is-open", open);
    var b = tr.querySelector("[data-wh-toggle]"); if (b) b.setAttribute("aria-expanded", open ? "true" : "false");
  }
  table.addEventListener("click", function (e) {
    var b = e.target.closest("[data-wh-toggle]"); if (!b) return;
    var tr = b.closest("tr"); setOpen(tr, !tr.classList.contains("is-open"));
  });
  document.querySelectorAll("[data-wh-all]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var open = btn.getAttribute("data-wh-all") === "open";
      table.querySelectorAll("tbody tr").forEach(function (tr) { if (tr.offsetParent !== null) setOpen(tr, open); });
    });
  });
  // 作品ページなどから年を指定して来たときは、その年を開いておく
  function openHash() { var id = location.hash.slice(1); var tr = id && document.getElementById(id); if (tr && tr.tagName === "TR") setOpen(tr, true); }
  window.addEventListener("hashchange", openHash); openHash();
})();
</script>`,
  };
}

// 作品ページ用：その作品の受賞記録
export function honorsFor(movies, slug) {
  return warehouseIndex(movies).bySlug.get(slug) ?? [];
}
