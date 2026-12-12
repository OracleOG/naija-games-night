// 🌍 Capital Clash: teams on phones + quizmaster, then individual players without phones (typed on the TV).
const { chromium } = require('playwright');
const BASE = 'http://127.0.0.1:8081/?peer=127.0.0.1:9000';
const OUT = process.argv[2] || '.';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const first = (s) => String(s).split('|')[0];
(async () => {
  const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const errors = [];
  const tv = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  tv.on('pageerror', e => errors.push('TV: ' + e.message));
  tv.on('console', m => { if (m.type() === 'error') errors.push('TVconsole: ' + m.text()); });
  tv.on('dialog', d => d.accept());
  await tv.goto(BASE); await tv.click('#host');
  await tv.waitForFunction(() => document.body.innerText.includes('online'), null, { timeout: 15000 });
  const code = await tv.evaluate(() => __host.code);
  const ph = {};
  for (const [name, qm] of [['Mummy'], ['Ada'], ['Daddy'], ['Chidi'], ['Uncle', true]]) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
    const p = await ctx.newPage(); p.on('pageerror', e => errors.push(name + ': ' + e.message));
    await p.goto(BASE.replace('?', `?room=${code}&`)); await p.fill('#nm', name); if (qm) await p.check('#qm');
    await p.click('#go'); ph[name] = p;
  }
  await tv.waitForFunction(() => Object.values(__host.players).filter(p => p.online).length === 5, null, { timeout: 20000 });
  await tv.click('#btnTeams');
  await tv.evaluate(() => { for (const p of Object.values(__host.players)) if (p.role !== 'qm') p.team = ['Mummy', 'Ada'].includes(p.name) ? 'A' : 'B'; });
  await tv.click('#btnStart');
  await tv.click('#gt-geo');
  await tv.click('#geocont-all'); for (const c of ['EU', 'AS', 'NA', 'SA', 'OC']) await tv.click('#geocont-' + c); // Africa only
  await tv.click('#geofame-known'); await tv.click('#geoper-1'); await tv.click('#geoslots-3'); await tv.click('#geotime-15'); await tv.click('#auto-0');
  await tv.screenshot({ path: OUT + '/1-setup.png' });
  ok((await tv.locator('.opts').innerText()).includes('2 countries in all'), 'setup: 1 country per team = 2');
  await tv.click('#btnGo');
  await tv.waitForFunction(() => __host.phase === 'geo' && __host.round.stage === 'cap');
  const team = { A: ['Mummy', 'Ada'], B: ['Daddy', 'Chidi'] };
  let R = await tv.evaluate(() => JSON.parse(JSON.stringify(__host.round)));
  const own = R.owner, oth = own === 'A' ? 'B' : 'A', c1 = R.items[0];
  console.log('  country 1:', first(c1.name), '| owner', own, '| has states:', !!c1.divisions);
  const A1 = ph[team[own][0]], S1 = ph[team[oth][0]];
  await A1.waitForSelector('#txt'); await S1.waitForSelector('text=Get ready');
  ok(true, 'side on turn gets a typing box; the other side is told to get ready to steal');
  await tv.screenshot({ path: OUT + '/2-capital.png' });
  await A1.fill('#txt', 'Timbuktu'); await A1.click('#sub');
  await tv.waitForFunction(() => __host.round.tries === 1);
  await A1.waitForFunction(() => document.getElementById('gstat')?.textContent.includes('not the capital'));
  ok(true, 'wrong capital: 1 try left, phone told');
  await A1.fill('#txt', 'Atlantis'); await A1.press('#txt', 'Enter');
  await tv.waitForFunction(() => __host.round.stage === 'capSteal');
  await S1.waitForSelector('.steal-tag');
  await tv.screenshot({ path: OUT + '/3-steal.png' }); await S1.screenshot({ path: OUT + '/3-phone-steal.png' });
  await S1.fill('#txt', first(c1.capital).toLowerCase()); await S1.click('#sub');
  await tv.waitForFunction(() => __host.round.stage === 'capReveal');
  let sc = await tv.evaluate(() => Object.fromEntries(Object.values(__host.players).filter(p => p.role !== 'qm').map(p => [p.name, p.score])));
  ok(sc[team[oth][0]] === 100 && sc[team[oth][1]] === 100 && sc[team[own][0]] === 0, 'steal worked: both members of the stealing team +100 ' + JSON.stringify(sc));
  await tv.screenshot({ path: OUT + '/4-cap-reveal.png' });
  await tv.click('#btnNext');
  await tv.waitForFunction(() => __host.round.stage === 'list');
  R = await tv.evaluate(() => JSON.parse(JSON.stringify(__host.round)));
  const L = R.board.list;
  await A1.waitForSelector('#txt');
  await A1.fill('#txt', first(L[0]) + ' state'); await A1.click('#sub');
  await tv.waitForFunction(() => __host.round.board.got.length === 1);
  ok(true, `"${first(L[0])} state" accepted as ${first(L[0])}`);
  await A1.fill('#txt', first(L[0])); await A1.click('#sub');
  await A1.waitForFunction(() => document.getElementById('gstat')?.textContent.includes('already named'));
  ok(await tv.evaluate(() => __host.round.strikes === 0), 'repeat answer: "already named", no strike');
  // a teammate types while answers land: the typing box must not be disturbed
  const A2 = ph[team[own][1]];
  await A2.click('#txt'); await A2.keyboard.type('Zzz', { delay: 30 });
  for (const bad of ['Qwerty', 'Asdfgh']) { await A1.fill('#txt', bad); await A1.click('#sub'); await sleep(250); }
  await tv.waitForFunction(() => __host.round.strikes === 2);
  await A2.keyboard.type('zz', { delay: 30 });
  const st = await A2.evaluate(() => ({ v: document.getElementById('txt').value, f: document.activeElement.id }));
  ok(st.v === 'Zzzzz' && st.f === 'txt', 'teammate\'s typing kept while board updates: ' + JSON.stringify(st));
  await tv.screenshot({ path: OUT + '/5-list-strikes.png' }); await A2.screenshot({ path: OUT + '/5-phone-list.png' });
  await A2.press('#txt', 'Enter'); // 3rd strike → steal
  await tv.waitForFunction(() => __host.round.stage === 'listSteal');
  ok(true, '3 strikes → the other team steals the empty slots');
  await S1.waitForSelector('#txt');
  await S1.fill('#txt', first(L[1])); await S1.click('#sub');
  await tv.waitForFunction(() => __host.round.board.got.length === 2);
  // quizmaster types for the stealing team
  const QM = ph.Uncle;
  await QM.waitForSelector('#qmGeo');
  ok((await QM.locator('.secret').innerText()).length > 5, 'quizmaster sees the answers: ' + (await QM.locator('.secret').innerText()).slice(0, 60));
  await QM.fill('#qmGeo', first(L[2])); await QM.click('#qmGeoSend');
  await tv.waitForFunction(() => __host.round.stage === 'listReveal');
  sc = await tv.evaluate(() => Object.fromEntries(Object.values(__host.players).filter(p => p.role !== 'qm').map(p => [p.name, p.score])));
  ok(sc[team[own][0]] === 100 && sc[team[oth][0]] === 300, 'slot points: owner 100, stealers 100+100+100 ' + JSON.stringify(sc));
  await tv.screenshot({ path: OUT + '/6-list-reveal.png' });
  // ---- country 2: the other team starts; get everything right → clean sweep
  await tv.click('#btnNext');
  await tv.waitForFunction(() => __host.round.idx === 1 && __host.round.stage === 'cap');
  R = await tv.evaluate(() => JSON.parse(JSON.stringify(__host.round)));
  ok(R.owner === oth, 'turns alternate: country 2 belongs to the other team');
  const B1 = ph[team[oth][1]], c2 = R.items[1];
  console.log('  country 2:', first(c2.name));
  // pause / resume
  await tv.click('#btnPause'); const t1 = await tv.locator('#tnum').innerText(); await sleep(1800);
  ok(await tv.locator('#tnum').innerText() === t1, 'pause freezes the clock');
  await tv.click('#btnPause');
  await B1.waitForSelector('#txt'); await B1.fill('#txt', first(c2.capital)); await B1.click('#sub');
  await tv.waitForFunction(() => __host.round.stage === 'capReveal');
  await tv.click('#btnNext'); await tv.waitForFunction(() => __host.round.stage === 'list');
  R = await tv.evaluate(() => JSON.parse(JSON.stringify(__host.round)));
  const before = await tv.evaluate((n) => Object.values(__host.players).find(p => p.name === n).score, team[oth][1]);
  await B1.waitForSelector('#txt');
  for (let k = 0; k < R.board.need; k++) { await B1.fill('#txt', first(R.board.list[R.board.list.length - 1 - k])); await B1.click('#sub'); await sleep(200); }
  await tv.waitForFunction(() => __host.round.stage === 'listReveal');
  const after = await tv.evaluate((n) => Object.values(__host.players).find(p => p.name === n).score, team[oth][1]);
  ok(after - before === R.board.need * 100 + 200, `clean sweep: +${after - before} (${R.board.need}×100 + 200 bonus)`);
  await tv.screenshot({ path: OUT + '/7-sweep.png' });
  await tv.click('#btnNext');
  await tv.waitForFunction(() => __host.phase === 'final');
  ok(await tv.evaluate(() => __host.history.at(-1).name.includes('🌍')), 'round added to the scores history');
  await tv.screenshot({ path: OUT + '/8-final.png' });

  // ================= individual players without phones, answers typed on the TV
  for (const p of Object.values(ph)) await p.context().close();
  await tv.evaluate(() => { for (const k of Object.keys(__host.players)) delete __host.players[k]; __host.teamMode = false; __host.phase = 'lobby'; });
  await tv.click('#btnLobby');
  for (const n of ['Grandma', 'Tobi']) { await tv.fill('#paperName', n); await tv.press('#paperName', 'Enter'); }
  await tv.click('#btnStart'); await tv.click('#gt-geo');
  await tv.click('#geocont-all'); for (const c of ['AF', 'EU', 'AS', 'SA', 'OC']) await tv.click('#geocont-' + c); // North America only
  await tv.click('#geoper-1'); await tv.click('#geofame-known');
  await tv.click('#btnGo');
  await tv.waitForFunction(() => __host.phase === 'geo');
  R = await tv.evaluate(() => JSON.parse(JSON.stringify(__host.round)));
  const ownerName = await tv.evaluate((pid) => __host.players[pid].name, R.owner);
  await tv.fill('#gin', 'Toronto'); await tv.press('#gin', 'Enter');
  await tv.click('#gWrong');
  await tv.waitForFunction(() => __host.round.stage === 'capSteal' && __host.round.side === '*');
  ok(await tv.locator('#gfor').count() === 1, 'open steal: the TV asks who answered');
  await tv.fill('#gin', first(R.items[0].capital)); await tv.click('#gCheck');
  await tv.waitForFunction(() => __host.round.stage === 'capReveal');
  const other = await tv.evaluate((o) => Object.values(__host.players).find(p => p.name !== o), ownerName);
  ok(other.score === 100, `${other.name} stole the capital (+100), typed on the TV`);
  await tv.click('#btnNext'); await tv.waitForFunction(() => __host.round.stage === 'list');
  R = await tv.evaluate(() => JSON.parse(JSON.stringify(__host.round)));
  if (R.items[0].code === 'MX') { await tv.fill('#gin', 'Mexico'); await tv.press('#gin', 'Enter'); ok((await tv.locator('.geo-msg').innerText()).includes('more specific'), '"Mexico" asks to be more specific'); }
  await tv.fill('#gin', first(R.board.list[3])); await tv.press('#gin', 'Enter');
  await tv.waitForFunction(() => __host.round.board.got.length === 1);
  ok(await tv.evaluate(() => document.activeElement.id) === 'gin', 'TV answer box keeps focus for the next answer');
  await tv.screenshot({ path: OUT + '/9-individual-tv.png' });
  // TV refresh mid-game resumes, paused
  await tv.reload(); await tv.click('#resume').catch(() => {});
  await tv.waitForFunction(() => window.__host && __host.phase === 'geo', null, { timeout: 10000 });
  ok(await tv.evaluate(() => __host.paused && __host.round.board.got.length === 1), 'TV refresh: game resumes, paused, board kept');
  await tv.click('#btnPause'); await tv.click('#gPass');
  await tv.waitForFunction(() => __host.round.stage === 'listSteal');
  await tv.click('#btnEnd');
  await tv.waitForFunction(() => __host.phase === 'final');
  console.log('ERRORS', errors.length, errors.slice(0, 10));
  await browser.close();
})().catch(e => { console.error('TEST CRASH', e); process.exit(1); });
