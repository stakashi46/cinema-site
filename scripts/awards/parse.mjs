// 映画賞の受賞一覧（Wikipedia日本語版の表）を読み取る
import fs from "fs";
// Wikipedia の各ページの本文（wikitext）を置いたフォルダ（fetch.mjs が保存する）
const dir = process.env.AWARDS_CACHE ?? new URL("../../.awards-cache", import.meta.url).pathname;
export const clean = (s) => s
  .replace(/<ref[^>]*\/>/g, "").replace(/<ref[\s\S]*?<\/ref>/g, "")
  .replace(/\{\{(?:仮リンク|ill2|Ill2)\|([^{}]*?)\}\}/g, (_, a) => { const p = a.split("|"); const lab = p.find((x) => x.startsWith("label=")); return lab ? lab.slice(6) : p[0]; })
  .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
  .replace(/<span style="display:none">[^<]*<\/span>/g, "")
  .replace(/'''?/g, "").replace(/&nbsp;/g, " ").replace(/<[^>]+>/g, " ")
  .replace(/\{\{[^{}]*\}\}/g, "").replace(/\s+/g, " ").trim();
const boldLinks = (seg) => [...seg.matchAll(/'''\s*(\[\[[^\]]+\]\]|\{\{(?:仮リンク|ill2|Ill2)\|[^{}]*\}\})\s*'''/g)].map((m) => clean(m[1]));
export function oscar(file, kind) {
  const t = fs.readFileSync(`${dir}/${file}`, "utf8");
  const start = t.search(/==\s*(受賞と候補作一覧|受賞及び候補者一覧|各年の受賞者と候補者|受賞者と候補者|受賞者一覧)/);
  const body = t.slice(start);
  const marks = [...body.matchAll(/第(\d+)回アカデミー賞/g)];
  const out = {};
  for (let i = 0; i < marks.length; i++) {
    const n = +marks[i][1]; if (out[n]) continue;
    let j = i + 1; while (j < marks.length && +marks[j][1] === n) j++;
    const seg = body.slice(marks[i].index, j < marks.length ? marks[j].index : undefined);
    // 受賞行：背景色の行、または太字
    const rows = seg.split(/\n\|-/);
    const win = [];
    for (const r of rows) {
      if (kind === "director") { const m = r.match(/'''\s*(\[\[[^\]]+\]\]|\{\{[^{}]*\}\})\s*'''[^\n]*?『([^』]*)』/); if (m) win.push({ person: clean(m[1]), title: clean(m[2]) }); }
      else if (kind === "picture") { const b = boldLinks(r); if (b.length && /FAEB86/.test(r)) win.push({ title: b[0] }); }
      else { if (/FAEB86/.test(r)) { const b = boldLinks(r); if (b.length >= 2) win.push({ person: b[0], title: b[1] }); else if (b.length === 1) win.push({ person: null, title: b[0] }); } }
    }
    out[n] = win;
  }
  return out;
}
export function japan(file, kind) {
  const t = fs.readFileSync(`${dir}/${file}`, "utf8");
  const body = t.slice(t.search(/==\s*受賞作品の一覧/));
  const marks = [...body.matchAll(/第(\d+)回日本アカデミー賞/g)];
  const out = {};
  for (let i = 0; i < marks.length; i++) {
    const n = +marks[i][1]; if (out[n]) continue;
    let j = i + 1; while (j < marks.length && +marks[j][1] === n) j++;
    const seg = body.slice(marks[i].index, j < marks.length ? marks[j].index : undefined);
    const rows = seg.split(/\n\|-/).filter((r) => /FAEB86/.test(r));
    if (kind === "picture") { const r = rows[0]; if (!r) { out[n] = []; continue; } const cells = r.split(/\n\|/).slice(1); out[n] = [{ title: clean(cells[0] ?? ""), person: clean(cells[2] ?? "") }]; continue; }
    const res = [];
    let cur = null;
    for (const r of rows) {
      const b = [...r.matchAll(/'''\s*(\[\[[^\]]+\]\]|\{\{[^{}]*\}\}|[^'\n]+?)\s*'''/g)].map((m) => clean(m[1])).filter((x) => !/^\d{4}年$/.test(x));
      const cells = r.split(/\n\|/).slice(1).filter((c) => !/^\s*rowspan="\d+"\|'''\[\[\d{4}年の映画/.test(c));
      const personCell = cells.length >= (kind === "director" ? 2 : 3);
      if (personCell) { cur = { person: b[0], titles: [b[1]] }; res.push(cur); }
      else if (cur) cur.titles.push(b[0]);
    }
    out[n] = res;
  }
  return out;
}
export function festival(file) {
  const t = fs.readFileSync(`${dir}/${file}`, "utf8");
  const out = {};
  let last = null;
  for (const r of t.split(/\n\|-/)) {
    const y = r.match(/\|\s*(?:label=)?(\d{4})年\s*(?:\]\]|\}\})/);
    let after;
    if (y) { last = y[1]; after = r.slice(y.index + y[0].length); }
    else if (last && /^[^\n]*\n\|/.test(r)) after = r;
    else continue;
    const year = y ? y[1] : last;
    const cells = after.split(/\|\||\n\|/).map((c) => c.replace(/^[^|\[{]*?\|(?!\|)/, (m) => /style|rowspan|colspan|align/.test(m) ? "" : m));
    out[year] = (out[year] ?? []).concat([cells.map((c) => c.trim()).filter((c) => c !== "")]);
    if (/\n\|\}/.test(r)) last = null;
  }
  return out;
}
