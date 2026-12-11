// End-to-end test: TV + 4 phones in headless Chromium (fake AI response). Needs a local PeerJS server on 127.0.0.1:9000
// (npx peerjs --port 9000) and this folder served on :8081. Usage: node e2e-test.js <screenshot-dir>
const { chromium } = require('playwright');
const BASE = 'http://127.0.0.1:8081/?peer=127.0.0.1:9000';
const OUT = process.argv[2];
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=no-user-gesture-required'] });
  const errors = [];
  const tvCtx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const tv = await tvCtx.newPage();
  tv.on('pageerror', e => errors.push('TV: ' + e.message));
  tv.on('console', m => { if (m.type() === 'error') errors.push('TVconsole: ' + m.text()); });
  // fake Claude API response for the AI generator
  await tvCtx.route('https://api.anthropic.com/**', async (route) => {
    const body = JSON.parse(route.request().postData());
    console.log('AI request model', body.model, 'fallbacks', body.fallbacks, 'effort', body.output_config?.effort, 'format', body.output_config?.format?.type, 'beta', route.request().headers()['anthropic-beta']);
    const questions = [
      { q: 'Which Lagos landmark is a giant bridge on the lagoon?', correct: 'Third Mainland Bridge', wrong: ['Eko Atlantic', 'Tafawa Balewa Square', 'National Theatre'], fact: 'About 11.8 km long.' },
      { q: 'What is the capital of Lagos State?', correct: 'Ikeja', wrong: ['Lekki', 'Victoria Island', 'Badagry'], fact: '' },
    ];
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 }, content: [{ type: 'text', text: JSON.stringify({ questions }) }] }) });
  });
  await tv.goto(BASE); await tv.click('#host');
  await tv.waitForFunction(() => document.body.innerText.includes('online'), null, { timeout: 15000 });
  const code = await tv.evaluate(() => window.__host.code);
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
  console.log('joined');

  // ---- Questions page: import spreadsheet rows
  await tv.click('#btnQs');
  await tv.click('[data-act="q-example"][data-val="sheet"]');
  await tv.click('[data-act="q-import"]');
  console.log('import msg:', await tv.locator('.fact').innerText());
  await tv.screenshot({ path: OUT + '/1-questions-add.png' });
  // AI tab
  await tv.click('#qtab-ai');
  await tv.fill('input[data-qs="aiKey"]', 'sk-ant-test-key');
  await tv.fill('input[data-qs="ai.topic"]', 'Lagos');
  await tv.click('[data-act="q-gen"]');
  await tv.waitForSelector('.ai-item', { timeout: 20000 });
  await tv.screenshot({ path: OUT + '/2-questions-ai.png' });
  await tv.click('[data-act="q-addai"]');
  console.log('ai msg:', await tv.locator('.fact').innerText());
  await tv.click('#qtab-mine'); await tv.screenshot({ path: OUT + '/3-questions-mine.png' });
  await tv.click('[data-act="q-back"]');

  // ---- setup: order scoring, only custom topics
  await tv.click('#preset-order');
  await tv.click('#topic-all'); // deselect all
  await tv.click('#topic-custom-ourfamily'); await tv.click('#topic-custom-lagos');
  await tv.click('#count-5');
  await tv.screenshot({ path: OUT + '/4-setup-rules.png' });
  await tv.click('#btnGo');
  for (let q = 0; q < 3; q++) {
    await tv.waitForFunction(() => __host.phase === 'question');
    const st = await tv.evaluate(() => JSON.parse(JSON.stringify(__host.round.items[__host.round.idx])));
    await phones[0].waitForSelector('[data-ans]');
    await phones[0].click(`[data-ans="${st.answer}"]`); await sleep(150);
    await phones[2].click(`[data-ans="${st.answer}"]`); await sleep(150);
    await phones[1].click(`[data-ans="${(st.answer + 1) % st.options.length}"]`);
    await tv.waitForFunction(() => __host.phase === 'reveal', null, { timeout: 25000 });
    const d = await tv.evaluate(() => Object.values(__host.players).map(p => [p.name, __host.round.deltas[p.pid], __host.round.places[p.pid]]));
    console.log('Q', q, st.q.slice(0, 40), JSON.stringify(d));
    if (q === 0) { await sleep(300); await tv.screenshot({ path: OUT + '/5-reveal-order.png' }); await phones[2].screenshot({ path: OUT + '/5-phone-2nd.png' }); }
    await phones[3].click('[data-ctl="next"]');
  }
  await phones[3].evaluate(() => { window.__mut = 0; new MutationObserver(() => window.__mut++).observe(document.getElementById('app'), { childList: true }); });
  await sleep(3000);
  console.log('QM repaints in 3s:', await phones[3].evaluate(() => window.__mut), 'phase', await tv.evaluate(() => __host.phase));
  await phones[3].screenshot({ path: OUT + '/qm.png' });
  await tv.waitForFunction(() => __host.phase === 'final');
  await sleep(300); await tv.screenshot({ path: OUT + '/4b-final.png' });

  // ---- spelling with on-screen keyboard
  await tv.click('#btnAgain'); await tv.click('#gt-spell'); await tv.click('#count-5'); await tv.click('#btnGo');
  await tv.waitForFunction(() => __host.phase === 'question');
  const w = await tv.evaluate(() => __host.round.items[__host.round.idx].word);
  await phones[0].waitForSelector('.kb');
  for (const ch of w.toUpperCase()) await phones[0].click(`[data-k="${ch}"]`);
  await phones[0].screenshot({ path: OUT + '/6-phone-keyboard.png' });
  await phones[0].click('#kbSub');
  await sleep(500);
  const ans = await tv.evaluate(() => { const p = Object.values(__host.players).find(p => p.name === 'Mummy'); return __host.round.answers[p.pid]; });
  console.log('spelled', w, '->', JSON.stringify(ans));
  // native keyboard toggle
  await phones[2].click('[data-kb="native"]'); await phones[2].waitForSelector('#txt');
  console.log('native kb attrs', await phones[2].evaluate(() => { const i = document.getElementById('txt'); return [i.getAttribute('autocorrect'), i.getAttribute('autocapitalize'), i.spellcheck]; }));
  await phones[3].click('[data-ctl="next"]');
  await tv.waitForFunction(() => __host.phase === 'reveal');
  await tv.screenshot({ path: OUT + '/7-spell-reveal.png' });

  // ---- audio engine sanity: run each sfx & music mode without errors
  const audioOk = await tv.evaluate(async () => { for (const m of ['lobby', 'think', 'party', 'silent', 'off']) { Sound.music(m); await new Promise(r => setTimeout(r, 300)); } for (const n of ['join','tap','correct','wrong','tick','timeup','go','fanfare','streak']) Sound.sfx(n, 3); return true; });
  console.log('audio ok', audioOk);
  console.log('errors', JSON.stringify(errors));
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
