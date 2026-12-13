// Prints shuffled boards from the JavaScript engine as JSON, so PHP can check it agrees on solvability.
// Usage: node tests/gen_boards.js > boards.json
'use strict';
const L = require('../assets/js/game-logic.js');
const out = [];
[3, 4, 6, 8, 10].forEach((n) => {
  [1, 2, 3, 4, 5].forEach((d) => {
    for (let seed = 1; seed <= 6; seed++) {
      out.push({ n, difficulty: d, seed, board: L.shuffle(n, d, seed).board });
    }
  });
});
process.stdout.write(JSON.stringify(out));
