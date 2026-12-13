// Run: node tests/game_logic.test.js      (no dependencies)
// Each test prints its starting state, the action, expected and actual result.
'use strict';
const assert = require('assert');
const L = require('../assets/js/game-logic.js');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('PASS  ' + name); }
  catch (e) { console.log('FAIL  ' + name + '\n      ' + e.message); process.exitCode = 1; }
}
const show = (b) => JSON.stringify(b);

// The architecture-anchor board: 3x3, blank in the middle.
const ANCHOR = [1, 2, 3, 4, 0, 6, 7, 5, 8];

test('legal move: adjacent tile slides into the blank (anchor board, before/after)', () => {
  const before = L.createState(3, ANCHOR);
  const r = L.tryMove(before, 7); // tile 5, directly below the blank
  console.log('      start    ' + show(before.board) + ' moves=' + before.moves);
  console.log('      select   index 7 (tile 5)');
  console.log('      expected [1,2,3,4,5,6,7,0,8] moves=1');
  console.log('      actual   ' + show(r.state.board) + ' moves=' + r.state.moves);
  assert.strictEqual(r.legal, true);
  assert.deepStrictEqual(r.state.board, [1, 2, 3, 4, 5, 6, 7, 0, 8]);
  assert.strictEqual(r.state.moves, 1);
  assert.deepStrictEqual(before.board, ANCHOR, 'the old state must not be mutated');
});

test('legal move: a row slide moves several tiles as ONE move', () => {
  const r = L.tryMove(L.createState(3, [1, 2, 0, 4, 5, 3, 7, 8, 6]), 0);
  assert.deepStrictEqual(r.state.board, [0, 1, 2, 4, 5, 3, 7, 8, 6]);
  assert.strictEqual(r.state.moves, 1);
  assert.deepStrictEqual(r.chain, [1, 2]);
});

test('legal move: a column slide works too', () => {
  const r = L.tryMove(L.createState(3, [1, 4, 3, 0, 5, 6, 7, 2, 8]), 7 - 7 + 1); // tile 4 (index 1) above blank col? blank idx3
  // index 1 is row0 col1; blank idx 3 is row1 col0 -> different row AND column: illegal, so use a real column case below
  assert.strictEqual(r.legal, false);
  const c = L.tryMove(L.createState(3, [1, 2, 3, 4, 5, 6, 0, 7, 8]), 0); // column 0: tiles 1,4 slide down toward blank at idx 6
  assert.deepStrictEqual(c.state.board, [0, 2, 3, 1, 5, 6, 4, 7, 8]);
  assert.strictEqual(c.state.moves, 1);
});

test('invalid move: board and move count stay unchanged (diagonal, blank itself, out of range)', () => {
  const s = L.createState(3, ANCHOR);
  [0, 4, 8, -1, 99, 1.5].forEach((i) => {
    const r = L.tryMove(s, i);
    assert.strictEqual(r.legal, false, 'index ' + i);
    assert.strictEqual(r.state, s, 'the very same state object comes back');
    assert.deepStrictEqual(r.state.board, ANCHOR);
    assert.strictEqual(r.state.moves, 0);
  });
});

test('solved detection', () => {
  assert.strictEqual(L.isSolved(L.solvedBoard(4)), true);
  assert.strictEqual(L.isSolved([1, 2, 3, 4, 5, 6, 7, 0, 8]), false);
  assert.strictEqual(L.isSolved([1, 2, 3, 4, 5, 6, 7, 8, 0]), true);
});

test('all required sizes: valid tile counts, one blank, solvable, not already solved', () => {
  [3, 4, 6, 8, 10].forEach((n) => {
    [1, 3, 5].forEach((d) => {
      const s = L.shuffle(n, d, 1000 + n * 10 + d);
      assert.strictEqual(s.board.length, n * n);
      assert.strictEqual(s.board.filter((v) => v === 0).length, 1, 'exactly one blank');
      assert.strictEqual(L.isValidBoard(s.board, n), true);
      assert.strictEqual(L.isSolvable(s.board, n), true, n + 'x' + n + ' d' + d + ' must be solvable');
      assert.strictEqual(L.isSolved(s.board), false);
    });
  });
});

test('solvability check rejects an impossible board (two tiles swapped)', () => {
  const b = L.solvedBoard(4);
  [b[0], b[1]] = [b[1], b[0]];
  assert.strictEqual(L.isSolvable(b, 4), false);
  const c = L.solvedBoard(3);
  [c[0], c[1]] = [c[1], c[0]];
  assert.strictEqual(L.isSolvable(c, 3), false);
});

test('row/column slides preserve solvability (random walk on every size)', () => {
  const rng = L.mulberry32(99);
  [3, 4, 6, 8, 10].forEach((n) => {
    let b = L.solvedBoard(n);
    for (let i = 0; i < 400; i++) {
      const m = L.movableTiles(b, n);
      b = L.applySlide(b, n, m[Math.floor(rng() * m.length)].index);
      assert.ok(L.isValidBoard(b, n));
    }
    assert.strictEqual(L.isSolvable(b, n), true, n + 'x' + n);
  });
});

test('reproducible: the same seed gives the same known board; another seed differs', () => {
  const known = L.shuffle(3, 1, 12345);
  console.log('      known board for (3x3, difficulty 1, seed 12345): ' + show(known.board));
  assert.deepStrictEqual(known.board, [0, 1, 6, 4, 3, 5, 7, 8, 2]);
  assert.deepStrictEqual(L.shuffle(3, 1, 12345).board, known.board);
  assert.notDeepStrictEqual(L.shuffle(3, 1, 54321).board, known.board);
});

test('reset restores the defined initial state, counters, timer and assists', () => {
  let t = 0;
  const run = L.createRun({ n: 3, difficulty: 2, seed: 12345, now: () => t });
  const start = run.initialBoard();
  const m = L.movableTiles(run.board, 3)[0];
  t = 100; run.move(m.index);
  t = 900; run.useHint(); run.usePreview();
  assert.strictEqual(run.moves, 1);
  run.reset();
  assert.deepStrictEqual(run.board, start);
  assert.strictEqual(run.moves, 0);
  assert.strictEqual(run.elapsedMs(), 0);
  assert.strictEqual(run.status, 'ready');
  assert.strictEqual(run.hintsLeft, 4);
  assert.strictEqual(run.previewsLeft, 3);
  assert.strictEqual(run.assisted, false);
  assert.strictEqual(run.completions, 0, 'reset must not record a completion');
});

test('run lifecycle: timer rules, one move per legal action, exactly one completion', () => {
  let t = 1000;
  const run = L.createRun({ n: 3, difficulty: 1, seed: 1, board: ANCHOR, now: () => t });
  assert.strictEqual(run.elapsedMs(), 0);
  t = 5000;
  assert.strictEqual(run.move(0).legal, false);            // illegal: timer must NOT start
  assert.strictEqual(run.status, 'ready');
  assert.strictEqual(run.moves, 0);
  assert.strictEqual(run.elapsedMs(), 0);
  t = 6000;
  const a = run.move(7);                                   // first legal move: timer starts at 6000
  assert.strictEqual(a.legal, true);
  assert.strictEqual(run.status, 'playing');
  assert.strictEqual(run.moves, 1);
  t = 9000;
  assert.strictEqual(run.elapsedMs(), 3000);
  const b = run.move(8);                                   // solves the board
  assert.strictEqual(b.completed, true);
  assert.strictEqual(run.status, 'completed');
  assert.strictEqual(run.moves, 2);
  assert.strictEqual(run.completions, 1);
  t = 20000;
  assert.strictEqual(run.elapsedMs(), 3000, 'timer stops at completion');
  assert.strictEqual(run.move(7).legal, false, 'no moves after completion');
  assert.strictEqual(run.completions, 1, 'still exactly one completion');
  assert.strictEqual(run.moves, 2);
});

test('assist limits follow difficulty and cannot be exceeded', () => {
  const run = L.createRun({ n: 4, difficulty: 5, seed: 3, now: () => 0 });
  assert.ok(run.useHint());
  assert.strictEqual(run.useHint(), null, 'difficulty 5 allows 1 hint');
  assert.strictEqual(run.usePreview(), true);
  assert.strictEqual(run.usePreview(), false, 'difficulty 5 allows 1 preview');
  assert.strictEqual(run.assisted, true);
  assert.strictEqual(L.allowance(1).hints, 5);
});

test('hint points at a tile that can legally move', () => {
  const run = L.createRun({ n: 6, difficulty: 3, seed: 77, now: () => 0 });
  const h = run.useHint();
  assert.ok(L.slideFor(run.board, 6, h.index), 'hinted tile must be movable');
  assert.strictEqual(run.board[h.index], h.value);
});

test('no state leakage when size changes (fresh run each time)', () => {
  const a = L.createRun({ n: 10, difficulty: 5, seed: 5, now: () => 0 });
  a.move(L.movableTiles(a.board, 10)[0].index);
  const b = L.createRun({ n: 3, difficulty: 1, seed: 5, now: () => 0 });
  assert.strictEqual(b.board.length, 9);
  assert.strictEqual(b.moves, 0);
  assert.strictEqual(b.hintsLeft, 5);
  assert.strictEqual(b.status, 'ready');
});

// ---- Regression pair: the SAME invariant test, run against a broken and a correct implementation ----
// Invariant: an illegal move must leave the board AND the move count unchanged.
function invariantInvalidMoveUnchanged(tryMoveFn) {
  const s = L.createState(3, ANCHOR);
  const r = tryMoveFn(s, 0); // diagonal: illegal
  assert.deepStrictEqual(r.state.board, ANCHOR, 'board changed on an illegal move');
  assert.strictEqual(r.state.moves, 0, 'move count changed on an illegal move');
}
// A plausible bug: counting the move before checking legality.
function buggyTryMove(state, index) {
  const r = L.tryMove(state, index);
  return { legal: r.legal, state: { n: state.n, board: r.state.board, moves: state.moves + 1 }, chain: r.chain };
}
test('regression pair (FAILING side): the buggy implementation violates the invariant', () => {
  assert.throws(() => invariantInvalidMoveUnchanged(buggyTryMove), /move count changed/);
  console.log('      expected failure detected: the detector catches the bug');
});
test('regression pair (PASSING side): the real implementation holds the invariant', () => {
  invariantInvalidMoveUnchanged(L.tryMove);
});

console.log('\n' + passed + ' passed' + (process.exitCode ? ', SOME FAILED' : ''));
