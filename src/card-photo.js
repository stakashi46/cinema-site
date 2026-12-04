// 作品カードの写真の申請フォーム
// 写真はブラウザの中で縮小してから送ります（長い辺 1200px・JPEG）。撮影位置などの情報は取り除かれます。
(() => {
  const form = document.getElementById("card-form");
  if (!form) return;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const result = form.querySelector("[data-result]");
  const btn = form.querySelector('button[type="submit"]');
  const rights = form.querySelector("[data-rights]");
  const preview = $("c-preview");
  const msg = $("c-photo-msg");
  const defaultMsg = msg.textContent;
  let blob = null;

  // ?movie=slug で作品を選んだ状態にする
  const want = new URLSearchParams(location.search).get("movie");
  if (want && form.movie.querySelector(`option[value="${CSS.escape(want)}"]`)) form.movie.value = want;

  // ---------- クレジットの自動入力 ----------
  // 投稿者が自分で書き換えたら、自動では上書きしない（「自動で探し直す」で戻せる）
  const how = form.querySelector("[data-credit-how]");
  let creditEdited = false;
  let seq = 0;
  async function autoCredit() {
    if (creditEdited || !form.movie.value) return;
    const my = ++seq;
    how.textContent = "クレジットを探しています…";
    const q = new URLSearchParams({ movie: form.movie.value, kind: form.source_kind.value, source: form.source.value.trim(), name: form.name.value.trim() });
    try {
      const res = await fetch(`/api/card-credit?${q}`);
      const r = await res.json();
      if (my !== seq || creditEdited) return;
      form.credit.value = r.credit || "";
      form.credit.required = !r.credit;
      form.credit.classList.toggle("is-autofilled", !!r.credit);
      how.textContent = r.credit ? `自動で入力しました。${r.how}` : r.how || "クレジットを記入してください。";
      how.classList.toggle("is-error", !r.credit);
      drawPreview();
    } catch {
      if (my !== seq) return;
      form.credit.required = true;
      how.textContent = "今は自動で探せませんでした。クレジットを記入してください。";
      how.classList.add("is-error");
    }
  }
  let timer = null;
  const autoSoon = () => { clearTimeout(timer); timer = setTimeout(autoCredit, 600); };
  form.credit.addEventListener("input", (ev) => {
    if (!ev.isTrusted) return;
    creditEdited = form.credit.value.trim() !== "";
    form.credit.classList.remove("is-autofilled");
    how.classList.remove("is-error");
    how.textContent = creditEdited ? "記入したクレジットを使います。" : "カードの左上に小さく表示されます。";
  });
  form.querySelector("[data-credit-auto]").addEventListener("click", () => { creditEdited = false; autoCredit(); });
  form.source.addEventListener("input", autoSoon);
  form.name.addEventListener("input", () => { if (form.source_kind.value === "own") autoSoon(); });
  form.movie.addEventListener("change", autoCredit);

  // 「許可を得た」「ライセンス」のときは、入手先を必須にする
  const updateKind = () => {
    const need = form.source_kind.value !== "own";
    rights.hidden = !need;
    form.source.required = need;
    autoCredit();
  };
  form.querySelectorAll('input[name="source_kind"]').forEach((r) => r.addEventListener("change", updateKind));

  // カードと同じ形でプレビュー
  const drawPreview = () => {
    const opt = form.movie.selectedOptions[0];
    if (!blob) { preview.hidden = true; return; }
    const m = /^(.*)（(\d{4})）/.exec(opt?.value ? opt.textContent : "") || [, "作品名", ""];
    preview.innerHTML = `<div class="poster has-photo"><img class="poster-img" src="${URL.createObjectURL(blob)}" alt="プレビュー">
      ${form.credit.value.trim() ? `<span class="poster-credit">${esc(form.credit.value.trim())}</span>` : ""}
      <span class="poster-title">${esc(m[1])}</span><span class="poster-year">${esc(m[2])}</span></div>
      <p class="hint">カードではこのように見えます。</p>`;
    preview.hidden = false;
  };
  form.movie.addEventListener("change", drawPreview);
  form.credit.addEventListener("input", drawPreview);
  updateKind();

  async function shrink(file) {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    for (const q of [0.85, 0.75, 0.6]) {
      const b = await new Promise((r) => canvas.toBlob(r, "image/jpeg", q));
      if (b && b.size <= 1_400_000) return b;
    }
    throw new Error("写真のサイズを小さくできませんでした。別の写真でお試しください。");
  }
  form.photo.addEventListener("change", async () => {
    blob = null;
    drawPreview();
    const file = form.photo.files[0];
    if (!file) { msg.textContent = defaultMsg; return; }
    msg.textContent = "写真を準備しています…";
    try {
      blob = await shrink(file);
      msg.textContent = `送信用に縮小しました（${Math.round(blob.size / 1024)}KB）。撮影位置などの情報は取り除かれます。`;
      drawPreview();
    } catch (e) {
      msg.textContent = e.message || "この写真は読み込めませんでした。";
      form.photo.value = "";
    }
  });

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    result.hidden = true;
    if (!form.reportValidity()) return;
    if (!blob) {
      result.className = "notice notice-error";
      result.textContent = "写真の準備が終わるまで少し待ってから、もう一度送信してください。";
      result.hidden = false;
      return;
    }
    const data = new FormData(form);
    data.delete("photo");
    data.append("photo", blob, "card.jpg");
    btn.disabled = true;
    btn.textContent = "送信しています…";
    try {
      const res = await fetch("/api/card-requests", { method: "POST", body: data });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "送信できませんでした。時間をおいてもう一度お試しください。");
      form.reset();
      blob = null;
      drawPreview();
      msg.textContent = defaultMsg;
      creditEdited = false;
      form.credit.classList.remove("is-autofilled");
      updateKind();
      result.className = "notice notice-ok";
      result.textContent = "写真を受け付けました。ありがとうございます！ 管理人が確認してから、作品カードに使います（数日かかることがあります）。";
    } catch (e) {
      result.className = "notice notice-error";
      result.textContent = e.message.includes("fetch") ? "通信できませんでした。電波の良い場所でもう一度お試しください。" : e.message;
    } finally {
      result.hidden = false;
      result.scrollIntoView({ behavior: "smooth", block: "center" });
      btn.disabled = false;
      btn.textContent = "写真を申請する";
    }
  });
})();
