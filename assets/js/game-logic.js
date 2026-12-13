/*
 * game-logic.js — pure game rules and run lifecycle. NO DOM, NO network.
 * Works in the browser (window.SantaLogic) and in Node (require) so tests/game_logic.test.js can run it.
 *
 * Board: flat array, row-major, length n*n. Tiles are 1..n*n-1 and 0 is the single blank.
 * Solved board: [1, 2, ..., n*n-1, 0].
 *
 * LEGAL OPERATION (Santa's row/column slide): choose any tile in the same row or column as the blank.
 * Every tile between it and the blank (inclusive) shifts one cell toward the blank, as ONE move.
 * A slide of k tiles is k ordinary 15-puzzle blank moves in a row, so it never changes solvability parity.
 * Adjacent-tile moves are the k = 1 case.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SantaLogic = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SIZES = [3, 4, 6, 8, 10];

  // Must match ASSIST_ALLOWANCE in includes/config.php.
  var ALLOWANCE = {
    1: { hints: 5, previews: 3 },
    2: { hints: 4, previews: 3 },
    3: { hints: 3, previews: 2 },
    4: { hints: 2, previews: 2 },
    5: { hints: 1, previews: 1 }
  };

  function allowance(difficulty) {
    var a = ALLOWANCE[difficulty] || ALLOWANCE[1];
    return { hints: a.hints, previews: a.previews };
  }

  // Small deterministic RNG so a seed reproduces a board exactly.
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function solvedBoard(n) {
    var b = [];
    for (var i = 1; i < n * n; i++) b.push(i);
    b.push(0);
    return b;
  }

  function isSolved(board) {
    var last = board.length - 1;
    for (var i = 0; i < last; i++) if (board[i] !== i + 1) return false;
    return board[last] === 0;
  }

  function blankIndex(board) {
    return board.indexOf(0);
  }

  /** Invariant: exactly one blank and every value 0..n*n-1 exactly once. */
  function isValidBoard(board, n) {
    if (!Array.isArray(board) || board.length !== n * n) return false;
    var seen = {};
    for (var i = 0; i < board.length; i++) {
      var v = board[i];
      if (!Number.isInteger(v) || v < 0 || v >= n * n || seen[v]) return false;
      seen[v] = true;
    }
    return true;
  }

  /** Solvability by parity for goal [1..N-1, 0]. Mirrors is_solvable_board() in includes/validate.php. */
  function isSolvable(board, n) {
    var inv = 0;
    var tiles = board.filter(function (v) { return v !== 0; });
    for (var i = 0; i < tiles.length; i++)
      for (var j = i + 1; j < tiles.length; j++)
        if (tiles[i] > tiles[j]) inv++;
    if (n % 2 === 1) return inv % 2 === 0;
    var rowFromBottom = n - Math.floor(blankIndex(board) / n);
    return (inv + rowFromBottom) % 2 === 1;
  }

  /** Is selecting this index a legal move? Returns the slide description or null. */
  function slideFor(board, n, index) {
    if (!Number.isInteger(index) || index < 0 || index >= board.length) return null;
    var b = blankIndex(board);
    if (index === b) return null;
    var r = Math.floor(index / n), c = index % n;
    var br = Math.floor(b / n), bc = b % n;
    var cells = [];
    var step;
    if (r === br) step = c < bc ? 1 : -1;
    else if (c === bc) step = r < br ? n : -n;
    else return null;
    for (var i = index; i !== b; i += step) cells.push(i);
    // cells = the tiles that shift, nearest the blank last; each moves to the next index in the direction of `step`
    return { step: step, cells: cells, blank: b };
  }

  /** All tiles that may legally be selected right now (same row or column as the blank). */
  function movableTiles(board, n) {
    var out = [];
    for (var i = 0; i < board.length; i++) {
      var s = slideFor(board, n, i);
      if (s) out.push({ index: i, length: s.cells.length, adjacent: s.cells.length === 1 });
    }
    return out;
  }

  /** Apply a slide to a copy of the board. Returns the new board or null if illegal. */
  function applySlide(board, n, index) {
    var s = slideFor(board, n, index);
    if (!s) return null;
    var next = board.slice();
    for (var k = s.cells.length - 1; k >= 0; k--) {
      var from = s.cells[k];
      next[from + s.step] = board[from];
    }
    next[index] = 0;
    return next;
  }

  function createState(n, board) {
    return { n: n, board: board.slice(), moves: 0 };
  }

  /**
   * Try a move on an immutable state.
   * Illegal: returns { legal:false, state: <the SAME state object> } — board and move count untouched.
   * Legal:   returns { legal:true, state: <new state, moves + 1>, chain: [tile values that slid] }.
   */
  function tryMove(state, index) {
    var s = slideFor(state.board, state.n, index);
    if (!s) return { legal: false, state: state, chain: [] };
    var chain = s.cells.map(function (i) { return state.board[i]; });
    return {
      legal: true,
      state: { n: state.n, board: applySlide(state.board, state.n, index), moves: state.moves + 1 },
      chain: chain
    };
  }

  /**
   * Shuffle by playing legal slides backwards from the solved board, so the result is always solvable.
   * Strategic rule: never choose the slide that exactly undoes the previous one, and keep going
   * until the board is not solved. Difficulty sets the number of slides.
   * Deterministic for (n, difficulty, seed).
   */
  function shuffle(n, difficulty, seed) {
    var rng = mulberry32(seed);
    var board = solvedBoard(n);
    var steps = Math.max(12, Math.round(n * n * (1 + difficulty)));
    var prevBlank = -1;
    var done = 0;
    var cap = steps + 50;
    while ((done < steps || isSolved(board)) && done < cap) {
      var options = movableTiles(board, n).filter(function (m) { return m.index !== prevBlank; });
      var pick = options[Math.floor(rng() * options.length)];
      var blankBefore = blankIndex(board);
      board = applySlide(board, n, pick.index);
      prevBlank = blankBefore;
      done++;
    }
    return { board: board, seed: seed, slides: done };
  }

  function manhattan(board, n) {
    var total = 0;
    for (var i = 0; i < board.length; i++) {
      var v = board[i];
      if (v === 0) continue;
      var g = v - 1;
      total += Math.abs(Math.floor(i / n) - Math.floor(g / n)) + Math.abs((i % n) - (g % n));
    }
    return total;
  }

  function correctCount(board) {
    var c = 0;
    for (var i = 0; i < board.length - 1; i++) if (board[i] === i + 1) c++;
    return c;
  }

  /**
   * Magic hint: the legal slide that lowers total Manhattan distance the most
   * (ties: shorter slide first). Never the exact undo of the previous slide.
   * Greedy, so it points at a helpful move, not a guaranteed optimal solution.
   */
  function suggestHint(board, n, prevBlank) {
    var best = null;
    movableTiles(board, n).forEach(function (m) {
      if (m.index === prevBlank) return;
      var after = manhattan(applySlide(board, n, m.index), n);
      if (!best || after < best.after || (after === best.after && m.length < best.length)) {
        best = { index: m.index, after: after, length: m.length, value: board[m.index] };
      }
    });
    return best;
  }

  /**
   * One puzzle run: board state, timer rules, assist allowances, completion.
   * Timer: starts on the FIRST legal move, stops when the board is solved.
   * Completion: recorded exactly once per run (completions is 0 or 1). Reset never records one.
   * `now` is injectable so tests control the clock.
   */
  function createRun(opts) {
    var n = opts.n, difficulty = opts.difficulty, seed = opts.seed;
    var now = opts.now || function () { return Date.now(); };
    var shuffled = opts.board ? { board: opts.board.slice(), seed: seed, slides: 0 } : shuffle(n, difficulty, seed);
    var initial = shuffled.board.slice();
    var allow = allowance(difficulty);

    var state, status, startedAt, stoppedAt, completions, hintsUsed, previewsUsed, lastBlank;

    function init() {
      state = createState(n, initial);
      status = 'ready'; // ready -> playing -> completed | abandoned
      startedAt = null;
      stoppedAt = null;
      completions = 0;
      hintsUsed = 0;
      previewsUsed = 0;
      lastBlank = -1;
    }
    init();

    function elapsedMs() {
      if (startedAt === null) return 0;
      return Math.round((stoppedAt !== null ? stoppedAt : now()) - startedAt);
    }

    return {
      n: n, difficulty: difficulty, seed: seed,
      get state() { return state; },
      get board() { return state.board; },
      get moves() { return state.moves; },
      get status() { return status; },
      get completions() { return completions; },
      get hintsUsed() { return hintsUsed; },
      get previewsUsed() { return previewsUsed; },
      get hintsLeft() { return allow.hints - hintsUsed; },
      get previewsLeft() { return allow.previews - previewsUsed; },
      get assisted() { return hintsUsed + previewsUsed > 0; },
      initialBoard: function () { return initial.slice(); },
      elapsedMs: elapsedMs,

      move: function (index) {
        if (status === 'completed' || status === 'abandoned') {
          return { legal: false, completed: false, chain: [], reason: 'finished' };
        }
        var before = blankIndex(state.board);
        var r = tryMove(state, index);
        if (!r.legal) return { legal: false, completed: false, chain: [], reason: 'illegal' };
        state = r.state;
        lastBlank = before;
        if (status === 'ready') { status = 'playing'; startedAt = now(); }
        var completed = false;
        if (isSolved(state.board)) {
          status = 'completed';
          stoppedAt = now();
          completions += 1;
          completed = true;
        }
        return { legal: true, completed: completed, chain: r.chain, reason: null };
      },

      useHint: function () {
        if (status === 'completed' || status === 'abandoned' || hintsUsed >= allow.hints) return null;
        var h = suggestHint(state.board, n, lastBlank);
        if (h) hintsUsed += 1;
        return h;
      },

      usePreview: function () {
        if (status === 'completed' || status === 'abandoned' || previewsUsed >= allow.previews) return false;
        previewsUsed += 1;
        return true;
      },

      abandon: function () {
        if (status === 'playing' || status === 'ready') status = 'abandoned';
      },

      /** Back to the defined initial state: same board, 0 moves, timer cleared, assists refilled. */
      reset: function () { init(); }
    };
  }

  return {
    SIZES: SIZES, allowance: allowance, mulberry32: mulberry32,
    solvedBoard: solvedBoard, isSolved: isSolved, isValidBoard: isValidBoard, isSolvable: isSolvable,
    blankIndex: blankIndex, slideFor: slideFor, movableTiles: movableTiles, applySlide: applySlide,
    createState: createState, tryMove: tryMove, shuffle: shuffle,
    manhattan: manhattan, correctCount: correctCount, suggestHint: suggestHint, createRun: createRun
  };
});
