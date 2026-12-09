// 「観た！」「観たい！」とマイ棚（観た日ごとの一覧・集計つき）。ログインなし：ブラウザが作る引き継ぎコードで記録する。
(() => {
  const KEY = "ssb-my-code";
  const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const store = {
    get() { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } },
    set(v) { try { localStorage.setItem(KEY, v); } catch { /* 保存できない環境 */ } },
  };
  const clean = (c) => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const valid = (c) => /^[A-HJ-NP-Z2-9]{16}$/.test(c);
  const pretty = (c) => c.match(/.{4}/g).join("-");
  const makeCode = () => {
    const r = new Uint32Array(16);
    crypto.getRandomValues(r);
    return Array.from(r, (n) => ABC[n % ABC.length]).join("");
  };
  const myCode = (create) => {
    let c = store.get();
    if (!valid(c) && create) { c = makeCode(); store.set(c); }
    return valid(c) ? c : "";
  };
  const post = async (url, body) => {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "うまく送れませんでした。時間をおいてお試しください。");
    return data;
  };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

  // ★の見た目をそろえる（el の中の [data-star] を n 個まで点ける）
  const paintStars = (el, n) => {
    el.dataset.stars = n;
    el.querySelectorAll("[data-star]").forEach((b) => {
      const on = Number(b.dataset.star) <= n;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", Number(b.dataset.star) === n ? "true" : "false");
    });
  };
  const starsHtml = (slug, n) => `<span class="stars" role="group" aria-label="あなたの評価" data-rate-slug="${esc(slug)}" data-stars="${n}">${[1, 2, 3, 4, 5].map((i) => `<button type="button" class="star${i <= n ? " on" : ""}" data-star="${i}" aria-pressed="${i === n}" aria-label="★${i}">★</button>`).join("")}</span>`;

  // ---- 作品ページのボタン ----
  const box = document.querySelector("[data-marks]");
  if (box) {
    const movie = box.dataset.movie;
    const msg = box.querySelector("[data-mark-msg]");
    const rate = box.querySelector("[data-my-rate]");
    const show = ({ counts, mine }) => {
      for (const k of ["seen", "want"]) {
        box.querySelector(`[data-count="${k}"]`).textContent = counts?.[k] ?? 0;
        box.querySelector(`[data-mark="${k}"]`).setAttribute("aria-pressed", mine?.[k] ? "true" : "false");
      }
      if (rate) { rate.hidden = !mine?.seen; paintStars(rate, mine?.stars || 0); }
    };
    rate?.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-star]");
      if (!b || b.disabled) return;
      const n = Number(b.dataset.star);
      const stars = n === Number(rate.dataset.stars) ? 0 : n; // 同じ★をもう一度押すと消える
      rate.querySelectorAll("[data-star]").forEach((x) => (x.disabled = true));
      try {
        show(await post("/api/marks/rate", { code: myCode(true), movie, stars }));
        msg.innerHTML = stars ? `★${stars}で記録しました（自分だけに見えます）。<a href="/my.html">マイ棚</a>で振り返れます。` : "評価を消しました。";
      } catch (err) { msg.textContent = err.message; }
      finally { rate.querySelectorAll("[data-star]").forEach((x) => (x.disabled = false)); }
    });
    post("/api/marks/state", { movie, code: myCode(false) }).then(show).catch(() => {});
    box.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-mark]");
      if (!btn || btn.disabled) return;
      const kind = btn.dataset.mark;
      const on = btn.getAttribute("aria-pressed") !== "true";
      box.querySelectorAll("[data-mark]").forEach((b) => (b.disabled = true));
      try {
        show(await post("/api/marks", { code: myCode(true), movie, kind, on }));
        msg.innerHTML = on
          ? `${kind === "seen" ? "観た作品" : "観たい作品"}として<a href="/my.html">マイ棚</a>に入れました。`
          : "マイ棚から外しました。";
      } catch (err) {
        msg.textContent = err.message;
      } finally {
        box.querySelectorAll("[data-mark]").forEach((b) => (b.disabled = false));
      }
    });
  }

  // ---- マイ棚ページ ----
  const my = document.querySelector("[data-my]");
  if (my) {
    const status = my.querySelector("[data-my-status]");
    const list = my.querySelector("[data-my-list]");
    const tabs = my.querySelector("[data-my-tabs]");
    const codeEl = my.querySelector("[data-code-value]");
    const showBtn = my.querySelector("[data-code-show]");
    const copyBtn = my.querySelector("[data-code-copy]");
    const form = my.querySelector("[data-code-form]");
    const formMsg = my.querySelector("[data-code-msg]");
    let items = [];
    let shelf = "seen";
    const profile = my.querySelector("[data-my-profile]");
    const VIEW_KEY = "ssb-my-view";
    let view = (() => { try { return localStorage.getItem(VIEW_KEY) === "grid" ? "grid" : "list"; } catch { return "list"; } })();
    let revealed = false;

    const cardHtml = (m) => `
      <article class="card"><a class="card-link" href="/movies/${encodeURIComponent(m.slug)}.html">
        <div class="poster${m.photo ? " has-photo" : ""}" style="--h:${Number(m.hue) || 0}" aria-hidden="true">${m.photo ? `<img class="poster-img" src="${esc(m.photo)}" alt="" loading="lazy" decoding="async">` : ""}<span class="poster-title">${esc(m.title)}</span><span class="poster-year">${esc(m.year)}</span></div>
        <h3 class="card-title">${esc(m.title)}</h3>
        <div class="card-meta"><span>${esc(m.director)}</span>${m.stars ? `<span class="my-card-stars">${"★".repeat(m.stars)}</span>` : ""}</div>
      </a></article>`;

    // 記録日は日本時間で表示する
    const jst = (iso) => {
      const d = new Date(new Date(iso).getTime() + 9 * 3600 * 1000);
      return isNaN(d) ? null : { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
    };
    const rowsHtml = (shown) => {
      let out = "", cur = "";
      for (const m of shown) {
        const t = jst(m.created_at);
        const key = t ? `${t.y}年${t.m}月` : "日付不明";
        if (key !== cur) { out += `${cur ? "</ol>" : ""}<h3 class="my-month">${key}</h3><ol class="my-rows">`; cur = key; }
        out += `<li><span class="my-day">${t ? `${t.m}/${t.d}` : ""}</span><span><a href="/movies/${encodeURIComponent(m.slug)}.html">${esc(m.title)}</a><span class="my-sub">${esc(m.year)}年・${esc(m.director)}${m.genres?.length ? "・" + esc(m.genres.join("／")) : ""}</span>${m.kind === "seen" ? starsHtml(m.slug, m.stars || 0) : ""}</span></li>`;
      }
      return out + (cur ? "</ol>" : "");
    };
    const top = (arr) => {
      const c = new Map();
      arr.forEach((x) => c.set(x, (c.get(x) || 0) + 1));
      return [...c].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${k}（${n}本）`).join("、");
    };
    const renderProfile = () => {
      const seen = items.filter((i) => i.kind === "seen");
      profile.hidden = seen.length === 0;
      if (!seen.length) return;
      const min = seen.reduce((a, m) => a + (Number(m.runtime) || 0), 0);
      const set = (k, v) => (profile.querySelector(`[data-fact="${k}"]`).textContent = v || "—");
      set("time", min ? `${Math.floor(min / 60)}時間${min % 60}分（${seen.length}本）` : "");
      set("genre", top(seen.flatMap((m) => m.genres || [])));
      set("decade", top(seen.filter((m) => m.year).map((m) => `${Math.floor(m.year / 10) * 10}年代`)));
      const old = seen.filter((m) => m.year).sort((a, b) => a.year - b.year)[0];
      set("oldest", old ? `${old.title}（${old.year}年）` : "");
      const rated = seen.filter((m) => m.stars > 0);
      set("avg", rated.length ? `★${(rated.reduce((a, m) => a + m.stars, 0) / rated.length).toFixed(1)}（${rated.length}本に評価）` : "観た作品に★をつけると出ます");
      const best = rated.filter((m) => m.stars === 5).map((m) => m.title);
      set("best", best.length ? best.slice(0, 5).join("、") + (best.length > 5 ? ` ほか${best.length - 5}本` : "") : "");
    };
    const render = () => {
      const counts = { seen: 0, want: 0 };
      items.forEach((i) => counts[i.kind]++);
      for (const k of ["seen", "want"]) my.querySelector(`[data-total="${k}"]`).textContent = counts[k];
      tabs.querySelectorAll("[data-shelf]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.shelf === shelf ? "true" : "false"));
      tabs.querySelectorAll("[data-view]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.view === view ? "true" : "false"));
      const shown = items.filter((i) => i.kind === shelf);
      tabs.hidden = items.length === 0;
      list.className = view === "grid" && shown.length ? "grid my-grid" : "";
      list.innerHTML = view === "grid" ? shown.map(cardHtml).join("") : rowsHtml(shown);
      status.hidden = shown.length > 0;
      status.innerHTML = items.length === 0
        ? `まだ棚は空っぽです。<a href="/list.html">作品をさがす</a>から、気になる作品の「観た！」「観たい！」を押してみてください。`
        : `「${shelf === "seen" ? "観た" : "観たい"}」の作品はまだありません。`;
      renderProfile();
    };
    const showCode = () => {
      const c = myCode(false);
      showBtn.hidden = !c; copyBtn.hidden = !c;
      if (!c) return;
      codeEl.textContent = revealed ? pretty(c) : "••••-••••-••••-••••";
      showBtn.textContent = revealed ? "隠す" : "表示する";
    };
    const load = async () => {
      const c = myCode(false);
      showCode();
      if (!c) { items = []; render(); return; }
      try { items = (await post("/api/marks/mine", { code: c })).items; render(); }
      catch (err) { status.textContent = err.message; }
    };

    tabs.addEventListener("click", (e) => {
      const b = e.target.closest("[data-shelf]");
      if (b) { shelf = b.dataset.shelf; render(); return; }
      const v = e.target.closest("[data-view]");
      if (v) { view = v.dataset.view; try { localStorage.setItem(VIEW_KEY, view); } catch { /* 保存できない環境 */ } render(); }
    });
    list.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-star]");
      const group = b?.closest("[data-rate-slug]");
      if (!group || b.disabled) return;
      const n = Number(b.dataset.star);
      const stars = n === Number(group.dataset.stars) ? 0 : n;
      group.querySelectorAll("[data-star]").forEach((x) => (x.disabled = true));
      try {
        await post("/api/marks/rate", { code: myCode(false), movie: group.dataset.rateSlug, stars });
        const it = items.find((i) => i.slug === group.dataset.rateSlug && i.kind === "seen");
        if (it) it.stars = stars;
        paintStars(group, stars);
        renderProfile();
      } catch (err) { status.hidden = false; status.textContent = err.message; }
      finally { group.querySelectorAll("[data-star]").forEach((x) => (x.disabled = false)); }
    });
    showBtn.addEventListener("click", () => { revealed = !revealed; showCode(); });
    copyBtn.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(pretty(myCode(false))); copyBtn.textContent = "コピーしました"; }
      catch { revealed = true; showCode(); copyBtn.textContent = "長押しでコピー"; }
      setTimeout(() => (copyBtn.textContent = "コピー"), 2000);
    });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const c = clean(form.code.value);
      if (!valid(c)) { formMsg.textContent = "16文字の英数字（例：ABCD-EFGH-JKLM-NPQR）を入れてください。"; return; }
      const cur = myCode(false);
      if (cur && cur !== c && !confirm("いまのこの端末の棚から、入力したコードの棚に切り替えます。いまのコードは控えてありますか？")) return;
      try {
        const data = await post("/api/marks/mine", { code: c });
        store.set(c);
        items = data.items; revealed = false; form.reset();
        formMsg.textContent = `切り替えました（${items.length}件）。`;
        showCode(); render();
      } catch (err) { formMsg.textContent = err.message; }
    });
    load();
  }
})();
