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
  // Optional TURN relay for phones on mobile data / strict routers:  ?turn=turn:host:3478&tu=user&tp=pass
  // (passed on to phones through the QR code). Most homes on one Wi-Fi don't need it.
  const NET_PARAMS = ["peer", "turn", "tu", "tp"];
  function peerOptions() {
    const ice = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }, { urls: "stun:global.stun.twilio.com:3478" }];
    if (params.get("turn")) ice.push({ urls: params.get("turn").split(","), username: params.get("tu") || "", credential: params.get("tp") || "" });
    const o = { debug: 1, config: { iceServers: ice, iceCandidatePoolSize: 2 } };
    const p = params.get("peer"); // e.g. ?peer=localhost:9000 for a self-hosted PeerJS server
    if (p) { const [host, port] = p.split(":"); Object.assign(o, { host, port: Number(port || 443), path: "/", secure: location.protocol === "https:" && !/^(localhost|127\.)/.test(host) }); }
    return o;
  }
  function joinUrl(code) {
    const u = new URL(location.href); u.search = ""; u.hash = "";
    u.searchParams.set("room", code);
    for (const k of NET_PARAMS) if (params.get(k)) u.searchParams.set(k, params.get(k));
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
  const DEFAULT_RULES = { mode: "speed", max: 1000, min: 500, order: [1000, 800, 600, 500, 400], orderRest: 300, wrongPenalty: 0, streakBonus: 100, streakAfter: 3, streakOn: "first", lastDouble: false };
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
      setup: { type: "quiz", topics: Bank.topics().map((t) => t.id), count: 10, time: 20, level: "mixed", autoNext: 8 },
      rules: { ...DEFAULT_RULES, ...loadRules() },
      round: null, used: {}, roundsPlayed: 0, paused: false, history: [], scoreEntry: { label: "", vals: {} },
    };
    const conns = {}; // pid -> DataConnection
    let paperDraft = "";
    let peer = null, tickTimer = null, autoTimer = null, autoAt = 0, cdTimer = null, lastClueCount = 0, usedKeys = false;

    if (resume) Object.assign(H, resume);
    H.rules = { ...DEFAULT_RULES, ...(H.rules || {}) };
    H.used = { ...Bank.loadSeen(), ...(H.used || {}) };
    try { navigator.storage?.persist?.(); } catch (_) {} // ask the browser never to clear this TV's saved data
    H.paused = false; H.history = H.history || []; H.scoreEntry = { label: "", vals: {} };
    const qsGroup = (g) => (g === "ai" ? QS.ai : g === "pr" ? QS.pr : QS);
    const QS = { tab: "add", pr: { type: "quiz", topic: "", count: 15, difficulty: "mixed", audience: "", extra: "", avoid: true, reply: "", msg: "", results: [], picked: {} }, imp: "", impMsg: "", ai: { type: "quiz", topic: "", difficulty: "mixed", count: 10, notes: "", busy: false, msg: "", results: [], picked: {} } };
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
        conn.on("close", () => { for (const [pid, c] of Object.entries(conns)) if (c === conn) { delete conns[pid]; if (H.players[pid]) { H.players[pid].online = false; presenceChanged(); } } });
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
      if (msg.t === "ping") {
        try { conn.send({ t: "pong", ts: msg.ts }); } catch (_) {} // echo straight back so the phone can measure its delay
        const p = H.players[pid];
        if (p) { p.lastSeen = now(); if (Number.isFinite(msg.rtt) && msg.rtt > 0) { const b = (r) => (r == null ? -1 : r > 400 ? 2 : r > 150 ? 1 : 0), old = p.rtt; p.rtt = Math.max(1, Math.round(msg.rtt)); if (b(old) !== b(p.rtt) && H.phase === "lobby") presenceChanged(); } if (!p.online && conns[pid] === conn) { p.online = true; presenceChanged(); } }
        return;
      }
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

    // Light update when someone drops/rejoins: only the lobby needs a full redraw.
    function presenceChanged() {
      if (H.phase === "lobby") return render();
      const ans = document.getElementById("answered"); if (ans && H.phase === "question") ans.textContent = answeredText();
    }

    // ---- players & teams
    const scoredPlayers = () => Object.values(H.players).filter((p) => p.role !== "qm");
    const activePlayers = () => scoredPlayers().filter((p) => p.online);
    // 📝 Paper players: registered on the TV, no phone. They write answers down; the host marks them on the TV.
    const paperPlayers = () => scoredPlayers().filter((p) => p.paper);
    const playingPlayers = () => scoredPlayers().filter((p) => p.online || p.paper);
    function addPaperPlayer(name, team) {
      name = String(name || "").trim().slice(0, 18); if (!name) return toast("Type a name first");
      if (scoredPlayers().some((p) => p.name.toLowerCase() === name.toLowerCase())) return toast(name + " is already playing");
      const pid = "paper-" + Math.random().toString(36).slice(2, 9);
      const used = new Set(Object.values(H.players).map((p) => p.avatar)), free = AVATARS.filter((a) => !used.has(a));
      H.players[pid] = { pid, name, avatar: (free.length ? free : AVATARS)[Math.floor(Math.random() * (free.length || AVATARS.length))], score: 0, streak: 0, team: H.teamMode ? (team || smallerTeam()) : null, role: "player", paper: true, online: false };
      sfx("join");
    }
    function smallerTeam() { const a = scoredPlayers().filter((p) => p.team === "A").length, b = scoredPlayers().filter((p) => p.team === "B").length; return a <= b ? "A" : "B"; }
    function balanceTeams() { shuffle(scoredPlayers()).forEach((p, i) => (p.team = i % 2 ? "B" : "A")); }
    // Team score = average points per player, so uneven teams (e.g. 3 vs 2) stay fair.
    function teamScores() { const s = { A: 0, B: 0 }, n = { A: 0, B: 0 }; for (const p of scoredPlayers()) if (p.team) { s[p.team] += p.score; n[p.team]++; } return { A: n.A ? Math.round(s.A / n.A) : 0, B: n.B ? Math.round(s.B / n.B) : 0 }; }
    const ranking = () => scoredPlayers().slice().sort((a, b) => b.score - a.score);
    function rankOf(pid) { const r = ranking(); return r.findIndex((p) => p.pid === pid) + 1; }

    // ---- rounds
    function buildRound(s) {
      const used = H.used;
      // Never-played first (random order), then the ones played longest ago. Within that order,
      // spread picks across categories so a round isn't all Bible names or all one topic.
      const pick = (pool, keyFn, n, catFn = () => "") => {
        const fresh = shuffle(pool.filter((x) => !used[keyFn(x)]));
        const old = shuffle(pool.filter((x) => used[keyFn(x)])).sort((a, b) => (Number(used[keyFn(a)]) || 0) - (Number(used[keyFn(b)]) || 0));
        const order = fresh.concat(old), out = [], perCat = {};
        const maxPer = Math.max(1, Math.ceil(n / Math.max(1, new Set(pool.map(catFn)).size)));
        for (const pass of [maxPer, Infinity]) for (const x of order) {
          if (out.length >= n) break;
          const c = catFn(x); if (out.includes(x) || (perCat[c] || 0) >= pass) continue;
          out.push(x); perCat[c] = (perCat[c] || 0) + 1;
        }
        return shuffle(out);
      };
      let items = [];
      if (s.type === "quiz") {
        const topics = Bank.topics().filter((t) => s.topics.includes(t.id));
        const pool = topics.flatMap((t) => t.questions.map((q) => ({ ...q, topic: t.name, icon: t.icon })));
        items = pick(pool, (q) => "q:" + q.q, s.count, (q) => q.topic).map((q) => {
          const order = shuffle([0, 1, 2, 3].slice(0, q.options.length));
          return { kind: "mcq", key: "q:" + q.q, q: q.q, topic: q.topic, icon: q.icon, fact: q.fact || "", options: order.map((i) => q.options[i]), answer: order.indexOf(q.answer) };
        });
      } else if (s.type === "spell") {
        const pool = Bank.spellWords().filter((w) => s.level === "mixed" || w.level === s.level);
        items = pick(pool, (w) => "s:" + w.word, s.count).map((w) => ({ kind: "spell", key: "s:" + w.word, ...w }));
        if (s.level === "mixed") { const ord = { easy: 0, medium: 1, hard: 2 }; items.sort((a, b) => ord[a.level] - ord[b.level]); }
      } else {
        items = pick(Bank.guessItems(), (g) => "g:" + g.answer, s.count, (g) => g.category).map((g) => {
          const letters = []; [...g.answer].forEach((ch, i) => { if (/[a-z0-9]/i.test(ch)) letters.push(i); });
          return { kind: "guess", key: "g:" + g.answer, ...g, revealOrder: shuffle(letters) };
        });
      }
      return { type: s.type, time: s.time, items, idx: -1, answers: {}, startedAt: 0, results: null, deltas: {} };
    }

    function startRound() {
      const s = H.setup;
      if (!playingPlayers().length) return toast("Nobody is playing yet. Scan the QR code with a phone, or add players without phones (📝).");
      H.round = buildRound(s);
      if (!H.round.items.length) return toast("No questions available for that choice.");
      H.roundsPlayed++;
      nextQuestion();
    }

    function nextQuestion() {
      clearTimeout(autoTimer); autoAt = 0; H.paused = false;
      const R = H.round; if (!R) return;
      R.idx++;
      if (R.idx >= R.items.length) { closeRound(); sfx("fanfare"); save(); render(); sendViews(); return; }
      R.answers = {}; R.results = null; R.deltas = {}; R.marks = []; R.xs = []; R.before = null; R.startedAt = now(); lastClueCount = 0;
      H.used[R.items[R.idx].key] = now(); Bank.markSeen(R.items[R.idx].key);
      H.phase = "question";
      save(); render(); sendViews();
      const item = R.items[R.idx];
      sfx("go");
      if (item.kind === "spell") setTimeout(() => sayWord(item), 900);
      clearInterval(tickTimer); tickTimer = setInterval(tick, 250);
    }

    function sayWord(item) { speak(`Your word is: ${item.word}. ... ${item.word}. ... ${item.sentence} ... ${item.word}.`); }

    function elapsed() { const R = H.round; return ((R.pausedAt || now()) - R.startedAt) / 1000; } // frozen while paused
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
      if (left <= 0 && !H.paused) { sfx("timeup"); endQuestion(); }
    }

    function onAnswer(p, msg) {
      const R = H.round; if (H.phase !== "question" || !R || msg.qn !== R.idx || p.role === "qm") return;
      const item = R.items[R.idx], serverT = elapsed();
      // Time = how long the player took after the question appeared on THEIR phone (sent by the phone),
      // so a slow network doesn't cost points. Capped so a refresh can't gain more than 2 seconds.
      const rt = Number(msg.rt);
      const t = Number.isFinite(rt) ? Math.min(serverT, Math.max(rt, serverT - 2, 0)) : serverT;
      const a = R.answers[p.pid] || (R.answers[p.pid] = { attempts: 0, done: false, aids: [] });
      if (msg.aid && a.aids?.includes(msg.aid)) { send(p.pid, { t: "view", view: playerView(p.pid) }); return; } // resent after a reconnect
      if (msg.aid) (a.aids = a.aids || []).push(msg.aid);
      if (a.done) { send(p.pid, { t: "view", view: playerView(p.pid) }); return; }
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
    const answeredText = () => {
      const R = H.round, ap = activePlayers(); const n = ap.filter((p) => R.answers[p.pid]?.done).length;
      if (!ap.length) return "📝 Write down your answer!";
      return `${n} / ${ap.length} answered${paperPlayers().length ? " on phones · 📝 others, write it down" : ""}`;
    };

    // Points for a correct answer under the current scoring rules.
    // place = 1 for the first person to get it right, 2 for the second, …
    function basePoints(a, place) {
      const ru = H.rules;
      if (ru.mode === "flat") return ru.max;
      if (ru.mode === "order") return place <= ru.order.length ? ru.order[place - 1] : ru.orderRest;
      const frac = Math.max(0, 1 - a.t / H.round.time);
      return Math.round(ru.min + (ru.max - ru.min) * frac);
    }

    // Round history (for the 📝 Scores page): one column per round / manual entry.
    function closeRound() {
      const R = H.round; H.phase = "final";
      if (R && !R.closed) { R.closed = true; H.history.push({ name: `${GAME_TYPES[R.type].icon} Round ${H.roundsPlayed}`, pts: { ...(R.totals || {}) } }); }
    }

    function finalizeQuestion() {
      const R = H.round; if (!R || R.results) return;
      const ru = H.rules, isLast = R.idx === R.items.length - 1;
      R.totals = R.totals || {};
      if (!R.before) R.before = { totals: { ...R.totals }, p: Object.fromEntries(scoredPlayers().map((p) => [p.pid, [p.score, p.streak || 0]])) };
      const marks = (R.marks || []).filter((id) => H.players[id] && !R.answers[id]?.correct), xs = R.xs || [];
      R.deltas = {}; R.places = {};
      [...scoredPlayers().filter((p) => R.answers[p.pid]?.correct).sort((a, b) => R.answers[a.pid].t - R.answers[b.pid].t), ...marks.map((id) => H.players[id])]
        .forEach((p, i) => (R.places[p.pid] = i + 1));
      for (const p of scoredPlayers()) {
        // paper players marked right on the TV: in "speed" scoring, earlier marks count as faster
        const mi = marks.indexOf(p.pid);
        const a = R.answers[p.pid] || (mi >= 0 ? { correct: true, t: (R.time * mi) / Math.max(2, marks.length + 1) } : xs.includes(p.pid) ? { done: true } : null); let pts = 0;
        if (a && a.correct) {
          pts = basePoints(a, R.places[p.pid]);
          // streak = questions in a row you were 1st on (default), or got right at all (if chosen)
          const counts = ru.streakOn === "any" || R.places[p.pid] === 1;
          p.streak = counts ? (p.streak || 0) + 1 : 0;
          if (counts && ru.streakBonus && p.streak >= ru.streakAfter) pts += ru.streakBonus;
        } else {
          p.streak = 0;
          if (a && (a.done || a.attempts) && ru.wrongPenalty) pts = -ru.wrongPenalty; // only if they actually answered
        }
        if (isLast && ru.lastDouble) pts *= 2;
        p.score += pts; R.deltas[p.pid] = pts; R.totals[p.pid] = (R.totals[p.pid] || 0) + pts;
      }
      R.results = true;
    }
    // Re-score the current question after the host changes paper marks.
    function rescore() {
      const R = H.round; if (!R || !R.before) return;
      for (const [pid, [sc, st]] of Object.entries(R.before.p)) if (H.players[pid]) { H.players[pid].score = sc; H.players[pid].streak = st; }
      R.totals = { ...R.before.totals }; R.results = null; finalizeQuestion();
    }
    function toggleMark(pid) {
      const R = H.round; if (!R || H.phase !== "reveal") return;
      R.marks = R.marks || []; R.xs = R.xs || [];
      if (R.marks.includes(pid)) { R.marks = R.marks.filter((x) => x !== pid); R.xs.push(pid); }
      else if (R.xs.includes(pid)) R.xs = R.xs.filter((x) => x !== pid);
      else R.marks.push(pid);
      rescore(); sfx(R.marks.includes(pid) ? "correct" : "tap");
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
      scheduleAuto();
    }

    // Auto-advance: after the answer is shown, the next question loads by itself (unless paused / manual).
    function scheduleAuto() {
      clearTimeout(autoTimer); autoAt = 0;
      if (!H.setup.autoNext || H.paused || H.phase !== "reveal" || paperPlayers().length) return updateCountdown();
      autoAt = now() + H.setup.autoNext * 1000;
      autoTimer = setTimeout(() => { if (H.phase === "reveal" && !H.paused) nextQuestion(); }, H.setup.autoNext * 1000);
      clearInterval(cdTimer); cdTimer = setInterval(updateCountdown, 250); updateCountdown();
    }
    function updateCountdown() {
      const el = document.getElementById("autoCount"); if (!el) return;
      if (H.paused) el.textContent = "⏸ Paused";
      else if (autoAt) el.textContent = `Next question in ${Math.max(0, Math.ceil((autoAt - now()) / 1000))}s`;
      else el.textContent = paperPlayers().length ? "📝 Tap who got it right, then press Next" : H.setup.autoNext ? "" : "Press Next when ready";
      if (!autoAt) clearInterval(cdTimer);
    }
    function togglePause() {
      if (H.phase !== "question" && H.phase !== "reveal") return;
      const R = H.round;
      if (!H.paused) {
        H.paused = true;
        if (H.phase === "question") { R.pausedAt = now(); clearInterval(tickTimer); try { speechSynthesis.cancel(); } catch (_) {} }
        clearTimeout(autoTimer); autoAt = 0;
      } else {
        H.paused = false;
        if (H.phase === "question" && R.pausedAt) { R.startedAt += now() - R.pausedAt; R.pausedAt = 0; clearInterval(tickTimer); tickTimer = setInterval(tick, 250); }
        if (H.phase === "reveal") scheduleAuto();
      }
      save(); render(true); sendViews();
    }

    function advance() {
      if (H.paused && H.round?.pausedAt) { H.round.startedAt += now() - H.round.pausedAt; H.round.pausedAt = 0; }
      H.paused = false;
      if (H.phase === "question") endQuestion();
      else if (H.phase === "reveal") nextQuestion();
      else if (H.phase === "final") { H.phase = "setup"; save(); render(); sendViews(); }
    }

    function onControl(msg) {
      if (msg.action === "next") advance();
      else if (msg.action === "pause") togglePause();
      else if (msg.action === "mark" && H.players[msg.type]?.paper) { toggleMark(msg.type); save(); render(true); sendViews(); }
      else if (msg.action === "end") { clearInterval(tickTimer); clearTimeout(autoTimer); if (H.phase === "question") finalizeQuestion(); closeRound(); if (H.round) H.round.idx = H.round.items.length; save(); render(); sendViews(); }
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
      const base = { name: p.name, avatar: p.avatar, score: p.score, rank: rankOf(pid), team: p.team, teamName: p.team ? H.teamNames[p.team] : null, role: p.role, phase: H.phase, paused: H.paused };
      const R = H.round, item = R && R.idx >= 0 ? R.items[R.idx] : null;
      if (p.role === "qm") {
        const qm = { ...base, screen: "qm" };
        if (item && (H.phase === "question" || H.phase === "reveal")) {
          qm.secret = item.kind === "mcq" ? `${item.q} → ${item.options[item.answer]}` : item.kind === "spell" ? `Word: ${item.word} (${item.meaning})` : `Answer: ${item.answer}`;
          qm.isSpell = item.kind === "spell";
          qm.progress = `Question ${R.idx + 1} of ${R.items.length}`;
        }
        if (item && H.phase === "reveal" && paperPlayers().length) // let the quizmaster mark paper players from the sofa
          qm.marks = paperPlayers().map((p) => ({ pid: p.pid, name: p.name, avatar: p.avatar, st: (R.marks || []).includes(p.pid) ? "✓" + (R.places?.[p.pid] || "") : (R.xs || []).includes(p.pid) ? "✗" : "" }));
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
        return { ...base, screen: "result", correct: !!a?.correct, answered: !!a, points: R.deltas[pid] || 0, place: R.places?.[pid] || 0, orderMode: H.rules.mode === "order", correctText, streak: p.streak, streakAfter: H.rules.streakAfter, streakBonus: H.rules.streakBonus, streakOn: H.rules.streakOn, lastDouble: H.rules.lastDouble && R.idx === R.items.length - 1 };
      }
      if (H.phase === "final") return { ...base, screen: "final", teamScores: H.teamMode ? teamScores() : null, teamNames: H.teamNames };
      return { ...base, screen: "lobby" };
    }

    // ---- TV rendering
    // ---- ℹ️ Rules explained (an overlay; written from the CURRENT settings so the numbers are always right)
    let infoOpen = false, infoPaused = false;
    function openInfo() {
      infoOpen = true;
      if ((H.phase === "question" || H.phase === "reveal") && !H.paused) { togglePause(); infoPaused = true; } // freeze the game while reading
      render(true); document.getElementById("infoClose")?.focus();
    }
    function closeInfo() {
      infoOpen = false;
      if (infoPaused && H.paused) togglePause(); else render(true);
      infoPaused = false;
    }
    function rulesInfoHtml() {
      const ru = H.rules, s = H.setup, T = s.type === "quiz" ? s.time : Math.max(30, s.time), half = Math.round(T / 4);
      const speedPts = (t) => Math.round(ru.min + (ru.max - ru.min) * Math.max(0, 1 - t / T));
      const ord = (n) => ["1st", "2nd", "3rd"][n - 1] || n + "th";
      let scoring;
      if (ru.mode === "speed") scoring = `<p><b>⚡ Faster = more points.</b> A right answer is worth between <b>${ru.max}</b> (answered instantly) and <b>${ru.min}</b> (answered as the time runs out), sliding smoothly in between.</p>
        <p class="ex">Example with ${T}-second questions: right after 1 second → <b>${speedPts(1)}</b>; after ${half} seconds → <b>${speedPts(half)}</b>; after ${Math.round(T / 2)} seconds → <b>${speedPts(T / 2)}</b>; in the last second → about <b>${speedPts(T - 1)}</b>.</p>`;
      else if (ru.mode === "order" && ru.order.length === 1 && !ru.orderRest) scoring = `<p><b>👑 Only the fastest scores.</b> The first person to get it right gets <b>${ru.order[0]}</b>. Everyone else gets nothing, even if they're right.</p>`;
      else if (ru.mode === "order") scoring = `<p><b>🥇 Points by place.</b> Among the people who get it right, the quickest gets the most:</p>
        <p class="ex">${ru.order.map((v, i) => `${ord(i + 1)}: <b>${v}</b>`).join(" · ")} · everyone else who's right: <b>${ru.orderRest}</b>.</p>
        <p>Wrong answers don't take a place. If the 1st person to answer is wrong, the next one who's right is 1st.</p>`;
      else scoring = `<p><b>🟰 Same points for everyone.</b> Every right answer gets <b>${ru.max}</b>, however fast or slow.</p>`;
      const streak = ru.streakBonus ? (ru.streakOn === "any"
        ? `<p><b>🔥 Streak bonus: +${ru.streakBonus}</b> for every right answer once you've got <b>${ru.streakAfter} in a row right</b> (any place counts). A wrong answer or no answer resets it to zero.</p>
           <p class="ex">Example: ${Array.from({ length: ru.streakAfter }, () => "right").join(", ")} → ${ru.streakAfter === 1 ? "it gets" : `the ${ord(ru.streakAfter)} one gets`} +${ru.streakBonus}, and so does every right answer after that while it lasts.</p>`
        : `<p><b>🔥 Streak bonus: +${ru.streakBonus}</b> for being <b>1st</b> (the quickest right answer) <b>${ru.streakAfter} questions in a row</b>, and on every question after that while you stay 1st. Being right but 2nd or later, wrong, or not answering resets your streak to zero, so only the person who keeps winning gets it.</p>
           <p class="ex">Example: Ada is 1st on ${ru.streakAfter === 1 ? "question 1" : `questions ${Array.from({ length: ru.streakAfter }, (_, i) => i + 1).join(", ").replace(/, (\d+)$/, " and $1")}`} → she gets +${ru.streakBonus} on question ${ru.streakAfter}${ru.streakAfter > 1 ? "" : " and every question she wins after that"}. If Daddy beats her on question ${ru.streakAfter + 1}, her streak goes back to 0.</p>`)
        : `<p><b>🔥 Streak bonus:</b> off (set it above 0 to turn it on).</p>`;
      const pen = ru.wrongPenalty ? `<p><b>➖ Wrong answer: −${ru.wrongPenalty}.</b> Only if you actually answer and get it wrong. Not answering costs nothing, so don't guess wildly. In Guess the Name it applies only if you never get it right (wrong tries before a right guess are fine).</p>` : `<p><b>➖ Wrong answers</b> cost nothing (set a penalty to stop wild guessing).</p>`;
      const dbl = ru.lastDouble ? `<p><b>✨ Last question counts double:</b> everything on it is ×2: points, the streak bonus and any penalty.</p>` : "";
      return `<div class="info-backdrop" data-act="info-close"><div class="info-modal" role="dialog" aria-label="Rules explained">
        <div class="row"><h2 style="margin:0">ℹ️ How the game works</h2><span class="spacer"></span><button id="infoClose" class="primary" data-act="info-close">✕ Close</button></div>
        <div class="info-cols">
        <section><h3>🎮 The games</h3>
          <p><b>❓ Quiz:</b> 4 options, one is right. Tap your answer on your phone. Your first tap is final.</p>
          <p><b>🐝 Spelling Bee:</b> the TV says the word, its meaning and a sentence (🔁 repeats it). Spell it on your phone. <b>One try</b>, and the spelling must be exact. Capitals don't matter.</p>
          <p><b>🕵🏾 Guess the Name:</b> a new clue appears every ${Math.round(T / 4)}–${Math.round(T / 3)} seconds and letters are slowly revealed. You get <b>3 tries</b>. Small typos are forgiven (1 letter on names of 5+ letters, 2 on 9+), and nicknames like “Fela” count. Guessing earlier, from fewer clues, scores more.</p>
          <p><b>⏱ Time:</b> each question has ${T} seconds (change it on this screen). It ends early when everyone with a phone has answered.</p>
        </section>
        <section><h3>⚖️ Scoring (your current rules)</h3>
          ${scoring}${streak}${pen}${dbl}
          <p><b>⏱ Who was first?</b> On phones, it's how quickly each person answered after the question appeared on <i>their own</i> phone, so a slow connection doesn't cost anyone. For players without phones, it's the order you tap their names.</p>
        </section>
        <section><h3>👥 Teams &amp; scores</h3>
          <p><b>Team score = the average points per player</b>, so a team of 3 isn't beaten just for being bigger than a team of 2. Each person still has their own score.</p>
          <p>Scores carry on from round to round all night. <b>📝 Scores</b> shows every round as a column, and lets you add or take away points by hand (paper rounds, bonuses, penalties). <b>Reset scores</b> starts everyone from 0.</p>
          <h3>📝 Playing without a phone</h3>
          <p>Add names under <b>📝 No phone?</b> in the lobby. They write their answers down; when the answer is shown, tap who got it right <b>in the order they answered</b>. Tap again for ✗ wrong, once more to clear. The same scoring rules apply.</p>
          <h3>⏭ Moving on</h3>
          <p>The next question loads by itself ${s.autoNext ? `<b>${s.autoNext} seconds</b> after the answer is shown` : "only when you press <b>Next</b> (Manual)"}${paperPlayers().length ? " (except when there are paper players to mark)" : ""}. <b>⏸ Pause</b> stops the clock. Remote/keyboard: arrows move, OK presses, <b>N</b> = next, <b>P</b> = pause. A <b>quizmaster</b> (ticked when joining) controls the game from their phone, sees the answers and isn't scored.</p>
        </section></div></div></div>`;
    }

    function header(extra = "") {
      return `<div class="tv-header"><div class="title"><span class="logo"><span class="flag"></span></span>Naija Games Night</div>
        <span class="spacer"></span>${extra}
        <button id="btnInfo" data-act="info" class="ghost" title="How the game and scoring work">ℹ️ Rules</button>
        <span class="sound-ctl"><button id="btnMute" data-act="mute" class="ghost" title="Sound on/off">${window.Sound?.muted ? "🔇" : "🔊"}</button>
          <input type="range" id="vol" min="0" max="1" step="0.05" value="${window.Sound?.musicVol ?? 0.5}" title="Music volume" />
          <label class="ghost songbtn" tabindex="0" title="Play your own song from this device">🎵 ${esc(window.Sound?.customName ? window.Sound.customName.slice(0, 18) : "My song")}<input type="file" id="songFile" accept="audio/*" hidden /></label>
          ${window.Sound?.customName ? `<button data-act="nosong" class="ghost" title="Back to the built-in groove">✕</button>` : ""}</span>
        <span class="room-pill">Room <b>${esc(H.code)}</b></span>
        <span class="tag" title="Network">${netStatus === "online" ? "🟢 online" : "🟡 " + esc(netStatus)}</span></div>`;
    }
    function chip(p, opts = {}) {
      const cls = ["chip", p.online || p.paper ? "" : "offline", p.team && H.teamMode ? "team" + p.team : "", p.role === "qm" ? "qm" : ""].join(" ");
      const ctl = opts.controls ? `${H.teamMode && p.role !== "qm" ? `<button data-act="swap" data-pid="${esc(p.pid)}" title="Switch team">⇄</button>` : ""}<button data-act="kick" data-pid="${esc(p.pid)}" title="Remove">✕</button>` : "";
      const sig = p.online && p.rtt != null ? ` <span class="sig ${p.rtt > 400 ? "bad" : p.rtt > 150 ? "ok" : "good"}" title="Connection delay">${p.rtt}ms</span>` : "";
      return `<span class="${cls}"><span class="av">${esc(p.avatar)}</span>${esc(p.name)}${sig}${p.role === "qm" ? ' <span class="tag">quizmaster</span>' : ""}${p.paper ? ' <span class="tag" title="Playing without a phone">📝</span>' : ""}${opts.score ? ` <span class="muted">${p.score}</span>` : ""}${ctl}</span>`;
    }
    function boardHtml(limit = 8, deltas = null, showTeams = true) {
      let html = "";
      if (H.teamMode && showTeams) {
        const ts = teamScores();
        html += ["A", "B"].sort((x, y) => ts[y] - ts[x]).map((t, i) => `<div class="brow team${t}" style="font-size:1.2em"><span class="rk">${i + 1}</span>${esc(H.teamNames[t])}<span class="pts">${ts[t]} <span class="hint">avg</span></span></div>`).join("");
        html += `<div class="hint" style="margin-top:.4em">Players</div>`;
      }
      html += ranking().slice(0, limit).map((p, i) => `<div class="brow ${H.teamMode && p.team ? "team" + p.team : ""}"><span class="rk">${i + 1}</span><span>${esc(p.avatar)}</span>${esc(p.name)}${H.rules.streakBonus && p.streak >= H.rules.streakAfter ? " 🔥" : ""}<span class="pts">${p.score}${deltas && deltas[p.pid] ? `<span class="delta ${deltas[p.pid] < 0 ? "neg" : ""}">${deltas[p.pid] > 0 ? "+" : ""}${deltas[p.pid]}</span>` : ""}</span></div>`).join("");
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
      if (H.phase === "scores" && !force && document.getElementById("scpage")) return;
      music(musicFor());
      let html = "";
      if (H.phase === "lobby") html = renderLobby();
      else if (H.phase === "setup") html = renderSetup();
      else if (H.phase === "question") html = renderQuestion();
      else if (H.phase === "reveal") html = renderReveal();
      else if (H.phase === "final") html = renderFinal();
      else if (H.phase === "questions") html = renderQuestions();
      else if (H.phase === "scores") html = renderScores();
      const focusId = document.activeElement?.id;
      $app.innerHTML = `<div class="tv">${html}</div>${infoOpen ? rulesInfoHtml() : ""}`;
      if (H.phase === "lobby") drawQr();
      const fEl = focusId && document.getElementById(focusId);
      if (fEl) { fEl.focus(); if (fEl.tagName === "INPUT" && fEl.type === "text") fEl.setSelectionRange(fEl.value.length, fEl.value.length); }
      else if (usedKeys) $app.querySelector("button.primary:not([disabled])")?.focus(); // TV remote: land on the main button
      if (H.phase === "reveal") updateCountdown();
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
          <div class="row add-paper"><span style="font-weight:700">📝 No phone?</span>
            <input type="text" id="paperName" maxlength="18" placeholder="Type a name" value="${esc(paperDraft)}" autocomplete="off" />
            ${H.teamMode ? ["A", "B"].map((t) => `<button id="addPaper${t}" data-act="addpaper" data-team="${t}" class="team${t}">+ ${esc(H.teamNames[t])}</button>`).join("") : `<button id="addPaper" data-act="addpaper">+ Add player</button>`}
            <span class="hint">writes on paper · you mark them on the TV</span></div>
          ${qms.length ? `<div class="row"><span class="muted">Quizmaster:</span>${qms.map((p) => chip(p, { controls: true })).join("")}</div>` : ""}
          <div class="footer-bar">
            <button id="btnStart" class="primary" data-act="tosetup" style="font-size:1.3em" ${scored.length ? "" : "disabled"}>Choose a game ▶</button>
            <span class="spacer"></span>
            <button id="btnQs" data-act="questions" class="ghost">📚 Questions${Bank.pendingCount().total ? " ⚠️" : ""}</button>
            <button id="btnScores" data-act="scores" class="ghost">📝 Scores</button>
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
        <div><h4>Next question</h4><div class="toggle-grid">${[5, 8, 12, 0].map((n) => tg("auto", n, s.autoNext, n ? `Auto ${n}s` : "Manual (press Next)")).join("")}</div></div></div>`;
      const ru = H.rules;
      const num = (k, v, w = 5) => `<input type="number" class="num" data-rule="${k}" value="${v}" style="width:${w}em" />`;
      const presetOn = (k) => { const p = RULE_PRESETS[k].set; return Object.keys(p).every((x) => JSON.stringify(p[x]) === JSON.stringify(ru[x])); };
      opts += `<hr class="sep"/><h4>⚖️ Scoring rules <span class="muted">— you decide</span> <button id="btnInfo2" class="ghost sm" data-act="info">ℹ️ Explain the rules</button></h4>
        <div class="toggle-grid">${Object.entries(RULE_PRESETS).map(([k, p]) => `<button id="preset-${k}" class="${presetOn(k) ? "on" : ""}" data-act="preset" data-val="${k}">${p.label}</button>`).join("")}</div>
        <div class="rules-row">
          ${ru.mode === "speed" ? `<label>Fastest correct ${num("max", ru.max)}</label><label>Slowest correct ${num("min", ru.min)}</label>` : ""}
          ${ru.mode === "order" ? `<label>Points by place (1st, 2nd, 3rd…) <input type="text" class="num" data-rule="order" value="${ru.order.join(", ")}" style="width:13em" /></label><label>Everyone else who's right ${num("orderRest", ru.orderRest)}</label>` : ""}
          ${ru.mode === "flat" ? `<label>Points for a correct answer ${num("max", ru.max)}</label>` : ""}
          <label>Wrong answer penalty ${num("wrongPenalty", ru.wrongPenalty, 4)}</label>
          <label>Streak bonus ${num("streakBonus", ru.streakBonus, 4)} after ${num("streakAfter", ru.streakAfter, 3)} in a row
            <select data-rule="streakOn"><option value="first" ${ru.streakOn !== "any" ? "selected" : ""}>being 1st</option><option value="any" ${ru.streakOn === "any" ? "selected" : ""}>getting it right (any place)</option></select></label>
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
        <span class="spacer"></span><div class="answered" id="answered">${answeredText()}</div>
        <button id="btnPause" data-act="pause" class="${H.paused ? "primary" : "ghost"}">${H.paused ? "▶ Resume" : "⏸ Pause"}</button>
        <button id="btnSkip" data-act="next" class="ghost">Reveal ▶</button></div>
        ${H.paused ? `<div class="paused-banner">⏸ Paused. The timer is stopped.</div>` : ""}`;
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
      const right = scoredPlayers().filter((p) => R.places?.[p.pid]).sort((a, b) => R.places[a.pid] - R.places[b.pid]);
      const PLC = ["1st", "2nd", "3rd"];
      const paper = paperPlayers().length ? `<div class="mark-panel"><h3 style="margin:0 0 .3em">📝 Who got it right? <span class="hint">Tap in the order they answered · tap again for ✗ wrong · again to clear</span></h3>
        <div class="mark-grid">${paperPlayers().map((p) => { const mi = (R.marks || []).indexOf(p.pid), x = (R.xs || []).includes(p.pid);
          return `<button class="mark ${mi >= 0 ? "yes" : x ? "no" : ""} ${H.teamMode && p.team ? "team" + p.team : ""}" data-act="mark" data-pid="${esc(p.pid)}">${esc(p.avatar)} ${esc(p.name)}<b>${mi >= 0 ? "✓ " + (PLC[R.places[p.pid] - 1] || R.places[p.pid] + "th") : x ? "✗" : ""}</b>${R.deltas[p.pid] ? `<span class="delta ${R.deltas[p.pid] < 0 ? "neg" : ""}">${R.deltas[p.pid] > 0 ? "+" : ""}${R.deltas[p.pid]}</span>` : ""}</button>`; }).join("")}</div></div>` : "";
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
      return `${header()}<div class="reveal-grid"><div style="display:flex;flex-direction:column;gap:1vw">${main}${fact}${paper}${activePlayers().length || !paper ? `<h3 style="margin:.3em 0 0">✅ Got it right</h3>${winners}` : ""}</div>
        <div class="board"><h3>🏆 Leaderboard</h3>${boardHtml(8, R.deltas)}</div></div>
        <div class="footer-bar"><span class="muted">${R.idx + 1} / ${R.items.length}</span><span class="autocount" id="autoCount"></span><span class="spacer"></span>
        ${last ? "" : `<button id="btnPause" data-act="pause" class="${H.paused ? "primary" : "ghost"}">${H.paused ? "▶ Resume" : "⏸ Pause"}</button>`}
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
        <div class="footer-bar"><button id="btnLobby" data-act="lobby">◀ Lobby</button><button id="btnReset2" data-act="reset" class="ghost">Reset scores</button><button id="btnScores2" data-act="scores" class="ghost">📝 Scores &amp; history</button><span class="spacer"></span>
        <button id="btnAgain" class="primary" data-act="tosetup" style="font-size:1.3em">Play another round ▶</button></div>`;
    }

    // ---- 📝 Scores page: type in points (paper rounds, bonuses, penalties) + history of every round
    function renderScores() {
      const ps = scoredPlayers(), E = H.scoreEntry, hist = H.history;
      const sum = (pid) => hist.reduce((n, h) => n + (h.pts[pid] || 0), 0);
      const rows = ps.slice().sort((a, b) => b.score - a.score).map((p) => `<tr class="${H.teamMode && p.team ? "team" + p.team : ""}">
          <td>${esc(p.avatar)} ${esc(p.name)}${H.teamMode && p.team ? ` <span class="tag">${esc(H.teamNames[p.team])}</span>` : ""}</td>
          ${hist.map((h) => `<td class="num">${h.pts[p.pid] != null ? h.pts[p.pid] : "–"}</td>`).join("")}
          ${p.score !== sum(p.pid) && hist.length ? `<td class="num muted" title="Points from before history was kept">${p.score - sum(p.pid)}</td>` : hist.length ? "<td></td>" : ""}
          <td class="num total">${p.score}</td>
          <td><button class="ghost sm" data-act="sc-step" data-pid="${esc(p.pid)}" data-val="-100">−100</button><input type="number" class="num" id="sc-${esc(p.pid)}" data-sc="${esc(p.pid)}" step="any" placeholder="0" value="${E.vals[p.pid] ?? ""}" /><button class="ghost sm" data-act="sc-step" data-pid="${esc(p.pid)}" data-val="100">+100</button></td></tr>`).join("");
      const tsum = H.teamMode ? `<div class="row">${["A", "B"].map((t) => `<span class="chip team${t}">${esc(H.teamNames[t])}: <b>${teamScores()[t]}</b> <span class="hint">avg / player</span></span>`).join("")}</div>` : "";
      return `${header()}<div id="scpage" class="qpage">
        <div class="row"><h2 style="margin:0">📝 Scores</h2><span class="muted">Type points for anyone (paper rounds, bonuses, penalties with a minus), then press Add.</span></div>
        ${tsum}
        ${ps.length ? `<div class="sc-wrap"><table class="sc-table"><thead><tr><th>Player</th>${hist.map((h) => `<th>${esc(h.name)}</th>`).join("")}${hist.length ? "<th></th>" : ""}<th>Total</th><th>Add points</th></tr></thead><tbody>${rows}</tbody></table></div>`
          : `<div class="empty">Nobody is playing yet. Add players in the lobby first.</div>`}
        <div class="row"><label>Name for these points <input type="text" id="scLabel" data-sc="label" value="${esc(E.label)}" placeholder="e.g. Paper quiz 1, Bible drill, Bonus" maxlength="24" /></label>
          <button id="scSave" class="primary" data-act="sc-save">✔ Add to scores</button>
          ${hist.length ? `<button class="ghost" data-act="sc-undo">↶ Undo last column</button>` : ""}</div>
        <div class="footer-bar"><button id="scBack" data-act="sc-back">◀ Back</button><span class="spacer"></span><span class="hint">Every round you play is added here as a column automatically.</span></div></div>`;
    }

    // ---- 📚 Questions page: add your own, import, generate with AI
    const previewHtml = (list, picked, act) => `<div class="ai-results">${list.map((q, i) => `<label class="ai-item"><input type="checkbox" data-act="${act}" data-val="${i}" ${picked[i] !== false ? "checked" : ""}/>
            <div>${q.type === "quiz" ? `<span class="tag">${esc(q.topic || "")}</span> <b>${esc(q.q)}</b><br/>✅ ${esc(q.correct)} <span class="muted">· ❌ ${esc((q.wrong || []).join(" · "))}</span>${q.fact ? `<br/><span class="muted">💡 ${esc(q.fact)}</span>` : ""}`
              : q.type === "spell" ? `<b>${esc(q.word)}</b> <span class="tag">${esc(q.level)}</span><br/><span class="muted">${esc(q.meaning)} — “${esc(q.sentence)}”</span>`
              : `<b>${esc(q.answer)}</b> <span class="tag">${esc(q.category)}</span><br/><span class="muted">${(q.clues || []).map(esc).join(" → ")}</span>`}</div></label>`).join("")}</div>`;
    function promptText() {
      const pr = QS.pr, avoid = pr.avoid ? Bank.avoidList(pr.type, pr.topic.trim()).slice(0, 120) : [];
      return Bank.buildPrompt(pr.type, pr, avoid);
    }
    function renderQuestions() {
      const c = Bank.loadCustom(), cfg = Bank.aiCfg(), ai = QS.ai, TOP = Bank.topics(), fam = Bank.family(), pend = Bank.pendingCount();
      const total = { quiz: TOP.reduce((n, t) => n + t.questions.length, 0), spell: Bank.spellWords().length, guess: Bank.guessItems().length };
      const mine = Bank.merged().quiz.length + Bank.merged().spell.length + Bank.merged().guess.length;
      const tabs = [["add", "➕ Add your own"], ["prompt", "📋 Prompt for any AI"], ["ai", "✨ Generate with AI"], ["mine", `⭐ My questions (${mine})${pend.total ? " ⚠️" : ""}`]]
        .map(([k, l]) => `<button id="qtab-${k}" class="${QS.tab === k ? "primary" : ""}" data-act="q-tab" data-val="${k}">${l}</button>`).join("");
      let body = "";
      if (QS.tab === "add") {
        body = `<p class="muted" style="margin:0">Paste questions below, either <b>rows from a spreadsheet</b> (Google Sheets / Excel) or <b>JSON</b>. Spreadsheet columns:
          <b>topic · question · correct answer · wrong 1 · wrong 2 · wrong 3 · fun fact</b>. Use an existing topic name to add to it, or a new name to create a topic.</p>
          <textarea id="impText" data-qs="q.imp" rows="9" placeholder="Bible Facts&#9;Who built the ark?&#9;Noah&#9;Moses&#9;Abraham&#9;David&#9;It took him many years!">${esc(QS.imp)}</textarea>
          <div class="row"><button class="primary" data-act="q-import">Add these questions</button>
            <label class="ghost songbtn" tabindex="0">📂 Load a file<input type="file" id="impFile" accept=".json,.csv,.tsv,.txt" hidden /></label>
            <button class="ghost" data-act="q-example" data-val="sheet">Example: spreadsheet rows</button>
            <button class="ghost" data-act="q-example" data-val="json">Example: JSON (all 3 games)</button></div>
          ${QS.impMsg ? `<div class="fact">${QS.impMsg}</div>` : ""}`;
      } else if (QS.tab === "prompt") {
        const pr = QS.pr;
        const psel = (k, opts) => `<select data-qs="pr.${k}">${opts.map(([v, l]) => `<option value="${v}" ${String(pr[k]) === String(v) ? "selected" : ""}>${l}</option>`).join("")}</select>`;
        body = `<p class="muted" style="margin:0"><b>1.</b> Fill in what you want (or leave a box empty and edit the <b>[PLACEHOLDER]</b> in the text yourself).
          <b>2.</b> Copy the prompt and paste it into any AI chat: ChatGPT, Claude, Gemini, Meta AI… <b>3.</b> Copy the AI's whole reply and paste it in the box at the bottom.</p>
          <div class="ai-grid">
            <label>Game ${psel("type", [["quiz", "❓ Quiz"], ["spell", "🐝 Spelling Bee"], ["guess", "🕵🏾 Guess the Name"]])}</label>
            <label>${pr.type === "guess" ? "Category" : "Topic"} <input type="text" list="topicList" data-qs="pr.topic" value="${esc(pr.topic)}" placeholder="${pr.type === "guess" ? "e.g. Bible Character, Nollywood actor, Naija food" : pr.type === "spell" ? "e.g. Bible words, words for teens" : "e.g. Nollywood classics, Book of Acts"}"/></label>
            <datalist id="topicList">${(pr.type === "guess" ? [...new Set(Bank.guessItems().map((g) => g.category))] : pr.type === "quiz" ? TOP.map((t) => t.name) : []).map((n) => `<option value="${esc(n)}">`).join("")}</datalist>
            <label>How many ${psel("count", [[10, 10], [15, 15], [20, 20], [30, 30]])}</label>
            <label>Difficulty ${psel("difficulty", [["mixed", "Mixed"], ["easy", "Easy (kids can play)"], ["medium", "Medium"], ["hard", "Hard"]])}</label>
            <label>Who's playing <input type="text" data-qs="pr.audience" value="${esc(pr.audience)}" placeholder="e.g. kids 10+, teens, parents, grandma"/></label>
            <label class="rules-row"><input type="checkbox" data-qs="pr.avoid" ${pr.avoid ? "checked" : ""}/> Tell the AI what we already have (no repeats)</label>
          </div>
          <label>Extra wishes <span class="muted">(optional)</span><input type="text" data-qs="pr.extra" value="${esc(pr.extra)}" placeholder="e.g. focus on the 1990s, include Igbo words, our church is RCCG…"/></label>
          <textarea id="prPrompt" rows="9" readonly>${esc(promptText())}</textarea>
          <div class="row"><button class="primary" data-act="q-copyprompt">📋 Copy prompt</button><span class="hint">Tip: ask the same AI “give me 15 more, different from these” for another batch, and paste each reply here.</span></div>
          <label><b>Paste the AI's reply here</b> <span class="muted">(the whole thing is fine; we find the questions in it)</span>
            <textarea id="prReply" data-qs="pr.reply" rows="6" placeholder='[ { "topic": "…", "q": "…", "correct": "…", "wrong": ["…","…","…"], "fact": "…" } ]'>${esc(pr.reply)}</textarea></label>
          <div class="row"><button class="primary" data-act="q-readreply">🔍 Check the reply</button></div>
          ${pr.msg ? `<div class="fact">${pr.msg}</div>` : ""}
          ${pr.results.length ? `${previewHtml(pr.results, pr.picked, "q-prpick")}
            <div class="row"><button class="primary" data-act="q-addpr">Add ticked questions</button><button class="ghost" data-act="q-clearpr">Discard</button></div>` : ""}`;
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
          ${ai.results.length ? `${previewHtml(ai.results, ai.picked, "q-pick")}
            <div class="row"><button class="primary" data-act="q-addai">Add ticked questions</button><button class="ghost" data-act="q-clearai">Discard</button></div>` : ""}`;
      } else {
        const gh = Bank.ghCfg(), rm = Bank.loadRemove(), famKeys = new Set(["quiz", "spell", "guess"].flatMap((t) => fam[t].map((x) => Bank.nkey(t, x))));
        const fmt = { quiz: (q) => `<span class="tag">${esc(q.topic)}</span> ${esc(q.q)} → <b>${esc(q.options[q.answer])}</b>`, spell: (w) => `<b>${esc(w.word)}</b> <span class="muted">${esc(w.level)}</span>`, guess: (g) => `<b>${esc(g.answer)}</b> <span class="muted">${esc(g.category)}</span>` };
        const NAMES = { quiz: "Quiz", spell: "Spelling Bee", guess: "Guess the Name" };
        const localNew = (t) => c[t].map((x, i) => [x, i]).filter(([x]) => !famKeys.has(Bank.nkey(t, x)));
        const listNew = ["quiz", "spell", "guess"].map((t) => localNew(t).length ? `<h4>${NAMES[t]} (${localNew(t).length})</h4>${localNew(t).map(([x, i]) => `<div class="brow"><span style="flex:1">${fmt[t](x)}</span><button class="ghost" data-act="q-del" data-type="${t}" data-val="${i}" title="Delete">✕</button></div>`).join("")}` : "").join("");
        const listFam = ["quiz", "spell", "guess"].map((t) => fam[t].length ? `<h4>${NAMES[t]} (${fam[t].length})</h4>${fam[t].map((x, i) => { const gone = rm.has(Bank.nkey(t, x));
          return `<div class="brow ${gone ? "removing" : ""}"><span style="flex:1">${fmt[t](x)}${gone ? ' <span class="tag">will be removed when you save</span>' : ""}</span><button class="ghost" data-act="q-famdel" data-type="${t}" data-val="${i}" title="${gone ? "Keep it" : "Remove"}">${gone ? "↶" : "✕"}</button></div>`; }).join("")}` : "").join("");
        const famN = fam.quiz.length + fam.spell.length + fam.guess.length;
        body = `<div class="perm-box ${pend.total ? "warn" : "ok"}">
            <div class="row"><b style="font-size:1.15em">${pend.total ? `⚠️ ${pend.added ? `${pend.added} new question${pend.added === 1 ? " is" : "s are"} only on this TV` : ""}${pend.added && pend.removed ? " and " : ""}${pend.removed ? `${pend.removed} removal${pend.removed === 1 ? "" : "s"} not saved yet` : ""}` : "✅ Everything is saved permanently"}</b>
              <span class="muted">${famN} saved for every device</span><span class="spacer"></span>
              <button id="btnSavePerm" class="${pend.total ? "primary" : ""}" data-act="q-saveperm" ${QS.ghBusy ? "disabled" : ""}>${QS.ghBusy ? "⏳ Saving…" : "💾 Save permanently"}</button></div>
            ${QS.ghMsg ? `<div class="fact">${QS.ghMsg}</div>` : ""}
            <details ${!gh.token || QS.ghOpen || String(QS.ghMsg || "").startsWith("❌") ? "open" : ""}><summary data-act="q-ghtoggle">How saving permanently works ${gh.token ? '<span class="tag">GitHub connected ✔</span>' : ""}</summary>
              <p class="muted">New questions start on this TV only (clearing the browser would lose them). <b>Save permanently</b> writes them into <code>questions/family.js</code> in your GitHub repo, so every phone, laptop and TV gets them for good (it takes a minute or two to show on other devices). Once a token is set, new questions are saved permanently by themselves as soon as you add them.</p>
              <div class="ai-grid">
                <label>GitHub repo <input type="text" data-gh="repo" value="${esc(gh.repo || "")}" placeholder="owner/name" autocomplete="off"/></label>
                <label>GitHub token <input type="password" data-gh="token" value="${esc(gh.token || "")}" placeholder="github_pat_…" autocomplete="off"/></label>
              </div>
              <p class="hint">Make the token once on github.com: your photo → <b>Settings</b> → <b>Developer settings</b> → <b>Personal access tokens</b> → <b>Fine-grained tokens</b> → <b>Generate new token</b>. Repository access: <b>Only select repositories</b> → <b>${esc(gh.repo || "naija-games-night")}</b>. Permissions → Repository → <b>Contents: Read and write</b>. Pick an expiry (e.g. 1 year), generate, and paste it here. It's kept only on this TV and can only change that one repo.</p>
              <p class="hint">No token? Press <button class="ghost sm" data-act="q-dlfam">⬇️ Download family.js</button>, then on github.com open your repo → <b>questions</b> folder → <b>Add file → Upload files</b> → drop <b>family.js</b> → <b>Commit changes</b>. Do that from a computer that has the file.</p>
            </details></div>
          ${listNew ? `<h3>🕒 Only on this TV (not permanent yet)</h3>${listNew}` : ""}
          ${listFam ? `<h3>💾 Saved permanently</h3>${listFam}` : ""}
          ${!listNew && !listFam ? `<div class="empty">You haven't added any questions yet. Use “Add your own”, “Prompt for any AI” or “Generate with AI”.</div>` : ""}
          ${mine ? `<div class="row"><button class="ghost" data-act="q-export">⬇️ Download a backup (.json)</button>${listNew ? `<button class="ghost" data-act="q-clearall">Delete the unsaved ones</button>` : ""}</div>` : ""}`;
      }
      return `${header()}<div id="qpage" class="qpage">
        <div class="row"><h2 style="margin:0">📚 Questions</h2><span class="muted">Quiz ${total.quiz} · Spelling ${total.spell} · Guess ${total.guess}${mine ? ` (incl. ${mine} of yours)` : ""}</span><span class="spacer"></span>
          <button class="ghost" data-act="q-seen" title="Questions already played are kept for last. Reset that memory.">↺ Forget played questions</button></div>
        <div class="row">${tabs}</div>
        <div class="opts">${body}</div>
        <div class="hint">${pend.total ? `⚠️ ${pend.total} change${pend.total === 1 ? " is" : "s are"} only on this TV. Open <b>⭐ My questions</b> and press <b>💾 Save permanently</b>.` : "Your questions are saved permanently in your GitHub repo (questions/family.js), for every device."}</div>
        <div class="footer-bar"><button data-act="q-back">◀ Back</button></div></div>`;
    }

    function doImport() {
      try {
        const items = Bank.parseAny(QS.imp);
        if (!items.length) { QS.impMsg = "Nothing to add. Paste some questions first."; return render(true); }
        const r = Bank.addItems(items);
        QS.impMsg = `✅ Added <b>${r.added}</b> question${r.added === 1 ? "" : "s"}.` + (r.skipped.length ? ` Skipped ${r.skipped.length}: <span class="muted">${r.skipped.slice(0, 6).map(esc).join("; ")}${r.skipped.length > 6 ? "…" : ""}</span>` : "");
        if (r.added) { QS.imp = ""; savePermanently(true); }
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

    // 💾 Save permanently to GitHub. auto = called right after adding questions (only if a token is set).
    async function savePermanently(auto) {
      if (QS.ghBusy) return;
      if (!Bank.pendingCount().total) { QS.ghMsg = "Nothing new to save. Everything is already permanent."; return render(true); }
      if (!Bank.ghCfg().token) { if (!auto) { QS.ghMsg = "Paste a GitHub token below first (or use Download family.js)."; render(true); } return; }
      QS.ghBusy = true; QS.ghMsg = "Saving to GitHub…"; render(true);
      try {
        const r = await Bank.saveToGitHub();
        QS.ghMsg = `✅ Saved permanently${r.added ? `: ${r.added} added` : ""}${r.removed ? `${r.added ? "," : ":"} ${r.removed} removed` : ""}. ${r.total} family question${r.total === 1 ? "" : "s"} in total. Other devices get them within a few minutes.`;
        if (auto) toast("💾 Saved permanently to GitHub");
      } catch (e) { QS.ghMsg = "❌ Not saved permanently: " + esc(e.message || e) + " (They're still kept on this TV.)"; if (auto) toast("⚠️ Couldn't save to GitHub. See ⭐ My questions."); }
      QS.ghBusy = false; syncTopics(); render(true);
    }

    async function onQuestionsAction(act, b) {
      const ai = QS.ai;
      if (act === "q-tab") QS.tab = b.dataset.val;
      else if (act === "q-back") { H.phase = "setup"; save(); render(); sendViews(); return; }
      else if (act === "q-import") return doImport();
      else if (act === "q-example") { QS.imp = EXAMPLES[b.dataset.val]; QS.impMsg = "Example loaded. Edit it, then press “Add these questions”."; }
      else if (act === "q-del") { Bank.removeItem(b.dataset.type, Number(b.dataset.val)); }
      else if (act === "q-famdel") { Bank.toggleRemove(b.dataset.type, Bank.family()[b.dataset.type][Number(b.dataset.val)]); }
      else if (act === "q-dlfam") { Bank.downloadFamilyFile(); return; }
      else if (act === "q-ghtoggle") { QS.ghOpen = !b.parentElement.open; } // remembered across redraws
      else if (act === "q-saveperm") return savePermanently(false);
      else if (act === "q-export") { Bank.exportJson(); return; }
      else if (act === "q-clearall") { if (!confirm("Delete the questions that are only on this TV (not saved permanently)?")) return; Bank.clearCustom(); }
      else if (act === "q-seen") { Bank.resetSeen(); H.used = {}; save(); toast("Done. All questions count as unplayed again."); return; }
      else if (act === "q-pick") { ai.picked[b.dataset.val] = b.checked; return; }
      else if (act === "q-prpick") { QS.pr.picked[b.dataset.val] = b.checked; return; }
      else if (act === "q-copyprompt") {
        const txt = promptText(), ta = document.getElementById("prPrompt");
        try { await navigator.clipboard.writeText(txt); toast("Prompt copied ✔ Now paste it into your AI chat."); }
        catch (e) { ta.removeAttribute("readonly"); ta.focus(); ta.select(); try { document.execCommand("copy"); toast("Prompt copied ✔"); } catch (_) { toast("Select the text and copy it yourself (Ctrl+C)."); } ta.setAttribute("readonly", ""); }
        return;
      } else if (act === "q-readreply") {
        const pr = QS.pr;
        try {
          const items = Bank.parseReply(pr.reply, { type: pr.type, topic: pr.topic.trim() || (pr.type === "quiz" ? "AI Questions" : "AI Puzzles") });
          const typed = items.filter((x) => x.type);
          if (!typed.length) throw new Error("No questions found in that reply.");
          pr.results = typed; pr.picked = {};
          const other = typed.filter((x) => x.type !== pr.type).length;
          pr.msg = `Found <b>${typed.length}</b>. Read them, untick any that look wrong, then add them.` + (other ? ` (${other} are for a different game; that's fine.)` : "");
        } catch (e) { pr.results = []; pr.msg = "❌ " + esc(e.message || e) + " Make sure you pasted the AI's whole reply."; }
      } else if (act === "q-clearpr") { Object.assign(QS.pr, { results: [], picked: {}, msg: "" }); }
      else if (act === "q-addpr") {
        const pr = QS.pr, chosen = pr.results.filter((_, i) => pr.picked[i] !== false);
        const r = Bank.addItems(chosen, { topic: pr.topic.trim() || "AI Questions" });
        pr.msg = `✅ Added <b>${r.added}</b>.` + (r.skipped.length ? ` Skipped ${r.skipped.length} (${r.skipped.slice(0, 3).map(esc).join("; ")}).` : "") + " They're now in the game.";
        pr.results = []; pr.picked = {}; pr.reply = ""; syncTopics(); if (r.added) savePermanently(true);
      }
      else if (act === "q-clearai") { ai.results = []; ai.picked = {}; ai.msg = ""; }
      else if (act === "q-addai") {
        const chosen = ai.results.filter((_, i) => ai.picked[i] !== false);
        const r = Bank.addItems(chosen, { topic: ai.topic || "AI Questions" });
        ai.msg = `✅ Added <b>${r.added}</b>.` + (r.skipped.length ? ` Skipped ${r.skipped.length} (${r.skipped.slice(0, 3).map(esc).join("; ")}).` : "") + " They're now in the game.";
        ai.results = []; ai.picked = {}; syncTopics(); if (r.added) savePermanently(true);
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
      if (act === "info") return openInfo();
      if (act === "info-close") { if (b.classList.contains("info-backdrop") && e.target !== b) return; return closeInfo(); } // clicks inside the box don't close it
      if (act.startsWith("q-")) return onQuestionsAction(act, b);
      switch (act) {
        case "mute": window.Sound && Sound.toggleMute(); break;
        case "nosong": window.Sound && Sound.useCustomSong(null); break;
        case "questions": H.phase = "questions"; save(); render(true); sendViews(); return;
        case "scores": H.scoresFrom = H.phase; H.phase = "scores"; save(); render(true); return;
        case "sc-back": H.phase = H.scoresFrom && H.scoresFrom !== "scores" ? H.scoresFrom : "lobby"; break;
        case "sc-step": { const pid = b.dataset.pid; H.scoreEntry.vals[pid] = (Number(H.scoreEntry.vals[pid]) || 0) + Number(b.dataset.val); render(true); return; }
        case "sc-save": {
          const E = H.scoreEntry, pts = {};
          for (const [pid, v] of Object.entries(E.vals)) { const n = Math.round(Number(v)); if (H.players[pid] && Number.isFinite(n) && n) { pts[pid] = n; H.players[pid].score += n; } }
          if (!Object.keys(pts).length) return toast("Type some points first");
          H.history.push({ name: E.label.trim() || `✍🏾 Entry ${H.history.length + 1}`, pts, manual: true });
          H.scoreEntry = { label: "", vals: {} }; sfx("correct"); toast("Scores added ✔"); break;
        }
        case "sc-undo": {
          const h = H.history[H.history.length - 1]; if (!h || !confirm(`Remove the column “${h.name}” and take those points away?`)) return;
          for (const [pid, n] of Object.entries(h.pts)) if (H.players[pid]) H.players[pid].score -= n;
          H.history.pop(); break;
        }
        case "addpaper": { const inp = document.getElementById("paperName"); addPaperPlayer(inp?.value, b.dataset.team); paperDraft = ""; save(); render(true); document.getElementById("paperName")?.focus(); sendViews(); return; }
        case "mark": toggleMark(b.dataset.pid); save(); render(true); sendViews(); return;
        case "preset": Object.assign(H.rules, RULE_PRESETS[b.dataset.val].set); localStorage.setItem(RULES_KEY, JSON.stringify(H.rules)); break;
        case "teams": H.teamMode = !H.teamMode; if (H.teamMode) balanceTeams(); else scoredPlayers().forEach((p) => (p.team = null)); break;
        case "balance": balanceTeams(); break;
        case "swap": { const p = H.players[b.dataset.pid]; if (p) p.team = p.team === "A" ? "B" : "A"; break; }
        case "kick": { const pid = b.dataset.pid; if (!confirm(`Remove ${H.players[pid]?.name}?`)) return; send(pid, { t: "kicked" }); delete H.players[pid]; try { conns[pid]?.close(); } catch (_) {} delete conns[pid]; break; }
        case "rename": { const n = prompt("Team name:", H.teamNames[b.dataset.team]); if (n && n.trim()) H.teamNames[b.dataset.team] = n.trim().slice(0, 20); break; }
        case "reset": if (!confirm("Reset everyone's score to 0?")) return; scoredPlayers().forEach((p) => { p.score = 0; p.streak = 0; }); H.roundsPlayed = 0; H.history = []; break;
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
        case "pause": togglePause(); return;
        case "next": advance(); return;
        case "endround": onControl({ action: "end" }); return;
        case "repeat": { const it = H.round?.items[H.round.idx]; if (it) sayWord(it); return; }
      }
      save(); render(true); sendViews();
    });
    $app.addEventListener("input", (e) => {
      const t = e.target;
      if (t.id === "vol") window.Sound && Sound.setMusicVol(Number(t.value));
      if (t.id === "paperName") paperDraft = t.value;
      if (t.dataset.gh) Bank.saveGhCfg({ [t.dataset.gh]: t.value.trim() });
      if (t.dataset.sc) { if (t.dataset.sc === "label") H.scoreEntry.label = t.value; else H.scoreEntry.vals[t.dataset.sc] = t.value; }
      if (t.dataset.qs) { // questions page fields: remember what's typed
        const [grp, k] = t.dataset.qs.split("."); if (k) qsGroup(grp)[k] = t.type === "checkbox" ? t.checked : t.type === "number" ? Number(t.value) : t.value;
        if (t.dataset.qs === "aiKey") Bank.saveAiCfg({ apiKey: t.value.trim() });
        if (grp === "pr" && k !== "reply") { const ta = document.getElementById("prPrompt"); if (ta) ta.value = promptText(); } // live-update, no re-render
      }
    });
    $app.addEventListener("change", (e) => {
      const t = e.target;
      if (t.id === "songFile" && t.files[0]) { window.Sound && Sound.useCustomSong(t.files[0]); render(true); }
      if (t.id === "impFile" && t.files[0]) { t.files[0].text().then((txt) => { QS.imp = txt; doImport(); }); }
      if (t.dataset.rule) {
        const k = t.dataset.rule, ru = H.rules;
        if (k === "lastDouble") ru.lastDouble = t.checked;
        else if (k === "streakOn") ru.streakOn = t.value === "any" ? "any" : "first";
        else if (k === "order") { const list = t.value.split(/[ ,]+/).map(Number).filter((n) => Number.isFinite(n)); if (list.length) ru.order = list; }
        else { const v = Number(t.value); if (Number.isFinite(v)) ru[k] = Math.round(v); }
        if (ru.mode === "speed" && ru.min > ru.max) ru.min = ru.max;
        ru.streakAfter = Math.max(1, ru.streakAfter);
        localStorage.setItem(RULES_KEY, JSON.stringify(ru)); save(); render(true);
      }
      if (t.dataset.qs) { const [grp, k] = t.dataset.qs.split("."); if (k) qsGroup(grp)[k] = t.type === "checkbox" ? t.checked : t.type === "number" ? Number(t.value) : t.value; if (t.dataset.qs === "aiModel") Bank.saveAiCfg({ model: t.value }); if (t.dataset.qs === "ai.type" || t.dataset.qs === "pr.type") render(true); else if (grp === "pr" && k !== "reply") { const ta = document.getElementById("prPrompt"); if (ta) ta.value = promptText(); } }
    });
    // TV remote / keyboard: arrows move between buttons, OK/Enter presses, N = next, P = pause.
    document.addEventListener("keydown", (e) => {
      usedKeys = true;
      const t = e.target, typing = (t.tagName === "INPUT" && !["checkbox", "file", "button"].includes(t.type)) || t.tagName === "TEXTAREA" || t.tagName === "SELECT";
      if (infoOpen) { // rules overlay: Escape/Back closes; arrows scroll; other shortcuts wait
        if (["Escape", "Backspace", "GoBack", "BrowserBack"].includes(e.key) && !typing) { e.preventDefault(); return closeInfo(); }
        if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); document.querySelector(".info-modal")?.scrollBy(0, e.key === "ArrowDown" ? 120 : -120); }
        return;
      }
      if (t.id === "paperName" && e.key === "Enter") { e.preventDefault(); addPaperPlayer(t.value); paperDraft = ""; save(); render(true); document.getElementById("paperName")?.focus(); return; } // Enter: smaller team
      if (t.dataset?.sc && e.key === "Enter") { e.preventDefault(); return document.getElementById("scSave")?.click(); }
      if (["MediaTrackNext", "MediaFastForward", "PageDown"].includes(e.key) || (!typing && (e.key === "n" || e.key === "N"))) { e.preventDefault(); return advance(); }
      if (["MediaPlayPause", "MediaPause", "MediaPlay", "Pause"].includes(e.key) || (!typing && (e.key === "p" || e.key === "P"))) { e.preventDefault(); return togglePause(); }
      if ((e.key === "Enter" || e.key === " ") && t.matches?.("label[tabindex]")) { e.preventDefault(); t.querySelector("input")?.click(); return; }
      if (e.key.startsWith("Arrow")) {
        if (typing && t.type !== "range") return; // let text boxes use arrows normally
        if (t.type === "range" && (e.key === "ArrowLeft" || e.key === "ArrowRight")) return;
        if (spatialMove(e.key)) e.preventDefault();
      }
    });
    function spatialMove(key) {
      const dir = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[key];
      const els = [...$app.querySelectorAll("button:not([disabled]), input:not([type=hidden]):not([hidden]), select, textarea, label[tabindex]")]
        .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
      const cur = els.includes(document.activeElement) ? document.activeElement : null;
      if (!cur) { ($app.querySelector("button.primary:not([disabled])") || els[0])?.focus(); return true; }
      const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
      let best = null, bestScore = Infinity;
      for (const el of els) {
        if (el === cur) continue;
        const b = el.getBoundingClientRect(), dx = b.left + b.width / 2 - ax, dy = b.top + b.height / 2 - ay;
        const along = dx * dir[0] + dy * dir[1]; if (along <= 2) continue;
        const score = along + 2.5 * Math.abs(dx * dir[1] + dy * dir[0]);
        if (score < bestScore) { bestScore = score; best = el; }
      }
      if (best) { best.focus(); best.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
      return true;
    }
    // presence check: mark players offline if their phone stops pinging
    setInterval(() => { let ch = false; for (const p of Object.values(H.players)) if (p.online && now() - (p.lastSeen || 0) > 12000) { p.online = false; ch = true; } if (ch) presenceChanged(); }, 4000);
    window.addEventListener("beforeunload", save);
    window.__host = H; // handy for debugging
    if (H.phase === "question") { finalizeQuestion(); H.phase = "reveal"; } // a running timer can't be resumed cleanly
    save(); render();
  }

  // ================================================================= PLAYER (phone)
  // Built for speed: answers register on the first touch, the screen is only rebuilt when the
  // question changes (so typing is never interrupted), answers are re-sent after a dropout,
  // and stuck connections are retried automatically.
  function startPlayer(code) {
    code = code.toUpperCase();
    const KEY = "naija-gn-player-" + code;
    let me = JSON.parse(localStorage.getItem(KEY) || "null");
    let peer = null, conn = null, view = null, lastMsg = 0, status = "connecting", joined = false, draft = "", kicked = false;
    let useNativeKb = !!localStorage.getItem("naija-gn-nativekb");
    let shellKey = "", shownAt = 0, pending = null, aidSeq = 0, rtt = 0, attempt = 0, retryT = null, watchdogT = null;
    document.addEventListener("pointerdown", () => window.Sound && Sound.unlock(), { once: true }); // phones need a tap before sound can play

    function save() { localStorage.setItem(KEY, JSON.stringify(me)); localStorage.setItem("naija-gn-lastname", JSON.stringify({ name: me.name, avatar: me.avatar })); }
    const isOpen = () => !!(conn && conn.open);
    function setStatus(st) { if (st === status) return; status = st; paintTop(); if (!view) paint(); }

    // ---- connection
    function connect() {
      if (kicked) return;
      clearTimeout(retryT);
      setStatus(attempt ? "reconnecting" : "connecting");
      if (!peer || peer.destroyed) {
        peer = new Peer(peerOptions());
        peer.on("open", openConn);
        peer.on("error", (e) => {
          console.warn("peer error", e.type);
          if (e.type === "peer-unavailable") { status = `Can't find room ${code}. Is the TV on?`; paintTop(); if (!view) paint(); }
          retrySoon();
        });
        peer.on("disconnected", () => { try { if (!peer.destroyed) peer.reconnect(); } catch (_) {} });
      } else if (peer.disconnected) { try { peer.reconnect(); } catch (_) { peer.destroy(); peer = null; return retrySoon(0); } }
      else if (peer.open) openConn();
      // Watchdog: a connection attempt that silently stalls (common on busy Wi-Fi) is retried after 7s.
      clearTimeout(watchdogT);
      watchdogT = setTimeout(() => {
        if (isOpen()) return;
        attempt++;
        if (attempt % 2 === 0) { try { peer?.destroy(); } catch (_) {} peer = null; } // every 2nd try: start completely fresh
        connect();
      }, 7000);
    }
    function retrySoon(ms) { if (kicked) return; clearTimeout(retryT); attempt++; retryT = setTimeout(connect, ms ?? Math.min(500 * attempt, 3000)); }
    function openConn() {
      const old = conn; try { old?.close(); } catch (_) {}
      const c = conn = peer.connect(ID_PREFIX + code.toLowerCase(), { reliable: true, serialization: "json" });
      c.on("open", () => {
        if (c !== conn) return;
        clearTimeout(watchdogT); attempt = 0; lastMsg = Date.now(); joined = true;
        c.send({ t: "join", pid: me.pid, name: me.name, avatar: me.avatar, quizmaster: me.quizmaster });
        if (pending) c.send(pending); // an answer that may not have arrived before the dropout
        setStatus("online");
      });
      c.on("data", (m) => { if (c === conn) onData(m); });
      c.on("close", () => { if (c !== conn) return; setStatus("reconnecting"); retrySoon(); });
      c.on("error", () => { if (c === conn) retrySoon(); });
    }
    // heartbeat: measures delay, and notices a dead link within ~6s
    setInterval(() => {
      if (!joined || kicked) return;
      if (isOpen()) { try { conn.send({ t: "ping", pid: me.pid, ts: performance.now(), rtt }); } catch (_) {} }
      if (Date.now() - lastMsg > 6500 && status === "online") { setStatus("reconnecting"); try { conn?.close(); } catch (_) {} retrySoon(0); }
    }, 2000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden && joined && !isOpen()) { attempt = 0; connect(); } });
    window.addEventListener("online", () => { if (joined && !isOpen()) { attempt = 0; connect(); } });

    window.__pl = { drop: () => { try { conn && conn.close(); } catch (_) {} }, get status() { return status; } }; // for testing / debugging
    function onData(m) {
      lastMsg = Date.now();
      if (m.t === "pong") { if (Number.isFinite(m.ts)) { rtt = performance.now() - m.ts; paintTop(); } return; }
      if (m.t === "view") {
        const prev = view; view = m.view;
        if (pending && (view.qn !== pending.qn || view.done || view.screen !== prev?.screen || (view.attemptsLeft ?? 0) < (prev?.attemptsLeft ?? 9))) pending = null;
        if (pending && view.screen === "guess" && view.last != null) pending = null;
        // keep an answer we already sent shown as locked in until the TV confirms it
        if (pending && !view.done && (view.screen === "mcq" || view.screen === "spell") && view.qn === pending.qn) { view.done = true; if (view.screen === "mcq") view.picked = pending.value; }
        paint();
        if (view.screen === "result" && prev?.screen !== "result") {
          if (navigator.vibrate) navigator.vibrate(view.correct ? 60 : [40, 60, 40]);
          window.Sound && Sound.sfx(view.correct ? "correct" : "wrong");
        }
        if (view.screen === "final" && prev?.screen !== "final") window.Sound && Sound.sfx("fanfare");
        return;
      }
      if (m.t === "kicked") { kicked = true; localStorage.removeItem(KEY); try { conn.close(); peer.destroy(); } catch (_) {} $app.innerHTML = `<div class="center-screen"><h2>You were removed from the game</h2><button onclick="location.reload()">Join again</button></div>`; }
    }

    function sendAnswer(value) {
      const msg = { t: "answer", pid: me.pid, qn: view.qn, value, rt: (performance.now() - shownAt) / 1000, aid: me.pid.slice(0, 4) + "-" + (++aidSeq) };
      pending = msg;
      if (isOpen()) { try { conn.send(msg); } catch (_) {} }
      else toast("Connection blip. Your answer will be sent when it's back.");
    }
    function sendCtl(action, type) { if (isOpen()) conn.send({ t: "control", pid: me.pid, action, type }); else toast("Not connected. Reconnecting…"); }

    // ---- join screen
    function joinForm() {
      const last = JSON.parse(localStorage.getItem("naija-gn-lastname") || "null") || {};
      let avatar = last.avatar || AVATARS[Math.floor(Math.random() * AVATARS.length)];
      shellKey = "";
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
        me = { pid: rid(), name, avatar, quizmaster: document.getElementById("qm").checked }; save(); paint(); connect();
      };
      document.getElementById("go").onclick = go;
      document.getElementById("nm").onkeydown = (e) => { if (e.key === "Enter") go(); };
    }

    // ---- top bar (updated on its own, never touches the answer area)
    function paintTop() {
      const el = document.getElementById("ptop"); if (!el || !me) return;
      const v = view, online = status === "online";
      const sig = online && rtt ? `<span class="sig ${rtt > 400 ? "bad" : rtt > 150 ? "ok" : "good"}">${Math.round(rtt)}ms</span>` : "";
      el.innerHTML = `<span class="status-dot ${online ? "" : "off"}"></span><span class="av">${esc(me.avatar)}</span><span>${esc(me.name)}${v?.teamName ? ` <span class="tag">${esc(v.teamName)}</span>` : ""}</span>${sig}
        ${v && v.role !== "qm" ? `<span class="score">${v.score} pts${v.rank ? " · #" + v.rank : ""}</span>` : ""}
        ${!online && view ? `<div class="reconnect-bar">📡 ${esc(status === "reconnecting" || status === "connecting" ? "Reconnecting…" : status)}</div>` : ""}`;
    }

    // ---- main area. shellKey decides when a full rebuild is needed; otherwise only small parts update.
    function keyFor(v) {
      if (!v) return "wait:" + status;
      if (v.paused && v.role !== "qm" && ["mcq", "spell", "guess"].includes(v.screen)) return "paused";
      if (v.screen === "mcq" || v.screen === "spell") return `${v.screen}:${v.qn}:${v.done ? "done" : "open"}:${useNativeKb}`;
      if (v.screen === "guess") return `guess:${v.qn}:${v.done ? "done" : "open"}`;
      if (v.screen === "result") return `result:${v.qn}:${v.points}:${v.rank}`;
      if (v.screen === "qm") return `qm:${v.phase}:${v.paused}:${v.secret || ""}:${v.progress || ""}:${(v.marks || []).map((m) => m.pid + m.st).join()}`;
      return `${v.screen}:${v.score}:${v.rank}:${v.teamName || ""}`;
    }

    function paint() {
      if (!me) return joinForm();
      if (!document.getElementById("pmain")) { $app.innerHTML = `<div class="phone"><div class="phone-top" id="ptop"></div><div class="phone-main" id="pmain"></div></div>`; shellKey = ""; }
      paintTop();
      const v = view, key = keyFor(v);
      if (key === shellKey) return patchInPlace(v); // same screen: don't disturb typing or focus
      const prevKey = shellKey; shellKey = key;
      const isNewQuestion = v && ["mcq", "spell", "guess"].includes(v.screen) && !v.done && !prevKey.startsWith(`${v.screen}:${v.qn}:`) && prevKey !== "paused";
      if (isNewQuestion) { shownAt = performance.now(); if (v.screen !== "guess" || !prevKey.startsWith("guess:" + v.qn)) draft = ""; }
      document.getElementById("pmain").innerHTML = mainHtml(v);
      bindMain(v);
    }

    function patchInPlace(v) {
      if (!v) return;
      if (v.screen === "guess" && !v.done) {
        const cl = document.getElementById("pclues"); if (cl) cl.innerHTML = cluesList(v);
        const at = document.getElementById("pattempt"); if (at) at.innerHTML = attemptLine(v);
        const sub = document.getElementById("sub"); if (sub) { sub.disabled = false; sub.textContent = "Guess ✔"; }
      }
    }
    const cluesList = (v) => v.clues.map((c, i) => `<div>🔎 <b>${i + 1}.</b> ${esc(c)}</div>`).join("");
    const attemptLine = (v) => v.last ? `<span style="color:#ff9aa8">❌ Not “${esc(v.last)}”. ${v.attemptsLeft} ${v.attemptsLeft === 1 ? "try" : "tries"} left</span>` : `<span class="muted">${v.attemptsLeft} tries. Guess early = more points!</span>`;

    function mainHtml(v) {
      if (!v) return `<div class="phone-card"><div class="big-emoji">📡</div><h2>${esc(status === "online" ? "Connected!" : status === "connecting" || status === "reconnecting" ? "Connecting to the TV…" : status)}</h2><div class="muted">Room ${esc(code)}</div></div>`;
      if (keyFor(v) === "paused") return `<div class="phone-card"><div class="big-emoji">⏸</div><h2>Paused</h2><div class="muted">Hold on, the game will continue shortly.</div></div>`;
      if (v.screen === "qm") return qmPanel(v);
      if (v.screen === "lobby") return `<div class="phone-card"><div class="big-emoji">${esc(me.avatar)}</div><h2>You're in!</h2><div class="muted">Look at the TV. The game will start soon.</div>${v.teamName ? `<div>You're on <b>${esc(v.teamName)}</b></div>` : ""}</div>`;
      if (v.screen === "mcq") {
        if (v.done) return `<div class="phone-card"><div class="big-emoji">🔒</div><h2>Answer locked in!</h2><div class="answer-btns" style="grid-template-columns:1fr;min-height:0"><button class="o${v.picked}" style="min-height:auto" disabled><span class="shape">${SHAPES[v.picked]}</span>${esc(v.options[v.picked])}</button></div><div class="muted">Wait for the others…</div></div>`;
        return `<div class="muted" style="text-align:center">Q${v.qn + 1}/${v.total} · ${esc(v.q)}</div><div class="answer-btns">${v.options.map((o, i) => `<button class="o${i}" data-ans="${i}"><span class="shape">${SHAPES[i]}</span>${esc(o)}</button>`).join("")}</div>`;
      }
      if (v.screen === "spell") {
        if (v.done) return `<div class="phone-card"><div class="big-emoji">🔒</div><h2>Spelling locked in!</h2><div class="muted">Wait for the others…</div></div>`;
        if (useNativeKb) return `<div class="phone-card"><h2>🐝 Spell the word</h2><div class="muted">Listen to the TV. Meaning: ${esc(v.meaning)}</div>
          <input type="text" id="txt" name="spell-${v.qn}-${Date.now() % 1000}" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" inputmode="text" data-gramm="false" placeholder="Type the spelling" value="${esc(draft)}" />
          <button class="primary" id="sub" style="font-size:1.2rem">Submit ✔</button>
          <button class="ghost" data-kb="custom" style="font-size:.85rem">🔤 Use the game keyboard (no autocorrect)</button></div>`;
        return `<div class="phone-card spell-card"><div class="muted" style="font-size:.9rem">🐝 Listen to the TV · <i>${esc(v.meaning)}</i></div>
          <div class="spell-display" id="spellDisp">${esc(draft) || '<span class="muted">tap the letters</span>'}</div>
          <div class="kb">${["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"].map((r, ri) => `<div class="kb-row">${ri === 2 ? `<button class="kb-key wide" data-k="-">-</button>` : ""}${[...r].map((ch) => `<button class="kb-key" data-k="${ch}">${ch}</button>`).join("")}${ri === 2 ? `<button class="kb-key wide" data-k="BS">⌫</button>` : ""}</div>`).join("")}
            <div class="kb-row"><button class="kb-key wide" data-k="'">'</button><button class="kb-key wide" data-k="CLR">Clear</button><button class="primary kb-submit" id="kbSub">Submit ✔</button></div></div>
          <div class="hint">One try only. <a href="#" data-kb="native">Use my phone keyboard instead</a></div></div>`;
      }
      if (v.screen === "guess") {
        if (v.done) return `<div class="phone-card ${v.correct ? "result-ok" : "result-bad"}"><div class="big-emoji">${v.correct ? "✅" : "🙈"}</div><h2>${v.correct ? "You got it!" : "Out of tries"}</h2><div class="muted">Wait for the reveal…</div></div>`;
        return `<div class="phone-card"><h2>Guess the ${esc(v.category)}</h2><div class="phone-clues" id="pclues">${cluesList(v)}</div>
          <div id="pattempt">${attemptLine(v)}</div>
          <input type="text" id="txt" autocomplete="off" autocorrect="off" autocapitalize="words" spellcheck="false" enterkeyhint="send" placeholder="Your guess" value="${esc(draft)}" />
          <button class="primary" id="sub" style="font-size:1.2rem">Guess ✔</button></div>`;
      }
      if (v.screen === "result") {
        const PL = ["1st", "2nd", "3rd"];
        return `<div class="phone-card ${v.correct ? "result-ok" : "result-bad"}"><div class="big-emoji">${v.correct ? (v.place === 1 ? "🥇" : v.place === 2 ? "🥈" : v.place === 3 ? "🥉" : "🎉") : v.answered ? "❌" : "⏰"}</div>
          <h2>${v.correct ? "Correct! +" + v.points : v.answered ? "Not this time" + (v.points < 0 ? ` (${v.points})` : "") : "Time up!"}</h2>
          ${v.correct && v.place ? `<div>You were <b>${PL[v.place - 1] || v.place + "th"}</b> to get it right${v.place === 1 ? " ⚡" : ""}</div>` : ""}
          ${v.lastDouble ? `<div>✨ Double points question!</div>` : ""}
          ${v.correct ? (v.streakBonus && v.streak >= v.streakAfter ? `<div>🔥 ${v.streak} in a row${v.streakOn === "any" ? "" : " in 1st place"}! (+${v.streakBonus} bonus)</div>` : "") : `<div>Answer: <b>${esc(v.correctText)}</b></div>`}
          <div class="muted">You're #${v.rank} with ${v.score} points</div></div>`;
      }
      if (v.screen === "final") {
        const medal = ["🥇", "🥈", "🥉"][v.rank - 1] || "👏🏾";
        return `<div class="phone-card"><div class="big-emoji">${medal}</div><h2>You finished #${v.rank}</h2><div>${v.score} points</div>
          ${v.teamScores ? `<div class="muted">Team average: ${esc(v.teamNames.A)} ${v.teamScores.A} · ${esc(v.teamNames.B)} ${v.teamScores.B}</div>` : ""}<div class="muted">Watch the TV for the next round!</div></div>`;
      }
      return `<div class="phone-card"><h2>Waiting…</h2></div>`;
    }

    function bindMain(v) {
      // Multiple choice: register on the FIRST touch (pointerdown), not on finger-lift; show it locked at once.
      $app.querySelectorAll("[data-ans]").forEach((b) => b.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        if (v.done) return; const i = Number(b.dataset.ans);
        v.done = true; v.picked = i;
        if (navigator.vibrate) navigator.vibrate(15);
        window.Sound && Sound.sfx("tap");
        sendAnswer(i);
        paint();
      }));
      // spelling keyboard
      $app.querySelectorAll("[data-k]").forEach((b) => b.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        const k = b.dataset.k;
        if (k === "BS") draft = draft.slice(0, -1); else if (k === "CLR") draft = ""; else if (draft.length < 30) draft += k.toLowerCase();
        const d = document.getElementById("spellDisp"); if (d) d.innerHTML = esc(draft) || '<span class="muted">tap the letters</span>';
        if (navigator.vibrate) navigator.vibrate(8);
      }));
      const kbSub = document.getElementById("kbSub");
      if (kbSub) kbSub.onclick = () => { if (!draft.trim()) return toast("Tap the letters first"); window.Sound && Sound.sfx("tap"); sendAnswer(draft); draft = ""; v.done = true; paint(); };
      $app.querySelectorAll("[data-kb]").forEach((b) => b.onclick = (e) => { e.preventDefault(); useNativeKb = b.dataset.kb === "native"; localStorage.setItem("naija-gn-nativekb", useNativeKb ? "1" : ""); paint(); });
      const txt = document.getElementById("txt"), sub = document.getElementById("sub");
      if (txt) {
        txt.oninput = () => (draft = txt.value);
        const submit = () => {
          const val = txt.value.trim(); if (!val) return;
          window.Sound && Sound.sfx("tap");
          sendAnswer(val); draft = ""; txt.value = "";
          if (v.screen === "spell") { v.done = true; paint(); }
          else { sub.disabled = true; sub.textContent = "Checking…"; setTimeout(() => { sub.disabled = false; sub.textContent = "Guess ✔"; }, 3000); }
        };
        sub.onclick = submit; txt.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } };
        if (!("ontouchstart" in window)) txt.focus();
      }
      $app.querySelectorAll("[data-ctl]").forEach((b) => b.onclick = () => sendCtl(b.dataset.ctl, b.dataset.type));
    }

    function qmPanel(v) {
      const quick = `<div class="muted">Quick start a round:</div><div class="row">${Object.entries(GAME_TYPES).map(([k, g]) => `<button data-ctl="quick" data-type="${k}">${g.icon} ${g.name}</button>`).join("")}</div>`;
      const inGame = v.phase === "question" || v.phase === "reveal";
      return `<div class="phone-card"><h2>🎙️ Quizmaster</h2><div class="muted">${inGame ? esc(v.progress || "") : "You control the game. You're not on the scoreboard."}</div></div>
        <div class="qm-panel">
          ${v.secret ? `<div class="secret">🤫 ${esc(v.secret)}</div>` : ""}
          ${inGame ? `<div class="row"><button class="primary" data-ctl="next" style="font-size:1.3rem;padding:1em">${v.phase === "question" ? "Reveal answer ▶" : "Next ▶"}</button></div>
          <div class="row"><button data-ctl="pause" class="${v.paused ? "primary" : ""}" style="font-size:1.15rem;padding:.9em">${v.paused ? "▶ Resume" : "⏸ Pause"}</button></div>
          ${v.marks ? `<div class="muted">📝 Who got it right? (tap in order · again for ✗)</div><div class="mark-grid">${v.marks.map((m) => `<button class="mark ${m.st.startsWith("✓") ? "yes" : m.st ? "no" : ""}" data-ctl="mark" data-type="${esc(m.pid)}">${esc(m.avatar)} ${esc(m.name)} <b>${esc(m.st)}</b></button>`).join("")}</div>` : ""}
          ${v.isSpell && v.phase === "question" ? `<div class="row"><button data-ctl="repeat">🔁 TV: say word again</button></div>` : ""}
          <div class="row"><button data-ctl="end" class="ghost">End round</button><button data-ctl="lobby" class="ghost">Lobby</button></div>` : quick}
          ${v.phase === "final" ? `<div class="row"><button data-ctl="lobby" class="ghost">Back to lobby</button></div>` : ""}
        </div>`;
    }

    if (me) { paint(); connect(); } else joinForm();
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
