/*
 * game.js — the browser controller for game.php.
 *
 * ARCHITECTURE (see ARCHITECTURE.md)
 *   State owner ........ `run`, created by SantaLogic.createRun() in game-logic.js (board, moves, timer, assists, status)
 *   Input handlers ..... onTileActivate(), onBoardKey(), onHint(), onPreview(), onReset(), onNewPuzzle()
 *   Rendering boundary . render() — the only function that writes board/stat DOM from `run`
 *   API boundary ....... postRun() — the only function that talks to api/save_run.php
 *   Invariant .......... exactly one blank, board is a permutation, moves rise only on a LEGAL slide,
 *                        and a completion is recorded at most once per run token.
 */
(function () {
  'use strict';

  var L = window.SantaLogic;
  var Audio = window.SantaAudio;
  var el = document.getElementById('game');
  if (!el || !L) return;

  var cfg = {
    csrf: el.dataset.csrf,
    difficulty: parseInt(el.dataset.difficulty, 10) || 1,
    size: parseInt(el.dataset.size, 10) || 4,
    mode: el.dataset.mode || 'snowy-village'
  };

  var $ = function (id) { return document.getElementById(id); };
  var boardEl = $('board'), statusEl = $('status'), timerEl = $('timer'), movesEl = $('moves'),
      diffEl = $('difficulty'), hintBtn = $('hint-btn'), previewBtn = $('preview-btn'),
      resetBtn = $('reset-btn'), newBtn = $('new-btn'), sizeSel = $('size'), modeSel = $('mode'),
      musicBtn = $('music-btn'), sfxBox = $('sfx-toggle'), numbersBox = $('numbers-toggle'),
      victoryEl = $('victory'), saveEl = $('save-status'), retryBtn = $('retry-btn'),
      previewEl = $('preview'), fxCanvas = $('fx'), tilesInfo = $('tiles-info');

  var run = null;            // the state owner
  var token = null;          // unique id of this run, sent to the server
  var mode = cfg.mode;
  var difficulty = cfg.difficulty;
  var tileEls = {};
  var tick = null, hintTimer = null, previewTimer = null;
  var abandonPosted = false;
  var pendingSave = null;    // a completed result the server has NOT confirmed yet

  // ---------- helpers ----------
  function newToken() {
    var a = new Uint8Array(16);
    crypto.getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function newSeed() { return crypto.getRandomValues(new Uint32Array(1))[0]; }
  function fmtTime(ms) {
    var t = Math.floor(ms / 100), tenths = t % 10, s = Math.floor(t / 10) % 60, m = Math.floor(t / 600);
    return m + ':' + (s < 10 ? '0' : '') + s + '.' + tenths;
  }
  function announce(msg) { statusEl.textContent = msg; }
  // Absolute URL on purpose: a url() inside a CSS variable resolves relative to the STYLESHEET
  // (assets/css/), not the page, so a relative path would 404 and leave the tiles blank.
  function imageUrl(m) { return 'url("' + new URL('assets/img/' + m + '.svg', document.baseURI).href + '")'; }

  // ---------- rendering (the only place board DOM is written) ----------
  function render() {
    var n = run.n, b = run.board;
    var playable = run.status === 'ready' || run.status === 'playing';
    var movable = {};
    if (playable) L.movableTiles(b, n).forEach(function (m) { movable[m.index] = m; });

    for (var i = 0; i < b.length; i++) {
      var v = b[i];
      if (v === 0) continue;
      var t = tileEls[v], r = Math.floor(i / n), c = i % n, info = movable[i];
      t.style.setProperty('--r', r);
      t.style.setProperty('--c', c);
      t.dataset.index = i;
      t.classList.toggle('movable', !!info);
      t.classList.toggle('adjacent', !!(info && info.adjacent));
      t.tabIndex = info ? 0 : -1;
      t.setAttribute('aria-disabled', info ? 'false' : 'true');
      t.setAttribute('aria-label', 'Tile ' + v + ', row ' + (r + 1) + ' column ' + (c + 1) +
        (info ? (info.adjacent ? ', can move' : ', can slide ' + info.length + ' tiles') : ', locked'));
    }

    movesEl.textContent = run.moves;
    timerEl.textContent = fmtTime(run.elapsedMs());
    diffEl.textContent = run.difficulty;
    hintBtn.textContent = 'Magic hint (' + run.hintsLeft + ' left)';
    previewBtn.textContent = 'Preview (' + run.previewsLeft + ' left)';
    hintBtn.disabled = !playable || run.hintsLeft <= 0;
    previewBtn.disabled = !playable || run.previewsLeft <= 0;
    Audio.setIntensity(0.15 + 0.85 * (L.correctCount(b) / (n * n - 1)));
  }

  function buildBoard() {
    var n = run.n;
    boardEl.innerHTML = '';
    boardEl.style.setProperty('--n', n);
    boardEl.style.setProperty('--img', imageUrl(mode));
    previewEl.style.setProperty('--img', imageUrl(mode));
    boardEl.appendChild(previewEl);
    tileEls = {};
    for (var v = 1; v < n * n; v++) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tile';
      btn.style.setProperty('--gr', Math.floor((v - 1) / n));
      btn.style.setProperty('--gc', (v - 1) % n);
      var face = document.createElement('span');
      face.className = 'tile-face';
      var num = document.createElement('span');
      num.className = 'tile-num';
      num.textContent = v;
      face.appendChild(num);
      btn.appendChild(face);
      boardEl.appendChild(btn);
      tileEls[v] = btn;
    }
    boardEl.setAttribute('aria-label', n + ' by ' + n + ' puzzle board. Use the arrow keys to slide a tile into the empty space.');
    tilesInfo.textContent = (n * n - 1) + ' tiles and one empty space.';
  }

  // ---------- timer ----------
  function startTick() { if (!tick) tick = setInterval(function () { timerEl.textContent = fmtTime(run.elapsedMs()); }, 100); }
  function stopTick() { clearInterval(tick); tick = null; }

  // ---------- API boundary ----------
  function buildPayload(status) {
    return {
      run_token: token, board_size: run.n, difficulty: run.difficulty, image_mode: mode, status: status,
      moves: run.moves, time_ms: run.elapsedMs(), assisted: run.assisted,
      hints_used: run.hintsUsed, previews_used: run.previewsUsed,
      seed: run.seed, start_board: run.initialBoard()
    };
  }

  /** Resolves to { kind: 'saved'|'duplicate'|'rejected'|'unauth'|'failed', message, data }. Never throws. */
  function postRun(payload, opts) {
    var ctl = new AbortController();
    var to = setTimeout(function () { ctl.abort(); }, 8000);
    return fetch('api/save_run.php', {
      method: 'POST',
      credentials: 'same-origin',
      keepalive: !!(opts && opts.keepalive),
      signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': cfg.csrf },
      body: JSON.stringify(payload)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (res.status === 201) return { kind: 'saved', data: data };
        if (res.status === 409) return { kind: 'duplicate', data: data, message: data.error };
        if (res.status === 400 || res.status === 403) return { kind: 'rejected', data: data, message: data.error || 'The server rejected this result.' };
        if (res.status === 401) return { kind: 'unauth', data: data, message: 'Your session ended. Please log in again.' };
        return { kind: 'failed', data: data, message: data.error || 'The server had a problem (HTTP ' + res.status + ').' };
      });
    }).catch(function (err) {
      return { kind: 'failed', message: err && err.name === 'AbortError' ? 'The request timed out.' : 'Could not reach the server.' };
    }).then(function (r) { clearTimeout(to); return r; });
  }

  function showSave(cls, text, canRetry) {
    saveEl.hidden = false;
    saveEl.className = 'notice ' + cls;
    $('save-text').textContent = text;
    retryBtn.hidden = !canRetry;
  }

  function saveCompleted(payload) {
    showSave('warn', 'Saving your result…', false);
    return postRun(payload).then(function (r) {
      if (r.kind === 'saved' || r.kind === 'duplicate') {
        pendingSave = null;
        if (r.kind === 'saved' && r.data.next_difficulty) {
          difficulty = r.data.next_difficulty;
          var msg = 'Saved to the leaderboard database. Your next difficulty is ' + difficulty +
                    (r.data.next_difficulty !== r.data.previous_difficulty ? ' (was ' + r.data.previous_difficulty + ').' : ' (unchanged).');
          showSave('ok', msg, false);
        } else {
          showSave('ok', 'This result was already saved.', false);
        }
      } else if (r.kind === 'rejected') {
        pendingSave = null;
        showSave('error', 'Not saved: the server rejected this result (' + r.message + ').', false);
      } else if (r.kind === 'unauth') {
        showSave('error', 'Not saved: ' + r.message, false);
      } else {
        pendingSave = payload;
        showSave('error', 'NOT saved: ' + r.message + ' This result is shown here only and is not in the database. Press Retry when the connection is back.', true);
      }
      announce(saveEl.textContent);
    });
  }

  function abandonCurrent() {
    if (run && run.status === 'playing' && run.moves > 0 && !abandonPosted) {
      abandonPosted = true;
      var p = buildPayload('abandoned');
      run.abandon();
      postRun(p, { keepalive: true }); // best effort; abandoned runs never affect difficulty
    }
  }

  // ---------- run lifecycle ----------
  function clearTransient() {
    clearTimeout(hintTimer); clearTimeout(previewTimer);
    previewEl.hidden = true;
    victoryEl.hidden = true;
    saveEl.hidden = true;
    stopTick();
  }

  function startPuzzle(size, newMode) {
    abandonCurrent();
    clearTransient();
    pendingSave = null;
    mode = newMode;
    run = L.createRun({ n: size, difficulty: difficulty, seed: newSeed(), now: function () { return performance.now(); } });
    token = newToken();
    abandonPosted = false;
    buildBoard();
    render();
    try { history.replaceState(null, '', '?size=' + size + '&mode=' + encodeURIComponent(mode)); } catch (e) { /* ignore */ }
    announce('New ' + size + ' by ' + size + ' puzzle at difficulty ' + difficulty + '. The timer starts on your first move.');
  }

  // ---------- input handlers ----------
  function onTileActivate(index, tileEl) {
    if (run.status === 'completed' || run.status === 'abandoned') return;
    var res = run.move(index);
    if (!res.legal) {
      Audio.playInvalid();
      if (tileEl) {
        tileEl.classList.remove('bump'); void tileEl.offsetWidth; tileEl.classList.add('bump');
      }
      announce('That tile cannot move. Only tiles in the same row or column as the empty space can slide.');
      return;
    }
    Audio.playMove();
    clearTimeout(hintTimer);
    Object.keys(tileEls).forEach(function (k) { tileEls[k].classList.remove('hint'); });
    if (run.moves === 1) startTick();
    render();
    announce((res.chain.length > 1 ? 'Slid ' + res.chain.length + ' tiles. ' : 'Moved tile ' + res.chain[0] + '. ') + 'Moves: ' + run.moves + '.');
    if (res.completed) onComplete();
  }

  function onBoardClick(e) {
    var t = e.target.closest('.tile');
    if (!t) return;
    onTileActivate(parseInt(t.dataset.index, 10), t);
  }

  function onBoardKey(e) {
    var d = { ArrowLeft: [0, 1], ArrowRight: [0, -1], ArrowUp: [1, 0], ArrowDown: [-1, 0] }[e.key];
    if (!d || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    var n = run.n, b = L.blankIndex(run.board), br = Math.floor(b / n), bc = b % n;
    var r = br + d[0], c = bc + d[1]; // the neighbour of the blank that moves into it
    if (r < 0 || r >= n || c < 0 || c >= n) {
      announce('No tile on that side of the empty space.');
      return;
    }
    onTileActivate(r * n + c, null);
  }

  function onHint() {
    var h = run.useHint();
    if (!h) { announce('No magic hints left.'); render(); return; }
    var t = tileEls[h.value];
    t.classList.add('hint');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(function () { t.classList.remove('hint'); }, 4000);
    render();
    announce('Magic hint: slide tile ' + h.value + '. It stays highlighted for four seconds.');
  }

  function onPreview() {
    if (!run.usePreview()) { announce('No previews left.'); render(); return; }
    previewEl.hidden = false;
    clearTimeout(previewTimer);
    previewTimer = setTimeout(function () { previewEl.hidden = true; announce('Preview closed.'); }, 3000);
    render();
    announce('Showing the finished picture for three seconds.');
  }

  function onReset() {
    abandonCurrent();
    clearTransient();
    pendingSave = null;
    run.reset();
    token = newToken();
    abandonPosted = false;
    render();
    announce('Puzzle reset to its starting position. Moves, timer and assists are restored.');
  }

  function onNewPuzzle() { startPuzzle(parseInt(sizeSel.value, 10), modeSel.value); }

  // ---------- completion ----------
  function onComplete() {
    stopTick();
    render();
    var ms = run.elapsedMs();
    $('v-moves').textContent = run.moves;
    $('v-time').textContent = fmtTime(ms);
    $('v-badge').textContent = run.assisted ? 'Solved with help (hints or previews used)' : '⭐ Unassisted solve';
    victoryEl.hidden = false;
    announce('Puzzle solved in ' + run.moves + ' moves and ' + fmtTime(ms) + ' seconds!');
    Audio.playVictory();
    celebrate();
    saveCompleted(buildPayload('completed'));
  }

  // Confetti only for a real completion, and never when reduced motion is requested.
  function celebrate() {
    if (window.SantaPrefs && window.SantaPrefs.reducedMotion()) return;
    var cv = fxCanvas, ctx = cv.getContext('2d');
    cv.width = window.innerWidth; cv.height = window.innerHeight;
    var colors = ['#e63946', '#2a9d8f', '#ffd166', '#8ecae6', '#ffffff', '#b5179e'];
    var parts = [];
    for (var i = 0; i < 140; i++) {
      parts.push({ x: Math.random() * cv.width, y: -20 - Math.random() * cv.height * 0.5, r: 3 + Math.random() * 4,
                   vx: -1 + Math.random() * 2, vy: 2 + Math.random() * 3, c: colors[i % colors.length], rot: Math.random() * 6 });
    }
    var start = performance.now();
    (function frame(now) {
      ctx.clearRect(0, 0, cv.width, cv.height);
      parts.forEach(function (p) {
        p.x += p.vx; p.y += p.vy; p.rot += 0.1;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c;
        ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); ctx.restore();
      });
      if (now - start < 3500) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, cv.width, cv.height);
    })(start);
  }

  // ---------- wiring ----------
  boardEl.addEventListener('click', onBoardClick);
  boardEl.addEventListener('keydown', onBoardKey);
  hintBtn.addEventListener('click', onHint);
  previewBtn.addEventListener('click', onPreview);
  resetBtn.addEventListener('click', onReset);
  newBtn.addEventListener('click', onNewPuzzle);
  sizeSel.addEventListener('change', onNewPuzzle);   // switching size starts a fresh puzzle: no state carries over
  modeSel.addEventListener('change', onNewPuzzle);
  retryBtn.addEventListener('click', function () { if (pendingSave) saveCompleted(pendingSave); });
  numbersBox.addEventListener('change', function () { boardEl.classList.toggle('hide-numbers', !numbersBox.checked); });
  sfxBox.addEventListener('change', function () { Audio.setSfx(sfxBox.checked); });

  musicBtn.addEventListener('click', function () {   // audio starts ONLY from this user action
    if (!Audio.supported()) { announce('This browser cannot play the music.'); return; }
    if (Audio.isPlaying()) {
      Audio.stop();
      musicBtn.textContent = 'Start festive music';
      musicBtn.setAttribute('aria-pressed', 'false');
      announce('Music stopped.');
    } else {
      Audio.start();
      musicBtn.textContent = 'Stop music';
      musicBtn.setAttribute('aria-pressed', 'true');
      announce('Music started. It gets livelier as you get closer to finishing.');
    }
  });

  $('again-btn').addEventListener('click', onNewPuzzle);

  window.addEventListener('pagehide', function () { abandonCurrent(); Audio.stop(); });

  // A hook for tests and demos: read-only view of the run.
  window.__santa = { run: function () { return run; }, token: function () { return token; } };

  startPuzzle(cfg.size, cfg.mode);
})();
