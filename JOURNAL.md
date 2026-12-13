# Development Journal

Add one dated entry per work session: what was done, problems found, any AI help used, and next steps. Summarize Discord standup notes here.

## 2026-12-10

- **Done:** Created repo scaffold from the project proposal: `schema.sql`, `.env.example`, PHP core (`includes/`), `login.php`, `logout.php`, `dashboard.php`, and the `api/` endpoints.
- **Problems found:** None yet. Nothing has been run on Codd.
- **AI help used:** Claude drafted the initial files (structural reinforcement). To be reviewed and tested by the team before it counts as done.
- **Next steps:** Run `schema.sql` on Codd with the MySQL CLI, test login and `save_run`, then build `game.php` and the game logic.

## 2026-12-11

- **Done:** Added the game: `assets/js/game-logic.js` (rules, shuffle, run lifecycle), `game.js` (controller), `audio.js`, three SVG picture modes, `style.css`, `game.php`, `leaderboard.php`, `profile.php`, shared layout. Moved request validation into `includes/validate.php`; `save_run.php` now also stores puzzle configs and checks assist limits and start-board solvability. Added tests (`tests/run_tests.sh`), `ARCHITECTURE.md`, `tests/MANUAL_TESTS.md`, `tests/api_smoke.sh`.
- **Problems found:** (1) Tiles showed no picture: a relative `url()` inside a CSS variable resolves against the stylesheet folder, so it 404'd. Fixed with an absolute URL; a browser check now confirms the images load. (2) One of my own tests used a board that was actually solvable; fixed the test data, not the code. (3) A scripted instant solve was correctly rejected by the server as an impossible time.
- **AI help used:** Claude wrote the files above and ran the checks (structural reinforcement and debugging). The team still needs to read, run and understand all of it before submitting.
- **Next steps:** Run `schema.sql` on Codd with the MySQL CLI. Run `tests/api_smoke.sh`. Record the real three-runs-plus-abandoned anchor (`tests/MANUAL_TESTS.md` section 2). Tune par times. Fill in sprint dates. Deploy.
