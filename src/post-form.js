// 投稿フォーム
// 写真はブラウザの中で縮小してから送ります（長い辺 1600px・JPEG）。
// 縮小のときに描き直すので、写真に含まれる撮影位置（GPS）などの情報は自動で取り除かれます。
(() => {
  const form = document.getElementById("post-form");
  if (!form) return;
  const $ = (id) => document.getElementById(id);
  const MAX_SIDE = 1600;

  // URL の ?movie=slug&kind=location で初期値を入れる
  const params = new URLSearchParams(location.search);
  if (params.get("movie") && form.movie.querySelector(`option[value="${CSS.escape(params.get("movie"))}"]`)) form.movie.value = params.get("movie");
  if (["trivia", "location", "theater", "link"].includes(params.get("kind"))) form.kind.value = params.get("kind");

  // 種類ごとに入力欄の見出しを切り替える
  const LABELS = {
    trivia: { title: null, body: "Fun fact（雑学）", ph: "例：主人公の部屋に貼ってあるポスターは、監督の前作のものです。" },
    location: { title: "ロケ地の名前", area: "場所（都道府県・市区町村など）", body: "どの場面で使われた場所か、行ってみた感想など", ph: "例：冒頭の坂道のシーンで使われた場所です。実際に行くと、映画とほぼ同じ景色が見られました。" },
    theater: { title: "映画館の名前", area: "場所（都道府県・市区町村など）", body: "この映画館のおすすめポイント", ph: "例：座席がゆったりしていて、音響がとても良い映画館です。レトロな看板も見どころです。" },
    link: { title: "リンク先の題名", titlePh: "例：監督インタビュー（撮影の裏話）", body: "どんなページか、どこがおすすめか", ph: "例：監督が冒頭の長回しの撮り方を語っているインタビューです。観たあとに読むと、あの場面がもっと面白くなります。" },
  };
  const URL_TEXT = {
    link: ["紹介するページのURL", "インタビュー、予告編、解説、ロケ地紹介など、この映画をもっと楽しめるページを教えてください。"],
    other: ["参考にしたページのURL（任意）", "情報のもとになった記事などがあれば入れてください。"],
  };
  const update = () => {
    const kind = form.kind.value;
    const L = LABELS[kind];
    $("place-fields").hidden = !L.title;
    form.title.required = !!L.title;
    if (L.title) {
      $("title-label").textContent = L.title;
      form.title.placeholder = L.titlePh || "";
      // リンクには「場所」の欄は使わない
      form.area.closest(".field").hidden = !L.area;
      if (L.area) $("area-label").textContent = L.area;
    }
    const [urlLabel, urlHint] = URL_TEXT[kind === "link" ? "link" : "other"];
    $("url-label").textContent = urlLabel;
    $("url-hint").textContent = urlHint;
    form.url.required = kind === "link";
    $("body-label").textContent = L.body;
    form.body.placeholder = L.ph;
    // 雑学は作品の指定が必須
    form.movie.querySelector('option[value="general"]').disabled = kind === "trivia";
    if (kind === "trivia" && form.movie.value === "general") form.movie.value = "";
  };
  form.querySelectorAll('input[name="kind"]').forEach((r) => r.addEventListener("change", update));
  update();

  // 文字数
  const counter = $("body-count");
  const count = () => {
    const quote = !!form.photo.files[0] && form.photo_kind.value === "quote";
    counter.textContent = `${form.body.value.length} / 1000${quote ? "（引用のときは100文字以上）" : ""}`;
  };
  form.body.addEventListener("input", count);
  count();

  // 写真の種類（自分で撮影／引用）
  const kindBox = form.querySelector("[data-photo-kind]");
  const ownBox = form.querySelector("[data-own-box]");
  const quoteBox = form.querySelector("[data-quote-box]");
  const updatePhotoKind = () => {
    const has = !!form.photo.files[0];
    const quote = form.photo_kind.value === "quote";
    kindBox.hidden = !has;
    ownBox.hidden = !has || quote;
    quoteBox.hidden = !has || !quote;
    form.photo_own_ok.required = has && !quote;
    form.photo_source.required = has && quote;
    form.quote_ok.required = has && quote;
    form.body.minLength = has && quote ? 100 : 0;
    count();
  };
  form.querySelectorAll('input[name="photo_kind"]').forEach((r) => r.addEventListener("change", updatePhotoKind));
  form.photo.addEventListener("change", updatePhotoKind);

  // 写真の縮小とプレビュー
  let photoBlob = null;
  const preview = $("photo-preview");
  const photoMsg = $("photo-msg");
  async function shrink(file) {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    for (const q of [0.85, 0.75, 0.6]) {
      const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", q));
      if (blob && blob.size <= 1_400_000) return blob;
    }
    throw new Error("写真のサイズを小さくできませんでした。別の写真でお試しください。");
  }
  form.photo.addEventListener("change", async () => {
    photoBlob = null;
    preview.hidden = true;
    photoMsg.textContent = "";
    const file = form.photo.files[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      photoMsg.textContent = "画像ファイルを選んでください。";
      form.photo.value = "";
      return;
    }
    photoMsg.textContent = "写真を準備しています…";
    try {
      photoBlob = await shrink(file);
      preview.src = URL.createObjectURL(photoBlob);
      preview.hidden = false;
      $("photo-clear").hidden = false;
      photoMsg.textContent = `送信用に縮小しました（${Math.round(photoBlob.size / 1024)}KB）。撮影位置などの情報は取り除かれます。`;
    } catch (e) {
      photoMsg.textContent = e.message || "この写真は読み込めませんでした。JPEG か PNG の写真でお試しください。";
      form.photo.value = "";
    }
  });
  $("photo-clear").addEventListener("click", () => {
    form.photo.value = "";
    photoBlob = null;
    preview.hidden = true;
    photoMsg.textContent = "";
    $("photo-clear").hidden = true;
    updatePhotoKind();
  });

  // 送信
  const result = $("post-result");
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    result.hidden = true;
    result.className = "notice";
    if (!form.reportValidity()) return;
    if (form.photo.files[0] && !photoBlob) {
      result.textContent = "写真の準備が終わるまで少し待ってから、もう一度送信してください。";
      result.hidden = false;
      return;
    }
    const data = new FormData(form);
    data.delete("photo");
    if (photoBlob) data.append("photo", photoBlob, "photo.jpg");
    const btn = $("post-submit");
    btn.disabled = true;
    btn.textContent = "送信しています…";
    try {
      const res = await fetch("/api/posts", { method: "POST", body: data });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "送信できませんでした。時間をおいてもう一度お試しください。");
      form.reset();
      photoBlob = null;
      preview.hidden = true;
      photoMsg.textContent = "";
      $("photo-clear").hidden = true;
      update();
      updatePhotoKind();
      result.className = "notice notice-ok";
      result.textContent = "投稿を受け付けました。ありがとうございます！ 管理人が内容を確認してから公開します（数日かかることがあります）。";
    } catch (e) {
      result.className = "notice notice-error";
      result.textContent = e.message.includes("fetch") ? "通信できませんでした。電波の良い場所でもう一度お試しください。" : e.message;
    } finally {
      result.hidden = false;
      result.scrollIntoView({ behavior: "smooth", block: "center" });
      btn.disabled = false;
      btn.textContent = "投稿する";
    }
  });
})();
