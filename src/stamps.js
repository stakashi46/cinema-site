// スタンプで感想（作品ページ）：ワンタップで押す・取り消す
(() => {
  const box = document.querySelector("[data-stamps]");
  if (!box) return;
  const movie = box.dataset.movie;
  const msg = box.querySelector("[data-stamp-msg]");
  const btns = [...box.querySelectorAll("[data-stamp]")];
  let busy = false;

  const show = (d) => {
    for (const b of btns) {
      const k = b.dataset.stamp, n = d.counts?.[k] ?? 0, on = (d.mine ?? []).includes(k);
      b.querySelector("[data-n]").textContent = n;
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.classList.toggle("is-on", on);
    }
  };

  fetch("/api/stamps?movie=" + encodeURIComponent(movie)).then((r) => r.ok ? r.json() : null).then((d) => d && show(d)).catch(() => {});

  box.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-stamp]");
    if (!b || busy) return;
    busy = true;
    msg.textContent = "";
    try {
      const res = await fetch("/api/stamps", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ movie, kind: b.dataset.stamp }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "うまく送れませんでした。時間をおいてお試しください。");
      show(d);
      if (b.classList.contains("is-on")) { b.classList.remove("pop-in"); void b.offsetWidth; b.classList.add("pop-in"); }
    } catch (err) {
      msg.textContent = err.message;
    } finally {
      busy = false;
    }
  });
})();
