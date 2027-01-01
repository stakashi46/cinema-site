// 映画クイズ（/quiz.html）
// 「今日の5問」（/quiz.json?daily=1：日付で決まる、1日1回）と「認定クイズ」（/quiz.json：10問）の2つ。
// 1問ごとに制限時間があり、早く答えるほどボーナス、続けて正解するとコンボの点が入ります。
// 認定クイズは最後に認定証の画像（1080×1080）を作ります。今日の5問は絵文字の結果をシェアできます。
(function () {
  var root = document.querySelector("[data-quiz]");
  if (!root) return;
  var $ = function (s) { return root.querySelector(s); };
  var RANKS = window.SSB_QUIZ_RANKS || [];
  var LEVEL = { 1: "やさしい", 2: "ふつう", 3: "むずかしい" };
  var mode = "cert", qs = [], i = 0, points = 0, correct = 0, combo = 0, maxCombo = 0, log = [];
  var timer = null, t0 = 0, limit = 15000, answered = false, date = "";

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function show(part) {
    $("[data-quiz-start]").hidden = part !== "start";
    $("[data-quiz-play]").hidden = part !== "play";
    $("[data-quiz-result]").hidden = part !== "result";
    root.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function todayJst() { return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10); }
  function dailyKey(d) { return "ssb-quiz-daily-" + d; }
  function loadDaily(d) { try { return JSON.parse(localStorage.getItem(dailyKey(d)) || "null"); } catch (e) { return null; } }
  function md(d) { var p = d.split("-"); return Number(p[1]) + "/" + Number(p[2]); }
  function grid(marks) { return marks.map(function (m) { return m === "o" ? "🟩" : m === "t" ? "⬛" : "🟥"; }).join(""); }
  function dailyText(r) {
    return "S.S.B 今日の映画クイズ " + md(r.date) + "\n" + grid(r.marks) + " " + r.correct + "/" + r.marks.length + "問正解 " + r.points + "点\n#SSB映画クイズ";
  }

  // ---------- スタート画面：今日の5問をもう遊んだか ----------
  function refreshStart() {
    var r = loadDaily(todayJst()), box = $("[data-quiz-daily-done]"), btn = $("[data-quiz-daily]");
    if (!r) { box.hidden = true; btn.hidden = false; return; }
    btn.hidden = true; box.hidden = false; box.textContent = "";
    box.appendChild(el("p", "quiz-done-title", "今日の5問は挑戦ずみです。また明日！"));
    box.appendChild(el("p", "quiz-grid", grid(r.marks)));
    box.appendChild(el("p", "hint", r.correct + "/" + r.marks.length + "問正解・" + r.points + "点"));
    var x = el("a", "btn btn-ghost", "結果をXでポスト");
    x.href = "https://x.com/intent/post?text=" + encodeURIComponent(dailyText(r)) + "&url=" + encodeURIComponent(location.origin + "/quiz.html?start=daily");
    x.target = "_blank"; x.rel = "noopener";
    box.appendChild(x);
  }

  // 問題を読み込んでいるあいだは、2つの開始ボタンを押せなくする
  function lock(v) { root.querySelectorAll("[data-quiz-go],[data-quiz-daily]").forEach(function (b) { b.disabled = v; }); }

  function start(m) {
    mode = m;
    if (mode === "daily" && loadDaily(todayJst())) { refreshStart(); return; }
    var msg = $("[data-quiz-msg]");
    msg.textContent = "問題を用意しています…";
    lock(true);
    fetch("/quiz.json" + (mode === "daily" ? "?daily=1" : ""), { cache: "no-store" }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) {
      qs = d.questions || []; date = d.date || todayJst();
      i = 0; points = 0; correct = 0; combo = 0; maxCombo = 0; log = [];
      if (!qs.length) throw 0;
      msg.textContent = "";
      show("play"); render();
    }).catch(function () { msg.textContent = "問題を読み込めませんでした。時間をおいてもう一度お試しください。"; })
      .then(function () { lock(false); });
  }

  // ---------- 制限時間 ----------
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
  // 0.1秒ごとに呼ばれるので、要素は最初に1回だけ探しておき、秒の数字は変わったときだけ書きかえる
  var tBox = $("[data-quiz-timer]"), tBar = $("[data-quiz-tbar]"), tNum = $("[data-quiz-tnum]"), tShown = -1;
  function tick() {
    var left = Math.max(0, limit - (performance.now() - t0)), sec = Math.ceil(left / 1000);
    tBar.style.width = (left / limit * 100) + "%";
    if (sec !== tShown) { tShown = sec; tNum.textContent = sec; tBox.classList.toggle("is-hurry", sec <= 5); }
    if (left <= 0) answer(null, null);
  }

  function setScore() {
    $("[data-quiz-score]").textContent = points + "点";
    var c = $("[data-quiz-combo]");
    c.hidden = combo < 2;
    c.textContent = combo + "コンボ！";
  }

  function render() {
    var q = qs[i];
    answered = false;
    $("[data-quiz-count]").textContent = "第" + (i + 1) + "問 ／ " + qs.length;
    $("[data-quiz-level]").textContent = LEVEL[q.level] || "";
    $("[data-quiz-level]").dataset.level = q.level;
    setScore();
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
      btn.appendChild(el("span", "quiz-vlabel", "タップして予告編を再生"));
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
    var quote = $("[data-quiz-quote]");
    quote.hidden = !q.quote; quote.textContent = q.quote || "";
    var box = $("[data-quiz-choices]"); box.textContent = "";
    box.classList.toggle("is-duel", q.choices.length === 2);
    q.choices.forEach(function (c, k) {
      var b = el("button", "quiz-choice"); b.type = "button";
      b.appendChild(el("span", "quiz-mark", "ABCD"[k]));
      b.appendChild(el("span", "", c));
      b.addEventListener("click", function () { answer(c, b); });
      box.appendChild(b);
    });
    $("[data-quiz-feedback]").textContent = "";
    $("[data-quiz-next]").hidden = true;
    // 制限時間スタート
    stopTimer();
    limit = (q.time || 15) * 1000; t0 = performance.now();
    tBox.hidden = false; tShown = -1;
    tick(); timer = setInterval(tick, 100);
  }

  function answer(c, btn) {
    if (answered) return;
    answered = true; stopTimer();
    var q = qs[i], timeout = c === null, ok = c === q.answer;
    var left = Math.max(0, limit - (performance.now() - t0));
    var gain = 0, speed = 0, bonus = 0;
    if (ok) {
      correct++; combo++; maxCombo = Math.max(maxCombo, combo);
      speed = Math.round(100 * left / limit);
      bonus = 50 * Math.min(combo - 1, 4);
      gain = 100 + speed + bonus;
      points += gain;
    } else combo = 0;
    log.push({ q: q, pick: c, ok: ok, timeout: timeout, gain: gain });
    root.querySelectorAll(".quiz-choice").forEach(function (b) {
      b.disabled = true;
      var t = b.lastChild.textContent;
      if (t === q.answer) b.classList.add("is-right");
      else if (b === btn) b.classList.add("is-wrong");
    });
    var fb = $("[data-quiz-feedback]"); fb.textContent = "";
    if (ok) {
      fb.appendChild(el("p", "quiz-ok", "正解！ +" + gain + "点"));
      fb.appendChild(el("p", "quiz-gain", "正解 100　はやさ +" + speed + (bonus ? "　コンボ +" + bonus : "")));
    } else {
      fb.appendChild(el("p", "quiz-ng", (timeout ? "時間切れ！" : "ざんねん…") + " 正解は「" + q.answer + "」"));
    }
    if (q.explain) fb.appendChild(el("p", "hint", q.explain));
    if (q.mame && q.mame.length) {
      var mb = el("button", "btn btn-ghost quiz-mame-btn", "💡 豆知識");
      mb.type = "button"; mb.setAttribute("aria-expanded", "false");
      var mbox = el("div", "quiz-mame"); mbox.hidden = true;
      mbox.appendChild(el("p", "quiz-mame-h", q.film ? "『" + q.film.title + "』の豆知識" : "豆知識"));
      var ul = el("ul");
      q.mame.forEach(function (t) { ul.appendChild(el("li", "", t)); });
      mbox.appendChild(ul);
      mb.addEventListener("click", function () {
        mbox.hidden = !mbox.hidden; mb.setAttribute("aria-expanded", String(!mbox.hidden));
      });
      fb.appendChild(mb); fb.appendChild(mbox);
    }
    if (q.film) {
      var p = el("p", "hint"), a = el("a", "", "『" + q.film.title + "』（" + q.film.year + "年）の作品ページへ");
      a.href = "/movies/" + q.film.slug + ".html"; a.target = "_blank"; p.appendChild(a); fb.appendChild(p);
    }
    setScore();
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
    g.fillStyle = "#3fd0c9";
    for (var x = 110; x < W - 100; x += 70) { g.fillRect(x, 92, 34, 22); g.fillRect(x, H - 114, 34, 22); }
    g.textAlign = "center"; g.textBaseline = "middle";
    var font = '"Dela Gothic One","Hiragino Sans","Yu Gothic",sans-serif';
    g.fillStyle = "#f6d743"; g.font = "44px " + font; g.fillText("映画愛 認定証", W / 2, 210);
    g.fillStyle = "#ffffff"; g.font = "40px " + font; g.fillText("あなたは", W / 2, 320);
    var name = rank[1], size = 120;
    g.font = size + "px " + font;
    while (g.measureText(name).width > W - 220 && size > 60) { size -= 6; g.font = size + "px " + font; }
    g.fillStyle = "#ff4f9a"; g.fillText(name, W / 2 + 5, 455 + 5);
    g.fillStyle = "#ffffff"; g.fillText(name, W / 2, 455);
    g.font = "40px " + font; g.fillText("に認定されました", W / 2, 580);
    g.fillStyle = "#3fd0c9"; g.font = "76px " + font; g.fillText(points + " 点", W / 2, 700);
    g.fillStyle = "#ffffff"; g.font = "34px " + font; g.fillText(correct + " / " + qs.length + " 問正解・最大 " + maxCombo + " コンボ", W / 2, 790);
    var d = new Date();
    g.fillStyle = "#cfc8e6"; g.font = '30px "Noto Sans JP","Hiragino Sans",sans-serif';
    g.fillText(d.getFullYear() + "年" + (d.getMonth() + 1) + "月" + d.getDate() + "日", W / 2, 860);
    g.fillStyle = "#f6d743"; g.font = "38px " + font; g.fillText("Screen Search Box", W / 2, 930);
  }

  function finish() {
    stopTimer();
    show("result");
    var daily = mode === "daily";
    var marks = log.map(function (x) { return x.ok ? "o" : x.timeout ? "t" : "x"; });
    $("[data-quiz-result-label]").textContent = daily ? "今日の5問　結果" : "認定結果";
    $("[data-quiz-cert]").hidden = daily;
    $("[data-quiz-share]").hidden = daily;
    $("[data-quiz-save]").hidden = daily;
    $("[data-quiz-copy]").hidden = !daily;
    var dr = $("[data-quiz-daily-result]"); dr.hidden = !daily; dr.textContent = "";
    var text;
    if (daily) {
      var rec = { date: date, marks: marks, correct: correct, points: points };
      try { localStorage.setItem(dailyKey(date), JSON.stringify(rec)); } catch (e) {}
      if (window.ssbVisit) window.ssbVisit.gold(); // 今日の来店スタンプを金にする
      dr.appendChild(el("p", "quiz-grid quiz-grid-big", grid(marks)));
      dr.appendChild(el("p", "quiz-daily-score", correct + "/" + qs.length + "問正解　" + points + "点"));
      $("[data-quiz-result-text]").textContent = "また明日、新しい5問でお待ちしています。";
      text = dailyText(rec);
    } else {
      var r = rankOf(points);
      $("[data-quiz-result-text]").textContent = r[2];
      var draw = function () { drawCert(r); };
      if (document.fonts && document.fonts.load) document.fonts.load('40px "Dela Gothic One"').then(draw, draw); else draw();
      text = "映画愛クイズで「" + r[1] + "」に認定されました！（" + points + "点・" + correct + "/" + qs.length + "問正解）\n#SSB映画クイズ";
    }
    $("[data-quiz-x]").href = "https://x.com/intent/post?text=" + encodeURIComponent(text) + "&url=" + encodeURIComponent(location.origin + (daily ? "/quiz.html?start=daily" : "/quiz.html"));
    root.dataset.shareText = text;
    var ol = $("[data-quiz-review]"); ol.textContent = "";
    log.forEach(function (x) {
      var li = el("li", x.ok ? "is-right" : "is-wrong");
      li.appendChild(el("span", "quiz-rv-q", x.q.q + (x.q.quote ? "　「" + x.q.quote + "」" : "")));
      li.appendChild(el("span", "quiz-rv-a", (x.ok ? "○ +" + x.gain + "点　" : x.timeout ? "⏱ 時間切れ　" : "× ") + "正解：" + x.q.answer + (x.ok || x.timeout ? "" : "（あなたの答え：" + x.pick + "）")));
      if (x.q.film) {
        var a = el("a", "quiz-rv-link", "作品ページへ"); a.href = "/movies/" + x.q.film.slug + ".html"; li.appendChild(a);
      }
      ol.appendChild(li);
    });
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
  $("[data-quiz-copy]").addEventListener("click", function () {
    var t = root.dataset.shareText + "\n" + location.origin + "/quiz.html", b = $("[data-quiz-copy]");
    var done = function () { b.textContent = "コピーしました"; setTimeout(function () { b.textContent = "結果をコピー"; }, 2000); };
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(done, function () {}); else done();
  });
  $("[data-quiz-go]").addEventListener("click", function () { start("cert"); });
  $("[data-quiz-daily]").addEventListener("click", function () { start("daily"); });
  $("[data-quiz-again]").addEventListener("click", function () { show("start"); refreshStart(); start("cert"); });
  $("[data-quiz-next]").addEventListener("click", function () { i++; if (i < qs.length) render(); else finish(); });
  refreshStart();
  // トップの「今日の5問」ボタンから来たとき（/quiz.html?start=daily）は、そのまま始める
  if (/[?&]start=daily(&|$)/.test(location.search)) start("daily");
})();
