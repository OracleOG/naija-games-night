// End-to-end test: TV + 4 phones in headless Chromium. Needs a local PeerJS server on :9000 and this folder served on :8080.
// Usage: node e2e-test.js <screenshot-dir>
const { chromium } = require('playwright');
const BASE = 'http://127.0.0.1:8080/?peer=127.0.0.1:9000';
const OUT = process.argv[2];
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=no-user-gesture-required'] });
  const errors = [];
  const tvCtx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const tv = await tvCtx.newPage();
  tv.on('pageerror', e => errors.push('TV: ' + e.message));
  await tv.goto(BASE); await tv.click('#host');
  await tv.waitForFunction(() => document.body.innerText.includes('online'), null, { timeout: 15000 });
  const code = await tv.evaluate(() => window.__host.code);
  console.log('room', code);
  const names = [['Mummy', false], ['Daddy', false], ['Ada', false], ['Uncle Tunde', true]];
  const phones = [];
  for (const [name, qm] of names) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
    const p = await ctx.newPage(); p.on('pageerror', e => errors.push(name + ': ' + e.message));
    await p.goto(BASE.replace('?', `?room=${code}&`)); await p.fill('#nm', name);
    if (qm) await p.check('#qm');
    await p.click('#go'); phones.push(p);
  }
  await tv.waitForFunction(() => Object.values(window.__host.players).filter(p => p.online).length === 4, null, { timeout: 20000 });
  console.log('all joined');
  await tv.click('#btnTeams'); await sleep(300);
  await tv.screenshot({ path: OUT + '/1-lobby.png' });
  await phones[0].screenshot({ path: OUT + '/1-phone-lobby.png' });
  await phones[3].screenshot({ path: OUT + '/1-phone-qm.png' });
  const H = () => tv.evaluate(() => JSON.parse(JSON.stringify({ phase: __host.phase, idx: __host.round?.idx, item: __host.round?.items[__host.round.idx], scores: Object.values(__host.players).map(p => [p.name, p.score, p.team]) })));

  // ---- QUIZ round: 3 questions
  await tv.click('#btnStart'); await tv.click('#count-5'); await tv.click('#btnGo');
  for (let q = 0; q < 5; q++) {
    await tv.waitForFunction(() => __host.phase === 'question');
    const st = await H();
    await phones[0].waitForSelector('[data-ans]');
    if (q === 0) { await tv.screenshot({ path: OUT + '/2-quiz-q.png' }); await phones[0].screenshot({ path: OUT + '/2-phone-quiz.png' }); }
    await phones[0].click(`[data-ans="${st.item.answer}"]`);           // Mummy always right
    await phones[1].click(`[data-ans="${(st.item.answer + 1) % 4}"]`); // Daddy always wrong
    if (q % 2 === 0) await phones[2].click(`[data-ans="${st.item.answer}"]`); // Ada sometimes
    await tv.waitForFunction(() => __host.phase === 'reveal', null, { timeout: 25000 });
    if (q === 0) { await sleep(300); await tv.screenshot({ path: OUT + '/3-quiz-reveal.png' }); await phones[0].screenshot({ path: OUT + '/3-phone-result.png' }); }
    // quizmaster presses Next from phone
    await phones[3].click('[data-ctl="next"]');
  }
  await tv.waitForFunction(() => __host.phase === 'final');
  console.log('after quiz', (await H()).scores);
  await sleep(300); await tv.screenshot({ path: OUT + '/4-final.png' });

  // ---- SPELLING round via TV setup
  await tv.click('#btnAgain'); await tv.click('#gt-spell'); await tv.click('#count-5'); await tv.click('#level-easy'); await tv.click('#btnGo');
  for (let q = 0; q < 5; q++) {
    await tv.waitForFunction(() => __host.phase === 'question');
    const st = await H();
    await phones[0].waitForSelector('#txt');
    if (q === 0) { await tv.screenshot({ path: OUT + '/5-spell.png' }); await phones[3].screenshot({ path: OUT + '/5-phone-qm-spell.png' }); }
    await phones[0].fill('#txt', st.item.word.toUpperCase()); await phones[0].click('#sub');
    await phones[1].fill('#txt', st.item.word + 'x'); await phones[1].click('#sub');
    if (q === 1) { // simulate Ada's phone reloading mid-question
      await phones[2].reload(); await phones[2].waitForSelector('#txt', { timeout: 15000 }); console.log('Ada reconnected after reload');
    }
    await phones[2].fill('#txt', st.item.word); await phones[2].click('#sub');
    await tv.waitForFunction(() => __host.phase === 'reveal', null, { timeout: 30000 });
    if (q === 0) { await sleep(300); await tv.screenshot({ path: OUT + '/6-spell-reveal.png' }); }
    await tv.keyboard.press('n');
  }
  await tv.waitForFunction(() => __host.phase === 'final');
  console.log('after spell', (await H()).scores);

  // ---- GUESS round started from quizmaster phone quick-start, 3 questions then end
  await phones[3].click('[data-ctl="quick"][data-type="guess"]');
  for (let q = 0; q < 3; q++) {
    await tv.waitForFunction(() => __host.phase === 'question');
    const st = await H();
    await phones[0].waitForSelector('#txt');
    await phones[1].fill('#txt', 'wrong guess'); await phones[1].click('#sub');
    await sleep(400);
    if (q === 0) { await sleep(10000); await tv.screenshot({ path: OUT + '/7-guess.png' }); await phones[1].screenshot({ path: OUT + '/7-phone-guess.png' }); }
    // Mummy guesses with a typo + lower case
    const typo = st.item.answer.length >= 6 ? st.item.answer.toLowerCase().slice(0, -1) + 'x' : st.item.answer.toLowerCase();
    await phones[0].fill('#txt', typo); await phones[0].click('#sub');
    await sleep(500);
    const a = await tv.evaluate(() => __host.round.answers[Object.values(__host.players).find(p => p.name === 'Mummy').pid]);
    console.log('guess', JSON.stringify(st.item.answer), 'typed', JSON.stringify(typo), '->', a.correct);
    await phones[3].click('[data-ctl="next"]'); // reveal early
    await tv.waitForFunction(() => __host.phase === 'reveal');
    if (q === 0) { await sleep(300); await tv.screenshot({ path: OUT + '/8-guess-reveal.png' }); }
    if (q < 2) await phones[3].click('[data-ctl="next"]');
  }
  await phones[3].click('[data-ctl="end"]');
  await tv.waitForFunction(() => __host.phase === 'final');
  await sleep(400); await tv.screenshot({ path: OUT + '/9-final.png' }); await phones[0].screenshot({ path: OUT + '/9-phone-final.png' });
  console.log('final', (await H()).scores);

  // ---- TV refresh: resume room, phones reconnect
  await tv.reload(); await tv.click('#resume');
  await tv.waitForFunction(() => Object.values(window.__host.players).filter(p => p.online).length === 4, null, { timeout: 40000 });
  console.log('TV resumed, all 4 phones reconnected, code', await tv.evaluate(() => __host.code));
  console.log('errors', errors);
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
