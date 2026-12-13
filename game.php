<?php
require_once __DIR__ . '/includes/layout.php';
require_once __DIR__ . '/includes/prefs.php';
require_login();

$difficulty = (int)($_SESSION['current_difficulty'] ?? 1);
$dbOk = true;
try {
    $stmt = db()->prepare('SELECT skill_level FROM profiles WHERE user_id = ?');
    $stmt->execute([$_SESSION['user_id']]);
    $row = $stmt->fetch();
    if ($row) {
        $difficulty = (int)$row['skill_level'];
    }
} catch (PDOException $ex) {
    $dbOk = false; // visit-only: the game still works, results are not saved
}
$difficulty = max(MIN_DIFFICULTY, min(MAX_DIFFICULTY, $difficulty));
$prefs = get_prefs();

$size = (int)($_GET['size'] ?? $prefs['default_size']);
if (!in_array($size, BOARD_SIZES, true)) {
    $size = 4;
}
$mode = (string)($_GET['mode'] ?? IMAGE_MODES[0]);
if (!in_array($mode, IMAGE_MODES, true)) {
    $mode = IMAGE_MODES[0];
}
$modeLabels = ['snowy-village' => 'Snowy Village', 'workshop' => "Santa's Workshop", 'northern-lights' => 'Northern Lights'];

page_head('Play', 'game', $prefs);
?>
<h1>Slide the tiles</h1>

<?php if (!$dbOk): ?>
    <p class="notice error" role="alert">The database is unavailable. You can still play, but results will <strong>not</strong> be saved.</p>
<?php endif; ?>

<div id="game" data-csrf="<?= e(csrf_token()) ?>" data-difficulty="<?= $difficulty ?>" data-size="<?= $size ?>" data-mode="<?= e($mode) ?>" class="game-layout">
    <section class="board-wrap" aria-label="Puzzle">
        <ul class="stats">
            <li>Time: <strong id="timer" role="timer">0:00.0</strong></li>
            <li>Moves: <strong id="moves">0</strong></li>
            <li>Difficulty: <strong id="difficulty"><?= $difficulty ?></strong></li>
        </ul>

        <div id="board" class="board" role="group" tabindex="0" aria-label="Puzzle board">
            <div id="preview" class="preview" hidden aria-hidden="true"><span>Preview of the finished picture</span></div>
        </div>
        <p class="legend" id="tiles-info"></p>
        <p id="status" role="status" aria-live="polite" class="notice">Loading puzzle…</p>

        <div id="save-status" class="notice" role="status" hidden>
            <span id="save-text"></span>
            <button type="button" id="retry-btn" class="btn small" hidden>Retry saving</button>
        </div>

        <section id="victory" class="card victory" hidden aria-labelledby="victory-h">
            <h2 id="victory-h">You solved it! 🎄</h2>
            <p class="stars" aria-hidden="true">✨</p>
            <p><span id="v-badge"></span><br>
               <span id="v-moves"></span> moves · <span id="v-time"></span> seconds</p>
            <div class="control-row">
                <button type="button" id="again-btn" class="btn primary">Play again</button>
                <a class="btn" href="leaderboard.php">Leaderboard</a>
            </div>
        </section>
    </section>

    <section class="controls card" aria-label="Controls">
        <div class="field">
            <label for="size">Board size</label>
            <select id="size">
                <?php foreach (BOARD_SIZES as $n): ?>
                    <option value="<?= $n ?>" <?= $n === $size ? 'selected' : '' ?>><?= $n ?>×<?= $n ?><?= $n === 4 ? ' (default)' : '' ?></option>
                <?php endforeach; ?>
            </select>
        </div>
        <div class="field">
            <label for="mode">Picture</label>
            <select id="mode">
                <?php foreach (IMAGE_MODES as $m): ?>
                    <option value="<?= e($m) ?>" <?= $m === $mode ? 'selected' : '' ?>><?= e($modeLabels[$m]) ?></option>
                <?php endforeach; ?>
            </select>
        </div>
        <p class="legend">Changing size or picture starts a new puzzle.</p>

        <div class="control-row">
            <button type="button" id="new-btn" class="btn primary">New puzzle</button>
            <button type="button" id="reset-btn" class="btn">Reset</button>
        </div>
        <div class="control-row">
            <button type="button" id="hint-btn" class="btn">Magic hint</button>
            <button type="button" id="preview-btn" class="btn">Preview</button>
        </div>

        <div class="control-row">
            <button type="button" id="music-btn" class="btn" aria-pressed="false">Start festive music</button>
        </div>
        <label><input type="checkbox" id="sfx-toggle" checked> Sound effects (moves and celebration)</label>
        <label><input type="checkbox" id="numbers-toggle" checked> Show tile numbers</label>
        <label><input type="checkbox" id="motion-toggle"> Reduce motion</label>

        <div class="legend">
            <p><strong>How to play.</strong> Tiles in the same row or column as the empty space can slide toward it; sliding several tiles at once counts as one move. Movable tiles have a green outline.</p>
            <p><strong>Keyboard:</strong> <kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd> on the board slide the neighbouring tile into the empty space. <kbd>Tab</kbd> then <kbd>Enter</kbd> slides any movable tile.</p>
            <p>Hints and previews are limited by difficulty and mark the run as assisted.</p>
        </div>
    </section>
</div>
<canvas id="fx" aria-hidden="true"></canvas>
<?php page_foot(['assets/js/game-logic.js', 'assets/js/audio.js', 'assets/js/game.js']); ?>
