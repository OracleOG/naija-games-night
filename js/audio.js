/* Naija Games Night — sound engine.
 * Everything is synthesised live with WebAudio (no copyrighted music, no downloads):
 *   • talking drum (dùndún) with its pitch "talk"   • agogo double bell
 *   • shekere shaker                                 • kick drum + bass
 *   • highlife-style guitar picking
 * Background grooves: "lobby" (full Afrobeats/highlife groove), "think" (tense, during
 * questions), "party" (results). You can also load your own song file (e.g. a Naija hit
 * saved on the laptop) which then replaces the built-in groove.
 */
(() => {
  "use strict";
  let ctx = null, master, musicBus, sfxBus, comp;
  const S = { musicVol: 0.55, sfxVol: 0.9, muted: false, mode: "off", bpm: 108, step: 0, nextTime: 0, timer: null, intensity: 0, customEl: null, customName: "" };
  try { Object.assign(S, JSON.parse(localStorage.getItem("naija-gn-audio") || "{}"), { mode: "off", customEl: null, customName: "" }); } catch (_) {}
  const saveCfg = () => localStorage.setItem("naija-gn-audio", JSON.stringify({ musicVol: S.musicVol, sfxVol: S.sfxVol, muted: S.muted }));

  function ensure() {
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return ctx; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    ctx = new AC();
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    master = ctx.createGain(); master.gain.value = S.muted ? 0 : 1;
    musicBus = ctx.createGain(); musicBus.gain.value = S.musicVol * 0.5;
    sfxBus = ctx.createGain(); sfxBus.gain.value = S.sfxVol;
    musicBus.connect(comp); sfxBus.connect(comp); comp.connect(master); master.connect(ctx.destination);
    return ctx;
  }
  let noiseBuf = null;
  function noise() {
    if (noiseBuf) return noiseBuf;
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }
  function env(g, t, a, peak, dec) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }

  // ---------------------------------------------------------- instruments
  // Talking drum: a membrane tone whose pitch slides (the drummer squeezing the strings).
  function talkingDrum(t, f0, f1, dur = 0.22, vol = 0.5, out = sfxBus) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = "sine"; o2.type = "triangle"; lp.type = "lowpass"; lp.frequency.value = 1400;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.8);
    o2.frequency.setValueAtTime(f0 * 1.5, t); o2.frequency.exponentialRampToValueAtTime(f1 * 1.5, t + dur * 0.8);
    const g2 = ctx.createGain(); g2.gain.value = 0.25;
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(lp); lp.connect(out);
    env(g, t, 0.004, vol, dur);
    // stick slap
    const n = ctx.createBufferSource(), ng = ctx.createGain(), bp = ctx.createBiquadFilter();
    n.buffer = noise(); bp.type = "bandpass"; bp.frequency.value = 1800; bp.Q.value = 1.2;
    n.connect(bp); bp.connect(ng); ng.connect(out); env(ng, t, 0.001, vol * 0.35, 0.03);
    o.start(t); o2.start(t); n.start(t); o.stop(t + dur + 0.1); o2.stop(t + dur + 0.1); n.stop(t + 0.06);
  }
  // Agogo bell: inharmonic partials, metallic, quick decay. high=true for the small bell.
  function agogo(t, high = true, vol = 0.22, out = sfxBus) {
    const base = high ? 920 : 690;
    [[1, 1], [2.76, 0.45], [5.4, 0.22], [8.93, 0.1]].forEach(([r, a]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.value = base * r; o.connect(g); g.connect(out);
      env(g, t, 0.002, vol * a, 0.35 / Math.sqrt(r)); o.start(t); o.stop(t + 0.5);
    });
  }
  function shekere(t, vol = 0.08, len = 0.06, out = musicBus) {
    const n = ctx.createBufferSource(), g = ctx.createGain(), hp = ctx.createBiquadFilter();
    n.buffer = noise(); n.playbackRate.value = 0.9 + Math.random() * 0.2;
    hp.type = "highpass"; hp.frequency.value = 5500; n.connect(hp); hp.connect(g); g.connect(out);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + len * 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + len * 1.6);
    n.start(t, Math.random() * 0.5); n.stop(t + len * 2);
  }
  function kick(t, vol = 0.7, out = musicBus) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    o.connect(g); g.connect(out); env(g, t, 0.003, vol, 0.28); o.start(t); o.stop(t + 0.4);
  }
  function rim(t, vol = 0.18, out = musicBus) {
    const o = ctx.createOscillator(), g = ctx.createGain(), bp = ctx.createBiquadFilter();
    o.type = "square"; o.frequency.value = 820; bp.type = "bandpass"; bp.frequency.value = 2200;
    o.connect(bp); bp.connect(g); g.connect(out); env(g, t, 0.001, vol, 0.04); o.start(t); o.stop(t + 0.08);
  }
  function bass(t, freq, dur, vol = 0.32, out = musicBus) {
    const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = "triangle"; o.frequency.value = freq; lp.type = "lowpass"; lp.frequency.value = 500;
    o.connect(lp); lp.connect(g); g.connect(out);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.setValueAtTime(vol, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.start(t); o.stop(t + dur + 0.05);
  }
  // Highlife guitar pluck (Karplus-Strong-ish: bright attack, fast low-pass decay)
  function pluck(t, freq, vol = 0.1, out = musicBus) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = "sawtooth"; o2.type = "square"; o.frequency.value = freq; o2.frequency.value = freq * 2.005;
    lp.type = "lowpass"; lp.Q.value = 2; lp.frequency.setValueAtTime(freq * 8, t); lp.frequency.exponentialRampToValueAtTime(freq * 1.2, t + 0.25);
    const g2 = ctx.createGain(); g2.gain.value = 0.3;
    o.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(out);
    env(g, t, 0.003, vol, 0.32); o.start(t); o2.start(t); o.stop(t + 0.45); o2.stop(t + 0.45);
  }
  function pad(t, freqs, dur, vol = 0.04, out = musicBus) {
    freqs.forEach((f) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
      o.type = "sawtooth"; o.frequency.value = f; o.detune.value = (Math.random() - 0.5) * 12; lp.type = "lowpass"; lp.frequency.value = 900;
      o.connect(lp); lp.connect(g); g.connect(out);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur);
      o.start(t); o.stop(t + dur + 0.05);
    });
  }

  // ---------------------------------------------------------- groove sequencer (16 steps / bar)
  const N = (semi) => 261.63 * Math.pow(2, semi / 12); // relative to C4
  // Highlife progression: C – F – G – C  (I–IV–V–I), 1 bar each
  const CHORDS = [
    { root: N(-24), tones: [N(0), N(4), N(7), N(12)] },
    { root: N(-19), tones: [N(5), N(9), N(12), N(17)] },
    { root: N(-17), tones: [N(7), N(11), N(14), N(19)] },
    { root: N(-24), tones: [N(0), N(4), N(7), N(16)] },
  ];
  const PAT = {
    kick: [0, 6, 10],                       // 3-3-2 Afrobeats feel
    rim: [4, 12, 15],
    bellHi: [0, 2, 5, 7, 9, 12, 14],        // West African standard bell line (adapted to 16ths)
    bellLo: [4, 10],
    drum: [[3, 196, 150], [7, 160, 220], [11, 220, 160], [14, 150, 130]], // [step, from Hz, to Hz]
    bass: [[0, 1, 0.5], [3, 1.5, 0.25], [6, 1, 0.3], [10, 2, 0.25], [12, 1.5, 0.4]], // [step, ratio, len in beats]
    gtr: [0, 2, 3, 5, 6, 8, 10, 11, 13, 14],
  };

  function scheduleStep(step, t) {
    const bar = Math.floor(S.step / 16) % 4, s = step % 16, ch = CHORDS[bar];
    const beat = 60 / S.bpm, sixteenth = beat / 4;
    const m = S.mode;
    if (m === "lobby" || m === "party") {
      if (PAT.kick.includes(s)) kick(t);
      if (PAT.rim.includes(s)) rim(t);
      if (PAT.bellHi.includes(s)) agogo(t, true, 0.07, musicBus);
      if (PAT.bellLo.includes(s)) agogo(t, false, 0.07, musicBus);
      shekere(t, s % 2 ? 0.05 : 0.09);
      const d = PAT.drum.find((x) => x[0] === s); if (d && (bar % 2 === 1 || s !== 14)) talkingDrum(t, d[1], d[2], 0.2, 0.22, musicBus);
      const b = PAT.bass.find((x) => x[0] === s); if (b) bass(t, ch.root * b[1], b[2] * beat);
      if (PAT.gtr.includes(s)) pluck(t, ch.tones[(s * 3 + bar) % ch.tones.length] * 2, m === "party" ? 0.09 : 0.07);
      if (s === 0) pad(t, ch.tones.slice(0, 3), beat * 4, 0.02);
      if (m === "party" && s % 4 === 2) agogo(t, true, 0.06, musicBus);
    } else if (m === "think") {
      // light, tense: shaker 16ths, soft bell, heartbeat kick; speeds up feel as time runs out
      const hot = S.intensity;
      shekere(t, s % 2 ? 0.03 + hot * 0.03 : 0.06 + hot * 0.04, 0.05);
      if (s === 0 || s === 8 || (hot > 0.6 && (s === 4 || s === 12))) kick(t, 0.45);
      if (s === 0 || s === 6 || s === 12) agogo(t, s !== 6, 0.045, musicBus);
      if (s === 0) bass(t, N(-24 + [0, 3, 5, 3][bar]), beat * 3.5, 0.18);
      if (hot > 0.3 && (s === 3 || s === 11)) talkingDrum(t, 180, 140, 0.15, 0.12, musicBus);
      if (s === 14 && hot > 0.8) talkingDrum(t, 150, 230, 0.12, 0.16, musicBus);
    }
    void sixteenth;
  }
  function scheduler() {
    if (!ctx || S.mode === "off") return;
    const sixteenth = 60 / S.bpm / 4;
    while (S.nextTime < ctx.currentTime + 0.15) { scheduleStep(S.step, S.nextTime); S.nextTime += sixteenth; S.step++; }
  }

  function setMode(mode) {
    if (!ensure()) return;
    S.want = mode;
    if (S.customEl) { // user's own song replaces the synth groove
      S.mode = "off"; clearInterval(S.timer);
      if (mode === "off" || mode === "silent") S.customEl.pause();
      else { S.customEl.volume = Math.min(1, (S.muted ? 0 : S.musicVol) * (mode === "think" ? 0.35 : 1)); S.customEl.play().catch(() => {}); }
      return;
    }
    if (mode === "silent") mode = "off";
    if (mode === S.mode) return;
    S.mode = mode; S.bpm = mode === "think" ? 112 : mode === "party" ? 116 : 106;
    clearInterval(S.timer);
    if (mode !== "off") { S.step = 0; S.nextTime = ctx.currentTime + 0.05; S.timer = setInterval(scheduler, 25); scheduler(); }
  }

  // ---------------------------------------------------------- sound effects
  const now = () => (ensure() ? ctx.currentTime + 0.01 : 0);
  const SFX = {
    // someone joins: "kpa-kpa" bells + a rising drum "gbin!"
    join() { const t = now(); if (!t) return; agogo(t, true, 0.25); agogo(t + 0.1, false, 0.22); talkingDrum(t + 0.2, 140, 260, 0.2, 0.45); },
    // answer received (soft tick)
    tap() { const t = now(); if (!t) return; agogo(t, true, 0.12); },
    // correct: bell flourish + drum "talks" upwards (like the drummer saying "ẹ ku iṣẹ́!")
    correct() { const t = now(); if (!t) return; [0, 0.09, 0.18].forEach((d, i) => agogo(t + d, i !== 1, 0.25)); talkingDrum(t + 0.26, 150, 300, 0.18, 0.5); talkingDrum(t + 0.46, 200, 340, 0.25, 0.5); },
    // wrong / nobody got it: descending "ehn-ehn" drum + low bell
    wrong() { const t = now(); if (!t) return; talkingDrum(t, 260, 140, 0.28, 0.55); talkingDrum(t + 0.3, 200, 95, 0.45, 0.55); agogo(t + 0.3, false, 0.15); },
    // last-5-seconds tick: dry talking-drum knock, getting higher
    tick(n = 5) { const t = now(); if (!t) return; talkingDrum(t, 150 + (5 - n) * 25, 130 + (5 - n) * 25, 0.09, 0.35); },
    // time up: shaker burst + low drum
    timeup() { const t = now(); if (!t) return; for (let i = 0; i < 6; i++) shekere(t + i * 0.03, 0.18, 0.05, sfxBus); talkingDrum(t + 0.15, 120, 70, 0.5, 0.6); },
    // question starts: drum call "gbin-gbin-gbin" rising
    go() { const t = now(); if (!t) return; talkingDrum(t, 160, 180, 0.12, 0.4); talkingDrum(t + 0.14, 180, 220, 0.12, 0.4); talkingDrum(t + 0.28, 220, 330, 0.2, 0.5); agogo(t + 0.28, true, 0.2); },
    // round results: drum roll up + bell cascade + highlife chord
    fanfare() {
      const t = now(); if (!t) return;
      for (let i = 0; i < 12; i++) talkingDrum(t + i * 0.06, 120 + i * 15, 140 + i * 18, 0.08, 0.25 + i * 0.02);
      [0, 0.1, 0.2, 0.3, 0.45].forEach((d, i) => agogo(t + 0.8 + d, i % 2 === 0, 0.25));
      [N(0), N(4), N(7), N(12)].forEach((f, i) => pluck(t + 0.8 + i * 0.07, f * 2, 0.18, sfxBus));
      kick(t + 0.8, 0.8, sfxBus);
    },
    // streak: quick triple bell
    streak() { const t = now(); if (!t) return; [0, 0.07, 0.14, 0.21].forEach((d) => agogo(t + d, true, 0.2)); },
  };

  window.Sound = {
    unlock: ensure,
    music: setMode,
    setIntensity(x) { S.intensity = Math.max(0, Math.min(1, x)); },
    sfx(name, arg) { try { SFX[name]?.(arg); } catch (e) { console.warn(e); } },
    get muted() { return S.muted; },
    toggleMute() {
      S.muted = !S.muted; saveCfg();
      if (master) master.gain.value = S.muted ? 0 : 1;
      if (S.customEl) S.customEl.muted = S.muted;
      return S.muted;
    },
    get musicVol() { return S.musicVol; },
    setMusicVol(v) { S.musicVol = v; saveCfg(); if (musicBus) musicBus.gain.value = v * 0.5; if (S.customEl) S.customEl.volume = v; },
    get customName() { return S.customName; },
    useCustomSong(file) {
      const prev = S.want || "lobby";
      if (S.customEl) { S.customEl.pause(); URL.revokeObjectURL(S.customEl.src); S.customEl = null; S.customName = ""; }
      if (file) {
        const el = new Audio(URL.createObjectURL(file)); el.loop = true; el.volume = S.musicVol; el.muted = S.muted;
        S.customEl = el; S.customName = file.name;
        clearInterval(S.timer); S.mode = "off";
      }
      S.mode = "off"; setMode(prev);
    },
  };
})();
