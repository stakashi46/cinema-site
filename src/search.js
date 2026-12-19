// 上の検索窓：入力するたびに、作品・監督・出演者の候補を検索窓の下に出す
(() => {
  const q = document.getElementById("side-q");
  const box = document.getElementById("side-suggest");
  if (!q || !box) return;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const list = (o) => `/list.html?${new URLSearchParams(o)}`;
  let timer = 0, seq = 0;
  async function show() {
    const v = q.value.trim();
    const my = ++seq;
    if (!v) { box.hidden = true; box.innerHTML = ""; return; }
    try {
      const r = await (await fetch(`/shelf.json?q=${encodeURIComponent(v)}`)).json();
      if (my !== seq) return;
      const row = (h, items) => items.length ? `<p class="side-suggest-h">${h}</p><ul>${items.join("")}</ul>` : "";
      const mv = (r.movies ?? []).slice(0, 5).map((m) => `<li><a href="/movies/${encodeURIComponent(m.k)}.html">${esc(m.t)}<small>${m.y}</small></a></li>`);
      const dr = (r.directors ?? []).slice(0, 4).map((d) => `<li><a href="${list({ director: d.name })}">${esc(d.name)}<small>監督 ${d.n}本</small></a></li>`);
      const ca = (r.cast ?? []).slice(0, 5).map((c) => `<li><a href="${list({ cast: c.name })}">${esc(c.name)}<small>出演 ${c.n}本</small></a></li>`);
      const html = row("作品", mv) + row("監督", dr) + row("出演者", ca);
      box.innerHTML = html ? (r.maybe ? `<p class="side-suggest-maybe">もしかして：</p>` : "") + html : "";
      box.hidden = !html;
    } catch {}
  }
  q.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(show, 250); });
  // 検索窓の外を押したら候補を閉じる
  document.addEventListener("click", (e) => { if (!e.target.closest(".side-search")) box.hidden = true; });
  q.addEventListener("focus", () => { if (box.innerHTML) box.hidden = false; });
})();
