// カード用の短い作品名。サブタイトルを省き、それでも長いものは「…」で切る（作品ページでは正式な題名を出す）
const JP = /[぀-ヿ㐀-鿿ｦ-ﾟ々〆ヶ]/;
const BR = /^[〜～\-－(（【].*[〜～\-－)）】]$/;
const PRE = /^(劇場版\s*|映画(?=\s|クレヨンしんちゃん|ドラえもん))\s*/;
const len = (s) => [...s].length;
const cut = (s, n) => (len(s) > n ? [...s].slice(0, n - 1).join("").trim() + "…" : s);
function segs(t) {
  const out = [];
  // 「-ナルト-」「-命の奪還-」のような、ハイフンではさんだ副題は区切りとして扱う
  t = t.replace(/\s+-[^-\s][^-]*-(?=\s|$)/g, "／");
  // 「：」は、前が短い（「ミッション：インポッシブル」など）ときは題名の一部とみなして区切らない
  const parts = t.split(/\s*[／/]\s*|　|\s+[-–－]\s+|\s*(?=[〜～（(])|(?<=[^\s：:]{6,})\s*[：:]\s*|[：:]\s+/);
  for (let part of parts) {
    part = (part ?? "").trim();
    if (!part) continue;
    // 半角スペースは、日本語と英字のさかい目か、日本語どうしのあいだだけで区切る
    let cur = "";
    for (const w of part.split(" ")) {
      if (cur && (JP.test(cur.slice(-1)) || JP.test(w[0]))) { out.push(cur); cur = w; }
      else cur = cur ? `${cur} ${w}` : w;
    }
    if (cur) out.push(cur);
  }
  return out.filter((s) => !BR.test(s));
}
const mainKey = (t) => segs(String(t).replace(PRE, ""))[0] || t;
// 同じ題名で始まる作品が2本以上あれば「シリーズ」とみなし、サブタイトルも残す
export function franchiseSet(titles) {
  const c = new Map();
  for (const t of titles) { const k = mainKey(t); c.set(k, (c.get(k) || 0) + 1); }
  return new Set([...c].filter(([, n]) => n >= 2).map(([k]) => k));
}
export function shortTitle(t, franchise = new Set()) {
  t = String(t ?? "");
  if (len(t) <= 14) return t;
  const base = t.replace(PRE, "");
  const s = segs(base);
  if (s.length <= 1) return cut(base, JP.test(base) ? 18 : 24);
  const main = s[0].replace(/\s+THE MOVIE$/i, "");
  if (franchise.has(s[0])) {
    const rest = s.slice(1).reverse().find((x) => JP.test(x)) || s[s.length - 1];
    return cut(`${main} ${rest}`, 22);
  }
  return cut(main, JP.test(main) ? 18 : 24);
}
