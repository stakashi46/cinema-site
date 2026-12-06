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

  // ---------- 作品情報の自動入力（Wikidata） ----------
  const lookupBtn = form.querySelector("[data-lookup]");
  const lookupBox = form.querySelector("[data-lookup-box]");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const showBox = (html) => { lookupBox.innerHTML = html; lookupBox.hidden = false; };
  async function getJson(url) {
    const res = await fetch(url, { headers: { accept: "application/json" } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "作品情報を取得できませんでした。");
    return data;
  }
  lookupBtn.addEventListener("click", async () => {
    const q = title.value.trim();
    if (!q) { title.focus(); showBox(`<p class="lookup-msg">先に作品名を入力してください。</p>`); return; }
    lookupBtn.disabled = true;
    showBox(`<p class="lookup-msg">「${esc(q)}」を探しています…</p>`);
    try {
      const { results } = await getJson(`/api/lookup?q=${encodeURIComponent(q)}`);
      if (!results.length) {
        showBox(`<p class="lookup-msg">見つかりませんでした。作品名を変えて試すか（例：原題や正式な題名）、そのまま手で入力してください。</p>`);
        return;
      }
      showBox(`<p class="lookup-msg">どの作品ですか？ 選ぶと、分かる情報を自動で入力します。</p>
        <ul class="lookup-list">${results.map((r) => `<li>${r.existing
          ? `<span class="lookup-item is-existing"><b>${esc(r.title)}</b>${r.year ? `（${r.year}）` : ""}<small>この作品はすでにサイトにあります。<a href="${esc(r.existing)}">作品ページを見る</a></small></span>`
          : `<button type="button" class="lookup-item" data-pick="${esc(r.id)}"><b>${esc(r.title)}</b>${r.year ? `（${r.year}）` : ""}<small>${esc(r.description)}</small></button>`}</li>`).join("")}</ul>`);
    } catch (e) {
      showBox(`<p class="lookup-msg is-error">${esc(e.message.includes("fetch") ? "通信できませんでした。もう一度お試しください。" : e.message)}</p>`);
    } finally {
      lookupBtn.disabled = false;
    }
  });
  // ---------- 自動入力のままか、直したか ----------
  // 直した項目があると、運営者の確認後に公開。直していなければ、すぐに公開。
  const CHECK = [["title", "作品名"], ["original", "原題"], ["year", "公開年"], ["director", "監督"], ["cast", "主演"],
    ["writer", "脚本"], ["cinematographer", "撮影"], ["music", "音楽"], ["country", "製作国"], ["runtime", "上映時間"],
    ["awards", "受賞歴"], ["synopsis", "あらすじ"]];
  const statusBox = form.querySelector("[data-publish-status]");
  let auto = null; // 自動入力の内容
  const norm = (k, v) => {
    const t = String(v ?? "");
    if (k === "cast") return t.split(/[、,，]/).map((x) => x.trim()).filter(Boolean).slice(0, 2).join("、");
    return t.replace(/\r\n/g, "\n").split("\n").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
  };
  function updateStatus() {
    statusBox.hidden = false;
    if (!auto) {
      statusBox.className = "publish-status is-review";
      statusBox.innerHTML = "自動入力を使っていないため、<b>運営者が確認してから公開</b>します。作品名を入れて「作品情報を自動で入力」を押すと、すぐに公開できる場合があります。";
      return;
    }
    const changed = [];
    for (const [k, label] of CHECK) {
      const el = form.elements[k];
      if (!el) continue;
      const diff = norm(k, el.value) !== norm(k, auto[k]);
      el.classList.toggle("is-edited", diff);
      el.classList.toggle("is-autofilled", !diff && el.value !== "");
      if (diff) changed.push(label);
    }
    if (!auto.synopsis && changed.length === 1 && changed[0] === "あらすじ") {
      statusBox.className = "publish-status is-review";
      statusBox.innerHTML = "あらすじは自動で作れなかったため、書いていただいたあらすじを<b>運営者が確認してから公開</b>します。";
    } else if (!auto.synopsis && !changed.length) {
      statusBox.className = "publish-status is-review";
      statusBox.innerHTML = "あらすじを自動で作れませんでした。<b>あらすじを書いてください</b>（運営者が確認してから公開します）。";
    } else if (changed.length) {
      statusBox.className = "publish-status is-review";
      statusBox.innerHTML = `直した項目：<b>${changed.map(esc).join("、")}</b><br>直した内容は、<b>運営者が確認してから公開</b>します。`;
    } else {
      statusBox.className = "publish-status is-ok";
      statusBox.innerHTML = "✓ 自動入力のままです。投稿すると、<b>すぐに作品ページとして公開</b>されます。";
    }
  }
  updateStatus();

  lookupBox.addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-pick]");
    if (!b) return;
    lookupBox.querySelectorAll("[data-pick]").forEach((x) => (x.disabled = true));
    showBox(`<p class="lookup-msg">作品情報とあらすじを用意しています…（初めての作品は、あらすじ作りに十数秒かかることがあります）</p>`);
    try {
      const { movie: m } = await getJson(`/api/lookup?id=${encodeURIComponent(b.dataset.pick)}`);
      const filled = [];
      const set = (name, value) => {
        const el = form.elements[name];
        if (!el) return;
        // 自動入力では、分からなかった欄も空にそろえる（自動入力の内容と見比べるため）
        if (value === null || value === undefined || value === "") {
          if (CHECK.some(([k]) => k === name)) { el.value = ""; el.dispatchEvent(new Event("input", { bubbles: true })); }
          return;
        }
        el.value = value;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.classList.add("is-autofilled");
        filled.push(name);
      };
      set("title", m.title);
      set("year", m.year);
      set("original", m.original);
      set("director", m.director);
      set("cast", m.cast);
      set("country", m.country);
      set("runtime", m.runtime);
      set("writer", m.writer);
      set("cinematographer", m.cinematographer);
      set("music", m.music);
      set("awards", m.awards);
      set("synopsis", m.synopsis);
      form.elements.wikidata.value = m.qid || "";
      auto = m.qid ? m : null;
      if (m.yomi) { manual = true; set("yomi", m.yomi); }
      updateYomi();
      if (m.genres?.length) {
        genres.forEach((g) => { g.checked = m.genres.includes(g.value); });
        const n = genres.filter((g) => g.checked).length;
        genres.forEach((g) => (g.disabled = !g.checked && n >= 3));
      }
      showBox(`<p class="lookup-msg is-ok">「${esc(m.title)}」の情報を自動で入力しました（色の付いた欄）。${m.synopsis
        ? "あらすじは、公開情報をもとにAIが作りました。"
        : "<b>あらすじは自動で作れなかったので、自分の言葉で書いてください。</b>"}<br>
        このまま投稿すると、すぐに公開されます。直した場合は、運営者の確認後に公開します。<br>
        <small>出典：<a href="${esc(m.source)}" target="_blank" rel="noopener">Wikidata</a>（作品情報）</small></p>`);
      updateStatus();
      form.querySelector("#m-synopsis")?.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (e) {
      showBox(`<p class="lookup-msg is-error">${esc(e.message)}</p>`);
    }
  });
  form.addEventListener("input", (ev) => {
    // 自分で書き換えた欄は色を戻す
    if (auto) updateStatus();
    else if (ev.isTrusted) ev.target.classList?.remove("is-autofilled");
  });

  // ジャンルは3つまで
  const genres = [...form.querySelectorAll('input[name="genres"]')];
  form.addEventListener("change", (ev) => {
    if (ev.target.name !== "genres") return;
    const n = genres.filter((g) => g.checked).length;
    genres.forEach((g) => (g.disabled = !g.checked && n >= 3));
  });

  // 使えない言葉があった欄に赤い印を付け、欄の下に該当部分を赤字で見せる
  const clearNg = (el) => {
    el.classList.remove("is-ng");
    el.closest(".field")?.querySelector(".ng-preview")?.remove();
  };
  const markNg = ({ field, words }) => {
    const el = form.elements[field];
    if (!el || !el.closest) return;
    clearNg(el);
    el.classList.add("is-ng");
    const text = el.value;
    const re = new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g");
    const box = document.createElement("p");
    box.className = "ng-preview";
    box.append("該当する部分：");
    // 該当箇所の前後20文字ずつを抜き出して見せる
    const parts = [];
    for (const m of text.matchAll(re)) parts.push([Math.max(0, m.index - 20), Math.min(text.length, m.index + m[0].length + 20)]);
    parts.slice(0, 3).forEach(([a, b], i) => {
      const span = document.createElement("span");
      span.className = "ng-snippet";
      const chunk = text.slice(a, b);
      let last = 0;
      if (a > 0) span.append("…");
      for (const m of chunk.matchAll(re)) {
        span.append(chunk.slice(last, m.index));
        const mark = document.createElement("mark");
        mark.textContent = m[0];
        span.append(mark);
        last = m.index + m[0].length;
      }
      span.append(chunk.slice(last));
      if (b < text.length) span.append("…");
      box.append(span);
    });
    (el.closest(".field") ?? el.parentElement).append(box);
    el.addEventListener("input", () => clearNg(el), { once: true });
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    result.hidden = true;
    form.querySelectorAll(".is-ng").forEach(clearNg);
    if (!form.reportValidity()) return;
    btn.disabled = true;
    btn.textContent = "送信しています…";
    try {
      const res = await fetch(form.dataset.endpoint, { method: "POST", body: new FormData(form) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data.error || "送信できませんでした。時間をおいてもう一度お試しください。");
        err.existing = data.existing;
        err.ng = data.ng;
        throw err;
      }
      form.reset();
      genres.forEach((g) => (g.disabled = false));
      manual = false;
      updateYomi();
      lookupBox.hidden = true;
      form.querySelectorAll(".is-autofilled, .is-edited").forEach((el) => el.classList.remove("is-autofilled", "is-edited"));
      auto = null;
      form.elements.wikidata.value = "";
      updateStatus();
      result.className = "notice notice-ok";
      if (data.published && data.url) {
        result.textContent = "投稿ありがとうございます！ 作品ページを公開しました。";
        const a = document.createElement("a");
        a.href = data.url;
        a.textContent = " 作品ページを見る ›";
        result.append(a);
      } else {
        result.textContent = `投稿を受け付けました。ありがとうございます！ ${data.changed?.length ? `直した項目（${data.changed.join("、")}）を` : "内容を"}運営者が確認してから、作品ページとして公開します（数日かかることがあります）。`;
      }
    } catch (e) {
      result.className = "notice notice-error";
      result.textContent = e.message.includes("fetch") ? "通信できませんでした。電波の良い場所でもう一度お試しください。" : e.message;
      if (e.ng) markNg(e.ng);
      if (e.existing) {
        const a = document.createElement("a");
        a.href = e.existing;
        a.textContent = " 作品ページを見る";
        result.append(a);
      }
    } finally {
      result.hidden = false;
      if (!form.querySelector(".is-ng")) result.scrollIntoView({ behavior: "smooth", block: "center" });
      btn.disabled = false;
      btn.textContent = "作品を投稿する";
    }
  });
})();
