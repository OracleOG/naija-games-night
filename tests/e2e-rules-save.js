// Streak rule (1st-only vs any), ℹ️ rules overlay, and "Save permanently" to GitHub (GitHub API faked).
const { chromium } = require('playwright');
const BASE = 'http://127.0.0.1:8081/?peer=127.0.0.1:9000';
const OUT = process.argv[2] || '.';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  // ---- fake GitHub: the repo already has one question saved from "another device"
  let remote = `window.FAMILY_QUESTIONS = ${JSON.stringify({ quiz: [{ topic: 'Our Family', q: 'Where was Grandma born?', options: ['Ogidi', 'Nnewi', 'Awka', 'Onitsha'], answer: 0, fact: '' }], spell: [], guess: [] })};\n`;
  let sha = 'sha1', puts = [], failNext = 0;
  const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
  await ctx.route('https://api.github.com/**', async (route) => {
    const req = route.request(), auth = req.headers()['authorization'];
    if (auth !== 'Bearer good-token') return route.fulfill({ status: 401, contentType: 'application/json', body: '{"message":"Bad credentials"}' });
    if (req.method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sha, content: b64(remote).replace(/(.{60})/g, '$1\n') }) });
    if (req.method() === 'PUT') {
      const body = JSON.parse(req.postData()); puts.push(body);
      if (failNext) { failNext--; return route.fulfill({ status: 409, contentType: 'application/json', body: '{"message":"conflict"}' }); }
      if (body.sha !== sha) return route.fulfill({ status: 409, contentType: 'application/json', body: '{"message":"sha mismatch"}' });
      remote = Buffer.from(body.content, 'base64').toString('utf8'); sha = 'sha' + (puts.length + 1);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ content: { sha } }) });
    }
  });
  // the site serves whatever is in the "repo" (like GitHub Pages after it rebuilds)
  await ctx.route('http://127.0.0.1:8081/questions/family.js*', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: remote }));
  const tv = await ctx.newPage();
  tv.on('pageerror', e => errors.push('TV: ' + e.message));
  tv.on('console', m => { if (m.type() === 'error' && !/status of (401|409)/.test(m.text())) errors.push('TVconsole: ' + m.text()); }); // 401 / 409 are caused on purpose below
  tv.on('dialog', d => d.accept());
  await tv.goto(BASE); await tv.click('#host');
  await tv.waitForFunction(() => document.body.innerText.includes('online'), null, { timeout: 15000 });
  ok(await tv.evaluate(() => Bank.family().quiz.length === 1), 'questions saved in the repo load on start');

  // ================= Save permanently
  await tv.click('#btnQs'); await tv.click('#qtab-mine');
  ok((await tv.locator('.perm-box').innerText()).includes('Everything is saved permanently'), 'nothing pending at first');
  await tv.click('#qtab-add');
  await tv.fill('#impText', 'Our Family\tWhat is Daddy\'s favourite soup?\tOha\tEgusi\tOgbono\tBitterleaf\t');
  await tv.click('[data-act="q-import"]');
  await tv.click('#qtab-mine');
  ok((await tv.locator('.perm-box').innerText()).includes('1 new question is only on this TV'), 'warns: 1 question only on this TV');
  ok((await tv.locator('#qtab-mine').innerText()).includes('⚠️'), 'My questions tab shows ⚠️');
  await tv.screenshot({ path: OUT + '/1-pending.png' });
  // wrong token
  await tv.fill('input[data-gh="token"]', 'bad-token');
  await tv.click('#btnSavePerm');
  await tv.waitForFunction(() => document.querySelector('.perm-box .fact')?.innerText.includes('❌'));
  ok((await tv.locator('.perm-box .fact').innerText()).includes('token is wrong'), 'bad token explained: ' + (await tv.locator('.perm-box .fact').innerText()).slice(0, 90));
  ok(await tv.evaluate(() => Bank.pendingCount().added === 1), 'question still kept on the TV after a failed save');
  // good token, and a clash on the first try (another device saved at the same moment)
  await tv.fill('input[data-gh="token"]', 'good-token');
  failNext = 1;
  await tv.click('#btnSavePerm');
  await tv.waitForFunction(() => document.querySelector('.perm-box .fact')?.innerText.includes('✅'), null, { timeout: 10000 });
  ok((await tv.locator('.perm-box .fact').innerText()).includes('2 family questions'), 'saved: ' + (await tv.locator('.perm-box .fact').innerText()).slice(0, 100));
  const saved = await tv.evaluate(() => 0) || remote;
  ok(saved.includes('Where was Grandma born?') && saved.includes("Daddy's favourite soup") && puts.length === 2, 'file on GitHub keeps the other device\'s question and adds the new one (retried after a clash)');
  ok(puts[1].message.includes('add 1') && puts[1].branch === 'main', 'commit message: ' + puts[1].message);
  ok(await tv.evaluate(() => Bank.pendingCount().total === 0 && Bank.loadCustom().quiz.length === 0), 'nothing pending; local copy cleared');
  ok(await tv.evaluate(() => Bank.topics().find(t => t.name === 'Our Family').questions.length === 2), 'both questions playable right away');
  await tv.screenshot({ path: OUT + '/2-saved.png' });
  // auto-save: with a token set, new questions go straight to GitHub
  await tv.click('#qtab-add');
  await tv.fill('#impText', 'Our Family\tWho cooks the best jollof?\tMummy\tDaddy\tAunty\tUncle\t');
  await tv.click('[data-act="q-import"]');
  await tv.waitForFunction(() => Bank.pendingCount().total === 0, null, { timeout: 10000 });
  ok(remote.includes('best jollof') && puts.length === 3, 'new questions are saved permanently automatically');
  // remove one permanently
  await tv.click('#qtab-mine');
  await tv.click('[data-act="q-famdel"][data-type="quiz"][data-val="0"]');
  ok((await tv.locator('.brow.removing').count()) === 1 && (await tv.locator('.perm-box').innerText()).includes('1 removal'), 'removal is marked and pending');
  await tv.screenshot({ path: OUT + '/3-removing.png' });
  await tv.click('#btnSavePerm');
  await tv.waitForFunction(() => document.querySelector('.perm-box .fact')?.innerText.includes('removed'), null, { timeout: 10000 });
  ok(!remote.includes('Where was Grandma born?') && remote.includes('best jollof'), 'removed from the file on GitHub');
  // another device / reload: questions come from the repo file
  const tv2 = await ctx.newPage(); tv2.on('pageerror', e => errors.push('TV2: ' + e.message));
  await tv2.goto(BASE);
  ok(await tv2.evaluate(() => Bank.topics().find(t => t.name === 'Our Family')?.questions.length) === 2, 'a fresh browser gets the 2 saved questions');
  await tv2.close();
  await tv.click('[data-act="q-back"]');

  // ================= Streak rule, using no-phone players so the order is exact
  await tv.click('[data-act="lobby"]').catch(() => {});
  await tv.waitForSelector('#paperName');
  for (const n of ['Mummy', 'Ada', 'Chidi']) { await tv.fill('#paperName', n); await tv.press('#paperName', 'Enter'); }
  const pid = {}; for (const n of ['Mummy', 'Ada', 'Chidi']) pid[n] = await tv.evaluate((n) => Object.values(__host.players).find(p => p.name === n).pid, n);
  await tv.click('#btnStart');
  await tv.click('#preset-order'); await tv.click('#gt-quiz'); await tv.click('#count-5');
  const setRule = async (k, v) => { await tv.fill(`input[data-rule="${k}"]`, String(v)); await tv.press(`input[data-rule="${k}"]`, 'Tab'); };
  await setRule('streakBonus', 100); await setRule('streakAfter', 2);
  ok(await tv.locator('select[data-rule="streakOn"]').inputValue() === 'first', 'streak counts "being 1st" by default');
  // ---- ℹ️ rules overlay
  await tv.click('#btnInfo2');
  const info = await tv.locator('.info-modal').innerText();
  ok(info.includes('1st: 1000 · 2nd: 800') && info.includes('+100') && info.includes('2 questions in a row') && info.includes('questions 1 and 2 → she gets +100 on question 2') && info.includes('average points per player'), 'rules overlay explains the current numbers');
  await tv.screenshot({ path: OUT + '/4-info.png' });
  await tv.keyboard.press('Escape');
  ok(await tv.locator('.info-modal').count() === 0, 'Escape closes the overlay');
  await tv.click('#btnGo');
  const play = async (order) => {
    await tv.waitForFunction(() => __host.phase === 'question');
    await tv.click('#btnSkip'); await tv.waitForFunction(() => __host.phase === 'reveal');
    for (const n of order) await tv.click(`[data-act="mark"][data-pid="${pid[n]}"]`);
    const d = await tv.evaluate(() => Object.fromEntries(Object.values(__host.players).filter(p => p.paper).map(p => [p.name, __host.round.deltas[p.pid] || 0])));
    await tv.click('#btnNext'); return d;
  };
  let d1 = await play(['Mummy', 'Ada']), d2 = await play(['Mummy', 'Ada']), d3 = await play(['Ada', 'Mummy']);
  console.log('  Q1', JSON.stringify(d1), 'Q2', JSON.stringify(d2), 'Q3', JSON.stringify(d3));
  ok(d1.Mummy === 1000 && d2.Mummy === 1100 && d2.Ada === 800 && d3.Ada === 1000 && d3.Mummy === 800, '1st-only: Mummy gets +100 on her 2nd win in a row; Ada (2nd) gets no bonus; losing 1st resets it');
  // ---- info overlay during a question pauses the game, closing resumes
  await tv.waitForFunction(() => __host.phase === 'question');
  await tv.click('#btnInfo');
  ok(await tv.evaluate(() => __host.paused), 'opening ℹ️ Rules during a question pauses the game');
  await tv.click('#infoClose');
  ok(await tv.evaluate(() => !__host.paused) && await tv.locator('.info-modal').count() === 0, 'closing it resumes');
  await tv.click('#btnEnd'); await tv.waitForFunction(() => __host.phase === 'final');
  // ---- switch to "any right answer"
  await tv.click('#btnAgain');
  await tv.selectOption('select[data-rule="streakOn"]', 'any');
  await tv.click('#btnInfo2');
  ok((await tv.locator('.info-modal').innerText()).includes('any place counts'), 'overlay text follows the setting');
  await tv.click('#infoClose');
  await tv.click('#btnGo');
  d1 = await play(['Mummy', 'Ada']); d2 = await play(['Mummy', 'Ada']);
  ok(d2.Mummy === 1100 && d2.Ada === 900, 'any-place: both get the bonus on their 2nd right answer in a row: ' + JSON.stringify(d2));
  console.log('ERRORS', errors.length, errors.slice(0, 10));
  await browser.close();
})().catch(e => { console.error('TEST CRASH', e); process.exit(1); });
