// Wikipedia日本語版から、映画賞の受賞一覧ページの本文（wikitext）を取ってくる
import fs from "fs";
export const PAGES = [
  "アカデミー作品賞", "アカデミー監督賞", "アカデミー主演男優賞", "アカデミー主演女優賞",
  "パルム・ドール", "カンヌ国際映画祭 グランプリ", "カンヌ国際映画祭 監督賞", "カンヌ国際映画祭 男優賞", "カンヌ国際映画祭 女優賞",
  "金獅子賞", "ヴェネツィア国際映画祭 審査員大賞", "銀獅子賞", "ヴェネツィア国際映画祭 男優賞", "ヴェネツィア国際映画祭 女優賞",
  "金熊賞", "銀熊賞 (審査員グランプリ)", "銀熊賞 (監督賞)", "銀熊賞 (男優賞)", "銀熊賞 (女優賞)",
  "日本アカデミー賞作品賞", "日本アカデミー賞監督賞", "日本アカデミー賞主演男優賞", "日本アカデミー賞主演女優賞",
];
const dir = process.env.AWARDS_CACHE ?? new URL("../../.awards-cache", import.meta.url).pathname;
fs.mkdirSync(dir, { recursive: true });
const UA = "ScreenSearchBox/1.0 (https://cinema-site.stakashi46.workers.dev)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const title of PAGES) {
  let text = "";
  for (let i = 0; i < 5 && !text; i++) {
    if (i) await sleep(10000 * i);
    try {
      const res = await fetch(`https://ja.wikipedia.org/w/index.php?action=raw&title=${encodeURIComponent(title)}`, { headers: { "user-agent": UA } });
      const body = await res.text();
      if (res.ok && body.length > 5000 && !body.startsWith("<!DOCTYPE")) text = body;
    } catch (e) { console.error(title, e.message); }
  }
  if (!text) { console.error(`取得できませんでした：${title}`); process.exit(1); }
  fs.writeFileSync(`${dir}/${title}.txt`, text);
  console.log(title, text.length);
  await sleep(2000);
}
