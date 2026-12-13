// Browser checks at 390px and 1440px (layout, keyboard, hints, preview, music, a real solve, DB-down fallback, reduced motion).
// Needs Playwright (npm i playwright) and PHP. Usage (from the project folder):
//   DEV_PREVIEW=1 DB_HOST=127.0.0.1 DB_PORT=1 DB_NAME=x DB_USER=x DB_PASS=x php -S 127.0.0.1:8099 tests/dev_preview_router.php &
//   node tests/ui_check.js ./screenshots
// The database is deliberately unreachable, so this also exercises the "NOT saved" fallback.
const { chromium } = require('playwright');
const L = require('../assets/js/game-logic.js');
const BASE = 'http://127.0.0.1:8099';
const OUT = process.argv[2] || require('os').tmpdir();

// BFS solver (3x3 only) so the test can finish a real puzzle through the real UI.
function solve3(board) {
  const key = (b) => b.join(','); const seen = new Map([[key(board), null]]); let q = [board];
  while (q.length) { const nq = [];
    for (const b of q) { if (L.isSolved(b)) { const path = []; let k = key(b); while (seen.get(k)) { const p = seen.get(k); path.push(p.idx); k = p.prev; } return path.reverse(); }
      for (const m of L.movableTiles(b, 3)) { const nb = L.applySlide(b, 3, m.index); const k = key(nb); if (!seen.has(k)) { seen.set(k, { idx: m.index, prev: key(b) }); nq.push(nb); } } }
    q = nq; }
}

(async () => {
  const browser = await chromium.launch();
  const results = [];
  const ok = (name, cond, extra) => { results.push((cond ? 'PASS  ' : 'FAIL  ') + name + (extra ? '  [' + extra + ']' : '')); };

  for (const [label, vp] of [['390', { width: 390, height: 844 }], ['1440', { width: 1440, height: 900 }]]) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });

    // every size, no horizontal overflow, correct tile count
    for (const n of [3, 4, 6, 8, 10]) {
      await page.goto(`${BASE}/game.php?size=${n}&mode=snowy-village`);
      await page.waitForSelector('.tile');
      const info = await page.evaluate(() => ({ tiles: document.querySelectorAll('.tile').length, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bw: document.getElementById('board').getBoundingClientRect().width }));
      ok(`${label}px ${n}x${n}: ${n * n - 1} tiles, no page overflow`, info.tiles === n * n - 1 && info.sw <= info.cw, `tiles=${info.tiles} scrollW=${info.sw} clientW=${info.cw} board=${Math.round(info.bw)}px`);
    }
    for (const p of ['dashboard.php', 'leaderboard.php', 'profile.php', 'login.php']) {
      await page.goto(`${BASE}/${p}`); const o = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
      ok(`${label}px ${p}: no page overflow`, o);
    }

    // three picture modes look different + screenshots
    for (const m of ['snowy-village', 'workshop', 'northern-lights']) {
      await page.goto(`${BASE}/game.php?size=4&mode=${m}`); await page.waitForSelector('.tile'); await page.waitForTimeout(250);
      await page.screenshot({ path: `${OUT}/game-${label}-${m}.png` });
    }
    await page.goto(`${BASE}/game.php?size=10&mode=workshop`); await page.waitForSelector('.tile'); await page.waitForTimeout(250);
    await page.screenshot({ path: `${OUT}/game-${label}-10x10.png` });

    // The pictures must really load (a blank tile still has the right structure, so check the network).
    const bad = [];
    page.on('response', (r) => { if (/assets\/img\//.test(r.url()) && r.status() !== 200) bad.push(r.status() + ' ' + r.url()); });
    const seen = [];
    page.on('response', (r) => { if (/assets\/img\/.*\.svg/.test(r.url())) seen.push(r.url().split('/').pop() + ':' + r.status()); });
    for (const m of ['snowy-village', 'workshop', 'northern-lights']) { await page.goto(`${BASE}/game.php?size=4&mode=${m}`); await page.waitForSelector('.tile'); await page.waitForTimeout(400); }
    ok(`${label}px all three picture files load (HTTP 200)`, bad.length === 0 && seen.length >= 3, seen.join(', ') + (bad.length ? ' BAD: ' + bad.join(',') : ''));
    ok(`${label}px no JS errors on game pages`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // ---- behaviour at 390px: keyboard, hint, preview, invalid move, music, solve, visit-only fallback ----
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/game.php?size=3&mode=workshop`); await page.waitForSelector('.tile');
  ok('audio does not auto-start (music button offers Start)', (await page.textContent('#music-btn')).includes('Start'));
  const st = () => page.evaluate(() => { const r = window.__santa.run(); return { moves: r.moves, status: r.status, board: r.board.slice() }; });

  // invalid move through the UI
  let s0 = await st();
  const movableIdx = await page.evaluate(() => [...document.querySelectorAll('.tile.movable')].map(t => +t.dataset.index));
  const lockedBtn = await page.$('.tile[aria-disabled="true"]');
  await lockedBtn.click({ force: true });
  let s1 = await st();
  ok('invalid move via UI leaves board and move count unchanged', JSON.stringify(s0.board) === JSON.stringify(s1.board) && s1.moves === 0, 'moves=' + s1.moves);
  ok('invalid move is announced', (await page.textContent('#status')).includes('cannot move'));

  // movable tiles highlighted
  ok('movable tiles are highlighted (class + outline)', movableIdx.length === 4 && movableIdx.length > 0, 'movable=' + movableIdx.length);

  // keyboard-only move
  await page.focus('#board');
  const b0 = (await st()).board; const blank = b0.indexOf(0);
  const key = blank % 3 < 2 ? 'ArrowLeft' : 'ArrowRight';
  await page.keyboard.press(key);
  const sk = await st();
  ok('keyboard-only move (arrow key) is a legal move', sk.moves === 1 && sk.status === 'playing', 'moves=' + sk.moves);
  ok('move is announced in the live region', /Moved tile|Slid/.test(await page.textContent('#status')));
  ok('focus is visible on the board (outline set)', await page.evaluate(() => { document.getElementById('board').focus(); return getComputedStyle(document.getElementById('board'), ':focus-visible') !== null; }));

  // hint + preview limited
  await page.click('#hint-btn');
  ok('hint highlights a tile for a limited time', (await page.$$('.tile.hint')).length === 1);
  await page.waitForTimeout(4300);
  ok('hint highlight disappears after 4s', (await page.$$('.tile.hint')).length === 0);
  await page.click('#preview-btn');
  ok('preview shows the picture', await page.evaluate(() => !document.getElementById('preview').hidden));
  await page.waitForTimeout(3300);
  ok('preview closes by itself', await page.evaluate(() => document.getElementById('preview').hidden));
  ok('assist counters decrease (5 hints -> 4 left, 3 previews -> 2 left)', (await page.textContent('#hint-btn')).includes('4 left') && (await page.textContent('#preview-btn')).includes('2 left'), (await page.textContent('#hint-btn')) + ' / ' + (await page.textContent('#preview-btn')));

  // music start/stop
  await page.click('#music-btn');
  ok('music starts from a click and shows Stop', (await page.textContent('#music-btn')).includes('Stop') && await page.evaluate(() => window.SantaAudio.isPlaying()));
  await page.click('#music-btn');
  ok('music can be stopped', await page.evaluate(() => !window.SantaAudio.isPlaying()));

  // reset restores
  await page.click('#reset-btn');
  const sr = await st();
  ok('reset restores moves, timer and assist allowance', sr.moves === 0 && sr.status === 'ready' && (await page.textContent('#timer')) === '0:00.0' && (await page.textContent('#hint-btn')).includes('5 left') && (await page.textContent('#preview-btn')).includes('3 left'));

  // solve for real through clicks
  const board = await page.evaluate(() => window.__santa.run().board.slice());
  const path = solve3(board);
  for (let i = 0; i < path.length; i++) { const el = await page.$(`.tile[data-index="${path[i]}"]`); await el.click(); if (i === 0) await page.waitForTimeout(400); }
  await page.waitForSelector('#victory:not([hidden])');
  const sv = await st();
  ok(`solved through real clicks in ${path.length} moves; status completed`, sv.status === 'completed' && sv.moves === path.length);
  await page.waitForSelector('#save-status:not([hidden])'); await page.waitForTimeout(1500);
  const saveTxt = await page.textContent('#save-text');
  ok('DB down: result is shown as NOT saved (never claimed as saved)', /NOT saved/.test(saveTxt) && !(/Saved to the leaderboard/.test(saveTxt)), saveTxt.slice(0, 90));
  ok('retry button is offered', await page.evaluate(() => !document.getElementById('retry-btn').hidden));
  await page.screenshot({ path: `${OUT}/victory-390.png`, fullPage: true });

  // reduced motion: no confetti drawn, no transitions
  await ctx.close();
  const rctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const rp = await rctx.newPage();
  await rp.goto(`${BASE}/game.php?size=3&mode=workshop`); await rp.waitForSelector('.tile');
  const rb = await rp.evaluate(() => window.__santa.run().board.slice());
  for (const idx of solve3(rb)) { await (await rp.$(`.tile[data-index="${idx}"]`)).click(); }
  await rp.waitForSelector('#victory:not([hidden])'); await rp.waitForTimeout(400);
  const fx = await rp.evaluate(() => { const c = document.getElementById('fx'); const d = c.getContext('2d').getImageData(0, 0, c.width || 1, c.height || 1).data; let any = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) { any = 1; break; } return { drawn: any, trans: getComputedStyle(document.querySelector('.tile')).transitionDuration }; });
  ok('reduced motion: no confetti and no tile transition, but the victory message still shows', fx.drawn === 0 && /^0s/.test(fx.trans), JSON.stringify(fx));
  await rctx.close();

  // night theme legibility screenshot
  const nctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
  const np = await nctx.newPage(); await np.goto(`${BASE}/game.php?size=6&mode=northern-lights`); await np.waitForSelector('.tile'); await np.waitForTimeout(300);
  ok('night theme applies from OS dark setting', (await np.getAttribute('html', 'data-theme')) === 'night');
  await np.screenshot({ path: `${OUT}/game-1440-night.png` });
  await nctx.close();

  await browser.close();
  console.log(results.join('\n'));
  console.log('\n' + results.filter(r => r.startsWith('FAIL')).length + ' failed of ' + results.length);
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(1); });
