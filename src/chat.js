// 作品ページのチャット（語り場）
// 15秒ごとに新しいメッセージを確認します（ページを見ていないときは止めます）。
(() => {
  const box = document.querySelector("[data-chat]");
  if (!box) return;
  const movie = box.dataset.movie;
  const log = box.querySelector("[data-log]");
  const status = box.querySelector("[data-status]");
  const form = box.querySelector("[data-form]");
  const msg = form.querySelector("[data-msg]");
  const defaultMsg = msg.innerHTML;
  const NAME_KEY = "ssb-chat-name";
  let lastId = 0;
  let timer = null;

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const time = (iso) => {
    const d = new Date(iso);
    if (isNaN(d)) return "";
    const today = new Date().toDateString() === d.toDateString();
    const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
    return today ? hm : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
  };

  try { form.name.value = localStorage.getItem(NAME_KEY) || ""; } catch {}

  const isSpoiler = (s) => /^※?ネタバレ/.test(String(s ?? ""));
  // 返信先の表示（押すと元のメッセージへ移動）
  const replyQuote = (m) => {
    if (!m.reply_to) return "";
    if (!m.reply_name) return `<p class="chat-quote is-gone">↪ 削除されたメッセージへの返信</p>`;
    const text = isSpoiler(m.reply_body) ? "※ネタバレを含むメッセージ" : `${m.reply_body}${m.reply_body.length >= 60 ? "…" : ""}`;
    return `<button type="button" class="chat-quote" data-jump="${m.reply_to}">↪ <b>${esc(m.reply_name)}</b> さんへ：${esc(text)}</button>`;
  };

  function render(m) {
    const spoiler = isSpoiler(m.body);
    const el = document.createElement("div");
    el.className = "chat-msg";
    el.dataset.id = m.id;
    const stars = m.score === null || m.score === undefined ? "" : `<span class="chat-score" title="この人が付けた点数">★ ${Number(m.score).toFixed(1)}</span>`;
    el.innerHTML = `<div class="chat-meta"><b>${esc(m.name)}</b>${stars}<time>${esc(time(m.created_at))}</time>
      <button type="button" class="chat-reply" data-reply>返信</button>
      <button type="button" class="chat-report" data-report>通報</button></div>
      ${replyQuote(m)}
      ${spoiler
        ? `<button type="button" class="chat-body chat-spoiler" data-spoiler aria-label="ネタバレを表示する"><span>※ネタバレを含むメッセージです（タップで表示）</span><span class="spoiler-text" hidden>${esc(m.body)}</span></button>`
        : `<p class="chat-body">${esc(m.body)}</p>`}`;
    return el;
  }

  function append(messages) {
    if (!messages.length) return;
    const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    for (const m of messages) {
      if (log.querySelector(`[data-id="${m.id}"]`)) continue;
      log.appendChild(render(m));
      lastId = Math.max(lastId, m.id);
    }
    status.hidden = true;
    if (nearBottom || lastId === messages.at(-1).id) log.scrollTop = log.scrollHeight;
  }

  async function poll() {
    try {
      const res = await fetch(`/api/chat?movie=${encodeURIComponent(movie)}${lastId ? `&after=${lastId}` : ""}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "メッセージを読み込めませんでした。");
      if (!lastId && !data.messages.length) {
        status.textContent = "まだメッセージがありません。最初のひとことを書いてみませんか？";
        status.hidden = false;
      }
      append(data.messages);
    } catch (e) {
      if (!lastId) {
        status.textContent = e.message.includes("fetch") ? "メッセージを読み込めませんでした。時間をおいて再読み込みしてください。" : e.message;
        status.hidden = false;
      }
    }
  }
  const start = () => { if (!timer) timer = setInterval(poll, 15000); };
  const stop = () => { clearInterval(timer); timer = null; };
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : (poll(), start())));
  poll().then(start);

  // ---------- 返信 ----------
  const replying = form.querySelector("[data-replying]");
  const replyingText = form.querySelector("[data-replying-text]");
  let replyTo = null;
  const setReply = (id) => {
    replyTo = id;
    replying.hidden = !id;
    if (!id) return;
    const el = log.querySelector(`[data-id="${id}"]`);
    const name = el?.querySelector(".chat-meta b")?.textContent ?? "";
    replyingText.textContent = `${name} さんへ返信します`;
    body.focus();
  };
  form.querySelector("[data-reply-cancel]").addEventListener("click", () => setReply(null));

  log.addEventListener("click", async (ev) => {
    const reply = ev.target.closest("[data-reply]");
    if (reply) {
      setReply(Number(reply.closest("[data-id]").dataset.id));
      return;
    }
    const jump = ev.target.closest("[data-jump]");
    if (jump) {
      const target = log.querySelector(`[data-id="${jump.dataset.jump}"]`);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        target.classList.remove("is-flash");
        void target.offsetWidth;
        target.classList.add("is-flash");
      }
      return;
    }
    const sp = ev.target.closest("[data-spoiler]");
    if (sp) {
      sp.querySelector(".spoiler-text").hidden = false;
      sp.firstElementChild.hidden = true;
      sp.classList.add("is-open");
      return;
    }
    const rep = ev.target.closest("[data-report]");
    if (!rep) return;
    if (rep.dataset.armed !== "1") {
      rep.dataset.armed = "1";
      rep.textContent = "もう一度押すと通報";
      setTimeout(() => { if (rep.isConnected && rep.dataset.armed === "1") { rep.dataset.armed = ""; rep.textContent = "通報"; } }, 4000);
      return;
    }
    rep.disabled = true;
    const id = rep.closest("[data-id]").dataset.id;
    await fetch(`/api/chat/${id}/report`, { method: "POST" }).catch(() => {});
    rep.dataset.armed = "";
    rep.textContent = "通報しました";
  });

  const body = form.body;
  body.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) form.requestSubmit();
  });
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const text = body.value.trim();
    if (!text) { body.focus(); return; }
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      try { localStorage.setItem(NAME_KEY, form.name.value.trim()); } catch {}
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ movie, name: form.name.value, body: text, score: form.score.value, reply_to: replyTo, website: form.website.value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "送信できませんでした。");
      body.value = "";
      setReply(null);
      if (form.score.value) {
        form.score.value = "";
        msg.innerHTML = "点数を受け付けました。作品の点数には、ページを再読み込みすると反映されます。";
      } else msg.innerHTML = defaultMsg;
      msg.classList.remove("is-error");
      if (data.message) append([data.message]);
      log.scrollTop = log.scrollHeight;
    } catch (e) {
      msg.textContent = e.message.includes("fetch") ? "通信できませんでした。もう一度お試しください。" : e.message;
      msg.classList.add("is-error");
    } finally {
      btn.disabled = false;
    }
  });
})();
