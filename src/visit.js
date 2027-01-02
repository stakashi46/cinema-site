// 来店スタンプ：1日1回、サイトを開くとスタンプが1個たまる（日本時間0時で次の日）。
// 記録はマイ棚と同じ引き継ぎコードで、サーバーに保存する。押した日は店員があいさつする。
(() => {
  const KEY = "ssb-my-code", DAY = "ssb-visit-day", STATE = "ssb-visit-state";
  const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const RANKS = [
    [1, "新規のお客さん", "いらっしゃいませ！ 来店スタンプを押しておきますね。"],
    [5, "顔なじみ", "お、また来てくれましたね。いつもありがとうございます。"],
    [15, "常連客", "いらっしゃい、いつものですか？ 常連さんの棚も作れますよ。"],
    [30, "ゴールド会員", "ゴールド会員さま、お待ちしてました。今日は何を借ります？"],
    [60, "映画番長", "番長、おつかれさまです！ 新作、入ってますよ。"],
    [100, "伝説の常連", "……伝説の常連さんだ。店じゅうがざわついています。"],
  ];
  const rankOf = (days) => RANKS.filter((r) => days >= r[0]).pop() || RANKS[0];
  const get = (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* 保存できない環境 */ } };
  const today = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  const valid = (c) => /^[A-HJ-NP-Z2-9]{16}$/.test(c);
  const code = () => {
    let c = get(KEY);
    if (!valid(c)) {
      const r = new Uint32Array(16);
      crypto.getRandomValues(r);
      c = Array.from(r, (n) => ABC[n % ABC.length]).join("");
      set(KEY, c);
    }
    return c;
  };
  const send = (body) => fetch("/api/visits", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: code(), ...body }) })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const save = (st) => { if (st && Number.isFinite(st.days)) { set(STATE, JSON.stringify(st)); document.dispatchEvent(new CustomEvent("ssb-visit", { detail: st })); } return st; };

  // ---------- ハンコを押す演出 ----------
  // 店員がハンコに「はぁ〜っ」と息をかけ、ためて、ためて……ドンッ！ と押す。たまに失敗してもう一度押す。
  const MOODS = [
    { pre: "はぁ〜っ", after: "", extra: "" },
    { pre: "念を込めて…", after: "", extra: "" },
    { pre: "せーのっ", after: "", extra: "" },
    { pre: "はぁ〜っ", after: "……ちょっと曲がりました。味です。", extra: "crooked" },
    { pre: "本日も…", after: "", extra: "" },
    { pre: "いきます", after: "あっ、空振り。……もう一回！", extra: "miss" },
  ];
  const sealSvg = (days, gold) => `<svg viewBox="0 0 120 120" aria-hidden="true"><defs><filter id="vt-rough"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="${days % 9}"/><feDisplacementMap in="SourceGraphic" scale="4"/></filter></defs>
    <g filter="url(#vt-rough)" fill="none" stroke="${gold ? "#c99a1b" : "#c8202f"}" stroke-width="5"><circle cx="60" cy="60" r="52"/><circle cx="60" cy="60" r="43" stroke-width="2"/></g>
    <g filter="url(#vt-rough)" fill="${gold ? "#c99a1b" : "#c8202f"}" font-family="'Dela Gothic One','Hiragino Sans',sans-serif" text-anchor="middle">
      <text x="60" y="38" font-size="12">来店</text><text x="60" y="76" font-size="${days >= 100 ? 30 : 36}">${days}</text><text x="60" y="97" font-size="12">日目</text></g></svg>`;
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const toast = (st, before, demo = false) => {
    document.querySelector(".visit-toast")?.remove();
    const r = rankOf(st.days), up = before && rankOf(before)[0] !== r[0];
    const mood = MOODS[Math.floor(Math.random() * MOODS.length)];
    const el = document.createElement("div");
    el.className = `visit-toast vt-anim${up ? " is-up" : ""}${mood.extra ? ` is-${mood.extra}` : ""}`;
    el.setAttribute("role", "status");
    el.innerHTML = `
      <div class="vt-stage" aria-hidden="true">
        <div class="vt-card"><span class="vt-card-title">S.S.B 来店カード</span><span class="vt-card-lines"></span></div>
        <div class="vt-mark">${sealSvg(st.days, up)}</div>
        <div class="vt-hanko"><span class="vt-knob"></span><span class="vt-neck"></span><span class="vt-face"></span></div>
        <span class="vt-breath">${mood.pre}</span>
        <span class="vt-boom">${up ? "ドドンッ!!" : "ドンッ!"}</span>
        <span class="vt-puff vt-puff-l"></span><span class="vt-puff vt-puff-r"></span>
        ${up ? `<span class="vt-confetti">${"<i></i>".repeat(14)}</span>` : ""}
      </div>
      <div class="vt-text">
        <p class="vt-say">店員「${mood.after || r[2]}」</p>
        <p class="vt-line"><b>来店スタンプ ${st.days}日目</b>${up ? `<span class="vt-up">ランクアップ！「${r[1]}」になりました</span>` : `<span>${r[1]}</span>`}</p>
        <a href="/my.html#member">会員証を見る ›</a>${demo ? ` <button type="button" class="vt-again">もう一回押してもらう</button>` : ""}
      </div>
      <button type="button" class="vt-close" aria-label="閉じる">×</button>`;
    document.body.appendChild(el);
    if (reduce()) el.classList.add("vt-static");
    const close = () => { el.classList.add("out"); setTimeout(() => el.remove(), 400); };
    el.querySelector(".vt-close").addEventListener("click", close);
    el.querySelector(".vt-again")?.addEventListener("click", () => toast({ ...st, days: st.days + 1 }, demo && (st.days + 1) % 5 === 0 ? st.days : 0, true));
    // 押した瞬間：画面を少しゆらす
    const slamAt = reduce() ? 0 : mood.extra === "miss" ? 2900 : 1750;
    if (!reduce()) setTimeout(() => { document.documentElement.classList.add("vt-shake"); setTimeout(() => document.documentElement.classList.remove("vt-shake"), 380); }, slamAt);
    if (!demo) setTimeout(close, (up ? 11000 : 7500) + slamAt);
  };
  // 演出の確認用：URL の最後に #stamp-demo をつけて開くと、スタンプは増やさずに演出だけ見られる
  if (location.hash === "#stamp-demo") addEventListener("load", () => toast({ days: 14 }, 0, true));

  window.ssbVisit = {
    rankOf, RANKS,
    state: () => { try { return JSON.parse(get(STATE) || "null"); } catch { return null; } },
    refresh: () => send({ stamp: false }).then(save),
    gold: () => send({ quiz: true }).then(save),
  };
  // 管理画面では押さない
  if (/^\/admin/.test(location.pathname)) return;
  if (get(DAY) === today()) return;
  const before = window.ssbVisit.state()?.days || 0;
  send({}).then((st) => {
    if (!st || !Number.isFinite(st.days) || st.days < 1) return;
    set(DAY, st.today || today());
    save(st);
    if (st.days > before || !before) toast(st, before);
  });
})();
