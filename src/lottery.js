// 今日の1本（くじ引き）。レンタル屋さんの棚から、何となく1本手に取るイメージ。
(() => {
  const box = document.querySelector("[data-lottery]");
  if (!box) return;
  let all = [];
  // 棚の作品データは、はじめてくじを引くときに読み込む
  let loading = null;
  const loadAll = () => (loading ??= fetch("/lottery.json").then((r) => r.json()).then((d) => (all = Array.isArray(d) ? d : [])).catch((e) => { loading = null; throw e; }));
  const $ = (sel) => box.querySelector(sel);
  const drawBtn = $("[data-lot-draw]");
  const msg = $("[data-lot-msg]");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const url = (m) => `/movies/${encodeURIComponent(m.slug)}.html`;
  const posterHtml = (m) =>
    `<div class="poster${m.photo ? " has-photo" : ""}" style="--h:${m.hue}" aria-hidden="true">${m.photo ? `<img class="poster-img" src="${esc(m.photo)}" alt="" decoding="async">` : ""}<span class="poster-title">${esc(m.short || m.title)}</span><span class="poster-year">${esc(m.year)}</span></div>`;

  let from = "all";
  let wants = null; // マイ棚の「観たい」（読み込み後）
  let last = box.querySelector("[data-lot-link]").getAttribute("href");

  const show = (m, label) => {
    $("[data-lot-poster]").innerHTML = posterHtml(m);
    $("[data-lot-label]").textContent = label;
    const link = $("[data-lot-link]");
    link.textContent = m.title;
    link.href = url(m);
    $("[data-lot-go]").href = url(m);
    $("[data-lot-meta]").textContent = [`${m.year}年`, m.director && `監督 ${m.director}`, m.genres?.length && m.genres.join("／")].filter(Boolean).join("・");
    $("[data-lot-story]").textContent = m.story || "あらすじはまだありません。";
    last = url(m);
  };

  const myCode = () => { try { return localStorage.getItem("ssb-my-code") || ""; } catch { return ""; } };
  async function loadWants() {
    if (wants) return wants;
    const code = myCode();
    if (!code) return (wants = []);
    const res = await fetch("/api/marks/mine", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
    const data = await res.json().catch(() => ({}));
    const slugs = new Set((data.items ?? []).filter((i) => i.kind === "want").map((i) => i.slug));
    return (wants = all.filter((m) => slugs.has(m.slug)));
  }

  box.querySelector(".lot-from").addEventListener("click", (e) => {
    const b = e.target.closest("[data-lot-from]");
    if (!b) return;
    from = b.dataset.lotFrom;
    box.querySelectorAll("[data-lot-from]").forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
    msg.textContent = from === "want" ? "マイ棚の「観たい」に入れた作品から引きます。" : "";
  });

  drawBtn.addEventListener("click", async () => {
    msg.textContent = "";
    try { await loadAll(); } catch { msg.textContent = "作品の棚を読み込めませんでした。時間をおいてお試しください。"; return; }
    if (!all.length) return;
    let pool = all;
    if (from === "want") {
      try { pool = await loadWants(); } catch { msg.textContent = "マイ棚を読み込めませんでした。時間をおいてお試しください。"; return; }
      if (!pool.length) {
        msg.innerHTML = 'マイ棚の「観たい」がまだ空っぽです。作品ページの「観たい！」を押すと、ここから引けるようになります。';
        return;
      }
    }
    // さっきと同じ作品は、なるべく避ける
    const choices = pool.length > 1 ? pool.filter((m) => url(m) !== last) : pool;
    const pick = choices[Math.floor(Math.random() * choices.length)];
    drawBtn.disabled = true;
    box.classList.add("is-drawing");
    if (!reduce && all.length > 1) {
      // 棚の作品をパラパラとめくって、だんだん止まる
      const steps = 14;
      for (let i = 0; i < steps; i++) {
        const m = all[Math.floor(Math.random() * all.length)];
        $("[data-lot-poster]").innerHTML = posterHtml(m);
        await new Promise((r) => setTimeout(r, 35 + i * i * 1.1));
      }
    }
    box.classList.remove("is-drawing");
    show(pick, from === "want" ? "観たい棚からの1本" : "くじで引いた1本");
    box.classList.add("is-landed");
    setTimeout(() => box.classList.remove("is-landed"), 600);
    drawBtn.textContent = "もう1回引く";
    drawBtn.disabled = false;
  });
})();
