// 推しポップ（作品ページ）：一覧・いいね・通報・書き込み
(() => {
  const box = document.querySelector("[data-pops]");
  if (!box) return;
  const movie = box.dataset.movie;
  const wall = box.querySelector("[data-pop-wall]");
  const form = box.querySelector("[data-pop-form]");
  const msg = box.querySelector("[data-pop-msg]");
  const count = box.querySelector("[data-pop-count]");
  const NAME_KEY = "ssb-chat-name";
  const TILTS = [-3, 2, -2, 3, -1];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const defaultHint = msg.innerHTML;
  let pops = [];
  let total = 0;
  const more = box.querySelector("[data-pop-more]");

  const post = async (url, body) => {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "うまく送れませんでした。時間をおいてお試しください。");
    return data;
  };

  const popHtml = (p, i) => `
    <article class="pop-card${i === 0 ? " is-top" : ""}" style="--tilt:${TILTS[p.id % TILTS.length]}deg" data-pop="${p.id}">
      ${i === 0 ? `<span class="pop-badge">人気No.1</span>` : p.fresh ? `<span class="pop-badge is-new">NEW</span>` : ""}
      <p class="pop-body"><span class="pop-ul">${esc(p.body)}</span></p>
      <p class="pop-by"><span class="pop-sign" aria-hidden="true">S.S.B/VIDEO</span><span>${p.staff ? `<span class="pop-staff">${esc(p.name)}</span>` : esc(p.name)}</span></p>
      <div class="pop-actions">
        <button type="button" class="pop-like" data-like aria-pressed="${p.liked ? "true" : "false"}" ${p.liked ? "disabled" : ""}>
          <span aria-hidden="true">♥</span> いいね <b>${p.likes}</b></button>
        <button type="button" class="pop-share" data-pop-share aria-expanded="false">シェア</button>
        <button type="button" class="pop-report" data-report>通報</button>
      </div>
      <div class="pop-share-box" data-pop-share-box hidden></div>
    </article>`;

  const render = () => {
    wall.innerHTML = pops.length
      ? pops.map(popHtml).join("")
      : `<p class="empty">まだポップがありません。最初の1枚を貼ってみませんか？</p>`;
    const rest = total - pops.length;
    more.hidden = rest <= 0;
    more.textContent = rest > 0 ? `ほかに ${rest} 枚のポップがあります（いいねが集まると上の3枚に入ります）。` : "";
  };

  const load = async () => {
    try {
      const res = await fetch(`/api/pops?movie=${encodeURIComponent(movie)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "読み込めませんでした。");
      pops = data.pops;
      total = data.total ?? pops.length;
      render();
    } catch (e) {
      wall.innerHTML = `<p class="empty">${esc(e.message)}</p>`;
    }
  };

  // ポップをシェア：そのポップの文章と作品ページのリンク
  const shareUrl = box.dataset.shareUrl || location.href.split("#")[0];
  const title = box.dataset.title || document.title;
  wall.addEventListener("click", (ev) => {
    const sb = ev.target.closest("[data-pop-share]");
    if (!sb) return;
    ev.stopPropagation();
    const card = sb.closest("[data-pop]");
    const p = pops.find((x) => String(x.id) === card.dataset.pop);
    const holder = card.querySelector("[data-pop-share-box]");
    const open = holder.hidden;
    if (open && !holder.innerHTML && p && window.ssbShare) {
      holder.innerHTML = window.ssbShare.barHtml(`『${title}』の推しポップ「${p.body}」${p.name ? `（${p.name}）` : ""}`, `${shareUrl}#pops`, "このポップをシェア");
    }
    holder.hidden = !open;
    sb.setAttribute("aria-expanded", String(open));
  }, true);

  wall.addEventListener("click", async (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    const card = b.closest("[data-pop]");
    const id = Number(card.dataset.pop);
    const p = pops.find((x) => x.id === id);
    if (b.matches("[data-like]")) {
      b.disabled = true;
      try {
        const data = await post(`/api/pops/${id}/like`);
        p.likes = data.likes;
        p.liked = true;
        b.setAttribute("aria-pressed", "true");
        b.querySelector("b").textContent = data.likes;
      } catch (e) {
        b.disabled = false;
        msg.textContent = e.message;
        msg.classList.add("is-error");
      }
    }
    if (b.matches("[data-report]")) {
      if (b.dataset.armed !== "1") {
        b.dataset.armed = "1";
        b.textContent = "もう一度押すと通報";
        return;
      }
      b.disabled = true;
      try {
        await post(`/api/pops/${id}/report`);
        b.textContent = "通報しました";
      } catch (e) {
        b.textContent = e.message;
      }
    }
  });

  const updateCount = () => {
    const n = form.body.value.replace(/\s+/g, " ").trim().length;
    count.textContent = n;
    count.parentElement.classList.toggle("is-over", n > 40);
  };
  form.body.addEventListener("input", updateCount);
  try { form.name.value = localStorage.getItem(NAME_KEY) || ""; } catch {}

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    msg.classList.remove("is-error");
    msg.textContent = "貼っています…";
    try {
      const data = await post("/api/pops", {
        movie, body: form.body.value, name: form.name.value, website: form.website.value,
      });
      try { localStorage.setItem(NAME_KEY, form.name.value.trim()); } catch {}
      if (data.pop) { pops.push({ ...data.pop, fresh: true }); total++; }
      render();
      form.body.value = "";
      updateCount();
      msg.textContent = "ポップを貼りました！いいねが集まると、この作品の代表ポップになります。";
      setTimeout(() => { msg.innerHTML = defaultHint; }, 6000);
    } catch (e) {
      msg.textContent = e.message;
      msg.classList.add("is-error");
    } finally {
      button.disabled = false;
    }
  });

  load();
})();
