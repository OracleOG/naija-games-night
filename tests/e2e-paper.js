const { chromium } = require('playwright');
const BASE = 'http://127.0.0.1:8081/?peer=127.0.0.1:9000';
const OUT = process.argv[2];
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const errors = [];
  const tvCtx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const tv = await tvCtx.newPage();
  tv.on('pageerror', e => errors.push('TV: ' + e.message));
  tv.on('console', m => { if (m.type() === 'error') errors.push('TVconsole: ' + m.text()); });
  tv.on('dialog', d => d.accept());
  await tv.goto(BASE); await tv.click('#host');
  await tv.waitForFunction(() => document.body.innerText.includes('online'), null, { timeout: 15000 });
  const code = await tv.evaluate(() => __host.code);
  // Teams, 4 players without phones
  await tv.click('#btnTeams');
  await tv.fill('#paperName', 'Mummy'); await tv.click('#addPaperA');
  await tv.fill('#paperName', 'Daddy'); await tv.click('#addPaperB');
  await tv.fill('#paperName', 'Ada'); await tv.press('#paperName', 'Enter');
  await tv.fill('#paperName', 'Chidi'); await tv.press('#paperName', 'Enter');
  await tv.fill('#paperName', 'ada'); await tv.press('#paperName', 'Enter'); // duplicate
  const ps = await tv.evaluate(() => Object.values(__host.players).map(p => [p.name, p.team, p.paper]));
  ok(ps.length === 4 && ps.every(p => p[2]) && ps.filter(p => p[1] === 'A').length === 2, 'added 4 paper players into teams, duplicate refused: ' + JSON.stringify(ps));
  ok(await tv.evaluate(() => document.activeElement.id) === 'paperName', 'name box keeps focus for the next name');
  // a quizmaster phone
  const qmCtx = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  const qm = await qmCtx.newPage(); qm.on('pageerror', e => errors.push('QM: ' + e.message));
  await qm.goto(BASE.replace('?', `?room=${code}&`)); await qm.fill('#nm', 'Uncle'); await qm.check('#qm'); await qm.click('#go');
  await tv.waitForFunction(() => Object.values(__host.players).some(p => p.role === 'qm' && p.online));
  await tv.screenshot({ path: OUT + '/1-lobby-paper.png' });

  await tv.click('#btnStart');
  await tv.click('#preset-order'); await tv.click('#gt-quiz'); await tv.click('#count-5'); await tv.click('#auto-5');
  await tv.click('#btnGo');
  await tv.waitForFunction(() => __host.phase === 'question');
  ok((await tv.locator('#answered').innerText()).includes('Write down'), 'question screen says: ' + await tv.locator('#answered').innerText());
  await tv.screenshot({ path: OUT + '/2-question-paper.png' });
  await tv.click('#btnSkip');
  await tv.waitForFunction(() => __host.phase === 'reveal');
  const pid = async (n) => tv.evaluate((n) => Object.values(__host.players).find(p => p.name === n).pid, n);
  const [mu, da, ad, ch] = [await pid('Mummy'), await pid('Daddy'), await pid('Ada'), await pid('Chidi')];
  await tv.click(`[data-act="mark"][data-pid="${da}"]`);
  await tv.click(`[data-act="mark"][data-pid="${mu}"]`);
  await tv.click(`[data-act="mark"][data-pid="${ch}"]`); await tv.click(`[data-act="mark"][data-pid="${ch}"]`); // ✓ then ✗
  let r = await tv.evaluate(() => Object.fromEntries(Object.values(__host.players).filter(p => p.role !== 'qm').map(p => [p.name, [p.score, __host.round.places[p.pid] || null]])));
  ok(r.Daddy[0] === 1000 && r.Mummy[0] === 800 && r.Chidi[0] === 0 && r.Ada[0] === 0 && r.Daddy[1] === 1 && r.Mummy[1] === 2, 'marked in order -> 1000 / 800, ✗ and unmarked 0: ' + JSON.stringify(r));
  await tv.screenshot({ path: OUT + '/3-reveal-marking.png' });
  await sleep(6500);
  ok(await tv.evaluate(() => __host.phase === 'reveal'), 'no auto-advance while marking paper answers');
  // unmark Daddy -> Mummy becomes 1st
  await tv.click(`[data-act="mark"][data-pid="${da}"]`); await tv.click(`[data-act="mark"][data-pid="${da}"]`);
  r = await tv.evaluate(() => Object.fromEntries(Object.values(__host.players).filter(p => p.role !== 'qm').map(p => [p.name, p.score])));
  ok(r.Daddy === 0 && r.Mummy === 1000, 'changing marks re-scores correctly: ' + JSON.stringify(r));
  // quizmaster marks from phone
  await qm.waitForSelector('[data-ctl="mark"]');
  await qm.screenshot({ path: OUT + '/4-qm-marking.png' });
  await qm.click(`[data-ctl="mark"][data-type="${ad}"]`);
  await tv.waitForFunction((ad) => __host.round.marks.includes(ad), ad);
  r = await tv.evaluate(() => Object.fromEntries(Object.values(__host.players).filter(p => p.role !== 'qm').map(p => [p.name, p.score])));
  ok(r.Ada === 800, 'quizmaster phone marked Ada 2nd: ' + JSON.stringify(r));
  await tv.click('#btnNext');
  await tv.waitForFunction(() => __host.phase === 'question' && __host.round.idx === 1);
  await tv.click('#btnSkip'); await tv.waitForFunction(() => __host.phase === 'reveal');
  await tv.click(`[data-act="mark"][data-pid="${ch}"]`);
  await tv.click('#btnEnd');
  await tv.waitForFunction(() => __host.phase === 'final');
  await tv.screenshot({ path: OUT + '/5-final.png' });
  // scores page
  await tv.click('#btnScores2');
  ok(await tv.locator('.sc-table th').count() >= 4, 'history has a round column');
  await tv.fill(`#sc-${mu}`, '500'); await tv.fill(`#sc-${ch}`, '-200');
  await tv.click(`[data-act="sc-step"][data-pid="${da}"][data-val="100"]`); await tv.click(`[data-act="sc-step"][data-pid="${da}"][data-val="100"]`);
  await tv.fill('#scLabel', 'Paper quiz');
  await tv.screenshot({ path: OUT + '/6-scores-entry.png' });
  await tv.click('#scSave');
  r = await tv.evaluate(() => Object.fromEntries(Object.values(__host.players).filter(p => p.role !== 'qm').map(p => [p.name, p.score])));
  ok(r.Mummy === 1500 && r.Chidi === 800 && r.Daddy === 200, 'typed scores added: ' + JSON.stringify(r));
  const hist = await tv.evaluate(() => __host.history.map(h => h.name));
  ok(hist.length === 2 && hist[1] === 'Paper quiz', 'history columns: ' + hist.join(' | '));
  await tv.screenshot({ path: OUT + '/7-scores-history.png' });
  // TV reload keeps everything
  await tv.reload(); await tv.click('#resume').catch(() => {});
  await tv.waitForFunction(() => window.__host && __host.history && __host.history.length === 2, null, { timeout: 10000 });
  r = await tv.evaluate(() => Object.values(__host.players).filter(p => p.paper).map(p => p.name + ':' + p.score));
  ok(r.length === 4, 'after TV reload: ' + r.join(', '));
  await tv.click('#scBack').catch(() => {});
  await tv.screenshot({ path: OUT + '/8-after-reload.png' });
  // undo
  await tv.evaluate(() => { __host.phase = 'scores'; }); await tv.click('#btnScores').catch(() => {});
  console.log('ERRORS', errors.length, errors.slice(0, 10));
  await browser.close();
})().catch(e => { console.error('TEST CRASH', e); process.exit(1); });
