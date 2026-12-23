// 管理ページ：Instagram 用の「今日の1本」画像（縦 1080×1350）をブラウザで作る
// Instagram には文章入りの投稿画面を開くリンクがないので、
// スマホは「共有」で画像を Instagram に送り（文章はコピーして貼り付け）、パソコンは画像を保存してもらう
(() => {
  const W = 1080, H = 1350;
  const INK = "#120c20", PAPER = "#f4eefc", ACCENT = "#ff4f9a", SUB = "#c9bde0";
  const DISPLAY = '"Dela Gothic One", "Hiragino Sans", sans-serif';
  const BODY = '"Zen Kaku Gothic New", "Hiragino Sans", "Yu Gothic", sans-serif';
  const MARKER = '"Permanent Marker", cursive';
  const NO_START = /^[ーァィゥェォッャュョヮヵヶぁぃぅぇぉっゃゅょゎ、。，．・：；！？!?）」』】〉》\]\)…]/u;

  // 横幅に収まるように1文字ずつ折り返す（行頭に来てはいけない文字は前の行に残す）
  function wrap(ctx, text, width, maxLines) {
    const lines = [];
    let line = "";
    for (const ch of [...text]) {
      if (ctx.measureText(line + ch).width > width && line && !NO_START.test(ch)) {
        lines.push(line);
        line = ch;
      } else line += ch;
    }
    if (line) lines.push(line);
    if (lines.length > maxLines) {
      const cut = lines.slice(0, maxLines);
      let last = cut[maxLines - 1];
      while (last && ctx.measureText(`${last}…`).width > width) last = [...last].slice(0, -1).join("");
      cut[maxLines - 1] = `${last}…`;
      return cut;
    }
    return lines;
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  async function loadImage(src) {
    if (!src) return null;
    const img = new Image();
    img.src = src;
    try { await img.decode(); return img; } catch { return null; }
  }

  async function draw(info) {
    const text = `${info.title}${info.year}年監督${info.director}${info.genres.join("")}${info.story}今日の1本作品ページはプロフィールのリンクから0123456789月日`;
    await Promise.all([
      document.fonts.load(`72px ${DISPLAY}`, text),
      document.fonts.load(`44px ${MARKER}`, "Screen Search Box"),
      document.fonts.load(`700 34px ${BODY}`, text),
      document.fonts.load(`400 32px ${BODY}`, text),
    ]).catch(() => {});
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    // 背景（夜のレンタルビデオ店のような濃い紫）
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#1d1233"); bg.addColorStop(1, INK);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    // 上：日付と店名
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = ACCENT; ctx.font = `700 36px ${BODY}`;
    ctx.fillText(`🎬 今日の1本　${info.date}`, 64, 96);
    ctx.fillStyle = PAPER; ctx.font = `40px ${MARKER}`;
    ctx.textAlign = "right"; ctx.fillText("Screen Search Box", W - 64, 96); ctx.textAlign = "left";

    // カード画像（なければ色の板に題名）
    const x = 64, y = 140, w = W - 128, h = Math.round(w * 473 / 900);
    const img = await loadImage(info.img);
    ctx.save(); roundRect(ctx, x, y, w, h, 22); ctx.clip();
    if (img) ctx.drawImage(img, x, y, w, h);
    else {
      const g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, "#5b2a86"); g.addColorStop(1, "#b8336a");
      ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    }
    ctx.restore();

    // 題名（長いときは文字を小さくして2行まで）
    let yy = y + h + 100;
    let size = 72, lines;
    do {
      ctx.font = `${size}px ${DISPLAY}`;
      lines = wrap(ctx, info.title, W - 128, 2);
      size -= 4;
    } while (size > 40 && (lines.length > 2 || lines.some((l) => l.endsWith("…"))) );
    ctx.fillStyle = PAPER;
    for (const l of lines) { ctx.fillText(l, 64, yy); yy += size + 18; }

    // 公開年・監督・ジャンル
    ctx.fillStyle = SUB; ctx.font = `700 34px ${BODY}`;
    const meta = `${info.year}年${info.director ? `／${info.director}監督` : ""}`;
    ctx.fillText(wrap(ctx, meta, W - 128, 1)[0], 64, yy + 6); yy += 62;
    let gx = 64;
    ctx.font = `700 28px ${BODY}`;
    for (const g of info.genres) {
      const tw = ctx.measureText(g).width + 36;
      if (gx + tw > W - 64) break;
      ctx.strokeStyle = ACCENT; ctx.lineWidth = 3; roundRect(ctx, gx, yy - 34, tw, 48, 24); ctx.stroke();
      ctx.fillStyle = ACCENT; ctx.fillText(g, gx + 18, yy);
      gx += tw + 14;
    }
    yy += 70;

    // ひとこと（あらすじ）。下の案内に重ならない行数まで
    ctx.fillStyle = PAPER; ctx.font = `400 32px ${BODY}`;
    const notes = info.notes ?? [];
    const room = Math.max(1, Math.floor((H - 150 - yy - notes.length * 44) / 50) + 1);
    for (const l of wrap(ctx, info.story, W - 128, Math.min(room, 5))) { ctx.fillText(l, 64, yy); yy += 50; }
    // 注意書きは、それぞれ別の行に
    ctx.fillStyle = SUB; ctx.font = `700 28px ${BODY}`;
    for (const n of notes) { ctx.fillText(n, 64, yy + 4); yy += 44; }

    // 下：案内
    ctx.fillStyle = "rgba(255,255,255,.12)"; ctx.fillRect(64, H - 112, W - 128, 2);
    ctx.fillStyle = SUB; ctx.font = `700 30px ${BODY}`;
    ctx.fillText("作品ページ・みんなの点数はプロフィールのリンクから", 64, H - 60);

    return new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.92));
  }

  function setup(box) {
    const info = JSON.parse(box.dataset.insta);
    const preview = box.querySelector("[data-insta-preview]");
    const ta = box.querySelector("[data-insta-text]");
    const msg = box.querySelector("[data-insta-msg]");
    const goBtn = box.querySelector("[data-insta-go]");
    let file = null, started = false;
    const say = (t) => { msg.textContent = t; };
    const copy = async () => {
      try { await navigator.clipboard.writeText(ta.value); return true; }
      catch { ta.select(); try { return document.execCommand("copy"); } catch { return false; } }
    };
    async function make() {
      if (started) return;
      started = true;
      const blob = await draw(info);
      if (!blob) { preview.innerHTML = '<p class="hint">画像を作れませんでした。ページを読み込み直してください。</p>'; return; }
      file = new File([blob], info.file, { type: "image/jpeg" });
      const img = new Image();
      img.alt = `『${info.title}』の Instagram 用画像`;
      img.src = URL.createObjectURL(blob);
      preview.replaceChildren(img);
    }
    box.addEventListener("toggle", () => { if (box.open) make(); });
    if (box.open) make();

    const save = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file); a.download = info.file;
      document.body.append(a); a.click(); a.remove();
    };
    box.querySelector("[data-insta-copy]").addEventListener("click", async () => {
      say((await copy()) ? "文章をコピーしました。" : "コピーできませんでした。「文章を確認・直す」の文章を長押しして選び、コピーしてください。");
    });
    box.querySelector("[data-insta-save]").addEventListener("click", () => {
      if (!file) return say("画像を作っています。少し待ってからもう一度押してください。");
      save(); say("画像を保存しました。");
    });
    // ボタン1つで：文章をコピー ＋（スマホ）画像を Instagram に送る／（パソコン）画像を保存して instagram.com を開く
    goBtn.addEventListener("click", async () => {
      if (!file) return say("画像を作っています。少し待ってからもう一度押してください。");
      const copied = await copy();
      const pasteMsg = copied ? "文章はコピー済みです。Instagram の文章の欄を長押しして「ペースト」してください。" : "文章をコピーできませんでした。「うまくいかないとき」の「文章だけコピー」を押してください。";
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
          say("✔ " + pasteMsg);
        } catch (e) {
          if (e.name !== "AbortError") say("共有できませんでした。「うまくいかないとき」の「画像だけ保存」を使ってください。");
        }
      } else {
        save();
        window.open("https://www.instagram.com/", "_blank", "noopener");
        say("✔ 画像を保存し、Instagram を開きました。左の「作成」から保存した画像を選んでください。" + (copied ? "文章はコピー済みなので、文章の欄で貼り付け（Ctrl+V）してください。" : pasteMsg));
      }
    });
  }

  document.querySelectorAll("[data-insta]").forEach(setup);
})();
