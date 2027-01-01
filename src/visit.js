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

  const toast = (st, before) => {
    const r = rankOf(st.days), up = before && rankOf(before)[0] !== r[0];
    const el = document.createElement("div");
    el.className = "visit-toast";
    el.setAttribute("role", "status");
    el.innerHTML = `<p class="vt-say">店員「${r[2]}」</p><p class="vt-line"><b>来店スタンプ ${st.days}日目</b>${up ? `<span class="vt-up">ランクアップ！「${r[1]}」になりました</span>` : `<span>${r[1]}</span>`}</p><a href="/my.html#member">会員証を見る ›</a><button type="button" aria-label="閉じる">×</button>`;
    document.body.appendChild(el);
    const close = () => { el.classList.add("out"); setTimeout(() => el.remove(), 400); };
    el.querySelector("button").addEventListener("click", close);
    setTimeout(close, up ? 9000 : 5000);
  };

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
