// 映画カルト度 認定クイズ（/quiz.html）
// 問題は /quiz.json から20問もらい、答え合わせはこのページの中で行います。
// 最後に認定証の画像（1080×1080）を作り、シェア・保存できるようにします。
(function () {
  var root = document.querySelector("[data-quiz]");
  if (!root) return;
  var $ = function (s) { return root.querySelector(s); };
  var RANKS = window.SSB_QUIZ_RANKS || [];
  var LEVEL = { 1: "やさしい", 2: "ふつう", 3: "むずかしい", 4: "とてもむずかしい" };
  var qs = [], i = 0, score = 0, log = [];

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function show(part) {
    $("[data-quiz-start]").hidden = part !== "start";
    $("[data-quiz-play]").hidden = part !== "play";
    $("[data-quiz-result]").hidden = part !== "result";
    root.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function start() {
    var msg = $("[data-quiz-msg]"), btn = $("[data-quiz-go]");
    msg.textContent = "問題を用意しています…"; btn.disabled = true;
    fetch("/quiz.json", { cache: "no-store" }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) {
      qs = d.questions || []; i = 0; score = 0; log = [];
      if (!qs.length) throw 0;
      msg.textContent = ""; btn.disabled = false;
      show("play"); render();
    }).catch(function () { msg.textContent = "問題を読み込めませんでした。時間をおいてもう一度お試しください。"; btn.disabled = false; });
  }

  function render() {
    var q = qs[i];
    $("[data-quiz-count]").textContent = "第" + (i + 1) + "問 ／ " + qs.length;
    $("[data-quiz-level]").textContent = LEVEL[q.level] || "";
    $("[data-quiz-level]").dataset.level = q.level;
    $("[data-quiz-score]").textContent = "正解 " + score;
    $("[data-quiz-bar]").style.width = (i / qs.length * 100) + "%";
    var fig = $("[data-quiz-photo]");
    if (q.photo) {
      $("[data-quiz-img]").src = q.photo.src;
      var cap = $("[data-quiz-credit]"); cap.textContent = "";
      cap.appendChild(document.createTextNode("写真："));
      var a = el("a", "", "ウィキメディア・コモンズ"); a.href = q.photo.page; a.target = "_blank"; a.rel = "noopener";
      cap.appendChild(a);
      var info = [q.photo.artist, q.photo.license].filter(Boolean).join("／");
      if (info) cap.appendChild(document.createTextNode("（" + info + "）"));
      fig.hidden = false;
    } else { fig.hidden = true; $("[data-quiz-img]").removeAttribute("src"); }
    var vw = $("[data-quiz-video]"), vb = $("[data-quiz-vbox]");
    vb.textContent = "";
    if (q.video) {
      var btn = el("button", "yt-lite"); btn.type = "button"; btn.setAttribute("aria-label", "予告編を再生");
      // サムネイルには題名が写っていることが多いので出さない（答えがわかってしまうため）
      btn.classList.add("quiz-vplay");
      btn.appendChild(el("span", "yt-play"));
      var lab = el("span", "quiz-vlabel"); lab.textContent = "タップして予告編を再生"; btn.appendChild(lab);
      btn.addEventListener("click", function () {
        var f = document.createElement("iframe");
        f.src = "https://www.youtube-nocookie.com/embed/" + q.video.id + "?autoplay=1&rel=0" + (q.video.start ? "&start=" + q.video.start : "") + (q.video.end ? "&end=" + q.video.end : "");
        f.title = "予告編"; f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen"; f.allowFullscreen = true;
        f.referrerPolicy = "strict-origin-when-cross-origin";
        btn.replaceWith(f);
      });
      vb.appendChild(btn);
      var secs = q.video.end ? (q.video.end - (q.video.start || 0)) : 0;
      $("[data-quiz-vcredit]").textContent = (secs ? "予告編の一部（約" + secs + "秒）／" : "") + "動画：YouTube（" + q.video.channel + "）";
      vw.hidden = false;
    } else vw.hidden = true;
    $("[data-quiz-q]").textContent = q.q;
    var box = $("[data-quiz-choices]"); box.textContent = "";
    q.choices.forEach(function (c, k) {
      var b = el("button", "quiz-choice"); b.type = "button";
      b.appendChild(el("span", "quiz-mark", "ABCD"[k]));
      b.appendChild(el("span", "", c));
      b.addEventListener("click", function () { answer(c, b); });
      box.appendChild(b);
    });
    $("[data-quiz-feedback]").textContent = "";
    $("[data-quiz-next]").hidden = true;
  }

  function answer(c, btn) {
    var q = qs[i], ok = c === q.answer;
    if (ok) score++;
    log.push({ q: q, pick: c, ok: ok });
    root.querySelectorAll(".quiz-choice").forEach(function (b) {
      b.disabled = true;
      var t = b.lastChild.textContent;
      if (t === q.answer) b.classList.add("is-right");
      else if (b === btn) b.classList.add("is-wrong");
    });
    var fb = $("[data-quiz-feedback]"); fb.textContent = "";
    fb.appendChild(el("p", ok ? "quiz-ok" : "quiz-ng", ok ? "正解！" : "ざんねん… 正解は「" + q.answer + "」"));
    if (q.explain) fb.appendChild(el("p", "hint", q.explain));
    if (q.film) {
      var p = el("p", "hint"), a = el("a", "", "『" + q.film.title + "』（" + q.film.year + "年）の作品ページへ");
      a.href = "/movies/" + q.film.slug + ".html"; a.target = "_blank"; p.appendChild(a); fb.appendChild(p);
    }
    $("[data-quiz-score]").textContent = "正解 " + score;
    var next = $("[data-quiz-next]");
    next.textContent = i + 1 < qs.length ? "次の問題へ" : "結果を見る";
    next.hidden = false; next.focus({ preventScroll: true });
  }

  function rankOf(n) { var r = RANKS[0]; RANKS.forEach(function (x) { if (n >= x[0]) r = x; }); return r; }

  // ---------- 認定証の画像 ----------
  function drawCert(rank) {
    var cv = $("[data-quiz-cert]"), g = cv.getContext("2d"), W = 1080, H = 1080;
    g.fillStyle = "#14101f"; g.fillRect(0, 0, W, H);
    g.strokeStyle = "#f6d743"; g.lineWidth = 14; g.strokeRect(40, 40, W - 80, H - 80);
    g.strokeStyle = "#ff4f9a"; g.lineWidth = 4; g.strokeRect(70, 70, W - 140, H - 140);
    // フィルムの穴
    g.fillStyle = "#3fd0c9";
    for (var x = 110; x < W - 100; x += 70) { g.fillRect(x, 92, 34, 22); g.fillRect(x, H - 114, 34, 22); }
    g.textAlign = "center"; g.textBaseline = "middle";
    var font = '"Dela Gothic One","Hiragino Sans","Yu Gothic",sans-serif';
    g.fillStyle = "#f6d743"; g.font = "44px " + font; g.fillText("映画カルト度 認定証", W / 2, 210);
    g.fillStyle = "#ffffff"; g.font = "40px " + font; g.fillText("あなたは", W / 2, 330);
    var name = rank[1], size = 120;
    g.font = size + "px " + font;
    while (g.measureText(name).width > W - 220 && size > 60) { size -= 6; g.font = size + "px " + font; }
    g.fillStyle = "#ff4f9a"; g.fillText(name, W / 2 + 5, 475 + 5);
    g.fillStyle = "#ffffff"; g.fillText(name, W / 2, 475);
    g.font = "40px " + font; g.fillText("に認定されました", W / 2, 610);
    g.fillStyle = "#3fd0c9"; g.font = "64px " + font; g.fillText(score + " / " + qs.length + " 問正解", W / 2, 740);
    var d = new Date();
    g.fillStyle = "#cfc8e6"; g.font = '30px "Zen Kaku Gothic New","Hiragino Sans",sans-serif';
    g.fillText(d.getFullYear() + "年" + (d.getMonth() + 1) + "月" + d.getDate() + "日", W / 2, 840);
    g.fillStyle = "#f6d743"; g.font = "38px " + font; g.fillText("Screen Search Box", W / 2, 920);
  }

  function finish() {
    var r = rankOf(score);
    show("result");
    $("[data-quiz-result-text]").textContent = r[2];
    var draw = function () { drawCert(r); };
    if (document.fonts && document.fonts.load) document.fonts.load('40px "Dela Gothic One"').then(draw, draw); else draw();
    var text = "映画カルト度クイズで「" + r[1] + "」に認定されました！（" + score + "/" + qs.length + "問正解）\n#SSB映画クイズ";
    $("[data-quiz-x]").href = "https://x.com/intent/post?text=" + encodeURIComponent(text) + "&url=" + encodeURIComponent(location.origin + "/quiz.html");
    var ol = $("[data-quiz-review]"); ol.textContent = "";
    log.forEach(function (x) {
      var li = el("li", x.ok ? "is-right" : "is-wrong");
      li.appendChild(el("span", "quiz-rv-q", x.q.q));
      li.appendChild(el("span", "quiz-rv-a", (x.ok ? "○ " : "× ") + "正解：" + x.q.answer + (x.ok ? "" : "（あなたの答え：" + x.pick + "）")));
      ol.appendChild(li);
    });
    root.dataset.shareText = text;
  }

  function blob(cb) { $("[data-quiz-cert]").toBlob(cb, "image/png"); }
  $("[data-quiz-save]").addEventListener("click", function () {
    blob(function (b) { var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "ssb-quiz.png"; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000); });
  });
  $("[data-quiz-share]").addEventListener("click", function () {
    blob(function (b) {
      var file = new File([b], "ssb-quiz.png", { type: "image/png" });
      var data = { files: [file], text: root.dataset.shareText + "\n" + location.origin + "/quiz.html" };
      if (navigator.canShare && navigator.canShare(data)) navigator.share(data).catch(function () {});
      else $("[data-quiz-save]").click();
    });
  });
  $("[data-quiz-go]").addEventListener("click", start);
  $("[data-quiz-again]").addEventListener("click", function () { show("start"); start(); });
  $("[data-quiz-next]").addEventListener("click", function () { i++; if (i < qs.length) render(); else finish(); });
})();
