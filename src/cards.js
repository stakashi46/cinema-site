// 作品カードを裏返す（レンタルビデオのパッケージを手に取って裏を見るイメージ）
// マウスがある端末では、カードに乗せると裏返ります（CSSで動きます）。
// スマホなどでは：ポスターをタップ → 裏返る。裏面の「作品ページへ ›」→ 作品ページを開く。
// 裏面のほかの場所や、カードの外をタップ → 表に戻る。
(() => {
  const touch = window.matchMedia("(hover: none)");
  const flipBackAll = (except) =>
    document.querySelectorAll(".card.is-flipped").forEach((c) => c !== except && c.classList.remove("is-flipped"));
  document.addEventListener("click", (ev) => {
    if (!touch.matches) return;
    const flip = ev.target.closest(".card .flip");
    if (!flip) { flipBackAll(); return; } // カードの外：表に戻す（題名などのリンクはそのまま動く）
    const card = flip.closest(".card");
    if (card.classList.contains("is-flipped")) {
      if (ev.target.closest(".pkg-go")) return; // 「作品ページへ」はそのまま移動
      ev.preventDefault();
      card.classList.remove("is-flipped");
      return;
    }
    ev.preventDefault();
    flipBackAll(card);
    card.classList.add("is-flipped");
  });
  // 作品ページから「戻る」で帰ってきたとき、裏返ったままにしない
  window.addEventListener("pageshow", () => flipBackAll());
})();
