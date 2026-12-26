// 写真入りの「シェア用カード画像」（900×473）を、管理ページのブラウザで作る
// 作品ページのリンクを X や LINE に貼ったとき、この画像が出ます。
// デザインは scripts/og/make-cards.cjs（写真なしのカード）とそろえています。
// window.ssbShareCards.sync(api, onStatus) … 写真があるのにまだ画像がない作品を探して、作って保存する
(() => {
  const W = 1200, H = 630;
  const INK = "#120c20";
  const DISPLAY = '"Dela Gothic One", "Hiragino Sans", sans-serif';
  const BODY = '"Noto Sans JP", "Hiragino Sans", "Yu Gothic", sans-serif';
  const MARKER = '"Permanent Marker", cursive';
  // 縦書きで横に倒す文字（長音・ダッシュ・カッコなど）
  const ROTATE = new Set([..."ー－―〜~…‥-—（）()「」『』【】〈〉《》［］[]＜＞<>=＝:："]);

  const NO_START = /^[ーァィゥェォッャュョヮヵヶぁぃぅぇぉっゃゅょゎ、。，．・：；！？!?）」』】〉》\]\)]/u;
  const people = (s) => String(s ?? "").split(/[、,，\/／]|\s+and\s+|(?<=[）)])\s*・/)
    .map((x) => x.replace(/[（(][^）)]*[）)]/g, "").trim()).filter(Boolean);

  async function loadFonts(m) {
    const text = `${m.title}${m.original}${m.year}年監督${people(m.director).join("")}${m.genres.join("")}0123456789./ 空想レンタルビデオ店─好きな映画を、だけ語ろう。`;
    await Promise.all([
      document.fonts.load(`64px ${DISPLAY}`, text),
      document.fonts.load(`34px ${MARKER}`, "Screen Search Box"),
      document.fonts.load(`700 28px ${BODY}`, text),
      document.fonts.load(`400 22px ${BODY}`, text),
    ]).catch(() => {});
  }

  // ヘッダーのテレビのロゴ（SVG）を画像にする
  let tvImg = null;
  async function tv() {
    if (tvImg) return tvImg;
    const svg = document.querySelector(".logo-tv");
    if (!svg) return null;
    const src = svg.outerHTML.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="88" ').replace(/currentColor/g, "#f4eefc");
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(src)}`;
    await img.decode().catch(() => {});
    tvImg = img;
    return img;
  }

  const roundRect = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };

  // 文字を幅に収まるように行に分ける
  function wrap(ctx, text, width) {
    // カタカナの言葉（「・」まで）と英単語はなるべく切らない。幅より長い言葉だけ1文字ずつに分ける
    const tokens = (String(text).match(/[ァ-ヴー]+・?|[A-Za-z0-9'’!?.,:&\-]+\s*|\s+|./gu) ?? [])
      .flatMap((t) => (ctx.measureText(t).width > width ? [...t] : [t]));
    const lines = [];
    let line = "";
    for (const t of tokens) {
      if (ctx.measureText(line + t).width > width && line.trim()) {
        // 「ー」や小さい「ッ」などが行の先頭に来ないよう、前の文字ごと次の行へ送る
        let carry = "";
        while (NO_START.test(t) && line.length > 1 && NO_START.test(carry + t) && !carry) {
          carry = [...line].pop();
          line = [...line].slice(0, -1).join("");
        }
        lines.push(line.trimEnd());
        line = (carry + t).trimStart();
      } else line += t;
    }
    if (line.trim()) lines.push(line.trimEnd());
    return lines;
  }

  function poster(ctx, m, photo) {
    const pw = 330, ph = 495, px = 96, py = 50;
    ctx.save();
    ctx.translate(px + pw / 2, py + ph / 2);
    ctx.rotate(-3 * Math.PI / 180);
    ctx.translate(-pw / 2, -ph / 2);
    // 黒い影（右下にずらした同じ形）
    ctx.fillStyle = INK;
    roundRect(ctx, 10, 14, pw, ph, 6); ctx.fill();
    // 写真（はみ出す分は切り取る）
    ctx.save();
    roundRect(ctx, 0, 0, pw, ph, 6); ctx.clip();
    ctx.fillStyle = "#111"; ctx.fillRect(0, 0, pw, ph);
    const s = Math.max(pw / photo.width, ph / photo.height);
    ctx.drawImage(photo, (pw - photo.width * s) / 2, (ph - photo.height * s) / 2, photo.width * s, photo.height * s);
    // 文字を読みやすくするため、右側と下側を少し暗くする（サイトのカードと同じ）
    let g = ctx.createLinearGradient(pw, 0, 0, 0);
    g.addColorStop(0, "rgba(0,0,0,.55)"); g.addColorStop(.45, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, pw, ph);
    g = ctx.createLinearGradient(0, ph, 0, 0);
    g.addColorStop(0, "rgba(0,0,0,.65)"); g.addColorStop(.4, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, pw, ph);
    // 作品名（縦書き・右から左へ）
    const chars = [...m.title];
    const top = 22, bottom = ph - pw * .33, right = pw - 22;
    let fs = 40, perCol, cols;
    for (;;) {
      perCol = Math.max(1, Math.floor((bottom - top) / (fs * 1.06)));
      cols = Math.ceil(chars.length / perCol);
      if (cols * fs * 1.25 <= pw - 44 || fs <= 18) break;
      fs -= 2;
    }
    ctx.font = `${fs}px ${DISPLAY}`;
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0,0,0,.85)"; ctx.shadowBlur = 8;
    chars.forEach((ch, i) => {
      const col = Math.floor(i / perCol), row = i % perCol;
      const x = right - fs / 2 - col * fs * 1.25, y = top + fs * .53 + row * fs * 1.06;
      ctx.save();
      ctx.translate(x, y);
      if (ROTATE.has(ch) || /[A-Za-z0-9]/.test(ch)) ctx.rotate(Math.PI / 2);
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    });
    // 公開年（下に大きく）
    ctx.font = `${Math.round(pw * .27)}px ${DISPLAY}`;
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.shadowBlur = 16; ctx.shadowColor = "rgba(0,0,0,.6)";
    ctx.fillText(String(m.year), pw * .07, ph - pw * .05);
    // クレジット（写真の条件で必要なとき）
    if (m.credit) {
      ctx.font = `400 13px ${BODY}`;
      ctx.shadowBlur = 3; ctx.shadowColor = "rgba(0,0,0,.9)";
      ctx.fillStyle = "rgba(255,255,255,.9)";
      let c = m.credit;
      while (c.length > 1 && ctx.measureText(c).width > pw * .7) c = c.slice(0, -2) + "…";
      ctx.fillText(c, 9, 20);
    }
    ctx.restore();
    // 黒い縁
    ctx.lineWidth = 4; ctx.strokeStyle = INK;
    roundRect(ctx, 2, 2, pw - 4, ph - 4, 5); ctx.stroke();
    ctx.restore();
  }

  async function draw(m, photo) {
    await loadFonts(m);
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    // 背景（お店の看板と同じ紫）
    const bg = ctx.createRadialGradient(240, 95, 0, 240, 95, 1100);
    bg.addColorStop(0, "#4a2f80"); bg.addColorStop(.55, "#2b1d4a"); bg.addColorStop(1, "#170f2b");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    // 棚の板
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6;
    const sh = ctx.createLinearGradient(0, 548, 0, 574);
    sh.addColorStop(0, "#5a3d2a"); sh.addColorStop(1, "#3b2618");
    ctx.fillStyle = sh; ctx.fillRect(0, 548, W, 26);
    ctx.restore();
    poster(ctx, m, photo);

    // 右側の文字
    const x = 500, maxW = W - 64 - x;
    const logo = await tv();
    if (logo) ctx.drawImage(logo, x, 56, 52, 48);
    ctx.font = `34px ${MARKER}`;
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.fillStyle = "#ff4f9a"; ctx.fillText("Screen Search Box", x + 67, 83);
    ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.strokeText("Screen Search Box", x + 64, 80);
    ctx.fillStyle = "#f6d743"; ctx.fillText("Screen Search Box", x + 64, 80);

    const hasScore = m.score !== null && m.score !== undefined && m.score !== "";
    // 点数のバッジ
    if (hasScore) {
      ctx.save();
      ctx.translate(1060, 86); ctx.rotate(4 * Math.PI / 180);
      ctx.font = `30px ${DISPLAY}`;
      const t = Number(m.score).toFixed(1);
      ctx.font = `30px ${DISPLAY}`; const w1 = ctx.measureText(t).width;
      ctx.font = `400 18px ${BODY}`; const w2 = ctx.measureText(" / 10").width;
      const bw = w1 + w2 + 36, bh = 56;
      ctx.fillStyle = INK; roundRect(ctx, -bw / 2 + 5, -bh / 2 + 5, bw, bh, 10); ctx.fill();
      ctx.fillStyle = "#f6d743"; roundRect(ctx, -bw / 2, -bh / 2, bw, bh, 10); ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = INK; ctx.stroke();
      ctx.fillStyle = INK; ctx.textBaseline = "alphabetic";
      ctx.font = `30px ${DISPLAY}`; ctx.fillText(t, -bw / 2 + 18, 12);
      ctx.font = `400 18px ${BODY}`; ctx.fillText(" / 10", -bw / 2 + 18 + w1, 12);
      ctx.restore();
    }

    // 作品名：3行に収まるまで小さくする
    let fs = 64, lines;
    for (;;) {
      ctx.font = `${fs}px ${DISPLAY}`;
      lines = wrap(ctx, m.title, maxW);
      if (lines.length <= (fs > 48 ? 2 : 3) || fs <= 30) break;
      fs -= 4;
    }
    let y = 136 + fs * .9;
    ctx.textBaseline = "alphabetic";
    for (const l of lines) {
      ctx.fillStyle = INK; ctx.fillText(l, x + 4, y + 4);
      ctx.fillStyle = "#fff"; ctx.fillText(l, x, y);
      y += fs * 1.18;
    }
    y -= fs * 1.18;
    if (m.original && m.original !== m.title) {
      ctx.font = `400 22px ${BODY}`; ctx.fillStyle = "#c9bde6";
      let o = m.original;
      while (o.length > 1 && ctx.measureText(o).width > maxW) o = o.slice(0, -2) + "…";
      y += 44; ctx.fillText(o, x, y);
    }
    const dir = people(m.director);
    ctx.font = `700 28px ${BODY}`; ctx.fillStyle = "#f4eefc";
    y += 54; ctx.fillText(`${m.year}年${dir.length ? `・${dir.slice(0, 2).join("・")}監督` : ""}`, x, y);
    // ジャンルの札
    let gx = x;
    y += 26;
    ctx.font = `700 22px ${BODY}`;
    for (const g of m.genres) {
      const w = ctx.measureText(g).width + 38;
      ctx.fillStyle = "#3fd0c9"; roundRect(ctx, gx, y, w, 42, 21); ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
      ctx.fillStyle = INK; ctx.textBaseline = "middle"; ctx.fillText(g, gx + 19, y + 22);
      ctx.textBaseline = "alphabetic";
      gx += w + 10;
    }
    // コモンズの写真のクレジット（作者・ライセンス）。棚の下の左側に、長めに入れる
    if (m.creditWide) {
      ctx.font = `400 15px ${BODY}`; ctx.fillStyle = "rgba(244,238,252,.85)"; ctx.textBaseline = "alphabetic";
      let cw = m.creditWide;
      while (cw.length > 1 && ctx.measureText(cw).width > 460) cw = cw.slice(0, -2) + "…";
      ctx.fillText(cw, 24, 598);
    }
    // 下の一言と、黄色と黒のテープ
    ctx.font = `400 22px ${BODY}`; ctx.fillStyle = "#c9bde6";
    ctx.fillText("空想レンタルビデオ店 ─ 好きな映画を、好きなだけ語ろう。", x, H - 48);
    for (let i = 0; i < W; i += 80) {
      ctx.fillStyle = "#f6d743"; ctx.fillRect(i, H - 22, 40, 22);
      ctx.fillStyle = INK; ctx.fillRect(i + 40, H - 22, 40, 22);
    }
    // 900×473 に縮めて JPEG にする
    const out = document.createElement("canvas");
    out.width = 900; out.height = 473;
    const o = out.getContext("2d");
    o.imageSmoothingQuality = "high";
    o.drawImage(c, 0, 0, 900, 473);
    return new Promise((r) => out.toBlob(r, "image/jpeg", .85));
  }

  let running = false;
  async function sync(api, onStatus = () => {}) {
    if (running) return;
    running = true;
    try {
      const res = await api("/api/admin/share-images");
      const { items = [], rest = 0 } = await res.json().catch(() => ({}));
      let done = 0;
      for (const m of items) {
        onStatus(`写真入りのシェア用カード画像を作っています…（${done + 1} / ${items.length}）『${m.title}』`);
        const pr = await fetch(m.photo);
        if (!pr.ok) continue;
        const photo = await createImageBitmap(await pr.blob());
        const blob = await draw(m, photo);
        const fd = new FormData();
        fd.append("image", blob, "share.jpg");
        fd.append("photo_v", m.photo_v);
        const r = await api(`/api/admin/share-images/${encodeURIComponent(m.slug)}`, { method: "POST", body: fd });
        if (r.ok) done++;
      }
      onStatus(items.length ? `写真入りのシェア用カード画像を ${done} 枚作りました。${rest ? `残り ${rest} 枚は、次にログインしたときに作ります。` : ""}` : "");
    } catch (e) {
      onStatus(`シェア用カード画像を作れませんでした（${e.message}）`);
    } finally {
      running = false;
    }
  }

  window.ssbShareCards = { sync, draw };
})();
