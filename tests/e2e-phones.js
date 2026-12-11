const { chromium } = require('playwright');
const BASE = 'http://127.0.0.1:8081/?peer=127.0.0.1:9000';
const OUT = process.argv[2];
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=no-user-gesture-required'] });
  const errors = [];
  const tvCtx = await browser.newContext({ viewport: { width: 1600, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const tv = await tvCtx.newPage();
  tv.on('pageerror', e => errors.push('TV: ' + e.message));
  tv.on('console', m => { if (m.type() === 'error') errors.push('TVconsole: ' + m.text()); });
  await tv.goto(BASE); await tv.click('#host');
  await tv.waitForFunction(() => document.body.innerText.includes('online'), null, { timeout: 15000 });
  const code = await tv.evaluate(() => window.__host.code);
  const names = [['Mummy', false], ['Ada', false], ['Uncle Tunde', true]];
  const phones = []; const t0 = Date.now();
  for (const [name, qm] of names) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
    const p = await ctx.newPage(); p.on('pageerror', e => errors.push(name + ': ' + e.message));
    p.on('console', m => { if (m.type() === 'error') errors.push(name + 'console: ' + m.text()); });
    await p.goto(BASE.replace('?', `?room=${code}&`)); await p.fill('#nm', name);
    if (qm) await p.check('#qm');
    await p.click('#go'); phones.push(p);
  }
  await tv.waitForFunction(() => Object.values(window.__host.players).filter(p => p.online).length === 3, null, { timeout: 20000 });
  console.log('3 joined in', Date.now() - t0, 'ms');
  await sleep(4500);
  const sig = await tv.locator('.sig').count();
  ok(sig >= 1, 'lobby shows connection speed chips: ' + (await tv.locator('.sig').allInnerTexts()).join(','));
  await tv.screenshot({ path: OUT + '/1-lobby.png' });

  // ---- arrow-key (TV remote) navigation
  await tv.keyboard.press('ArrowRight');
  const f1 = await tv.evaluate(() => document.activeElement && (document.activeElement.id || document.activeElement.textContent.trim().slice(0, 20)));
  await tv.keyboard.press('ArrowDown');
  const f2 = await tv.evaluate(() => document.activeElement && (document.activeElement.id || document.activeElement.textContent.trim().slice(0, 20)));
  ok(f1 && f2 && f1 !== 'BODY', `arrow keys move focus: "${f1}" -> "${f2}"`);

  // ---- Prompt for any AI
  await tv.click('#btnQs');
  await tv.click('#qtab-prompt');
  await tv.fill('input[data-qs="pr.topic"]', 'Lagos Landmarks');
  await tv.fill('input[data-qs="pr.audience"]', 'teens and parents');
  const prompt = await tv.inputValue('#prPrompt');
  ok(prompt.includes('Lagos Landmarks') && prompt.includes('teens and parents') && prompt.includes('[ANYTHING SPECIFIC'), 'prompt updates live with fields; empty fields keep [PLACEHOLDERS]');
  await tv.click('[data-act="q-copyprompt"]');
  const clip = await tv.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  ok(clip.includes('Lagos Landmarks'), 'copy button puts the prompt on the clipboard');
  await tv.selectOption('select[data-qs="pr.type"]', 'guess');
  ok((await tv.inputValue('#prPrompt')).includes('"Guess the Name" puzzles') && (await tv.inputValue('#prPrompt')).includes('Wizkid'), 'guess prompt lists names we already have');
  await tv.selectOption('select[data-qs="pr.type"]', 'quiz');
  const reply = 'Sure! Here are your questions:\n```json\n[\n {"topic":"Lagos Landmarks","q":"Which Lagos bridge crosses the lagoon from Lagos Island to the mainland and is about 11.8 km long?","correct":"Third Mainland Bridge","wrong":["Carter Bridge","Eko Bridge","Lekki-Ikoyi Link Bridge"],"fact":"It opened in 1990."},\n {"q":"In which Lagos area is the National Theatre?","correct":"Iganmu","wrong":["Ikeja","Yaba","Ikoyi"],"fact":"It is shaped like a military cap."},\n]\n```\nLet me know if you want more!';
  await tv.fill('#prReply', reply);
  await tv.click('[data-act="q-readreply"]');
  await tv.waitForSelector('.ai-item');
  ok((await tv.locator('.ai-item').count()) === 2, 'reply with ``` fences, chatter and trailing comma parsed into 2 questions');
  await tv.screenshot({ path: OUT + '/2-prompt-tab.png', fullPage: true });
  await tv.click('[data-act="q-addpr"]');
  ok((await tv.locator('.fact').innerText()).includes('Added 2'), 'added: ' + await tv.locator('.fact').innerText());
  await tv.click('[data-act="q-back"]');

  // ---- quiz round: auto 5s, only the new topic
  await tv.click('#gt-quiz');
  await tv.click('#topic-all'); await tv.click('#topic-custom-lagoslandmarks');
  await tv.click('#count-5'); await tv.click('#time-15'); await tv.click('#auto-5');
  await tv.screenshot({ path: OUT + '/3-setup.png' });
  await tv.click('#btnGo');
  await tv.waitForFunction(() => __host.phase === 'question');
  let st = await tv.evaluate(() => JSON.parse(JSON.stringify(__host.round.items[__host.round.idx])));
  await phones[0].waitForSelector('[data-ans]'); await phones[1].waitForSelector('[data-ans]');
  await sleep(400);
  await phones[1].tap(`[data-ans="${st.answer}"]`); await sleep(700);
  await phones[0].tap(`[data-ans="${st.answer}"]`);
  ok(await phones[0].locator('text=Answer locked in').count() === 1, 'phone shows "locked in" instantly on tap');
  await tv.waitForFunction(() => __host.phase === 'reveal', null, { timeout: 20000 });
  let d = await tv.evaluate(() => Object.values(__host.players).filter(p => !p.qm).map(p => [p.name, __host.round.places[p.pid], __host.round.answers[p.pid]?.t]));
  ok(d.find(x => x[0] === 'Ada')[1] === 1 && d.find(x => x[0] === 'Mummy')[1] === 2, 'first to answer gets 1st place: ' + JSON.stringify(d));
  await sleep(1200);
  const cd = await tv.locator('#autoCount').innerText();
  ok(/Next question in \d/.test(cd), 'reveal shows countdown: ' + cd);
  await tv.screenshot({ path: OUT + '/4-reveal-countdown.png' });
  const tAuto = Date.now();
  await tv.waitForFunction(() => __host.phase === 'question' && __host.round.idx === 1, null, { timeout: 9000 });
  ok(true, 'next question loaded automatically after ' + (Date.now() - tAuto + 1200) + 'ms');

  // ---- pause from TV during a question
  await sleep(1000);
  await tv.click('#btnPause');
  await phones[0].waitForSelector('text=Paused', { timeout: 3000 });
  ok(true, 'phones show Paused screen');
  const e1 = await tv.evaluate(() => __host.round.pausedAt ? 1 : 0);
  const tl1 = await tv.evaluate(() => document.getElementById('tnum')?.textContent);
  await tv.screenshot({ path: OUT + '/5-paused.png' }); await phones[0].screenshot({ path: OUT + '/5-phone-paused.png' });
  await sleep(2500);
  const tl2 = await tv.evaluate(() => document.getElementById('tnum')?.textContent);
  ok(e1 && tl1 === tl2, `timer frozen while paused (${tl1} -> ${tl2})`);
  // resume from the quizmaster phone
  await phones[2].click('[data-ctl="pause"]');
  await tv.waitForFunction(() => !__host.paused);
  await phones[0].waitForSelector('[data-ans]', { timeout: 3000 });
  ok(true, 'quizmaster resumed; answer buttons back');

  // ---- connection drop right before answering: answer must still arrive
  st = await tv.evaluate(() => JSON.parse(JSON.stringify(__host.round.items[__host.round.idx])));
  await phones[0].evaluate(() => __pl.drop());
  await sleep(100);
  await phones[0].tap(`[data-ans="${st.answer}"]`).catch(() => {});
  const tDrop = Date.now();
  await tv.waitForFunction(() => { const p = Object.values(__host.players).find(p => p.name === 'Mummy'); return __host.round.answers[p.pid]; }, null, { timeout: 15000 });
  ok(true, 'answer sent during a dropout arrived after reconnect (' + (Date.now() - tDrop) + 'ms)');
  await phones[1].tap(`[data-ans="${(st.answer + 1) % 4}"]`);
  await tv.waitForFunction(() => __host.phase === 'reveal', null, { timeout: 20000 });

  // ---- remote keys on reveal: P pauses the auto-advance, N goes next
  await tv.keyboard.press('p');
  await sleep(6000);
  ok(await tv.evaluate(() => __host.phase === 'reveal' && __host.paused), 'P key paused auto-advance (still on reveal after 6s)');
  await tv.keyboard.press('n');
  await tv.waitForFunction(() => __host.phase === 'final' && !__host.paused, null, { timeout: 3000 });
  ok(true, 'N key moved on (to results: the topic had 2 questions) and un-paused');
  console.log('phase', await tv.evaluate(() => __host.phase));

  // ---- Guess the Name: typing while clues arrive
  await tv.click('#btnAgain');
  await tv.click('#gt-guess'); await tv.click('#count-5'); await tv.click('#time-30');
  await tv.click('#btnGo');
  await phones[0].waitForSelector('#txt');
  const clues0 = await phones[0].locator('#pclues > div').count();
  await phones[0].click('#txt');
  await phones[0].keyboard.type('Wiz', { delay: 60 });
  await phones[0].waitForFunction((n) => document.querySelectorAll('#pclues > div').length > n, clues0, { timeout: 12000 });
  await phones[0].keyboard.type('kidd', { delay: 60 });
  const st2 = await phones[0].evaluate(() => ({ v: document.getElementById('txt').value, f: document.activeElement.id, pos: document.getElementById('txt').selectionStart }));
  ok(st2.v === 'Wizkidd' && st2.f === 'txt' && st2.pos === 7, 'typing not disturbed when a new clue arrives: ' + JSON.stringify(st2));
  await phones[0].screenshot({ path: OUT + '/6-phone-guess.png' });
  await tv.screenshot({ path: OUT + '/6-tv-guess.png' });
  await phones[0].keyboard.press('Enter');
  await phones[0].waitForSelector('#pattempt >> text=Not', { timeout: 4000 }).catch(() => {});
  console.log('attempt line:', await phones[0].locator('#pattempt').innerText().catch(() => '?'));

  // ---- randomisation: names played this session are different across rounds
  const played = await tv.evaluate(() => __host.round.items.map(i => i.answer));
  console.log('guess items this round:', played.join(', '));
  console.log('ERRORS', errors.length, errors.slice(0, 10));
  await browser.close();
})().catch(e => { console.error('TEST CRASH', e); process.exit(1); });
