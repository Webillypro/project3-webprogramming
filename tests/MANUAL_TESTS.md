# Manual tests and evidence checklist

Automated, no database needed: `bash tests/run_tests.sh`.
Everything below needs your Codd MySQL database. **None of it has been run yet**: fill in the "Actual" column as you go.

## 1. Set up the database (MySQL CLI only, no GUI tools)

```
mysql -h <host> -u <user> -p <database> < schema.sql
mysql -h <host> -u <user> -p <database> -e "SHOW TABLES;"
```

Expected: `analytics_events, game_sessions, preferences, profiles, puzzle_configs, users`.

## 2. Anchor: three completed runs and an abandoned fourth (real play)

1. Register a new player. Open `dashboard.php` and note the recommended difficulty (new players start at 1).
2. Play and finish three puzzles. Then start a fourth, make at least one move, and press **New puzzle** (or close the tab). That records an abandoned run.
3. **Before** starting a fifth puzzle, predict the next difficulty with the rule in `ARCHITECTURE.md`. Compute from the three efficiencies, not the abandoned one.
4. Show the records:

```sql
SELECT id, status, board_size, difficulty, moves, time_ms, efficiency, created_at
  FROM game_sessions WHERE user_id = <your id> ORDER BY id;

SELECT session_id, skill_before, skill_after, window_size, avg_efficiency
  FROM analytics_events WHERE user_id = <your id> ORDER BY id;

SELECT skill_level FROM profiles WHERE user_id = <your id>;
```

Expected: 4 `game_sessions` rows (3 completed, 1 abandoned with `efficiency` NULL); exactly **3** `analytics_events` rows (none for the abandoned run); `skill_level` equals your prediction.

| Step | Predicted | Actual |
| --- | --- | --- |
| Next difficulty after run 3 | | |
| After abandoned run 4 (must be unchanged) | | |

## 3. Responsive layout (A2)

Browser dev tools, widths **390px** and **1440px**. For each of `login`, `dashboard`, `game` (every size 3, 4, 6, 8, 10), `leaderboard`, `profile`: no horizontal page scrollbar. Tables scroll inside their own labelled box (Tab to it, arrow keys scroll).

## 4. Keyboard and reduced motion (A3)

1. Unplug the mouse. On the game page press Tab until the board is focused, then use the arrow keys to make a move. Confirm the move count rises and the status line announces it.
2. Tab to a green-outlined tile and press Enter to slide it.
3. Turn on **Reduce motion** (or your OS setting). Confirm tiles jump without sliding and there is no confetti on completion, but the victory message still appears.

## 5. Audio (A4)

Reload the game page: no sound plays. Press **Start festive music**: it starts and gets livelier as more tiles are home. Press **Stop music**: it fades out. Reload: silent again.

## 6. Validation and rejection (D2). Needs a logged-in session

Run `bash tests/api_smoke.sh` (see the header of that file), or in the browser console on `game.php` (the page exposes its CSRF token in `data-csrf`):

```js
const csrf = document.getElementById('game').dataset.csrf;
const send = (body) => fetch('api/save_run.php', {method:'POST', headers:{'Content-Type':'application/json','X-CSRF-Token':csrf}, body}).then(r => r.status + ' ' + r.statusText);
await send('{"bad json');                                  // expect 400
await send(JSON.stringify({run_token:'a'.repeat(32), board_size:3, difficulty:1, image_mode:'workshop', status:'completed', moves:10, time_ms:-5, assisted:false, hints_used:0, previews_used:0, seed:1, start_board:[0,1,6,4,3,5,7,8,2]})); // expect 400
```

| Request | Expected | Actual |
| --- | --- | --- |
| Malformed JSON | 400 | |
| `time_ms: -5` | 400 | |
| Missing CSRF header | 403 | |
| Valid run | 201 | |
| Same valid run again | 409 (duplicate protection) | |

## 7. Failure fallback and recovery (F1, D3)

This only affects **your app**, never the shared Codd server.

1. In `.env` set `DB_SIMULATE_FAILURE=1`. Reload.
2. `dashboard.php` and `game.php` show the "database is unavailable" notice. Finish a puzzle: the page must say **NOT saved** and offer **Retry**. It must never say saved.
3. Remove the line (or set it empty). Press **Retry saving**. Expected: "Saved to the leaderboard database…" and the run now appears in `game_sessions`.

| Step | Expected | Actual |
| --- | --- | --- |
| Finish a puzzle while "down" | "NOT saved" + Retry button | |
| Retry after recovery | Saved message; 1 new row | |
| Retry twice | Second is "already saved" (409) | |

## 8. Persistence and ranking (E2)

Finish two unassisted 4×4 runs at the same difficulty, then reload `leaderboard.php`. Confirm they are listed fastest first, and that a 3×3 run, a different difficulty, and an assisted run each appear only under their own filter.

## 9. Transaction rollback (E3)

Duplicate protection demo: re-send a saved `run_token` (step 6). Expected 409, and `SELECT COUNT(*) FROM analytics_events` does **not** increase (the whole transaction rolled back).
