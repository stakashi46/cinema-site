// マイ棚の「会員証と来店スタンプ」と「常連さんの棚を作る」
(() => {
  const root = document.querySelector("[data-member]");
  if (!root) return;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const code = () => { try { return localStorage.getItem("ssb-my-code") || ""; } catch { return ""; } };
  const adminPw = () => { try { return sessionStorage.getItem("ssb-admin") || ""; } catch { return ""; } };
  const RANKS = () => window.ssbVisit?.RANKS || [[1, "新規のお客さん"]];
  const rankOf = (d) => RANKS().filter((r) => d >= r[0]).pop() || RANKS()[0];
  const nextOf = (d) => RANKS().find((r) => r[0] > d);
  const TIER = (d) => (d >= 100 ? "legend" : d >= 60 ? "boss" : d >= 30 ? "gold" : "normal");
  let st = null;

  // ---------- 会員証とスタンプ台紙 ----------
  function paint() {
    if (!st) return;
    const d = st.days, r = rankOf(d), n = nextOf(d);
    $("[data-member-rank]", root).textContent = r[1];
    $("[data-member-days]", root).textContent = d;
    $("[data-member-gold]", root).textContent = st.gold;
    $("[data-member-card]", root).dataset.tier = TIER(d);
    // 台紙は10個で1枚。今の台紙に押した分だけ並べる（金は最近の記録から）
    const onCard = d === 0 ? 0 : ((d - 1) % 10) + 1;
    const recent = (st.recent || []).slice(-onCard);
    $("[data-member-stamps]", root).innerHTML = Array.from({ length: 10 }, (_, i) => {
      const v = recent[i];
      if (!v) return `<span class="ms-slot"></span>`;
      const [, m, dd] = v.day.split("-");
      return `<span class="ms-slot on${v.gold ? " gold" : ""}" title="${esc(v.day)}${v.gold ? "（今日の5問）" : ""}"><b>${v.gold ? "金" : "済"}</b><small>${Number(m)}/${Number(dd)}</small></span>`;
    }).join("");
    $("[data-member-next]", root).textContent = n ? `次のランク「${n[1]}」まで、あと${n[0] - d}日` : "最高ランクです。いつもありがとうございます！";
    paintRegular();
  }

  // ---------- 会員証の画像 ----------
  const W = 1080, H = 680;
  const TIER_COLORS = { normal: ["#1d1530", "#3fd0c9"], gold: ["#3a2a06", "#f5c542"], boss: ["#2a0b18", "#ff4f9a"], legend: ["#0b0b0b", "#e8e0ff"] };
  function draw() {
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d");
    const d = st?.days || 0, tier = TIER(d), [bg, accent] = TIER_COLORS[tier];
    const name = ($("[data-mc-name]", root).value || "").trim().slice(0, 12);
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const rg = g.createRadialGradient(W * 0.85, 0, 40, W * 0.85, 0, 700);
    rg.addColorStop(0, accent + "66"); rg.addColorStop(1, "transparent");
    g.fillStyle = rg; g.fillRect(0, 0, W, H);
    g.strokeStyle = accent; g.lineWidth = 10; g.strokeRect(24, 24, W - 48, H - 48);
    g.fillStyle = "#f5c542"; g.font = "52px 'Permanent Marker', sans-serif"; g.textBaseline = "top";
    g.fillText("Screen Search Box", 64, 60);
    g.fillStyle = "#3fd0c9"; g.font = "bold 30px sans-serif";
    g.fillText("空想レンタルビデオ店　会員証", 66, 130);
    g.fillStyle = "#fff"; g.font = "bold 44px sans-serif";
    g.fillText(`${name || "ボンクラ"} 様`, 66, 200);
    g.fillStyle = accent; g.font = "900 70px 'Dela Gothic One', sans-serif";
    g.fillText(rankOf(d)[1], 66, 268);
    g.fillStyle = "#ddd"; g.font = "bold 34px sans-serif";
    g.fillText(`来店 ${d}日　金スタンプ ${st?.gold || 0}日`, 66, 372);
    // スタンプ10個
    const onCard = d === 0 ? 0 : ((d - 1) % 10) + 1, recent = (st?.recent || []).slice(-onCard);
    for (let i = 0; i < 10; i++) {
      const x = 66 + (i % 10) * 94, y = 450, v = recent[i];
      g.beginPath(); g.arc(x + 38, y + 38, 38, 0, Math.PI * 2);
      if (v) { g.fillStyle = v.gold ? "#f5c542" : accent; g.fill(); g.fillStyle = "#14101f"; g.font = "900 30px sans-serif"; g.textAlign = "center"; g.fillText(v.gold ? "金" : "済", x + 38, y + 22); g.textAlign = "left"; }
      else { g.setLineDash([8, 8]); g.strokeStyle = "#ffffff55"; g.lineWidth = 3; g.stroke(); g.setLineDash([]); }
    }
    g.fillStyle = "#aaa"; g.font = "bold 28px sans-serif";
    g.fillText("ssb-movie.com", 66, 580);
    g.fillStyle = "#ffffff22"; g.font = "900 120px 'Permanent Marker', sans-serif"; g.textAlign = "right";
    g.fillText("S.S.B", W - 60, 500); g.textAlign = "left";
    return c;
  }
  let blob = null;
  $("[data-mc-make]", root).addEventListener("click", async () => {
    try { await document.fonts?.load("70px 'Dela Gothic One'"); await document.fonts?.load("52px 'Permanent Marker'"); } catch { /* なくても描く */ }
    const c = draw();
    c.toBlob((b) => {
      blob = b;
      const url = URL.createObjectURL(b);
      const img = $("[data-mc-preview]", root);
      img.src = url; img.hidden = false;
      $("[data-mc-save]", root).href = url;
      $("[data-mc-actions]", root).hidden = false;
      const text = `S.S.B 空想レンタルビデオ店の「${rankOf(st?.days || 0)[1]}」になりました（来店${st?.days || 0}日）`;
      $("[data-mc-x]", root).href = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(root.dataset.siteUrl + "/")}`;
      const file = new File([b], "ssb-member-card.png", { type: "image/png" });
      const share = $("[data-mc-share]", root);
      share.hidden = !(navigator.canShare && navigator.canShare({ files: [file] }));
      share.onclick = () => navigator.share({ files: [file], text, url: root.dataset.siteUrl + "/" }).catch(() => {});
    }, "image/png");
  });

  // ---------- 常連さんの棚を作る ----------
  const box = document.querySelector("[data-regular]");
  const form = $("[data-rg-form]", box), lock = $("[data-rg-lock]", box), msg = $("[data-rg-msg]", box);
  let items = [], loaded = false, all = null;
  const MAX = 10;
  function paintRegular() {
    if (!st) return;
    const need = (st.regularDays || 15) - st.days;
    const ok = need <= 0 || !!adminPw();
    lock.textContent = ok ? (need > 0 ? "（管理人としてログイン中のため、テストで作れます）" : "") : `常連客（来店${st.regularDays || 15}日）になると作れます。あと${need}日です。`;
    lock.hidden = ok && need <= 0;
    form.hidden = !ok;
    if (ok && !loaded) { loaded = true; loadMine(); }
  }
  const post = (url, body) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...(adminPw() ? { authorization: `Bearer ${adminPw()}` } : {}) }, body: JSON.stringify({ code: code(), ...body }) })
    .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || "うまく送れませんでした。"); return d; });
  const STATUS = { pending: "店員の確認待ちです。公開まで少しお待ちください。", approved: "公開中です。" };
  async function loadMine() {
    try {
      const d = await post("/api/regulars/mine", {});
      if (d.shelf) {
        form.elements.name.value = d.shelf.name; form.elements.title.value = d.shelf.title; form.elements.intro.value = d.shelf.intro;
        const lot = await titles();
        items = d.shelf.items.map((it) => ({ ...it, title: lot.get(it.slug)?.title || it.slug, year: lot.get(it.slug)?.year || "" }));
        $("[data-rg-status]", box).textContent = `あなたの棚：${STATUS[d.shelf.status] || ""}`;
        $("[data-rg-delete]", box).hidden = false;
      }
      paintItems();
    } catch (e) { msg.textContent = e.message; }
  }
  const titles = () => (all ??= fetch("/lottery.json").then((r) => r.json()).then((a) => new Map(a.map((m) => [m.slug, m]))));
  function paintItems() {
    $("[data-rg-items]", box).innerHTML = items.length ? items.map((it, i) => `
      <div class="rg-item">
        <p class="rg-item-head"><b>${i + 1}. ${esc(it.title)}</b>${it.year ? `（${esc(it.year)}年）` : ""}
          <button type="button" class="btn btn-ghost btn-small" data-rg-up="${i}" ${i ? "" : "disabled"} aria-label="上へ">↑</button>
          <button type="button" class="btn btn-ghost btn-small" data-rg-del="${i}">外す</button></p>
        <textarea data-rg-reason="${i}" maxlength="120" rows="2" placeholder="選んだ理由（120文字まで・ネタバレなし）">${esc(it.reason || "")}</textarea>
      </div>`).join("") : `<p class="hint">まだ作品がありません。下の欄で作品名を探して追加してください（3〜10本）。</p>`;
    $("[data-rg-search]", box).disabled = items.length >= MAX;
  }
  box.addEventListener("input", (e) => {
    const i = e.target.dataset.rgReason;
    if (i !== undefined) items[Number(i)].reason = e.target.value;
  });
  box.addEventListener("click", (e) => {
    const t = e.target.closest("button,[data-rg-pick]");
    if (!t) return;
    if (t.dataset.rgDel !== undefined) { items.splice(Number(t.dataset.rgDel), 1); paintItems(); }
    else if (t.dataset.rgUp !== undefined) { const i = Number(t.dataset.rgUp); [items[i - 1], items[i]] = [items[i], items[i - 1]]; paintItems(); }
    else if (t.dataset.rgPick !== undefined) {
      titles().then((lot) => {
        const m = lot.get(t.dataset.rgPick);
        if (m && !items.some((x) => x.slug === m.slug) && items.length < MAX) items.push({ slug: m.slug, title: m.title, year: m.year, reason: "" });
        $("[data-rg-search]", box).value = ""; $("[data-rg-suggest]", box).innerHTML = "";
        paintItems();
      });
    }
  });
  const norm = (s) => String(s).toLowerCase().replace(/[\s・:：!！?？、。'"「」『』-]/g, "").replace(/[ァ-ン]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  $("[data-rg-search]", box).addEventListener("input", async (e) => {
    const q = norm(e.target.value);
    const ul = $("[data-rg-suggest]", box);
    if (!q) { ul.innerHTML = ""; return; }
    const lot = await titles();
    const hits = [];
    for (const m of lot.values()) { if (norm(m.title).includes(q)) { hits.push(m); if (hits.length >= 8) break; } }
    ul.innerHTML = hits.length ? hits.map((m) => `<li><button type="button" data-rg-pick="${esc(m.slug)}">${esc(m.title)}（${esc(m.year)}年）</button></li>`).join("") : `<li class="hint">見つかりませんでした。</li>`;
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    msg.textContent = "送っています…";
    try {
      await post("/api/regulars", { name: form.elements.name.value, title: form.elements.title.value, intro: form.elements.intro.value, items: items.map(({ slug, reason }) => ({ slug, reason })) });
      msg.textContent = "送りました！ 店員が確認してから「常連さんの棚」で公開します。";
      $("[data-rg-status]", box).textContent = `あなたの棚：${STATUS.pending}`;
      $("[data-rg-delete]", box).hidden = false;
    } catch (err) { msg.textContent = err.message; }
  });
  $("[data-rg-delete]", box).addEventListener("click", async () => {
    if (!confirm("あなたの棚を取り下げますか？（公開中なら非公開になり、内容は消えます）")) return;
    try { await post("/api/regulars", { delete: true }); items = []; form.reset(); paintItems(); $("[data-rg-status]", box).textContent = ""; $("[data-rg-delete]", box).hidden = true; msg.textContent = "取り下げました。"; }
    catch (err) { msg.textContent = err.message; }
  });

  // 最初の表示（このブラウザに残っている記録 → サーバーの最新）
  document.addEventListener("ssb-visit", (e) => { st = e.detail; paint(); });
  st = window.ssbVisit?.state() || null;
  paint();
  const load = () => (window.ssbVisit ? window.ssbVisit.refresh().then((s) => { if (s) { st = s; paint(); } }) : null);
  if (window.ssbVisit) load(); else window.addEventListener("load", load);
})();
