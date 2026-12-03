// 作品の投稿フォーム
(() => {
  const form = document.getElementById("submit-form");
  if (!form) return;
  const result = form.querySelector("[data-result]");
  const btn = form.querySelector('button[type="submit"]');

  // 文字数
  for (const el of form.querySelectorAll("[data-count-for]")) {
    const input = document.getElementById(el.dataset.countFor);
    const max = input.maxLength;
    const update = () => (el.textContent = `${input.value.length} / ${max}`);
    input.addEventListener("input", update);
    update();
  }
  // よみがな：作品名が漢字で始まるときだけ入力してもらう（特殊な読み方は自分で開いて入力できる）
  const title = form.title;
  const yomiField = form.querySelector("[data-yomi-field]");
  const yomiReq = form.querySelector("[data-yomi-required]");
  const yomiHint = form.querySelector("[data-yomi-hint]");
  const toggleWrap = form.querySelector("[data-yomi-toggle-wrap]");
  let manual = false;
  const startsWithKanji = (s) => /^[\p{Script=Han}々〆ヶ]/u.test(s.replace(/^[\s「『【（(《〈〔［\["'“‘]+/u, ""));
  const updateYomi = () => {
    const need = startsWithKanji(title.value.trim());
    yomiField.hidden = !(need || manual);
    yomiReq.hidden = !need;
    form.yomi.required = need;
    toggleWrap.hidden = need || manual;
    yomiHint.textContent = need
      ? "作品名が漢字で始まるので、読み方をひらがなで入力してください。五十音順の並びに使います。"
      : "空欄の場合は、作品名から自動で判断します。";
  };
  title.addEventListener("input", updateYomi);
  form.querySelector("[data-yomi-toggle]").addEventListener("click", () => {
    manual = true;
    updateYomi();
    form.yomi.focus();
  });
  updateYomi();

  // ジャンルは3つまで
  const genres = [...form.querySelectorAll('input[name="genres"]')];
  form.addEventListener("change", (ev) => {
    if (ev.target.name !== "genres") return;
    const n = genres.filter((g) => g.checked).length;
    genres.forEach((g) => (g.disabled = !g.checked && n >= 3));
  });

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    result.hidden = true;
    if (!form.reportValidity()) return;
    btn.disabled = true;
    btn.textContent = "送信しています…";
    try {
      const res = await fetch(form.dataset.endpoint, { method: "POST", body: new FormData(form) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data.error || "送信できませんでした。時間をおいてもう一度お試しください。");
        err.existing = data.existing;
        throw err;
      }
      form.reset();
      genres.forEach((g) => (g.disabled = false));
      manual = false;
      updateYomi();
      result.className = "notice notice-ok";
      result.textContent = "投稿を受け付けました。ありがとうございます！ 管理人が内容を確認してから、作品ページとして公開します（数日かかることがあります）。";
    } catch (e) {
      result.className = "notice notice-error";
      result.textContent = e.message.includes("fetch") ? "通信できませんでした。電波の良い場所でもう一度お試しください。" : e.message;
      if (e.existing) {
        const a = document.createElement("a");
        a.href = e.existing;
        a.textContent = " 作品ページを見る";
        result.append(a);
      }
    } finally {
      result.hidden = false;
      result.scrollIntoView({ behavior: "smooth", block: "center" });
      btn.disabled = false;
      btn.textContent = "作品を投稿する";
    }
  });
})();
