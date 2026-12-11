/* Naija Games Night — question bank: built-in + your own questions + AI-generated questions.
 * Your own/AI questions are saved in THIS browser (localStorage). Use "Download my questions"
 * to back them up or move them to another device.
 */
(() => {
  "use strict";
  const CUSTOM_KEY = "naija-gn-custom";
  const SEEN_KEY = "naija-gn-seen";
  const AI_KEY = "naija-gn-ai";
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

  function loadCustom() {
    try { const c = JSON.parse(localStorage.getItem(CUSTOM_KEY) || "null") || {}; return { quiz: c.quiz || [], spell: c.spell || [], guess: c.guess || [] }; }
    catch (_) { return { quiz: [], spell: [], guess: [] }; }
  }
  const saveCustom = (c) => localStorage.setItem(CUSTOM_KEY, JSON.stringify(c));

  function topics() {
    const c = loadCustom();
    const list = QUIZ_TOPICS.map((t) => ({ ...t, questions: t.questions.slice() }));
    for (const q of c.quiz) {
      const name = (q.topic || "My Questions").trim();
      let t = list.find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (!t) { t = { id: "custom-" + norm(name), name, icon: "⭐", questions: [], custom: true }; list.push(t); }
      t.questions.push(q);
    }
    return list;
  }
  const spellWords = () => SPELLING_WORDS.concat(loadCustom().spell);
  const guessItems = () => GUESS_ITEMS.concat(loadCustom().guess);
  const keyOf = (type, x) => type === "quiz" ? "q:" + x.q : type === "spell" ? "s:" + x.word : "g:" + x.answer;

  function existingKeys() {
    const s = new Set();
    topics().forEach((t) => t.questions.forEach((q) => s.add("q:" + norm(q.q))));
    spellWords().forEach((w) => s.add("s:" + norm(w.word)));
    guessItems().forEach((g) => s.add("g:" + norm(g.answer)));
    return s;
  }

  // ---------- validation: turn anything reasonable into a clean question object
  function clean(raw, defaults = {}) {
    if (!raw || typeof raw !== "object") throw "not an object";
    const str = (v, max = 300) => String(v ?? "").trim().slice(0, max);
    const type = raw.type || (raw.word ? "spell" : raw.clues ? "guess" : "quiz");
    if (type === "quiz") {
      const q = str(raw.q || raw.question); if (!q) throw "missing question text";
      let options, answer;
      if (Array.isArray(raw.options)) {
        options = raw.options.map((o) => str(o, 120)).filter(Boolean);
        answer = typeof raw.answer === "number" ? raw.answer : options.findIndex((o) => norm(o) === norm(raw.answer ?? raw.correct));
      } else {
        const correct = str(raw.correct ?? raw.answer, 120), wrong = (raw.wrong || []).map((o) => str(o, 120)).filter(Boolean);
        if (!correct) throw `"${q.slice(0, 40)}…" has no correct answer`;
        options = [correct, ...wrong]; answer = 0;
      }
      options = options.slice(0, 4);
      if (options.length < 2) throw `"${q.slice(0, 40)}…" needs at least 2 options`;
      if (!(answer >= 0 && answer < options.length)) throw `"${q.slice(0, 40)}…": the answer isn't one of the options`;
      if (new Set(options.map(norm)).size !== options.length) throw `"${q.slice(0, 40)}…" has duplicate options`;
      return { type, item: { topic: str(raw.topic || defaults.topic || "My Questions", 40), q, options, answer, fact: str(raw.fact) } };
    }
    if (type === "spell") {
      const word = str(raw.word, 40); if (!/^[a-zA-Z][a-zA-Z'-]*$/.test(word)) throw `"${word}" isn't a single word`;
      const level = ["easy", "medium", "hard"].includes(raw.level) ? raw.level : defaults.level || "medium";
      return { type, item: { word, level, meaning: str(raw.meaning), sentence: str(raw.sentence) } };
    }
    if (type === "guess") {
      const answer = str(raw.answer, 60); if (!answer) throw "guess item missing answer";
      const clues = (raw.clues || []).map((c) => str(c, 200)).filter(Boolean).slice(0, 5);
      if (clues.length < 2) throw `"${answer}" needs at least 2 clues`;
      return { type, item: { answer, accept: (raw.accept || []).map((a) => str(a, 60)).filter(Boolean), category: str(raw.category || defaults.category || "Mystery", 40), clues } };
    }
    throw `unknown type "${type}"`;
  }

  // CSV / TSV (e.g. copied from Google Sheets): topic, question, correct, wrong1, wrong2, wrong3, fact
  function parseDelimited(text) {
    const delim = text.includes("\t") ? "\t" : ",";
    const rows = []; let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === delim) { row.push(cell); cell = ""; }
      else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((c) => c.trim())).filter((r, i) => !(i === 0 && /^topic$/i.test(r[0].trim())))
      .map((r) => ({ topic: r[0], q: r[1], correct: r[2], wrong: [r[3], r[4], r[5]].filter(Boolean), fact: r[6] }));
  }

  function parseAny(text) {
    text = String(text || "").trim(); if (!text) return [];
    if (/^[\[{]/.test(text)) {
      const data = JSON.parse(text);
      if (Array.isArray(data)) return data;
      if (Array.isArray(data.questions)) return data.questions;
      return [...(data.quiz || []).map((x) => ({ ...x, type: "quiz" })), ...(data.spell || []).map((x) => ({ ...x, type: "spell" })), ...(data.guess || []).map((x) => ({ ...x, type: "guess" }))];
    }
    return parseDelimited(text);
  }

  // Adds items to the custom bank. Returns { added, skipped: [reasons] }
  function addItems(rawItems, defaults = {}) {
    const c = loadCustom(), seen = existingKeys(); let added = 0; const skipped = [];
    for (const raw of rawItems) {
      try {
        const { type, item } = clean(raw, defaults);
        const k = keyOf(type, item).replace(/^(.:)(.*)$/, (_, p, rest) => p + norm(rest));
        if (seen.has(k)) { skipped.push("already have: " + (item.q || item.word || item.answer).slice(0, 50)); continue; }
        seen.add(k); c[type].push(item); added++;
      } catch (e) { skipped.push(String(e)); }
    }
    saveCustom(c);
    return { added, skipped };
  }
  function removeItem(type, idx) { const c = loadCustom(); c[type].splice(idx, 1); saveCustom(c); }
  function clearCustom() { saveCustom({ quiz: [], spell: [], guess: [] }); }
  function exportJson() {
    const blob = new Blob([JSON.stringify(loadCustom(), null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "naija-games-night-my-questions.json"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ---------- seen questions (so repeats are rare across game nights)
  const loadSeen = () => { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || "{}"); } catch (_) { return {}; } };
  const markSeen = (key) => { const s = loadSeen(); s[key] = Date.now(); localStorage.setItem(SEEN_KEY, JSON.stringify(s)); };
  const resetSeen = () => localStorage.removeItem(SEEN_KEY);

  // ---------- AI generation (Claude, called straight from this browser with the family's own API key)
  const aiCfg = () => { try { return JSON.parse(localStorage.getItem(AI_KEY) || "{}"); } catch (_) { return {}; } };
  const saveAiCfg = (c) => localStorage.setItem(AI_KEY, JSON.stringify({ ...aiCfg(), ...c }));
  const MODELS = [
    { id: "claude-opus-5-5", label: "Claude Opus 5.5 — best quality (default)" },
    { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 — fast, about half the cost" },
    { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 — cheapest, check facts carefully" },
  ];

  function loadSdk() {
    if (window.AnthropicSDK) return Promise.resolve();
    return new Promise((res, rej) => {
      const s = document.createElement("script"); s.src = "vendor/anthropic-sdk.js";
      s.onload = () => res(); s.onerror = () => rej(new Error("Couldn't load the AI library. Check the internet connection."));
      document.head.appendChild(s);
    });
  }

  const SCHEMAS = {
    quiz: { type: "object", additionalProperties: false, required: ["questions"], properties: { questions: { type: "array", items: { type: "object", additionalProperties: false, required: ["q", "correct", "wrong", "fact"], properties: {
      q: { type: "string", description: "The question, under 120 characters" },
      correct: { type: "string", description: "The correct answer, under 40 characters" },
      wrong: { type: "array", items: { type: "string" }, description: "Exactly 3 plausible but clearly wrong answers of the same kind as the correct one" },
      fact: { type: "string", description: "One short fun fact shown after the answer (or empty string)" } } } } } },
    spell: { type: "object", additionalProperties: false, required: ["questions"], properties: { questions: { type: "array", items: { type: "object", additionalProperties: false, required: ["word", "level", "meaning", "sentence"], properties: {
      word: { type: "string", description: "A single English word (British spelling) to spell" },
      level: { type: "string", enum: ["easy", "medium", "hard"] },
      meaning: { type: "string", description: "A short, simple definition that does not contain the word" },
      sentence: { type: "string", description: "An example sentence containing the exact word, ideally with a Nigerian family flavour" } } } } } },
    guess: { type: "object", additionalProperties: false, required: ["questions"], properties: { questions: { type: "array", items: { type: "object", additionalProperties: false, required: ["answer", "accept", "category", "clues"], properties: {
      answer: { type: "string", description: "The name to guess (person, place, thing, Bible character…)" },
      accept: { type: "array", items: { type: "string" }, description: "Other acceptable spellings, nicknames or short forms" },
      category: { type: "string", description: "Short category shown on screen, e.g. 'Famous Nigerian', 'Bible Character', 'Nigerian Food'" },
      clues: { type: "array", items: { type: "string" }, description: "3 or 4 clues, hardest first, easiest (almost giving it away) last. Clues must not contain the answer." } } } } } },
  };

  const SYSTEM = `You write questions for "Naija Games Night", a family game shown on a TV in a Nigerian Christian home. Players range from children (about 10+) to grandparents, playing together.

House style:
- Short and clear: questions under 120 characters, answers under 40. Read well out loud.
- Facts must be correct and stable. Only include a question if you are highly confident of the answer. Skip anything disputed, ambiguous, or likely to have changed recently. For current affairs, only use facts you are sure are still true as of the date given, and say the year in the question when it matters.
- Wrong options must be plausible and of the same kind as the right answer (all states, all years, all singers…), and clearly wrong to someone who knows. No "all of the above", no jokes as options, no trick questions.
- Mix easy crowd-pleasers with a few that make people think. Nigerian context first (Naija history, places, food, languages, music, Nollywood, church life, slang), but general and world knowledge is welcome.
- Respectful of every ethnic group and faith. Christian content uses well-known Bible facts (KJV wording for quotes). Nothing crude, political point-scoring, or scary.
- Fun facts: one short sentence that adds something interesting, or an empty string.
- Never repeat or lightly reword a question from the "already have" list.`;

  async function generate({ apiKey, model, type, topic, difficulty, count, notes, examples, avoid }) {
    await loadSdk();
    const { Anthropic, betaJSONSchemaOutputFormat } = window.AnthropicSDK;
    const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
    const what = type === "quiz" ? `${count} multiple-choice quiz questions on the topic "${topic}"` : type === "spell" ? `${count} spelling-bee words` : `${count} "Guess the Name" puzzles${topic ? ` in the category "${topic}"` : ""}`;
    const prompt = [
      `Today's date: ${new Date().toISOString().slice(0, 10)}.`,
      `Write ${what}. Difficulty: ${difficulty}.`,
      notes ? `Extra wishes from the family (follow them if they fit the house style):\n${notes}` : "",
      `Examples of the house style:\n${JSON.stringify(examples, null, 1)}`,
      avoid.length ? `Already have (do not repeat these):\n${avoid.map((a) => "- " + a).join("\n")}` : "",
    ].filter(Boolean).join("\n\n");
    const params = {
      model, max_tokens: 16000,
      system: SYSTEM,
      messages: [{ role: "user", content: prompt }],
      output_config: { effort: "high", format: betaJSONSchemaOutputFormat(SCHEMAS[type]) },
    };
    if (!model.startsWith("claude-haiku")) { params.betas = ["server-side-fallback-2026-07-01"]; params.fallbacks = "default"; }
    let res;
    try { res = await client.beta.messages.parse(params); }
    catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw new Error("That API key was rejected. Check it and try again.");
      if (e instanceof Anthropic.PermissionDeniedError) throw new Error("This API key isn't allowed to use that model.");
      if (e instanceof Anthropic.RateLimitError) throw new Error("Too many requests (or out of credit). Wait a minute and try again.");
      if (e instanceof Anthropic.APIConnectionError) throw new Error("Couldn't reach the AI service. Check the internet connection.");
      if (e instanceof Anthropic.APIError) throw new Error(`AI service error (${e.status}): ${e.message}`);
      throw e;
    }
    if (res.stop_reason === "refusal") throw new Error("The AI declined this request. Try different wording or topic.");
    if (res.stop_reason === "max_tokens") throw new Error("The answer was cut off. Ask for fewer questions at a time.");
    const out = res.parsed_output;
    if (!out || !Array.isArray(out.questions)) throw new Error("The AI's reply couldn't be read. Try again.");
    return out.questions.map((q) => ({ ...q, type, ...(type === "quiz" ? { topic } : {}), ...(type === "guess" && !q.category ? { category: topic } : {}) }));
  }

  // Pick style examples + "avoid" list for the prompt
  function promptContext(type, topic) {
    const sample = (arr, n) => arr.slice().sort(() => Math.random() - 0.5).slice(0, n);
    if (type === "quiz") {
      const all = topics(), t = all.find((x) => x.name.toLowerCase() === String(topic).toLowerCase());
      const pool = t ? t.questions : all.flatMap((x) => x.questions);
      const ex = sample(t && t.questions.length >= 4 ? t.questions : all.flatMap((x) => x.questions), 6)
        .map((q) => ({ q: q.q, correct: q.options[q.answer], wrong: q.options.filter((_, i) => i !== q.answer), fact: q.fact || "" }));
      return { examples: ex, avoid: (t ? pool : []).map((q) => q.q).slice(0, 200) };
    }
    if (type === "spell") { const w = spellWords(); return { examples: sample(w, 4), avoid: w.map((x) => x.word) }; }
    const g = guessItems(); return { examples: sample(g, 3).map(({ answer, accept, category, clues }) => ({ answer, accept, category, clues })), avoid: g.map((x) => x.answer) };
  }

  // ---------- Copy-paste prompts for ANY AI chat (ChatGPT, Claude, Gemini, Meta AI…)
  // [SQUARE BRACKETS] are placeholders: fill them in the form, or edit them in the text before copying.
  const FORMATS = {
    quiz: `[\n  {"topic": "[TOPIC]", "q": "The question?", "correct": "Right answer", "wrong": ["Wrong 1", "Wrong 2", "Wrong 3"], "fact": "One short fun fact, or empty"}\n]`,
    spell: `[\n  {"word": "necessary", "level": "medium", "meaning": "Needed; essential.", "sentence": "Is all this noise necessary?"}\n]`,
    guess: `[\n  {"answer": "Chinua Achebe", "accept": ["achebe"], "category": "[TOPIC]", "clues": ["Hardest clue first", "A medium clue", "An easy clue", "Almost gives it away"]}\n]`,
  };
  const TASK = {
    quiz: "Write [NUMBER] multiple-choice quiz questions about: [TOPIC].",
    spell: "Write [NUMBER] spelling-bee words for: [TOPIC].",
    guess: "Write [NUMBER] \"Guess the Name\" puzzles in the category: [TOPIC]. Each has 3 or 4 clues, from hardest to easiest, that never contain the answer.",
  };
  const TYPE_RULES = {
    quiz: "- Each question has exactly 1 correct answer and 3 wrong answers of the same kind (all states, all years, all singers…), clearly wrong to someone who knows.\n- Questions under 120 characters, answers under 40. No \"all of the above\", no trick questions.",
    spell: "- Single English words (British spelling) that are tricky but fair; give a simple meaning (without the word) and a sentence that uses it, ideally with a Nigerian family flavour.\n- level is \"easy\", \"medium\" or \"hard\".",
    guess: "- Answers can be people, places, foods, Bible characters, songs, films… whatever fits the category.\n- \"accept\" lists other spellings, nicknames or short forms people might type.",
  };
  function buildPrompt(type, f = {}, avoid = []) {
    const fill = (v, ph) => (String(v || "").trim() || ph);
    const topic = fill(f.topic, type === "spell" ? "[TOPIC, e.g. words from the Bible / everyday words for teens]" : "[TOPIC, e.g. Nollywood classics / Book of Acts / Lagos / 1990s Naija music]");
    return [
      `You are writing questions for "Naija Games Night", a family game shown on a TV for a Nigerian family. Players: ${fill(f.audience, "[WHO IS PLAYING, e.g. kids aged 10+, teens, parents and grandparents in a Christian home]")}.`,
      "",
      TASK[type].replace("[NUMBER]", fill(f.count, "[NUMBER, e.g. 15]")).replace("[TOPIC]", topic),
      `Difficulty: ${fill(f.difficulty === "mixed" ? "mixed: mostly medium, a few easy and a few hard" : f.difficulty, "[DIFFICULTY: easy / medium / hard / mixed]")}.`,
      f.extra && f.extra.trim() ? `Extra wishes: ${f.extra.trim()}` : "Extra wishes: [ANYTHING SPECIFIC, or delete this line]",
      "",
      "Rules:",
      "- Every fact must be correct. Only include items you are highly confident about; skip anything disputed, ambiguous or likely to have changed recently.",
      "- Variety and no bias: spread across different eras, regions and ethnic groups of Nigeria, men and women, young and old, and different kinds of question. Don't cluster around one sub-topic or only the most famous examples, and avoid the obvious questions everyone has heard.",
      "- Nigerian context first, but general and world knowledge is welcome. Respectful of every group and faith; Bible quotes use KJV wording.",
      TYPE_RULES[type],
      "",
      "Reply with ONLY a JSON array, no other text and no explanations, in exactly this format:",
      FORMATS[type].replaceAll("[TOPIC]", String(f.topic || "").trim() || "[TOPIC]"),
      avoid.length ? `\nWe already have these, so do NOT repeat them or ask the same thing in other words:\n${avoid.map((a) => "- " + a).join("\n")}` : "",
    ].join("\n").trim();
  }
  // Pull the JSON out of an AI reply even if it added ```json fences or chatter around it.
  function parseReply(text, defaults = {}) {
    let t = String(text || "").trim();
    const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i); if (fence) t = fence[1].trim();
    const start = t.search(/[\[{]/); if (start < 0) throw new Error("Couldn't find any JSON in that reply.");
    const open = t[start], close = open === "[" ? "]" : "}", end = t.lastIndexOf(close);
    if (end <= start) throw new Error("The reply looks cut off. Ask the AI to finish, or ask for fewer questions.");
    let data;
    try { data = JSON.parse(t.slice(start, end + 1)); }
    catch (e) { data = JSON.parse(t.slice(start, end + 1).replace(/[“”]/g, '"').replace(/,\s*([\]}])/g, "$1")); } // fix smart quotes & trailing commas
    const items = parseAny(JSON.stringify(data));
    return items.map((x) => ({ type: defaults.type, ...x, ...(defaults.type === "quiz" && !x.topic ? { topic: defaults.topic } : {}), ...(defaults.type === "guess" && !x.category ? { category: defaults.topic } : {}) }));
  }
  function avoidList(type, topic) { return promptContext(type, topic).avoid; }

  window.Bank = { buildPrompt, parseReply, avoidList, loadCustom, topics, spellWords, guessItems, parseAny, addItems, removeItem, clearCustom, exportJson, clean, loadSeen, markSeen, resetSeen, aiCfg, saveAiCfg, MODELS, generate, promptContext, norm };
})();
