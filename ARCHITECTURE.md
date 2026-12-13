# Architecture

## Layers (UI, game logic and API are separate files)

| Concern | File | Notes |
| --- | --- | --- |
| Game rules, run lifecycle | `assets/js/game-logic.js` | Pure. No DOM, no network. Also runs in Node for tests. |
| Browser controller | `assets/js/game.js` | Input handlers, rendering, the one API call. |
| Audio | `assets/js/audio.js` | Web Audio synthesis; starts only from a user action. |
| Server contract | `api/save_run.php`, `api/list_runs.php` | JSON in, JSON out. |
| Validation | `includes/validate.php` | Pure PHP, unit-tested without a database. |
| Adaptive rule | `includes/adaptive.php` | Pure PHP, unit-tested without a database. |
| Persistence | `schema.sql`, `includes/db.php` | PDO prepared statements, InnoDB transactions. |

## The four things to point at in the source

| Question | Answer |
| --- | --- |
| **State owner** | `run`, made by `SantaLogic.createRun()` in `game-logic.js`. It holds the board, move count, timer, assist counters and status. Nothing else mutates them. |
| **Input handler** | `onTileActivate()` in `game.js` (click, Enter/Space and arrow keys all funnel into it). `onHint`, `onPreview`, `onReset`, `onNewPuzzle` handle the buttons. |
| **Rendering boundary** | `render()` in `game.js`. It is the only function that writes board and stat DOM from `run`. |
| **API boundary** | `postRun()` in `game.js` (browser side) and `api/save_run.php` (server side). |
| **Invariant** | The board always has exactly one blank and every value `0..n*n-1` once (`isValidBoard`). The move count rises only on a **legal** slide. A completion is recorded at most once per run. |

## Legal operation (Santa's row/column slide)

Pick any tile in the same row or column as the blank. Every tile between it and the blank (inclusive) shifts one cell toward the blank. This is **one** move. A slide of *k* tiles is *k* ordinary blank moves in a row, so it never changes the solvability parity. `tests/game_logic.test.js` checks this with a 400-slide random walk on every board size.

Shuffling plays legal slides backwards from the solved board (never the exact undo of the previous slide, and never ending on a solved board), so every puzzle is solvable. The number of slides grows with difficulty. A seed reproduces the board exactly.

## Anchor: before/after transition on the recorded board

Recorded 3×3 anchor board `[1,2,3,4,0,6,7,5,8]`, moves 0. Select index 7 (tile 5, directly below the blank):

| | Board | Moves |
| --- | --- | --- |
| Before | `[1,2,3,4,0,6,7,5,8]` | 0 |
| After | `[1,2,3,4,5,6,7,0,8]` | 1 |

Selecting index 8 next gives `[1,2,3,4,5,6,7,8,0]`, which is solved, so the run completes with 2 moves. Selecting a diagonal tile (index 0) instead leaves the board and the count unchanged. Reproduce with `node tests/game_logic.test.js`.

## Anchor: three completed runs and an abandoned fourth

Output of `php tests/adaptive_test.php` (a simulated scenario from the test harness, not your own play data; record your own real runs with `tests/MANUAL_TESTS.md`):

```
current difficulty 2
run 1  completed  45000 ms  48 moves  efficiency 1.729
run 2  completed  60000 ms  55 moves  efficiency 1.386
run 3  completed  80000 ms  70 moves  efficiency 1.063
run 4  abandoned   5000 ms   3 moves  efficiency n/a (not recorded)

adaptation inputs with run 4 present : [1.063, 1.386, 1.729]
adaptation inputs from runs 1-3 alone: [1.063, 1.386, 1.729]   (identical)
average efficiency 1.393  (step up at >= 0.85)
PREDICTED next difficulty before the next puzzle: 2 -> 3
```

**The rule:** efficiency = average of (par time / time) and (par moves / moves), capped at 2.0. Next difficulty comes from the mean efficiency of the last 3 completed runs: at or above 0.85 it rises one level, at or below 0.45 it falls one level, otherwise it stays. Par values and thresholds are placeholders in `includes/adaptive.php` until tuned on real runs.

**Why the completion boundary owns the transition, not a timer or screen event:**

- A timer tick, a tab going hidden, or a page unload can all happen **without** a solved board. They are not evidence of skill.
- The completion boundary is the server saving a **verified** completed run in one transaction (`api/save_run.php`): the result passed validation, the start board is solvable, the assist counts are within the allowance, and the row was inserted. Adaptation runs inside that same transaction, so a run and its effect on difficulty either both persist or neither does.
- Abandoned runs are stored (status `abandoned`) but the adaptation query only reads `status = 'completed'`, and the abandoned branch never executes the adaptation block, so they add no input.
- Duplicate protection (`UNIQUE run_token`) means a retried save cannot adapt difficulty twice.

## Honest limits

- The server checks plausibility (types, ranges, solvable start board, assist allowance, minimum time and moves) but cannot prove the reported moves and time are real, because it does not receive or replay a move log. A determined cheater could submit a plausible fake. Replaying a move list server-side is the next hardening step.
- Par times and thresholds are untuned guesses.
