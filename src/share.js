// シェアボタン（どのページでも使う）
// サーバーが書いた <div data-share data-share-url data-share-text> の中の
// 「シェア…」（スマホの共有メニュー）と「リンクをコピー」を動かす。X・LINE・Facebook はふつうのリンク。
// window.ssbShare.barHtml(text, url) … JS で作る場所（推しポップなど）用に、同じボタンのHTMLを返す
// window.ssbShare.native({ text, url, files }) … 共有メニューを開く（使えないときは false）
(() => {
  const root = document.documentElement;
  if (navigator.share) root.classList.add("can-share");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const enc = encodeURIComponent;

  const barHtml = (text, url, label = "シェア") => `<div class="share-bar" data-share data-share-url="${esc(url)}" data-share-text="${esc(text)}">
    <span class="share-label">${esc(label)}</span>
    <button type="button" class="share-btn share-native" data-share-native>共有…</button>
    <a class="share-btn share-x" href="https://x.com/intent/post?text=${enc(text)}&amp;url=${enc(url)}" target="_blank" rel="noopener">X</a>
    <a class="share-btn share-line" href="https://social-plugins.line.me/lineit/share?url=${enc(url)}&amp;text=${enc(text)}" target="_blank" rel="noopener">LINE</a>
    <a class="share-btn share-fb" href="https://www.facebook.com/sharer/sharer.php?u=${enc(url)}" target="_blank" rel="noopener">Facebook</a>
    <button type="button" class="share-btn share-copy" data-share-copy>リンクをコピー</button>
  </div>`;

  const native = async ({ text, url, files }) => {
    if (!navigator.share) return false;
    const data = { text, url };
    if (files && files.length) {
      if (!(navigator.canShare && navigator.canShare({ files }))) return false;
      data.files = files;
    }
    try { await navigator.share(data); } catch (e) { /* 閉じただけのときも何もしない */ }
    return true;
  };

  const copy = async (s, btn) => {
    const old = btn.textContent;
    try { await navigator.clipboard.writeText(s); btn.textContent = "コピーしました"; }
    catch (e) { window.prompt("このリンクをコピーしてください", s); }
    setTimeout(() => (btn.textContent = old), 2000);
  };

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-share-native],[data-share-copy]");
    if (!b) return;
    const box = b.closest("[data-share]");
    if (!box) return;
    const url = box.dataset.shareUrl, text = box.dataset.shareText;
    if (b.matches("[data-share-copy]")) copy(url, b);
    else native({ text, url });
  });

  window.ssbShare = { barHtml, native, copy };
})();

// 10本特集の横スクロール：‹ › ボタンでカード1枚分ずつ動かす
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-pick-nav]");
  if (!b) return;
  const list = b.closest(".pick-swipe")?.nextElementSibling;
  const card = list?.querySelector(".pick-item");
  if (card) list.scrollBy({ left: Number(b.dataset.pickNav) * (card.offsetWidth + 14), behavior: "smooth" });
});

// トップ「いま語られている作品」：並べ方の切り替え（書き込みが多い順／「観た」が多い順）
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-trend-tab]");
  if (!t) return;
  const box = t.closest("[data-trend]");
  box.querySelectorAll("[data-trend-tab]").forEach((b) => b.setAttribute("aria-pressed", String(b === t)));
  box.querySelectorAll("[data-trend-panel]").forEach((p) => { p.hidden = p.dataset.trendPanel !== t.dataset.trendTab; });
});
