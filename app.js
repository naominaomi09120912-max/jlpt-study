(() => {
  const $ = (s) => document.querySelector(s);
  const store = {
    get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
  };
  const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  let level = store.get("level", "ALL");
  const byLevel = (arr) => (level === "ALL" ? arr : arr.filter((x) => x.level === level));

  // ---------- 分頁 & 級數 ----------
  document.querySelectorAll("#tabs button").forEach((b) =>
    b.addEventListener("click", () => {
      document.querySelectorAll("#tabs button").forEach((x) => x.classList.toggle("active", x === b));
      document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === b.dataset.tab));
    })
  );
  document.querySelectorAll("#levels button").forEach((b) => {
    b.classList.toggle("active", b.dataset.level === level);
    b.addEventListener("click", () => {
      level = b.dataset.level; store.set("level", level);
      document.querySelectorAll("#levels button").forEach((x) => x.classList.toggle("active", x === b));
      renderAll();
    });
  });

  // ---------- 發音 ----------
  const speak = (text) => {
    if (!("speechSynthesis" in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "ja-JP"; u.rate = 0.9;
    speechSynthesis.speak(u);
  };

  // ---------- 單字卡 ----------
  let deck = [], idx = 0;
  const known = new Set(store.get("known", []));
  const card = $("#flashcard");

  function buildDeck(random) { deck = byLevel(VOCAB); if (random) deck = shuffle(deck); idx = 0; showCard(); }
  function showCard() {
    const v = deck[idx];
    card.classList.remove("flipped");
    if (!v) return;
    $("#fc-level").textContent = v.level;
    $("#fc-word").textContent = v.word;
    $("#fc-kana").textContent = v.kana;
    $("#fc-meaning").textContent = v.meaning;
    $("#fc-example").textContent = v.example;
    $("#fc-example-zh").textContent = v.exampleZh;
    const isKnown = known.has(v.word);
    card.classList.toggle("known", isKnown);
    $("#fc-known").classList.toggle("on", isKnown);
    $("#vocab-count").textContent = `${idx + 1} / ${deck.length}`;
    const k = deck.filter((x) => known.has(x.word)).length;
    $("#vocab-known").textContent = `已記住 ${k} 個`;
  }
  const flip = () => card.classList.toggle("flipped");
  const move = (d) => { idx = (idx + d + deck.length) % deck.length; showCard(); };
  card.addEventListener("click", flip);
  $("#fc-prev").onclick = () => move(-1);
  $("#fc-next").onclick = () => move(1);
  $("#fc-shuffle").onclick = () => buildDeck(true);
  $("#fc-speak").onclick = () => deck[idx] && speak(card.classList.contains("flipped") ? deck[idx].example : deck[idx].word);
  $("#fc-known").onclick = () => {
    const w = deck[idx].word;
    known.has(w) ? known.delete(w) : known.add(w);
    store.set("known", [...known]); showCard();
  };
  document.addEventListener("keydown", (e) => {
    if (!$("#vocab").classList.contains("active") || e.target.tagName === "INPUT") return;
    if (e.key === " ") { e.preventDefault(); flip(); }
    if (e.key === "ArrowRight") move(1);
    if (e.key === "ArrowLeft") move(-1);
  });

  // ---------- 文法 ----------
  function renderGrammar() {
    const q = $("#grammar-search").value.trim();
    const list = byLevel(GRAMMAR).filter((g) => !q || g.pattern.includes(q) || g.meaning.includes(q));
    $("#grammar-list").innerHTML = list.map((g) => `
      <details class="grammar-item">
        <summary><span class="lv" style="position:static">${g.level}</span><span class="pattern">${esc(g.pattern)}</span><span class="gmean">${esc(g.meaning)}</span></summary>
        <div class="grammar-body">
          <div class="form">接續：${esc(g.form)}</div>
          <ul>${g.examples.map(([jp, zh]) => `<li><span class="jp">${esc(jp)}</span><span class="zh">${esc(zh)}</span></li>`).join("")}</ul>
        </div>
      </details>`).join("") || `<p class="gmean">找不到符合的文法。</p>`;
  }
  $("#grammar-search").addEventListener("input", renderGrammar);

  // ---------- 閱讀 ----------
  function renderReading() {
    $("#reading-list").innerHTML = byLevel(READINGS).map((r, ri) => `
      <article class="reading-card">
        <span class="lv" style="position:static">${r.level}</span>
        <h3>${esc(r.title)}</h3>
        <p class="reading-text">${esc(r.text)}</p>
        <button class="controls-btn primary" data-speak="${ri}">🔊 朗讀全文</button>
        ${r.questions.map((q, qi) => `
          <div class="rq"><p>問${qi + 1}　${esc(q.q)}</p>
            <div class="options">${q.options.map((o, oi) => `<button data-r="${ri}" data-q="${qi}" data-o="${oi}">${oi + 1}. ${esc(o)}</button>`).join("")}</div>
          </div>`).join("")}
      </article>`).join("");
  }
  $("#reading-list").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const rs = byLevel(READINGS);
    if (b.dataset.speak) return speak(rs[b.dataset.speak].text);
    const q = rs[b.dataset.r].questions[b.dataset.q];
    const btns = b.parentElement.querySelectorAll("button");
    btns.forEach((x, i) => { x.disabled = true; if (i === q.answer) x.classList.add("correct"); });
    if (+b.dataset.o !== q.answer) b.classList.add("wrong");
  });

  // ---------- 測驗 ----------
  let quiz = [], qi = 0, score = 0;
  function makeQuiz() {
    const vs = byLevel(VOCAB), gs = byLevel(GRAMMAR);
    const vq = vs.map((v) => ({
      q: v.word, sub: "這個單字的意思是？", answer: v.meaning,
      options: shuffle([v.meaning, ...shuffle(vs.filter((x) => x !== v)).slice(0, 3).map((x) => x.meaning)]),
    }));
    const gq = gs.map((g) => ({
      q: g.pattern, sub: "這個文法的意思是？", answer: g.meaning,
      options: shuffle([g.meaning, ...shuffle(gs.filter((x) => x !== g)).slice(0, 3).map((x) => x.meaning)]),
    }));
    return shuffle([...vq, ...gq]).slice(0, 10);
  }
  function showQ() {
    const q = quiz[qi];
    $("#quiz-num").textContent = `第 ${qi + 1} / ${quiz.length} 題`;
    $("#quiz-score").textContent = `得分 ${score}`;
    $("#quiz-q").innerHTML = `${esc(q.q)}<div class="hint">${q.sub}</div>`;
    $("#quiz-feedback").textContent = "";
    $("#quiz-next").hidden = true;
    $("#quiz-options").innerHTML = q.options.map((o) => `<button>${esc(o)}</button>`).join("");
  }
  $("#quiz-options").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b || b.disabled) return;
    const q = quiz[qi];
    $("#quiz-options").querySelectorAll("button").forEach((x) => { x.disabled = true; if (x.textContent === q.answer) x.classList.add("correct"); });
    if (b.textContent === q.answer) { score++; $("#quiz-feedback").textContent = "正確！🎉"; }
    else { b.classList.add("wrong"); $("#quiz-feedback").textContent = `答案是：${q.answer}`; }
    $("#quiz-score").textContent = `得分 ${score}`;
    $("#quiz-next").hidden = false;
    $("#quiz-next").textContent = qi === quiz.length - 1 ? "看結果" : "下一題";
  });
  $("#quiz-next").onclick = () => {
    if (++qi < quiz.length) return showQ();
    const key = "best-" + level, best = Math.max(store.get(key, 0), score);
    store.set(key, best);
    $("#quiz-box").hidden = true; $("#quiz-setup").hidden = false;
    $("#quiz-best").textContent = `這次得分 ${score} / ${quiz.length}　·　最佳紀錄 ${best}`;
  };
  $("#quiz-start").onclick = () => {
    quiz = makeQuiz(); qi = 0; score = 0;
    if (!quiz.length) return;
    $("#quiz-setup").hidden = true; $("#quiz-box").hidden = false; showQ();
  };
  function resetQuiz() {
    $("#quiz-box").hidden = true; $("#quiz-setup").hidden = false;
    const best = store.get("best-" + level, 0);
    $("#quiz-best").textContent = best ? `最佳紀錄 ${best} / 10` : "";
  }

  function renderAll() { buildDeck(false); renderGrammar(); renderReading(); resetQuiz(); }
  renderAll();
})();
