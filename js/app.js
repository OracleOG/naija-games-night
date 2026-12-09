/* Naija Games Night — TV host + phone players over WebRTC (PeerJS).
 * The TV browser is the "server": it keeps all game state and scores.
 * Phones connect to it directly using the room code. No backend needed.
 */
(() => {
  "use strict";

  // ---------------------------------------------------------------- utils
  const $app = document.getElementById("app");
  const params = new URLSearchParams(location.search);
  const ID_PREFIX = "naija-games-night-v1-";
  const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const AVATARS = ["😎", "🦁", "🐘", "🦅", "🐆", "🦒", "🐊", "🐐", "🐔", "🌶️", "🍗", "🥭", "👑", "🎸", "⚽", "🙏🏾", "💃🏾", "🕺🏾"];
  const SHAPES = ["▲", "◆", "●", "■"];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const rid = (n = 10) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => (b % 36).toString(36)).join("");
  const now = () => Date.now();
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
  function lev(a, b) {
    const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
    let prev = Array.from({ length: n + 1 }, (_, i) => i);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }
  function guessMatches(input, item) {
    const g = norm(input); if (!g) return false;
    return [item.answer, ...(item.accept || [])].some((c) => {
      const t = norm(c); if (!t) return false;
      if (g === t) return true;
      const tol = t.length >= 9 ? 2 : t.length >= 5 ? 1 : 0;
      return lev(g, t) <= tol;
    });
  }
  function peerOptions() {
    const o = { debug: 1, config: { iceServers: [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:global.stun.twilio.com:3478" }] } };
    const p = params.get("peer"); // e.g. ?peer=localhost:9000 for a self-hosted PeerJS server
    if (p) { const [host, port] = p.split(":"); Object.assign(o, { host, port: Number(port || 443), path: "/", secure: location.protocol === "https:" && !/^(localhost|127\.)/.test(host) }); }
    return o;
  }
  function joinUrl(code) {
    const u = new URL(location.href); u.search = ""; u.hash = "";
    u.searchParams.set("room", code);
    if (params.get("peer")) u.searchParams.set("peer", params.get("peer"));
    return u.toString();
  }
  function toast(msg, ms = 2200) {
    const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t);
    setTimeout(() => t.remove(), ms);
  }

  // Sounds: see js/audio.js (talking drum, agogo, shekere, highlife groove)
  const sfx = (name, arg) => { try { window.Sound && Sound.sfx(name, arg); } catch (_) {} };
  const music = (mode) => { try { window.Sound && Sound.music(mode); } catch (_) {} };
  function speak(text) {
    try { if (!("speechSynthesis" in window)) return false; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 0.85; u.lang = "en-GB"; speechSynthesis.speak(u); return true; } catch (_) { return false; }
  }

  // ================================================================= HOST (TV)
  const GAME_TYPES = {
    quiz: { name: "Quiz", icon: "❓", desc: "Multiple choice across topics. Faster answers = more points.", time: 20 },
    spell: { name: "Spelling Bee", icon: "🐝", desc: "The TV says a word. Type the correct spelling on your phone.", time: 40 },
    guess: { name: "Guess the Name", icon: "🕵🏾", desc: "Clues and letters appear one by one. Guess early for more points!", time: 45 },
  };
  const HOST_KEY = "naija-gn-host";
  const RULES_KEY = "naija-gn-rules";
  // Scoring rules — the family decides! Editable on the "Choose a game" screen.
  const DEFAULT_RULES = { mode: "speed", max: 1000, min: 500, order: [1000, 800, 600, 500, 400], orderRest: 300, wrongPenalty: 0, streakBonus: 100, streakAfter: 3, lastDouble: false };
  const RULE_PRESETS = {
    speed: { label: "⚡ Faster = more points", set: { mode: "speed", max: 1000, min: 500 } },
    order: { label: "🥇 1st, 2nd, 3rd…", set: { mode: "order", order: [1000, 800, 600, 500, 400], orderRest: 300 } },
    winner: { label: "👑 Only the fastest scores", set: { mode: "order", order: [1000], orderRest: 0 } },
    flat: { label: "🟰 Same points for everyone", set: { mode: "flat", max: 1000 } },
  };
  function loadRules() { try { return JSON.parse(localStorage.getItem(RULES_KEY) || "{}"); } catch (_) { return {}; } }

  function startHost(resume) {
    const H = {
      code: null, phase: "lobby", players: {}, teamMode: false, teamNames: { A: "Team A", B: "Team B" },
      setup: { type: "quiz", topics: Bank.topics().map((t) => t.id), count: 10, time: 20, level: "mixed", autoNext: 0 },
      rules: { ...DEFAULT_RULES, ...loadRules() },
      round: null, used: {}, roundsPlayed: 0,
    };
    const conns = {}; // pid -> DataConnection
    let peer = null, tickTimer = null, autoTimer = null, lastClueCount = 0;

    if (resume) Object.assign(H, resume);
    H.rules = { ...DEFAULT_RULES, ...(H.rules || {}) };
    H.used = { ...Bank.loadSeen(), ...(H.used || {}) };
    const QS = { tab: "add", imp: "", impMsg: "", ai: { type: "quiz", topic: "", difficulty: "mixed", count: 10, notes: "", busy: false, msg: "", results: [], picked: {} } };
    if (!H.code) H.code = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
    for (const p of Object.values(H.players)) p.online = false;

    const save = () => { try { const { round, ...rest } = H; localStorage.setItem(HOST_KEY, JSON.stringify({ ...rest, round, savedAt: now() })); } catch (_) {} };

    // ---- networking
    let idRetries = 0;
    function openPeer() {
      peer = new Peer(ID_PREFIX + H.code.toLowerCase(), peerOptions());
      peer.on("open", () => { idRetries = 0; netStatus = "online"; render(); });
      peer.on("connection", (conn) => {
        conn.on("data", (msg) => onMsg(conn, msg));
        conn.on("close", () => { for (const [pid, c] of Object.entries(conns)) if (c === conn) { delete conns[pid]; if (H.players[pid]) { H.players[pid].online = false; render(); } } });
      });
      peer.on("disconnected", () => { netStatus = "reconnecting"; render(); setTimeout(() => { if (peer && !peer.destroyed) peer.reconnect(); }, 1500); });
      peer.on("error", (e) => {
        console.warn("peer error", e.type, e);
        if (e.type === "unavailable-id") {
          // The old TV tab may still hold the code for a few seconds after a refresh.
          peer.destroy();
          if (++idRetries <= 20) { netStatus = "claiming room code…"; render(); setTimeout(openPeer, 3000); }
          else { H.code = null; localStorage.removeItem(HOST_KEY); location.reload(); }
        } else if (["network", "server-error", "socket-error", "socket-closed"].includes(e.type)) {
          netStatus = "connection problem — retrying"; render();
          setTimeout(() => { if (peer.destroyed) openPeer(); else if (peer.disconnected) peer.reconnect(); }, 3000);
        }
      });
    }
    let netStatus = "connecting…";
    openPeer();

    function send(pid, msg) { const c = conns[pid]; if (c && c.open) { try { c.send(msg); } catch (_) {} } }
    function sendViews() { for (const pid of Object.keys(conns)) send(pid, { t: "view", view: playerView(pid) }); }

    function onMsg(conn, msg) {
      if (!msg || typeof msg !== "object") return;
      const pid = String(msg.pid || "").slice(0, 40);
      if (msg.t === "ping") { if (H.players[pid]) { H.players[pid].lastSeen = now(); if (!H.players[pid].online && conns[pid] === conn) { H.players[pid].online = true; render(); } } try { conn.send({ t: "pong" }); } catch (_) {} return; }
      if (msg.t === "join") {
        const name = String(msg.name || "").trim().slice(0, 18) || "Player";
        const avatar = AVATARS.includes(msg.avatar) ? msg.avatar : AVATARS[0];
        let p = H.players[pid];
        if (!p) {
          const role = msg.quizmaster ? "qm" : "player";
          p = H.players[pid] = { pid, name, avatar, score: 0, streak: 0, team: null, role };
          if (H.teamMode && role === "player") p.team = smallerTeam();
          sfx("join");
        } else { p.name = name; p.avatar = avatar; }
        p.online = true; p.lastSeen = now();
        if (conns[pid] && conns[pid] !== conn) { try { conns[pid].close(); } catch (_) {} }
        conns[pid] = conn;
        save(); render(); send(pid, { t: "view", view: playerView(pid) });
        return;
      }
      const p = H.players[pid]; if (!p || conns[pid] !== conn) return;
      if (msg.t === "answer") return onAnswer(p, msg);
      if (msg.t === "control" && p.role === "qm") return onControl(msg);
    }

    // ---- players & teams
    const scoredPlayers = () => Object.values(H.players).filter((p) => p.role !== "qm");
    const activePlayers = () => scoredPlayers().filter((p) => p.online);
    function smallerTeam() { const a = scoredPlayers().filter((p) => p.team === "A").length, b = scoredPlayers().filter((p) => p.team === "B").length; return a <= b ? "A" : "B"; }
    function balanceTeams() { shuffle(scoredPlayers()).forEach((p, i) => (p.team = i % 2 ? "B" : "A")); }
    // Team score = average points per player, so uneven teams (e.g. 3 vs 2) stay fair.
    function teamScores() { const s = { A: 0, B: 0 }, n = { A: 0, B: 0 }; for (const p of scoredPlayers()) if (p.team) { s[p.team] += p.score; n[p.team]++; } return { A: n.A ? Math.round(s.A / n.A) : 0, B: n.B ? Math.round(s.B / n.B) : 0 }; }
    const ranking = () => scoredPlayers().slice().sort((a, b) => b.score - a.score);
    function rankOf(pid) { const r = ranking(); return r.findIndex((p) => p.pid === pid) + 1; }

    // ---- rounds
    function buildRound(s) {
      const used = H.used;
      const pick = (pool, keyFn, n) => {
        const fresh = shuffle(pool.filter((x) => !used[keyFn(x)]));
        const old = shuffle(pool.filter((x) => used[keyFn(x)]));
        return fresh.concat(old).slice(0, n);
      };
      let items = [];
      if (s.type === "quiz") {
        const topics = Bank.topics().filter((t) => s.topics.includes(t.id));
        const pool = topics.flatMap((t) => t.questions.map((q) => ({ ...q, topic: t.name, icon: t.icon })));
        items = pick(pool, (q) => "q:" + q.q, s.count).map((q) => {
          const order = shuffle([0, 1, 2, 3].slice(0, q.options.length));
          return { kind: "mcq", key: "q:" + q.q, q: q.q, topic: q.topic, icon: q.icon, fact: q.fact || "", options: order.map((i) => q.options[i]), answer: order.indexOf(q.answer) };
        });
      } else if (s.type === "spell") {
        const pool = Bank.spellWords().filter((w) => s.level === "mixed" || w.level === s.level);
        items = pick(pool, (w) => "s:" + w.word, s.count).map((w) => ({ kind: "spell", key: "s:" + w.word, ...w }));
        if (s.level === "mixed") { const ord = { easy: 0, medium: 1, hard: 2 }; items.sort((a, b) => ord[a.level] - ord[b.level]); }
      } else {
        items = pick(Bank.guessItems(), (g) => "g:" + g.answer, s.count).map((g) => {
          const letters = []; [...g.answer].forEach((ch, i) => { if (/[a-z0-9]/i.test(ch)) letters.push(i); });
          return { kind: "guess", key: "g:" + g.answer, ...g, revealOrder: shuffle(letters) };
        });
      }
      return { type: s.type, time: s.time, items, idx: -1, answers: {}, startedAt: 0, results: null, deltas: {} };
    }

    function startRound() {
      const s = H.setup;
      if (!activePlayers().length) return toast("Nobody has joined yet — scan the QR code with a phone first.");
      H.round = buildRound(s);
      if (!H.round.items.length) return toast("No questions available for that choice.");
      H.roundsPlayed++;
      nextQuestion();
    }

    function nextQuestion() {
      clearTimeout(autoTimer);
      const R = H.round; if (!R) return;
      R.idx++;
      if (R.idx >= R.items.length) { H.phase = "final"; sfx("fanfare"); save(); render(); sendViews(); return; }
      R.answers = {}; R.results = null; R.deltas = {}; R.startedAt = now(); lastClueCount = 0;
      H.used[R.items[R.idx].key] = 1; Bank.markSeen(R.items[R.idx].key);
      H.phase = "question";
      save(); render(); sendViews();
      const item = R.items[R.idx];
      sfx("go");
      if (item.kind === "spell") setTimeout(() => sayWord(item), 900);
      clearInterval(tickTimer); tickTimer = setInterval(tick, 250);
    }

    function sayWord(item) { speak(`Your word is: ${item.word}. ... ${item.word}. ... ${item.sentence} ... ${item.word}.`); }

    function elapsed() { return (now() - H.round.startedAt) / 1000; }
    function guessProgress(item, el) {
      const interval = H.round.time / item.clues.length;
      const clues = Math.min(item.clues.length, 1 + Math.floor(el / interval));
      const letters = Math.floor(item.revealOrder.length * 0.6 * Math.min(1, el / H.round.time));
      return { clues, letters };
    }

    function tick() {
      if (H.phase !== "question") { clearInterval(tickTimer); return; }
      const R = H.round, item = R.items[R.idx], el = elapsed(), left = Math.max(0, R.time - el);
      const num = document.getElementById("tnum"), ring = document.getElementById("tring");
      if (num) num.textContent = Math.ceil(left);
      if (ring) ring.style.strokeDashoffset = String(283 * (1 - left / R.time));
      if (window.Sound) Sound.setIntensity(1 - left / R.time);
      if (left <= 5 && left > 0 && Math.ceil(left) !== tick.last) { tick.last = Math.ceil(left); if (item.kind !== "spell") sfx("tick", tick.last); }
      if (item.kind === "guess") {
        const g = guessProgress(item, el);
        if (g.clues !== lastClueCount || g.letters !== tick.lastLetters) {
          const newClue = g.clues !== lastClueCount;
          lastClueCount = g.clues; tick.lastLetters = g.letters;
          const cl = document.getElementById("clues"), bl = document.getElementById("blanks");
          if (cl) cl.innerHTML = cluesHtml(item, g.clues);
          if (bl) bl.innerHTML = blanksHtml(item, g.letters);
          if (newClue) { sfx("tap"); sendViews(); }
        }
      }
      if (left <= 0) { sfx("timeup"); endQuestion(); }
    }

    function onAnswer(p, msg) {
      const R = H.round; if (H.phase !== "question" || !R || msg.qn !== R.idx || p.role === "qm") return;
      const item = R.items[R.idx], t = elapsed();
      const a = R.answers[p.pid] || (R.answers[p.pid] = { attempts: 0, done: false });
      if (a.done) return;
      if (item.kind === "mcq") {
        const v = Number(msg.value); if (!(v >= 0 && v < item.options.length)) return;
        Object.assign(a, { value: v, t, done: true, correct: v === item.answer });
      } else if (item.kind === "spell") {
        const v = String(msg.value || "").slice(0, 60);
        Object.assign(a, { value: v, t, done: true, correct: norm(v) === norm(item.word) });
      } else {
        const v = String(msg.value || "").slice(0, 60); if (!v.trim()) return;
        a.attempts++; a.last = v; a.t = t;
        if (guessMatches(v, item)) { a.correct = true; a.done = true; a.value = v; }
        else if (a.attempts >= 3) { a.correct = false; a.done = true; a.value = v; }
      }
      sfx("tap");
      send(p.pid, { t: "view", view: playerView(p.pid) });
      const ans = document.getElementById("answered"); if (ans) ans.textContent = answeredText();
      if (activePlayers().every((pl) => R.answers[pl.pid]?.done)) setTimeout(() => { if (H.phase === "question" && H.round === R) endQuestion(); }, 600);
    }
    const answeredText = () => { const R = H.round; const n = activePlayers().filter((p) => R.answers[p.pid]?.done).length; return `${n} / ${activePlayers().length} answered`; };

    // Points for a correct answer under the current scoring rules.
    // place = 1 for the first person to get it right, 2 for the second, …
    function basePoints(a, place) {
      const ru = H.rules;
      if (ru.mode === "flat") return ru.max;
      if (ru.mode === "order") return place <= ru.order.length ? ru.order[place - 1] : ru.orderRest;
      const frac = Math.max(0, 1 - a.t / H.round.time);
      return Math.round(ru.min + (ru.max - ru.min) * frac);
    }

    function finalizeQuestion() {
      const R = H.round; if (!R || R.results) return;
      const ru = H.rules, isLast = R.idx === R.items.length - 1;
      R.deltas = {}; R.places = {};
      scoredPlayers().filter((p) => R.answers[p.pid]?.correct)
        .sort((a, b) => R.answers[a.pid].t - R.answers[b.pid].t)
        .forEach((p, i) => (R.places[p.pid] = i + 1));
      for (const p of scoredPlayers()) {
        const a = R.answers[p.pid]; let pts = 0;
        if (a && a.correct) {
          pts = basePoints(a, R.places[p.pid]);
          p.streak = (p.streak || 0) + 1;
          if (ru.streakBonus && p.streak >= ru.streakAfter) pts += ru.streakBonus;
        } else {
          p.streak = 0;
          if (a && (a.done || a.attempts) && ru.wrongPenalty) pts = -ru.wrongPenalty; // only if they actually answered
        }
        if (isLast && ru.lastDouble) pts *= 2;
        p.score += pts; R.deltas[p.pid] = pts;
      }
      R.results = true;
    }

    function endQuestion() {
      if (H.phase !== "question") return;
      clearInterval(tickTimer);
      try { speechSynthesis.cancel(); } catch (_) {}
      const R = H.round;
      finalizeQuestion();
      H.phase = "reveal";
      sfx(Object.keys(R.places || {}).length ? "correct" : "wrong");
      save(); render(); sendViews();
      if (H.setup.autoNext) autoTimer = setTimeout(() => { if (H.phase === "reveal") nextQuestion(); }, H.setup.autoNext * 1000);
    }

    function advance() {
      if (H.phase === "question") endQuestion();
      else if (H.phase === "reveal") nextQuestion();
      else if (H.phase === "final") { H.phase = "setup"; save(); render(); sendViews(); }
    }

    function onControl(msg) {
      if (msg.action === "next") advance();
      else if (msg.action === "end") { clearInterval(tickTimer); H.phase = "final"; if (H.round) H.round.idx = H.round.items.length; save(); render(); sendViews(); }
      else if (msg.action === "lobby") { clearInterval(tickTimer); H.phase = "lobby"; save(); render(); sendViews(); }
      else if (msg.action === "repeat") { const it = H.round?.items[H.round.idx]; if (it?.kind === "spell") sayWord(it); }
      else if (msg.action === "quick" && GAME_TYPES[msg.type] && (H.phase === "lobby" || H.phase === "setup" || H.phase === "final")) {
        H.setup = { ...H.setup, type: msg.type, time: GAME_TYPES[msg.type].time };
        if (msg.type === "quiz" && !H.setup.topics.length) H.setup.topics = Bank.topics().map((t) => t.id);
        startRound();
      }
    }

    // ---- what each phone sees
    function playerView(pid) {
      const p = H.players[pid]; if (!p) return { screen: "gone" };
      const base = { name: p.name, avatar: p.avatar, score: p.score, rank: rankOf(pid), team: p.team, teamName: p.team ? H.teamNames[p.team] : null, role: p.role, phase: H.phase };
      const R = H.round, item = R && R.idx >= 0 ? R.items[R.idx] : null;
      if (p.role === "qm") {
        const qm = { ...base, screen: "qm" };
        if (item && (H.phase === "question" || H.phase === "reveal")) {
          qm.secret = item.kind === "mcq" ? `${item.q} → ${item.options[item.answer]}` : item.kind === "spell" ? `Word: ${item.word} (${item.meaning})` : `Answer: ${item.answer}`;
          qm.isSpell = item.kind === "spell";
          qm.progress = `Question ${R.idx + 1} of ${R.items.length}`;
        }
        return qm;
      }
      if (H.phase === "question" && item) {
        const a = R.answers[pid];
        const v = { ...base, screen: item.kind, qn: R.idx, total: R.items.length, done: !!a?.done };
        if (item.kind === "mcq") Object.assign(v, { q: item.q, options: item.options, picked: a?.value });
        if (item.kind === "spell") Object.assign(v, { meaning: item.meaning });
        if (item.kind === "guess") Object.assign(v, { category: item.category, clues: item.clues.slice(0, guessProgress(item, elapsed()).clues), attemptsLeft: 3 - (a?.attempts || 0), last: a?.last, correct: a?.correct });
        return v;
      }
      if (H.phase === "reveal" && item) {
        const a = R.answers[pid];
        const correctText = item.kind === "mcq" ? item.options[item.answer] : item.kind === "spell" ? item.word : item.answer;
        return { ...base, screen: "result", correct: !!a?.correct, answered: !!a, points: R.deltas[pid] || 0, place: R.places?.[pid] || 0, orderMode: H.rules.mode === "order", correctText, streak: p.streak, streakAfter: H.rules.streakAfter, streakBonus: H.rules.streakBonus, lastDouble: H.rules.lastDouble && R.idx === R.items.length - 1 };
      }
      if (H.phase === "final") return { ...base, screen: "final", teamScores: H.teamMode ? teamScores() : null, teamNames: H.teamNames };
      return { ...base, screen: "lobby" };
    }

    // ---- TV rendering
    function header(extra = "") {
      return `<div class="tv-header"><div class="title"><span class="logo"><span class="flag"></span></span>Naija Games Night</div>
        <span class="spacer"></span>${extra}
        <span class="sound-ctl"><button id="btnMute" data-act="mute" class="ghost" title="Sound on/off">${window.Sound?.muted ? "🔇" : "🔊"}</button>
          <input type="range" id="vol" min="0" max="1" step="0.05" value="${window.Sound?.musicVol ?? 0.5}" title="Music volume" />
          <label class="ghost songbtn" title="Play your own song from this device">🎵 ${esc(window.Sound?.customName ? window.Sound.customName.slice(0, 18) : "My song")}<input type="file" id="songFile" accept="audio/*" hidden /></label>
          ${window.Sound?.customName ? `<button data-act="nosong" class="ghost" title="Back to the built-in groove">✕</button>` : ""}</span>
        <span class="room-pill">Room <b>${esc(H.code)}</b></span>
        <span class="tag" title="Network">${netStatus === "online" ? "🟢 online" : "🟡 " + esc(netStatus)}</span></div>`;
    }
    function chip(p, opts = {}) {
      const cls = ["chip", p.online ? "" : "offline", p.team && H.teamMode ? "team" + p.team : "", p.role === "qm" ? "qm" : ""].join(" ");
      const ctl = opts.controls ? `${H.teamMode && p.role !== "qm" ? `<button data-act="swap" data-pid="${esc(p.pid)}" title="Switch team">⇄</button>` : ""}<button data-act="kick" data-pid="${esc(p.pid)}" title="Remove">✕</button>` : "";
      return `<span class="${cls}"><span class="av">${esc(p.avatar)}</span>${esc(p.name)}${p.role === "qm" ? ' <span class="tag">quizmaster</span>' : ""}${opts.score ? ` <span class="muted">${p.score}</span>` : ""}${ctl}</span>`;
    }
    function boardHtml(limit = 8, deltas = null, showTeams = true) {
      let html = "";
      if (H.teamMode && showTeams) {
        const ts = teamScores();
        html += ["A", "B"].sort((x, y) => ts[y] - ts[x]).map((t, i) => `<div class="brow team${t}" style="font-size:1.2em"><span class="rk">${i + 1}</span>${esc(H.teamNames[t])}<span class="pts">${ts[t]} <span class="hint">avg</span></span></div>`).join("");
        html += `<div class="hint" style="margin-top:.4em">Players</div>`;
      }
      html += ranking().slice(0, limit).map((p, i) => `<div class="brow ${H.teamMode && p.team ? "team" + p.team : ""}"><span class="rk">${i + 1}</span><span>${esc(p.avatar)}</span>${esc(p.name)}${p.streak >= 3 ? " 🔥" : ""}<span class="pts">${p.score}${deltas && deltas[p.pid] ? `<span class="delta ${deltas[p.pid] < 0 ? "neg" : ""}">${deltas[p.pid] > 0 ? "+" : ""}${deltas[p.pid]}</span>` : ""}</span></div>`).join("");
      return html || `<div class="empty">No scores yet</div>`;
    }
    function timerHtml(left, total) {
      return `<div class="timer"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" stroke="rgba(255,255,255,.15)" stroke-width="9" fill="none"/>
        <circle id="tring" cx="50" cy="50" r="45" stroke="#f6c343" stroke-width="9" fill="none" stroke-linecap="round" stroke-dasharray="283" style="stroke-dashoffset:${283 * (1 - left / total)};transition:stroke-dashoffset .25s linear"/></svg>
        <div class="num" id="tnum">${Math.ceil(left)}</div></div>`;
    }
    const cluesHtml = (item, n) => item.clues.slice(0, n).map((c, i) => `<div class="clue"><span class="n">Clue ${i + 1}</span>${esc(c)}</div>`).join("");
    function blanksHtml(item, nLetters, all = false) {
      const shown = new Set(item.revealOrder.slice(0, nLetters));
      return item.answer.split(" ").reduce((acc, w) => { acc.words.push([...w].map((ch) => ({ ch, i: acc.i++ }))); acc.i++; return acc; }, { words: [], i: 0 }).words
        .map((w) => `<div class="word">${w.map(({ ch, i }) => /[a-z0-9]/i.test(ch) ? `<span class="ch">${all || shown.has(i) ? esc(ch) : ""}</span>` : `<span class="ch sym">${esc(ch)}</span>`).join("")}</div>`).join("");
    }

    function musicFor() {
      if (H.phase === "question") { const it = H.round?.items[H.round.idx]; return it?.kind === "spell" ? "silent" : "think"; }
      if (H.phase === "final") return "party";
      return "lobby";
    }
    function render(force) {
      if (H.phase === "questions" && !force && document.getElementById("qpage")) { music("lobby"); return; } // don't wipe what you're typing
      music(musicFor());
      let html = "";
      if (H.phase === "lobby") html = renderLobby();
      else if (H.phase === "setup") html = renderSetup();
      else if (H.phase === "question") html = renderQuestion();
      else if (H.phase === "reveal") html = renderReveal();
      else if (H.phase === "final") html = renderFinal();
      else if (H.phase === "questions") html = renderQuestions();
      const focusId = document.activeElement?.id;
      $app.innerHTML = `<div class="tv">${html}</div>`;
      if (H.phase === "lobby") drawQr();
      if (focusId) document.getElementById(focusId)?.focus();
    }

    function drawQr() {
      const el = document.getElementById("qr"); if (!el) return;
      try { const qr = qrcode(0, "M"); qr.addData(joinUrl(H.code)); qr.make(); el.innerHTML = qr.createSvgTag({ cellSize: 8, margin: 0, scalable: true }); }
      catch (e) { el.textContent = "QR unavailable"; }
    }

    function renderLobby() {
      const players = Object.values(H.players);
      const scored = scoredPlayers(), qms = players.filter((p) => p.role === "qm");
      let list;
      if (H.teamMode) {
        list = `<div class="teams-row">${["A", "B"].map((t) => `<div class="team-box ${t}"><h3><span>${esc(H.teamNames[t])}</span><button id="rename${t}" data-act="rename" data-team="${t}" class="ghost" style="padding:.2em .6em;font-size:.7em">Rename</button></h3>
          <div class="players-grid">${scored.filter((p) => p.team === t).map((p) => chip(p, { controls: true, score: true })).join("") || '<span class="empty">Nobody yet</span>'}</div></div>`).join("")}</div>`;
      } else list = `<div class="players-grid">${scored.map((p) => chip(p, { controls: true, score: true })).join("") || '<span class="empty">Waiting for players… scan the QR code to join!</span>'}</div>`;
      return `${header()}
      <div class="lobby">
        <div class="join-card">
          <div style="font-size:1.4em;font-weight:800">📱 Join on your phone</div>
          <div class="qr" id="qr"></div>
          <div class="muted">or open the link and enter code</div>
          <div class="big-code">${esc(H.code)}</div>
          <div class="join-url">${esc(joinUrl(H.code))}</div>
        </div>
        <div class="players-card">
          <div class="row"><h2 style="margin:0">Players (${scored.length})</h2><span class="spacer"></span>
            <button id="btnTeams" data-act="teams" class="${H.teamMode ? "primary" : ""}">${H.teamMode ? "👥 Teams: ON" : "👤 Individual"}</button>
            ${H.teamMode ? `<button id="btnBalance" data-act="balance">🔀 Shuffle teams</button>` : ""}
          </div>
          ${list}
          ${qms.length ? `<div class="row"><span class="muted">Quizmaster:</span>${qms.map((p) => chip(p, { controls: true })).join("")}</div>` : ""}
          <div class="footer-bar">
            <button id="btnStart" class="primary" data-act="tosetup" style="font-size:1.3em" ${scored.length ? "" : "disabled"}>Choose a game ▶</button>
            <span class="spacer"></span>
            <button id="btnQs" data-act="questions" class="ghost">📚 Questions</button>
            <button id="btnReset" data-act="reset" class="ghost">Reset scores</button>
            <button id="btnFs" data-act="fs" class="ghost">⛶ Fullscreen</button>
            <button id="btnNew" data-act="newgame" class="ghost">New room</button>
          </div>
          <div class="hint">Tip: one person can join as <b>Quizmaster</b> on their phone to control the game from the sofa (they won't be scored). Keyboard: <b>N</b> or → = next.</div>
        </div>
      </div>`;
    }

    function renderSetup() {
      const s = H.setup;
      const cards = Object.entries(GAME_TYPES).map(([k, g]) => `<button id="gt-${k}" class="game-card ${s.type === k ? "sel" : ""}" data-act="type" data-type="${k}"><span class="gi">${g.icon}</span><h3>${g.name}</h3><span class="muted">${g.desc}</span></button>`).join("");
      const tg = (act, val, cur, label) => `<button id="${act}-${val}" class="${String(cur) === String(val) ? "on" : ""}" data-act="${act}" data-val="${val}">${label}</button>`;
      let opts = "";
      if (s.type === "quiz") {
        const TOPICS = Bank.topics(); const all = TOPICS.every((t) => s.topics.includes(t.id));
        opts += `<h4>Topics <span class="muted">(${s.topics.length} selected)</span></h4><div class="toggle-grid">
          <button id="topic-all" class="${all ? "on" : ""}" data-act="alltopics">🎲 Mix everything</button>
          ${TOPICS.map((t) => `<button id="topic-${t.id}" class="${s.topics.includes(t.id) ? "on" : ""}" data-act="topic" data-val="${t.id}">${t.icon} ${esc(t.name)} <span class="muted">${t.questions.length}</span></button>`).join("")}</div>`;
      }
      if (s.type === "spell") opts += `<h4>Level</h4><div class="toggle-grid">${["mixed", "easy", "medium", "hard"].map((l) => tg("level", l, s.level, l[0].toUpperCase() + l.slice(1))).join("")}</div>`;
      opts += `<div class="row" style="gap:3vw"><div><h4>Questions</h4><div class="toggle-grid">${[5, 10, 15, 20].map((n) => tg("count", n, s.count, n)).join("")}</div></div>
        <div><h4>Seconds each</h4><div class="toggle-grid">${(s.type === "quiz" ? [10, 15, 20, 30] : [30, 40, 45, 60]).map((n) => tg("time", n, s.time, n + "s")).join("")}</div></div>
        <div><h4>Auto-advance</h4><div class="toggle-grid">${[0, 6, 10].map((n) => tg("auto", n, s.autoNext, n ? n + "s" : "Off")).join("")}</div></div></div>`;
      const ru = H.rules;
      const num = (k, v, w = 5) => `<input type="number" class="num" data-rule="${k}" value="${v}" style="width:${w}em" />`;
      const presetOn = (k) => { const p = RULE_PRESETS[k].set; return Object.keys(p).every((x) => JSON.stringify(p[x]) === JSON.stringify(ru[x])); };
      opts += `<hr class="sep"/><h4>⚖️ Scoring rules <span class="muted">— you decide</span></h4>
        <div class="toggle-grid">${Object.entries(RULE_PRESETS).map(([k, p]) => `<button id="preset-${k}" class="${presetOn(k) ? "on" : ""}" data-act="preset" data-val="${k}">${p.label}</button>`).join("")}</div>
        <div class="rules-row">
          ${ru.mode === "speed" ? `<label>Fastest correct ${num("max", ru.max)}</label><label>Slowest correct ${num("min", ru.min)}</label>` : ""}
          ${ru.mode === "order" ? `<label>Points by place (1st, 2nd, 3rd…) <input type="text" class="num" data-rule="order" value="${ru.order.join(", ")}" style="width:13em" /></label><label>Everyone else who's right ${num("orderRest", ru.orderRest)}</label>` : ""}
          ${ru.mode === "flat" ? `<label>Points for a correct answer ${num("max", ru.max)}</label>` : ""}
          <label>Wrong answer penalty ${num("wrongPenalty", ru.wrongPenalty, 4)}</label>
          <label>Streak bonus ${num("streakBonus", ru.streakBonus, 4)} after ${num("streakAfter", ru.streakAfter, 3)} in a row</label>
          <label class="chk"><input type="checkbox" data-rule="lastDouble" ${ru.lastDouble ? "checked" : ""}/> Double points on the last question</label>
        </div>`;
      return `${header()}<h2 style="margin:0">Choose the next game ${H.roundsPlayed ? `<span class="muted">(round ${H.roundsPlayed + 1} — scores carry over)</span>` : ""}</h2>
        <div class="setup">${cards}</div><div class="opts">${opts}</div>
        <div class="footer-bar"><button id="btnBack" data-act="lobby">◀ Lobby</button><button id="btnQs2" data-act="questions" class="ghost">📚 Add / generate questions</button><span class="spacer"></span>
        <button id="btnGo" class="primary" data-act="start" style="font-size:1.4em" ${s.type === "quiz" && !s.topics.length ? "disabled" : ""}>Start ${GAME_TYPES[s.type].name} ▶</button></div>`;
    }

    function renderQuestion() {
      const R = H.round, item = R.items[R.idx], left = Math.max(0, R.time - elapsed());
      const top = `<div class="q-top">${timerHtml(left, R.time)}<div><div style="font-weight:800;font-size:1.2em">${GAME_TYPES[R.type].icon} ${GAME_TYPES[R.type].name} · ${R.idx + 1} / ${R.items.length}</div>
        <div class="muted">${item.kind === "mcq" ? esc(item.icon + " " + item.topic) : item.kind === "spell" ? "Level: " + esc(item.level) : esc(item.category)}</div></div>
        <span class="spacer"></span><div class="answered" id="answered">${answeredText()}</div><button id="btnSkip" data-act="next" class="ghost">Reveal ▶</button></div>`;
      let body = "";
      if (item.kind === "mcq") {
        body = `<div class="question-text">${esc(item.q)}</div><div class="options-grid">${item.options.map((o, i) => `<div class="opt o${i}"><span class="shape">${SHAPES[i]}</span>${esc(o)}</div>`).join("")}</div>`;
      } else if (item.kind === "spell") {
        const blanked = esc(item.sentence).replace(new RegExp(item.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "ig"), "_____");
        body = `<div class="spell-box"><div class="speaker">🔊</div><div class="question-text" style="margin:0">Spell the word you hear!</div>
          <div class="fact"><b>Meaning:</b> ${esc(item.meaning)}</div><div class="fact"><b>Sentence:</b> ${blanked}</div>
          <button id="btnRepeat" data-act="repeat" style="font-size:1.2em">🔁 Say it again</button>
          <div class="hint">No sound? The quizmaster's phone shows the word to read out loud.</div></div>`;
      } else {
        const g = guessProgress(item, elapsed());
        body = `<div class="category">Guess the <b>${esc(item.category)}</b></div><div class="blanks" id="blanks">${blanksHtml(item, g.letters)}</div><div class="clues" id="clues">${cluesHtml(item, g.clues)}</div>`;
        lastClueCount = g.clues;
      }
      return header() + top + body;
    }

    function renderReveal() {
      const R = H.round, item = R.items[R.idx];
      const right = scoredPlayers().filter((p) => R.answers[p.pid]?.correct).sort((a, b) => R.answers[a.pid].t - R.answers[b.pid].t);
      let main = "";
      if (item.kind === "mcq") {
        const counts = item.options.map((_, i) => scoredPlayers().filter((p) => R.answers[p.pid]?.value === i).length);
        main = `<div class="question-text" style="font-size:1.8em">${esc(item.q)}</div><div class="options-grid">${item.options.map((o, i) => `<div class="opt o${i} ${i === item.answer ? "correct" : "dim"}"><span class="shape">${i === item.answer ? "✔" : SHAPES[i]}</span>${esc(o)}<span class="count">${counts[i]}</span></div>`).join("")}</div>`;
      } else if (item.kind === "spell") {
        const wrong = scoredPlayers().filter((p) => R.answers[p.pid] && !R.answers[p.pid].correct);
        main = `<div class="muted" style="text-align:center">The correct spelling is</div><div class="answer-big">${esc(item.word)}</div>
          ${wrong.length ? `<div class="fact"><b>Close tries:</b> ${wrong.map((p) => `${esc(p.name)}: “${esc(R.answers[p.pid].value)}”`).join(" · ")}</div>` : ""}`;
      } else {
        main = `<div class="muted" style="text-align:center">It was…</div><div class="blanks">${blanksHtml(item, 0, true)}</div><div class="answer-big" style="font-size:1.6em">${esc(item.answer)}</div>
          <div class="clues">${cluesHtml(item, item.clues.length)}</div>`;
      }
      const fact = item.kind === "mcq" && item.fact ? `<div class="fact">💡 ${esc(item.fact)}</div>` : "";
      const PL = ["🥇", "🥈", "🥉"];
      const winners = right.length ? `<div class="winners">${right.map((p, i) => `<span class="chip">${PL[i] || `<span class="tag">${i + 1}th</span>`} ${esc(p.avatar)} ${esc(p.name)} <span style="color:#7dffb1">+${R.deltas[p.pid]}</span></span>`).join("")}</div>` : `<div class="empty">Nobody got this one! 😅</div>`;
      const last = R.idx + 1 >= R.items.length;
      return `${header()}<div class="reveal-grid"><div style="display:flex;flex-direction:column;gap:1vw">${main}${fact}<h3 style="margin:.3em 0 0">✅ Got it right</h3>${winners}</div>
        <div class="board"><h3>🏆 Leaderboard</h3>${boardHtml(8, R.deltas)}</div></div>
        <div class="footer-bar"><span class="muted">${R.idx + 1} / ${R.items.length}${H.setup.autoNext ? ` · next in ${H.setup.autoNext}s` : ""}</span><span class="spacer"></span>
        <button id="btnEnd" data-act="endround" class="ghost">End round</button>
        <button id="btnNext" class="primary" data-act="next" style="font-size:1.3em">${last ? "See results 🏆" : "Next question ▶"}</button></div>`;
    }

    function renderFinal() {
      const r = ranking();
      let top = "";
      if (H.teamMode) {
        const ts = teamScores(); const win = ts.A === ts.B ? null : ts.A > ts.B ? "A" : "B";
        top = `<div class="answer-big">${win ? `🏆 ${esc(H.teamNames[win])} wins!` : "🤝 It's a draw!"}</div>
          <div class="teams-row">${["A", "B"].map((t) => `<div class="team-box ${t}"><h3><span>${esc(H.teamNames[t])}</span><span>${ts[t]} <span class="hint">avg / player</span></span></h3>${scoredPlayers().filter((p) => p.team === t).sort((a, b) => b.score - a.score).map((p) => chip(p, { score: true })).join(" ")}</div>`).join("")}</div>`;
      } else {
        const order = [r[1], r[0], r[2]];
        top = `<div class="podium">${order.map((p, i) => p ? `<div class="pod p${[2, 1, 3][i]}"><div class="av">${esc(p.avatar)}</div><div class="nm">${esc(p.name)}</div><div>${p.score} pts</div><div class="bar">${[2, 1, 3][i]}</div></div>` : "").join("")}</div>`;
      }
      return `${header()}<h1 style="text-align:center;margin:0">🎉 Round ${H.roundsPlayed} results</h1>${top}
        <div class="board">${boardHtml(20, null, !H.teamMode)}</div>
        <div class="footer-bar"><button id="btnLobby" data-act="lobby">◀ Lobby</button><button id="btnReset2" data-act="reset" class="ghost">Reset scores</button><span class="spacer"></span>
        <button id="btnAgain" class="primary" data-act="tosetup" style="font-size:1.3em">Play another round ▶</button></div>`;
    }

    // ---- 📚 Questions page: add your own, import, generate with AI
    function renderQuestions() {
      const c = Bank.loadCustom(), cfg = Bank.aiCfg(), ai = QS.ai, TOP = Bank.topics();
      const total = { quiz: TOP.reduce((n, t) => n + t.questions.length, 0), spell: Bank.spellWords().length, guess: Bank.guessItems().length };
      const mine = c.quiz.length + c.spell.length + c.guess.length;
      const tabs = [["add", "➕ Add your own"], ["ai", "✨ Generate with AI"], ["mine", `⭐ My questions (${mine})`]]
        .map(([k, l]) => `<button id="qtab-${k}" class="${QS.tab === k ? "primary" : ""}" data-act="q-tab" data-val="${k}">${l}</button>`).join("");
      let body = "";
      if (QS.tab === "add") {
        body = `<p class="muted" style="margin:0">Paste questions below, either <b>rows from a spreadsheet</b> (Google Sheets / Excel) or <b>JSON</b>. Spreadsheet columns:
          <b>topic · question · correct answer · wrong 1 · wrong 2 · wrong 3 · fun fact</b>. Use an existing topic name to add to it, or a new name to create a topic.</p>
          <textarea id="impText" data-qs="q.imp" rows="9" placeholder="Bible Facts&#9;Who built the ark?&#9;Noah&#9;Moses&#9;Abraham&#9;David&#9;It took him many years!">${esc(QS.imp)}</textarea>
          <div class="row"><button class="primary" data-act="q-import">Add these questions</button>
            <label class="ghost songbtn">📂 Load a file<input type="file" id="impFile" accept=".json,.csv,.tsv,.txt" hidden /></label>
            <button class="ghost" data-act="q-example" data-val="sheet">Example: spreadsheet rows</button>
            <button class="ghost" data-act="q-example" data-val="json">Example: JSON (all 3 games)</button></div>
          ${QS.impMsg ? `<div class="fact">${QS.impMsg}</div>` : ""}`;
      } else if (QS.tab === "ai") {
        const models = Bank.MODELS.map((m) => `<option value="${m.id}" ${(cfg.model || Bank.MODELS[0].id) === m.id ? "selected" : ""}>${esc(m.label)}</option>`).join("");
        const sel = (k, opts) => `<select data-qs="ai.${k}">${opts.map(([v, l]) => `<option value="${v}" ${String(ai[k]) === String(v) ? "selected" : ""}>${l}</option>`).join("")}</select>`;
        body = `<div class="ai-grid">
            <label>Claude API key <input type="password" data-qs="aiKey" placeholder="sk-ant-…" value="${esc(cfg.apiKey || "")}" autocomplete="off" /></label>
            <label>Model <select data-qs="aiModel">${models}</select></label>
            <label>Game ${sel("type", [["quiz", "❓ Quiz"], ["spell", "🐝 Spelling Bee"], ["guess", "🕵🏾 Guess the Name"]])}</label>
            <label>Topic / category <input type="text" list="topicList" data-qs="ai.topic" value="${esc(ai.topic)}" placeholder="e.g. Nollywood classics, Book of Acts, Lagos…" ${ai.type === "spell" ? "disabled" : ""}/></label>
            <datalist id="topicList">${TOP.map((t) => `<option value="${esc(t.name)}">`).join("")}</datalist>
            <label>Difficulty ${sel("difficulty", [["mixed", "Mixed"], ["easy", "Easy (kids can play)"], ["medium", "Medium"], ["hard", "Hard"]])}</label>
            <label>How many ${sel("count", [[5, 5], [10, 10], [15, 15], [20, 20]])}</label>
          </div>
          <label>Anything specific? <span class="muted">(optional)</span><textarea data-qs="ai.notes" rows="2" placeholder="e.g. focus on the 1990s, include Igbo words, about the life of Joseph, our church is RCCG…">${esc(ai.notes)}</textarea></label>
          <div class="row"><button class="primary" data-act="q-gen" ${ai.busy ? "disabled" : ""}>${ai.busy ? "⏳ Writing questions…" : "✨ Generate"}</button>
            <span class="hint">Get a key at console.anthropic.com → API keys. It's saved only on this device. Each batch costs a few US cents (Opus 5.5 ≈ 10–30¢; Haiku is much cheaper). AI can be wrong, so read each question before adding it.</span></div>
          ${ai.msg ? `<div class="fact">${ai.msg}</div>` : ""}
          ${ai.results.length ? `<div class="ai-results">${ai.results.map((q, i) => `<label class="ai-item"><input type="checkbox" data-act="q-pick" data-val="${i}" ${ai.picked[i] !== false ? "checked" : ""}/>
            <div>${q.type === "quiz" ? `<b>${esc(q.q)}</b><br/>✅ ${esc(q.correct)} <span class="muted">· ❌ ${esc((q.wrong || []).join(" · "))}</span>${q.fact ? `<br/><span class="muted">💡 ${esc(q.fact)}</span>` : ""}`
              : q.type === "spell" ? `<b>${esc(q.word)}</b> <span class="tag">${esc(q.level)}</span><br/><span class="muted">${esc(q.meaning)} — “${esc(q.sentence)}”</span>`
              : `<b>${esc(q.answer)}</b> <span class="tag">${esc(q.category)}</span><br/><span class="muted">${(q.clues || []).map(esc).join(" → ")}</span>`}</div></label>`).join("")}</div>
            <div class="row"><button class="primary" data-act="q-addai">Add ticked questions</button><button class="ghost" data-act="q-clearai">Discard</button></div>` : ""}`;
      } else {
        const list = (type, label, fmt) => c[type].length ? `<h4>${label} (${c[type].length})</h4>${c[type].map((x, i) => `<div class="brow"><span style="flex:1">${fmt(x)}</span><button class="ghost" data-act="q-del" data-type="${type}" data-val="${i}">✕</button></div>`).join("")}` : "";
        body = mine ? `${list("quiz", "Quiz", (q) => `<span class="tag">${esc(q.topic)}</span> ${esc(q.q)} → <b>${esc(q.options[q.answer])}</b>`)}
          ${list("spell", "Spelling Bee", (w) => `<b>${esc(w.word)}</b> <span class="muted">${esc(w.level)}</span>`)}
          ${list("guess", "Guess the Name", (g) => `<b>${esc(g.answer)}</b> <span class="muted">${esc(g.category)}</span>`)}
          <div class="row"><button data-act="q-export">⬇️ Download my questions (backup)</button><button class="ghost" data-act="q-clearall">Delete all my questions</button></div>`
          : `<div class="empty">You haven't added any questions yet. Use “Add your own” or “Generate with AI”.</div>`;
      }
      return `${header()}<div id="qpage" class="qpage">
        <div class="row"><h2 style="margin:0">📚 Questions</h2><span class="muted">Quiz ${total.quiz} · Spelling ${total.spell} · Guess ${total.guess}${mine ? ` (incl. ${mine} of yours)` : ""}</span><span class="spacer"></span>
          <button class="ghost" data-act="q-seen" title="Questions already played are kept for last. Reset that memory.">↺ Forget played questions</button></div>
        <div class="row">${tabs}</div>
        <div class="opts">${body}</div>
        <div class="hint">Your questions are saved in this browser on this device. Use “Download my questions” to back them up, or send the file to whoever maintains the game so they can be added for everyone.</div>
        <div class="footer-bar"><button data-act="q-back">◀ Back</button></div></div>`;
    }

    function doImport() {
      try {
        const items = Bank.parseAny(QS.imp);
        if (!items.length) { QS.impMsg = "Nothing to add. Paste some questions first."; return render(true); }
        const r = Bank.addItems(items);
        QS.impMsg = `✅ Added <b>${r.added}</b> question${r.added === 1 ? "" : "s"}.` + (r.skipped.length ? ` Skipped ${r.skipped.length}: <span class="muted">${r.skipped.slice(0, 6).map(esc).join("; ")}${r.skipped.length > 6 ? "…" : ""}</span>` : "");
        if (r.added) QS.imp = "";
        syncTopics();
      } catch (e) { QS.impMsg = "❌ Couldn't read that: " + esc(e.message || e) + ". Check the format (try an example)."; }
      render(true);
    }
    function syncTopics() { const ids = Bank.topics().map((t) => t.id); for (const id of ids) if (id.startsWith("custom-") && !H.setup.topics.includes(id)) H.setup.topics.push(id); save(); }

    const EXAMPLES = {
      sheet: "topic\tquestion\tcorrect\twrong 1\twrong 2\twrong 3\tfun fact\nOur Family\tWhich year did Mummy and Daddy wed?\t1998\t1995\t2001\t1999\tThe reception was in Surulere!\nBible Facts\tWho built the ark?\tNoah\tMoses\tAbraham\tDavid\t",
      json: JSON.stringify({ quiz: [{ topic: "Our Family", q: "What is Grandma's village?", correct: "Ogidi", wrong: ["Nnewi", "Awka", "Onitsha"], fact: "" }],
        spell: [{ word: "hallelujah", level: "hard", meaning: "A shout of praise to God.", sentence: "The choir sang hallelujah." }],
        guess: [{ answer: "Uncle Tunde", accept: ["tunde"], category: "Family Member", clues: ["He lives in Ibadan.", "He always brings suya.", "He's Daddy's younger brother."] }] }, null, 2),
    };

    async function onQuestionsAction(act, b) {
      const ai = QS.ai;
      if (act === "q-tab") QS.tab = b.dataset.val;
      else if (act === "q-back") { H.phase = "setup"; save(); render(); sendViews(); return; }
      else if (act === "q-import") return doImport();
      else if (act === "q-example") { QS.imp = EXAMPLES[b.dataset.val]; QS.impMsg = "Example loaded. Edit it, then press “Add these questions”."; }
      else if (act === "q-del") { Bank.removeItem(b.dataset.type, Number(b.dataset.val)); }
      else if (act === "q-export") { Bank.exportJson(); return; }
      else if (act === "q-clearall") { if (!confirm("Delete ALL the questions you added? (Download a backup first!)")) return; Bank.clearCustom(); }
      else if (act === "q-seen") { Bank.resetSeen(); H.used = {}; save(); toast("Done. All questions count as unplayed again."); return; }
      else if (act === "q-pick") { ai.picked[b.dataset.val] = b.checked; return; }
      else if (act === "q-clearai") { ai.results = []; ai.picked = {}; ai.msg = ""; }
      else if (act === "q-addai") {
        const chosen = ai.results.filter((_, i) => ai.picked[i] !== false);
        const r = Bank.addItems(chosen, { topic: ai.topic || "AI Questions" });
        ai.msg = `✅ Added <b>${r.added}</b>.` + (r.skipped.length ? ` Skipped ${r.skipped.length} (${r.skipped.slice(0, 3).map(esc).join("; ")}).` : "") + " They're now in the game.";
        ai.results = []; ai.picked = {}; syncTopics();
      } else if (act === "q-gen") {
        const cfg = Bank.aiCfg();
        if (!cfg.apiKey) { ai.msg = "Paste your Claude API key first."; return render(true); }
        if (ai.type !== "spell" && !ai.topic.trim()) { ai.msg = "Type a topic first (pick one from the list or make up a new one)."; return render(true); }
        ai.busy = true; ai.msg = "Claude is writing and fact-checking your questions… this can take up to a minute."; ai.results = []; render(true);
        try {
          const ctx = Bank.promptContext(ai.type, ai.topic.trim());
          ai.results = await Bank.generate({ apiKey: cfg.apiKey, model: cfg.model || Bank.MODELS[0].id, type: ai.type, topic: ai.topic.trim(), difficulty: ai.difficulty, count: Number(ai.count), notes: ai.notes.trim(), ...ctx });
          ai.picked = {};
          ai.msg = `Here are ${ai.results.length}. Untick any you don't like (or that look wrong), then add them.`;
        } catch (e) { ai.msg = "❌ " + esc(e.message || e); }
        ai.busy = false;
      }
      render(true);
    }

    // ---- TV clicks
    $app.addEventListener("click", (e) => {
      const b = e.target.closest("[data-act]"); if (!b) return;
      const act = b.dataset.act, s = H.setup;
      if (act.startsWith("q-")) return onQuestionsAction(act, b);
      switch (act) {
        case "mute": window.Sound && Sound.toggleMute(); break;
        case "nosong": window.Sound && Sound.useCustomSong(null); break;
        case "questions": H.phase = "questions"; save(); render(true); sendViews(); return;
        case "preset": Object.assign(H.rules, RULE_PRESETS[b.dataset.val].set); localStorage.setItem(RULES_KEY, JSON.stringify(H.rules)); break;
        case "teams": H.teamMode = !H.teamMode; if (H.teamMode) balanceTeams(); else scoredPlayers().forEach((p) => (p.team = null)); break;
        case "balance": balanceTeams(); break;
        case "swap": { const p = H.players[b.dataset.pid]; if (p) p.team = p.team === "A" ? "B" : "A"; break; }
        case "kick": { const pid = b.dataset.pid; if (!confirm(`Remove ${H.players[pid]?.name}?`)) return; send(pid, { t: "kicked" }); delete H.players[pid]; try { conns[pid]?.close(); } catch (_) {} delete conns[pid]; break; }
        case "rename": { const n = prompt("Team name:", H.teamNames[b.dataset.team]); if (n && n.trim()) H.teamNames[b.dataset.team] = n.trim().slice(0, 20); break; }
        case "reset": if (!confirm("Reset everyone's score to 0?")) return; scoredPlayers().forEach((p) => { p.score = 0; p.streak = 0; }); H.roundsPlayed = 0; break;
        case "fs": (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {}); return;
        case "newgame": if (!confirm("Start a brand-new room? Everyone will need to re-join.")) return; localStorage.removeItem(HOST_KEY); location.reload(); return;
        case "tosetup": H.phase = "setup"; break;
        case "lobby": clearInterval(tickTimer); H.phase = "lobby"; break;
        case "type": s.type = b.dataset.type; s.time = GAME_TYPES[s.type].time; break;
        case "alltopics": { const ids = Bank.topics().map((t) => t.id); s.topics = ids.every((id) => s.topics.includes(id)) ? [] : ids; break; }
        case "topic": { const id = b.dataset.val; s.topics = s.topics.includes(id) ? s.topics.filter((x) => x !== id) : [...s.topics, id]; break; }
        case "level": s.level = b.dataset.val; break;
        case "count": s.count = Number(b.dataset.val); break;
        case "time": s.time = Number(b.dataset.val); break;
        case "auto": s.autoNext = Number(b.dataset.val); break;
        case "start": startRound(); return;
        case "next": advance(); return;
        case "endround": onControl({ action: "end" }); return;
        case "repeat": { const it = H.round?.items[H.round.idx]; if (it) sayWord(it); return; }
      }
      save(); render(true); sendViews();
    });
    $app.addEventListener("input", (e) => {
      const t = e.target;
      if (t.id === "vol") window.Sound && Sound.setMusicVol(Number(t.value));
      if (t.dataset.qs) { // questions page fields: remember what's typed
        const [grp, k] = t.dataset.qs.split("."); if (k) (grp === "ai" ? QS.ai : QS)[k] = t.type === "number" ? Number(t.value) : t.value;
        if (t.dataset.qs === "aiKey") Bank.saveAiCfg({ apiKey: t.value.trim() });
      }
    });
    $app.addEventListener("change", (e) => {
      const t = e.target;
      if (t.id === "songFile" && t.files[0]) { window.Sound && Sound.useCustomSong(t.files[0]); render(true); }
      if (t.id === "impFile" && t.files[0]) { t.files[0].text().then((txt) => { QS.imp = txt; doImport(); }); }
      if (t.dataset.rule) {
        const k = t.dataset.rule, ru = H.rules;
        if (k === "lastDouble") ru.lastDouble = t.checked;
        else if (k === "order") { const list = t.value.split(/[ ,]+/).map(Number).filter((n) => Number.isFinite(n)); if (list.length) ru.order = list; }
        else { const v = Number(t.value); if (Number.isFinite(v)) ru[k] = Math.round(v); }
        if (ru.mode === "speed" && ru.min > ru.max) ru.min = ru.max;
        ru.streakAfter = Math.max(1, ru.streakAfter);
        localStorage.setItem(RULES_KEY, JSON.stringify(ru)); save(); render(true);
      }
      if (t.dataset.qs) { const [grp, k] = t.dataset.qs.split("."); if (k) (grp === "ai" ? QS.ai : QS)[k] = t.type === "number" ? Number(t.value) : t.value; if (t.dataset.qs === "aiModel") Bank.saveAiCfg({ model: t.value }); if (t.dataset.qs === "ai.type") render(true); }
    });
    document.addEventListener("keydown", (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT") return;
      if (e.key === "n" || e.key === "N" || e.key === "ArrowRight" || e.key === "MediaTrackNext") { e.preventDefault(); advance(); }
    });
    // presence check: mark players offline if their phone stops pinging
    setInterval(() => { let ch = false; for (const p of Object.values(H.players)) if (p.online && now() - (p.lastSeen || 0) > 12000) { p.online = false; ch = true; } if (ch && H.phase === "lobby") render(); }, 4000);
    window.addEventListener("beforeunload", save);
    window.__host = H; // handy for debugging
    if (H.phase === "question") { finalizeQuestion(); H.phase = "reveal"; } // a running timer can't be resumed cleanly
    save(); render();
  }

  // ================================================================= PLAYER (phone)
  function startPlayer(code) {
    code = code.toUpperCase();
    const KEY = "naija-gn-player-" + code;
    let me = JSON.parse(localStorage.getItem(KEY) || "null");
    let peer = null, conn = null, view = null, lastPong = 0, status = "connecting", joined = false, draft = "", kicked = false;
    let useNativeKb = !!localStorage.getItem("naija-gn-nativekb");
    document.addEventListener("pointerdown", () => window.Sound && Sound.unlock(), { once: true }); // phones need a tap before sound can play

    function save() { localStorage.setItem(KEY, JSON.stringify(me)); localStorage.setItem("naija-gn-lastname", JSON.stringify({ name: me.name, avatar: me.avatar })); }

    function connect() {
      if (kicked) return;
      status = "connecting"; paint();
      if (!peer || peer.destroyed) {
        peer = new Peer(peerOptions());
        peer.on("open", openConn);
        peer.on("error", (e) => { console.warn("peer error", e.type); if (e.type === "peer-unavailable") { status = "Can't find room " + code + " — is the TV on?"; paint(); } scheduleRetry(); });
        peer.on("disconnected", () => { try { peer.reconnect(); } catch (_) {} });
      } else if (peer.open) openConn();
    }
    function openConn() {
      try { conn?.close(); } catch (_) {}
      conn = peer.connect(ID_PREFIX + code.toLowerCase(), { reliable: true, serialization: "json" });
      conn.on("open", () => { status = "online"; lastPong = Date.now(); conn.send({ t: "join", pid: me.pid, name: me.name, avatar: me.avatar, quizmaster: me.quizmaster }); joined = true; paint(); });
      conn.on("data", (m) => {
        lastPong = Date.now();
        if (m.t === "view") {
          const prevScreen = view?.screen, prevQn = view?.qn; view = m.view;
          if (view.screen === "spell" && (prevScreen !== "spell" || prevQn !== view.qn)) draft = ""; // new word: start empty
          paint();
          if (view.screen === "result" && prevScreen !== "result") {
            if (navigator.vibrate) navigator.vibrate(view.correct ? 60 : [40, 60, 40]);
            window.Sound && Sound.sfx(view.correct ? "correct" : "wrong");
          }
          if (view.screen === "final" && prevScreen !== "final") window.Sound && Sound.sfx("fanfare");
        }
        if (m.t === "kicked") { kicked = true; localStorage.removeItem(KEY); try { conn.close(); peer.destroy(); } catch (_) {} $app.innerHTML = `<div class="center-screen"><h2>You were removed from the game</h2><button onclick="location.reload()">Join again</button></div>`; }
      });
      conn.on("close", () => { status = "reconnecting"; paint(); scheduleRetry(); });
      conn.on("error", () => scheduleRetry());
    }
    let retryT = null;
    function scheduleRetry() { if (kicked) return; clearTimeout(retryT); retryT = setTimeout(connect, 2500); }
    setInterval(() => {
      if (!joined || kicked) return;
      if (conn && conn.open) { try { conn.send({ t: "ping", pid: me.pid }); } catch (_) {} }
      if (Date.now() - lastPong > 10000 && status === "online") { status = "reconnecting"; paint(); connect(); }
    }, 3000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden && joined && (!conn || !conn.open)) connect(); });

    function sendMsg(m) { if (conn && conn.open) conn.send({ ...m, pid: me.pid }); else toast("Not connected — reconnecting…"); }

    // ---- screens
    function joinForm() {
      const last = JSON.parse(localStorage.getItem("naija-gn-lastname") || "null") || {};
      let avatar = last.avatar || AVATARS[Math.floor(Math.random() * AVATARS.length)];
      $app.innerHTML = `<div class="phone"><div class="phone-main"><div class="phone-card">
        <div class="logo" style="font-size:2rem"><span class="flag"></span>Games Night</div>
        <div>Joining room <b style="color:var(--gold);letter-spacing:.1em">${esc(code)}</b></div>
        <input type="text" id="nm" maxlength="18" placeholder="Your name" value="${esc(last.name || "")}" autocomplete="nickname" />
        <div class="avatars">${AVATARS.map((a) => `<button data-av="${a}" class="${a === avatar ? "on" : ""}">${a}</button>`).join("")}</div>
        <label class="row" style="justify-content:center;font-size:.9rem"><input type="checkbox" id="qm" /> I'm the quizmaster (control the game, not scored)</label>
        <button class="primary" id="go" style="font-size:1.2rem">Join game ▶</button>
      </div></div></div>`;
      $app.querySelectorAll("[data-av]").forEach((b) => b.onclick = () => { avatar = b.dataset.av; $app.querySelectorAll("[data-av]").forEach((x) => x.classList.toggle("on", x === b)); });
      const go = () => {
        window.Sound && Sound.unlock();
        const name = document.getElementById("nm").value.trim(); if (!name) { toast("Please enter your name"); return; }
        me = { pid: rid(), name, avatar, quizmaster: document.getElementById("qm").checked }; save(); connect();
      };
      document.getElementById("go").onclick = go;
      document.getElementById("nm").onkeydown = (e) => { if (e.key === "Enter") go(); };
    }

    function paint() {
      if (!me) return joinForm();
      const v = view;
      const dot = `<span class="status-dot ${status === "online" ? "" : "off"}"></span>`;
      const top = `<div class="phone-top">${dot}<span class="av">${esc(me.avatar)}</span><span>${esc(me.name)}${v?.teamName ? ` <span class="tag">${esc(v.teamName)}</span>` : ""}</span>${v && v.role !== "qm" ? `<span class="score">${v.score} pts${v.rank ? " · #" + v.rank : ""}</span>` : ""}</div>`;
      let main = "";
      if (!v || status !== "online" && !v) main = `<div class="phone-card"><div class="big-emoji">📡</div><h2>${status === "online" ? "Connected!" : esc(status === "connecting" ? "Connecting to the TV…" : status)}</h2><div class="muted">Room ${esc(code)}</div></div>`;
      else if (v.screen === "qm") main = qmPanel(v);
      else if (v.screen === "lobby") main = `<div class="phone-card"><div class="big-emoji">${esc(me.avatar)}</div><h2>You're in!</h2><div class="muted">Look at the TV — the game will start soon.</div>${v.teamName ? `<div>You're on <b>${esc(v.teamName)}</b></div>` : ""}</div>`;
      else if (v.screen === "mcq") {
        if (v.done) main = `<div class="phone-card"><div class="big-emoji">🔒</div><h2>Answer locked in!</h2><div class="answer-btns" style="grid-template-columns:1fr;min-height:0"><button class="o${v.picked}" style="min-height:auto" disabled><span class="shape">${SHAPES[v.picked]}</span>${esc(v.options[v.picked])}</button></div><div class="muted">Wait for the others…</div></div>`;
        else main = `<div class="muted" style="text-align:center">Q${v.qn + 1}/${v.total} · ${esc(v.q)}</div><div class="answer-btns">${v.options.map((o, i) => `<button class="o${i}" data-ans="${i}"><span class="shape">${SHAPES[i]}</span>${esc(o)}</button>`).join("")}</div>`;
      } else if (v.screen === "spell") {
        if (v.done) main = `<div class="phone-card"><div class="big-emoji">🔒</div><h2>Spelling locked in!</h2><div class="muted">Wait for the others…</div></div>`;
        else if (useNativeKb) main = `<div class="phone-card"><h2>🐝 Spell the word</h2><div class="muted">Listen to the TV. Meaning: ${esc(v.meaning)}</div>
          <input type="text" id="txt" name="spell-${v.qn}-${Date.now() % 1000}" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" inputmode="text" data-gramm="false" placeholder="Type the spelling" value="${esc(draft)}" />
          <button class="primary" id="sub" style="font-size:1.2rem">Submit ✔</button>
          <button class="ghost" data-kb="custom" style="font-size:.85rem">🔤 Use the game keyboard (no autocorrect)</button></div>`;
        else main = `<div class="phone-card spell-card"><div class="muted" style="font-size:.9rem">🐝 Listen to the TV · <i>${esc(v.meaning)}</i></div>
          <div class="spell-display" id="spellDisp">${esc(draft) || '<span class="muted">tap the letters</span>'}</div>
          <div class="kb">${["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"].map((r, ri) => `<div class="kb-row">${ri === 2 ? `<button class="kb-key wide" data-k="-">-</button>` : ""}${[...r].map((ch) => `<button class="kb-key" data-k="${ch}">${ch}</button>`).join("")}${ri === 2 ? `<button class="kb-key wide" data-k="BS">⌫</button>` : ""}</div>`).join("")}
            <div class="kb-row"><button class="kb-key wide" data-k="'">'</button><button class="kb-key wide" data-k="CLR">Clear</button><button class="primary kb-submit" id="kbSub">Submit ✔</button></div></div>
          <div class="hint">One try only. <a href="#" data-kb="native">Use my phone keyboard instead</a></div></div>`;
      } else if (v.screen === "guess") {
        if (v.done) main = `<div class="phone-card ${v.correct ? "result-ok" : "result-bad"}"><div class="big-emoji">${v.correct ? "✅" : "🙈"}</div><h2>${v.correct ? "You got it!" : "Out of tries"}</h2><div class="muted">Wait for the reveal…</div></div>`;
        else main = `<div class="phone-card"><h2>Guess the ${esc(v.category)}</h2><div class="phone-clues">${v.clues.map((c, i) => `<div>🔎 <b>${i + 1}.</b> ${esc(c)}</div>`).join("")}</div>
          ${v.last ? `<div style="color:#ff9aa8">❌ Not “${esc(v.last)}” — ${v.attemptsLeft} ${v.attemptsLeft === 1 ? "try" : "tries"} left</div>` : `<div class="muted">${v.attemptsLeft} tries. Guess early = more points!</div>`}
          <input type="text" id="txt" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Your guess" value="${esc(draft)}" />
          <button class="primary" id="sub" style="font-size:1.2rem">Guess ✔</button></div>`;
      } else if (v.screen === "result") {
        const PL = ["1st", "2nd", "3rd"];
        main = `<div class="phone-card ${v.correct ? "result-ok" : "result-bad"}"><div class="big-emoji">${v.correct ? (v.place === 1 ? "🥇" : v.place === 2 ? "🥈" : v.place === 3 ? "🥉" : "🎉") : v.answered ? "❌" : "⏰"}</div>
          <h2>${v.correct ? "Correct! +" + v.points : v.answered ? "Not this time" + (v.points < 0 ? ` (${v.points})` : "") : "Time up!"}</h2>
          ${v.correct && v.place ? `<div>You were <b>${PL[v.place - 1] || v.place + "th"}</b> to get it right${v.place === 1 ? " ⚡" : ""}</div>` : ""}
          ${v.lastDouble ? `<div>✨ Double points question!</div>` : ""}
          ${v.correct ? (v.streakBonus && v.streak >= v.streakAfter ? `<div>🔥 ${v.streak} in a row! (+${v.streakBonus} bonus)</div>` : "") : `<div>Answer: <b>${esc(v.correctText)}</b></div>`}
          <div class="muted">You're #${v.rank} with ${v.score} points</div></div>`;
      } else if (v.screen === "final") {
        const medal = ["🥇", "🥈", "🥉"][v.rank - 1] || "👏🏾";
        main = `<div class="phone-card"><div class="big-emoji">${medal}</div><h2>You finished #${v.rank}</h2><div>${v.score} points</div>
          ${v.teamScores ? `<div class="muted">Team average — ${esc(v.teamNames.A)}: ${v.teamScores.A} · ${esc(v.teamNames.B)}: ${v.teamScores.B}</div>` : ""}<div class="muted">Watch the TV for the next round!</div></div>`;
      } else main = `<div class="phone-card"><h2>Waiting…</h2></div>`;
      const prevFocus = document.activeElement?.id;
      $app.innerHTML = `<div class="phone">${top}<div class="phone-main">${main}</div></div>`;
      $app.querySelectorAll("[data-ans]").forEach((b) => b.onclick = () => { window.Sound && Sound.sfx("tap"); sendMsg({ t: "answer", qn: v.qn, value: Number(b.dataset.ans) }); $app.querySelectorAll("[data-ans]").forEach((x) => (x.disabled = true)); });
      // spelling keyboard
      $app.querySelectorAll("[data-k]").forEach((b) => b.onclick = () => {
        const k = b.dataset.k;
        if (k === "BS") draft = draft.slice(0, -1); else if (k === "CLR") draft = ""; else if (draft.length < 30) draft += k.toLowerCase();
        const d = document.getElementById("spellDisp"); if (d) d.innerHTML = esc(draft) || '<span class="muted">tap the letters</span>';
        if (navigator.vibrate) navigator.vibrate(8);
      });
      const kbSub = document.getElementById("kbSub");
      if (kbSub) kbSub.onclick = () => { if (!draft.trim()) return toast("Tap the letters first"); window.Sound && Sound.sfx("tap"); sendMsg({ t: "answer", qn: v.qn, value: draft }); draft = ""; };
      $app.querySelectorAll("[data-kb]").forEach((b) => b.onclick = (e) => { e.preventDefault(); useNativeKb = b.dataset.kb === "native"; localStorage.setItem("naija-gn-nativekb", useNativeKb ? "1" : ""); paint(); });
      const txt = document.getElementById("txt"), sub = document.getElementById("sub");
      if (txt) {
        txt.oninput = () => (draft = txt.value);
        const submit = () => { const val = txt.value.trim(); if (!val) return; sendMsg({ t: "answer", qn: v.qn, value: val }); draft = ""; txt.value = ""; };
        sub.onclick = submit; txt.onkeydown = (e) => { if (e.key === "Enter") submit(); };
        if (prevFocus === "txt" || !("ontouchstart" in window)) txt.focus();
      }
      $app.querySelectorAll("[data-ctl]").forEach((b) => b.onclick = () => sendMsg({ t: "control", action: b.dataset.ctl, type: b.dataset.type }));
      if (v && v.screen !== "spell" && v.screen !== "guess") draft = "";
    }

    function qmPanel(v) {
      const quick = `<div class="muted">Quick start a round:</div><div class="row">${Object.entries(GAME_TYPES).map(([k, g]) => `<button data-ctl="quick" data-type="${k}">${g.icon} ${g.name}</button>`).join("")}</div>`;
      const inGame = v.phase === "question" || v.phase === "reveal";
      return `<div class="phone-card"><h2>🎙️ Quizmaster</h2><div class="muted">${inGame ? esc(v.progress || "") : "You control the game. You're not on the scoreboard."}</div></div>
        <div class="qm-panel">
          ${v.secret ? `<div class="secret">🤫 ${esc(v.secret)}</div>` : ""}
          ${inGame ? `<div class="row"><button class="primary" data-ctl="next" style="font-size:1.3rem;padding:1em">${v.phase === "question" ? "Reveal answer ▶" : "Next ▶"}</button></div>
          ${v.isSpell && v.phase === "question" ? `<div class="row"><button data-ctl="repeat">🔁 TV: say word again</button></div>` : ""}
          <div class="row"><button data-ctl="end" class="ghost">End round</button><button data-ctl="lobby" class="ghost">Lobby</button></div>` : quick}
          ${v.phase === "final" ? `<div class="row"><button data-ctl="lobby" class="ghost">Back to lobby</button></div>` : ""}
        </div>`;
    }

    if (me) connect(); else joinForm();
  }

  // ================================================================= LANDING
  function landing() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(HOST_KEY) || "null"); } catch (_) {}
    const canResume = saved && saved.code && now() - (saved.savedAt || 0) < 12 * 3600 * 1000;
    $app.innerHTML = `<div class="center-screen">
      <h1 class="logo"><span class="flag"></span>Naija Games Night</h1>
      <p class="muted" style="max-width:40ch">Quiz · Spelling Bee · Guess the Name — the TV shows the game, everyone plays on their phone.</p>
      <div class="row" style="justify-content:center">
        <button class="primary" id="host" style="font-size:1.4rem;padding:1em 1.6em">📺 Host on this screen (TV)</button>
        ${canResume ? `<button id="resume" style="font-size:1.2rem;padding:1em 1.4em">↩︎ Resume room ${esc(saved.code)} (${Object.keys(saved.players || {}).length} players)</button>` : ""}
      </div>
      <div class="phone-card" style="width:min(420px,90vw);margin-top:1rem">
        <b>📱 Joining from a phone?</b><div class="muted">Scan the QR code on the TV, or type the room code:</div>
        <div class="row"><input type="text" id="code" maxlength="4" placeholder="ABCD" style="text-transform:uppercase;letter-spacing:.3em;text-align:center;flex:1" /><button class="primary" id="join">Join</button></div>
      </div></div>`;
    document.getElementById("host").onclick = () => { localStorage.removeItem(HOST_KEY); window.Sound && Sound.unlock(); startHost(null); };
    if (canResume) document.getElementById("resume").onclick = () => { const { savedAt, ...st } = saved; window.Sound && Sound.unlock(); startHost(st); };
    const join = () => { const c = document.getElementById("code").value.trim().toUpperCase(); if (!/^[A-Z]{4}$/.test(c)) return toast("Enter the 4-letter code from the TV"); const u = new URL(location.href); u.searchParams.set("room", c); location.href = u.toString(); };
    document.getElementById("join").onclick = join;
    document.getElementById("code").onkeydown = (e) => { if (e.key === "Enter") join(); };
  }

  if (typeof Peer === "undefined") { $app.innerHTML = `<div class="center-screen"><h2>Couldn't load the game engine.</h2><p>Check your internet connection and refresh.</p></div>`; return; }
  const room = params.get("room");
  if (room && /^[A-Za-z]{4}$/.test(room)) startPlayer(room); else landing();
})();
