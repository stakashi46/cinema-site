// 作品カードを裏返す（レンタルビデオのパッケージを手に取って裏を見るイメージ）
// マウスがある端末では、カードに乗せると裏返ります（CSSで動きます）。
// スマホなどでは、ポスターを1回タップすると裏返り、もう一度タップすると作品ページを開きます。
(() => {
  const touch = window.matchMedia("(hover: none)");
  document.addEventListener("click", (ev) => {
    if (!touch.matches) return;
    const flip = ev.target.closest(".card .flip");
    if (!flip) return;
    const card = flip.closest(".card");
    if (card.classList.contains("is-flipped")) return; // 裏面のタップは、そのまま作品ページへ
    ev.preventDefault();
    document.querySelectorAll(".card.is-flipped").forEach((c) => c.classList.remove("is-flipped"));
    card.classList.add("is-flipped");
  });
})();
