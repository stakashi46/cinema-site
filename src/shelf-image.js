// マイ棚を1枚の画像（1080×1350）にして、保存・シェアする
// 作品の写真は使わず、サイトの「ポスター」と同じ色と縦書きの題名で描く（写真の権利表示がいらず、どの作品でも同じ見た目になる）
(() => {
  const box = document.querySelector("[data-shelf-image]");
  if (!box) return;
  const W = 1080, H = 1350;
  const COLS = 5, ROWS = 3, MAX = COLS * ROWS;
  const INK = "#14101f", GOLD = "#f6d743", PINK = "#ff4f9a", TEAL = "#3fd0c9";
  const LOGO = '"Dela Gothic One", "Hiragino Sans", sans-serif';
  const TITLE = '"Zen Kaku Gothic New", "Noto Sans JP", "Hiragino Sans", sans-serif';
  const BODY = '"Noto Sans JP", "Hiragino Sans", "Yu Gothic", sans-serif';
  const MARKER = '"Permanent Marker", cursive';
  // 縦書きで横に倒す文字
  const ROTATE = new Set([..."ー－―〜~…‥-—（）()「」『』【】〈〉《》［］[]＜＞<>=＝:："]);
  const SITE = box.dataset.siteUrl || location.origin;

  const $ = (s) => box.querySelector(s);
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  const preview = $("[data-si-preview]"), msg = $("[data-si-msg]"), actions = $("[data-si-actions]");
  const saveLink = $("[data-si-save]"), shareBtn = $("[data-si-share]"), xLink = $("[data-si-x]");
  let shelf = "seen", order = "stars", blobUrl = "", file = null, items = null;

  const setMsg = (t) => { msg.textContent = t; };
  const pressed = (attr, val) => box.querySelectorAll(`[${attr}]`).forEach((b) => b.setAttribute("aria-pressed", b.getAttribute(attr) === val ? "true" : "false"));

  async function loadItems() {
    let code = "";
    try { code = localStorage.getItem("ssb-my-code") || ""; } catch (e) { /* 保存できない環境 */ }
    if (!code) return [];
    const res = await fetch("/api/marks/mine", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "棚を読み込めませんでした。");
    return data.items || [];
  }

  const top = (arr, n) => {
    const c = new Map();
    arr.forEach((x) => c.set(x, (c.get(x) || 0) + 1));
    return [...c].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
  };

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  // 縦書き：右の列から左へ。入りきらないときは最後を「…」にする
  function verticalTitle(text, right, topY, height, size, maxCols) {
    const chars = [...String(text).replace(/\s+/g, "")];
    const step = size * 1.08;
    const per = Math.max(1, Math.floor(height / step));
    const cap = per * maxCols;
    const list = chars.length > cap ? [...chars.slice(0, cap - 1), "…"] : chars;
    ctx.font = `700 ${size}px ${TITLE}`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    list.forEach((ch, i) => {
      const col = Math.floor(i / per), row = i % per;
      const cx = right - size / 2 - col * size * 1.15, cy = topY + step * row + step / 2;
      ctx.save(); ctx.translate(cx, cy);
      if (ROTATE.has(ch)) ctx.rotate(Math.PI / 2);
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    });
  }

  function tile(m, x, y, w, h) {
    const hue = Number(m.hue) || 0;
    ctx.save();
    roundRect(x, y, w, h, 10); ctx.clip();
    const g = ctx.createLinearGradient(x, y, x + w * .6, y + h);
    g.addColorStop(0, `hsl(${hue} 55% 42%)`); g.addColorStop(1, `hsl(${hue + 40} 45% 22%)`);
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    const r = ctx.createRadialGradient(x + w * .8, y + h * .1, 0, x + w * .8, y + h * .1, w * 1.1);
    r.addColorStop(0, `hsl(${hue} 70% 64% / .85)`); r.addColorStop(1, "transparent");
    ctx.fillStyle = r; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "rgb(255 255 255 / .04)";
    for (let yy = y; yy < y + h; yy += 4) ctx.fillRect(x, yy, w, 2);
    ctx.shadowColor = "rgb(0 0 0 / .35)"; ctx.shadowBlur = 8;
    ctx.fillStyle = "#fff";
    verticalTitle(m.short || m.title, x + w - 12, y + 12, h - w * .3 - 18, 26, 2);
    ctx.font = `${Math.round(w * .225)}px ${LOGO}`;
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "rgb(255 255 255 / .92)";
    ctx.fillText(String(m.year || ""), x + w * .07, y + h - w * .05);
    ctx.restore();
  }

  function emptyTile(x, y, w, h) {
    ctx.save();
    ctx.setLineDash([10, 8]); ctx.lineWidth = 3; ctx.strokeStyle = "rgb(255 255 255 / .18)";
    roundRect(x + 2, y + 2, w - 4, h - 4, 10); ctx.stroke();
    ctx.restore();
  }

  async function draw(list, all) {
    const name = ($("[data-si-name]").value || "").trim().slice(0, 12);
    const label = shelf === "seen" ? "観た作品" : "観たい作品";
    await Promise.all([
      document.fonts.load(`76px ${LOGO}`, `${name}の棚私観たい作品本合計時間0123456789`),
      document.fonts.load(`44px ${MARKER}`, "Screen Search Box"),
      document.fonts.load(`700 26px ${TITLE}`, list.map((m) => m.short || m.title).join("")),
      document.fonts.load(`700 30px ${BODY}`, "よく観るジャンル年代空想レンタルビデオ店ドラマ"),
    ]).catch(() => {});

    // 背景
    ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H);
    const bg = ctx.createRadialGradient(W * .85, 0, 0, W * .85, 0, W);
    bg.addColorStop(0, "rgb(255 79 154 / .22)"); bg.addColorStop(1, "transparent");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgb(255 255 255 / .025)";
    for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 2);

    // 見出し
    ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
    ctx.font = `44px ${MARKER}`; ctx.fillStyle = GOLD;
    ctx.fillText("Screen Search Box", 60, 96);
    ctx.font = `700 24px ${BODY}`; ctx.fillStyle = TEAL; ctx.textAlign = "right";
    ctx.fillText("空想レンタルビデオ店", W - 60, 92);
    ctx.textAlign = "left";
    ctx.font = `76px ${LOGO}`; ctx.fillStyle = "#fff";
    const heading = `${name || "私"}の棚`;
    ctx.fillText(heading, 60, 196);
    const hw = Math.min(ctx.measureText(heading).width, W - 120);
    ctx.fillStyle = PINK; ctx.fillRect(60, 214, hw, 8);

    const min = shelf === "seen" ? all.reduce((a, m) => a + (Number(m.runtime) || 0), 0) : 0;
    ctx.font = `700 32px ${BODY}`; ctx.fillStyle = "#fff";
    ctx.fillText(`${label} ${all.length}本${min >= 60 ? `・合計 ${Math.floor(min / 60)}時間` : ""}`, 60, 272);

    // 棚
    const gx = 60, gy = 296, gap = 21, w = (W - gx * 2 - gap * (COLS - 1)) / COLS, h = w * 1.5, rowGap = 46;
    for (let i = 0; i < MAX; i++) {
      const x = gx + (i % COLS) * (w + gap), y = gy + Math.floor(i / COLS) * (h + rowGap);
      const m = list[i];
      if (!m) { emptyTile(x, y, w, h); continue; }
      tile(m, x, y, w, h);
      if (shelf === "seen" && m.stars > 0) {
        ctx.font = `700 26px ${BODY}`; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
        ctx.fillStyle = GOLD; ctx.fillText("★".repeat(m.stars) + "☆".repeat(5 - m.stars), x + w / 2, y + h + 36);
      }
    }

    // 下の帯：好みのジャンル・年代とサイトの名前
    const fy = gy + ROWS * (h + rowGap) + 6;
    ctx.fillStyle = "rgb(255 255 255 / .08)"; ctx.fillRect(0, fy, W, H - fy);
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    const genres = top(all.flatMap((m) => m.genres || []), 3);
    const decades = top(all.filter((m) => m.year).map((m) => `${Math.floor(m.year / 10) * 10}年代`), 2);
    ctx.font = `700 26px ${BODY}`; ctx.fillStyle = "#fff";
    if (genres.length) ctx.fillText(`よく${shelf === "seen" ? "観る" : "観たい"}ジャンル：${genres.join("・")}`, 60, fy + 46);
    if (decades.length) ctx.fillText(`よく${shelf === "seen" ? "観る" : "観たい"}年代：${decades.join("・")}`, 60, fy + 86);
    ctx.font = `30px ${LOGO}`; ctx.fillStyle = GOLD; ctx.textAlign = "right";
    ctx.fillText(SITE.replace(/^https?:\/\//, ""), W - 60, fy + 86);
  }

  async function make() {
    setMsg("画像を作っています…");
    actions.hidden = true;
    try {
      items = await loadItems();
      const all = items.filter((i) => i.kind === shelf);
      if (!all.length) {
        setMsg(shelf === "seen" ? "「観た」の作品がまだありません。作品ページの「観た！」を押すと棚に入ります。" : "「観たい」の作品がまだありません。作品ページの「観たい！」を押すと棚に入ります。");
        preview.hidden = true;
        return;
      }
      const sorted = [...all].sort((a, b) => (order === "stars" && shelf === "seen" ? (b.stars || 0) - (a.stars || 0) : 0)
        || String(b.created_at).localeCompare(String(a.created_at)));
      await draw(sorted.slice(0, MAX), all);
      const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      blobUrl = URL.createObjectURL(blob);
      file = new File([blob], "ssb-my-shelf.png", { type: "image/png" });
      preview.src = blobUrl; preview.hidden = false;
      saveLink.href = blobUrl;
      const text = `${($("[data-si-name]").value || "").trim() || "私"}の棚（${shelf === "seen" ? "観た" : "観たい"}作品 ${all.length}本）\n#ScreenSearchBox #私の棚`;
      shareBtn.dataset.text = text;
      xLink.href = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(SITE + "/")}`;
      const canFiles = !!(navigator.canShare && navigator.canShare({ files: [file] }));
      shareBtn.hidden = !canFiles;
      actions.hidden = false;
      setMsg(canFiles ? "できました。「画像をシェア」で、X・LINE・Instagram などに送れます。"
        : "できました。画像を保存してから、X や Instagram の投稿に添えてください。");
    } catch (e) { setMsg(e.message || "画像を作れませんでした。"); }
  }

  box.addEventListener("click", (e) => {
    const s = e.target.closest("[data-si-shelf]");
    if (s) { shelf = s.dataset.siShelf; pressed("data-si-shelf", shelf); $("[data-si-orders]").hidden = shelf !== "seen"; return; }
    const o = e.target.closest("[data-si-order]");
    if (o) { order = o.dataset.siOrder; pressed("data-si-order", order); return; }
    if (e.target.closest("[data-si-make]")) { make(); return; }
    if (e.target.closest("[data-si-share]") && file) {
      window.ssbShare?.native({ text: shareBtn.dataset.text, url: SITE + "/", files: [file] });
    }
  });
})();
