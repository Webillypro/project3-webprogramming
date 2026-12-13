<?php
require_once __DIR__ . '/includes/layout.php';
require_once __DIR__ . '/includes/prefs.php';
require_login();

$difficulty = (int)($_SESSION['current_difficulty'] ?? 1);
$prefs = get_prefs();
$size = (int)($_GET['size'] ?? $prefs['default_size']);
if (!in_array($size, BOARD_SIZES, true)) {
    $size = 4;
}
page_head('Leaderboard', 'leaderboard', $prefs);
?>
<h1>Leaderboard</h1>
<p>Runs are only compared with others of the <strong>same board size, difficulty, and assistance</strong>, because times on different boards are not comparable. Ranked by fastest time, then fewest moves, then earliest finish.</p>

<form id="filters" class="filters card" aria-label="Leaderboard filters">
    <div class="field">
        <label for="f-size">Board size</label>
        <select id="f-size" name="board_size">
            <?php foreach (BOARD_SIZES as $n): ?>
                <option value="<?= $n ?>" <?= $n === $size ? 'selected' : '' ?>><?= $n ?>×<?= $n ?></option>
            <?php endforeach; ?>
        </select>
    </div>
    <div class="field">
        <label for="f-diff">Difficulty</label>
        <select id="f-diff" name="difficulty">
            <?php for ($d = MIN_DIFFICULTY; $d <= MAX_DIFFICULTY; $d++): ?>
                <option value="<?= $d ?>" <?= $d === $difficulty ? 'selected' : '' ?>><?= $d ?></option>
            <?php endfor; ?>
        </select>
    </div>
    <div class="field">
        <label for="f-assist">Assistance</label>
        <select id="f-assist" name="assisted">
            <option value="0" selected>Unassisted</option>
            <option value="1">Assisted (hints or previews)</option>
        </select>
    </div>
    <button type="submit" class="btn primary">Show</button>
</form>

<p id="lb-status" class="notice" role="status" aria-live="polite">Loading…</p>

<div class="table-scroll" role="region" aria-label="Leaderboard results" tabindex="0">
    <table id="lb-table" hidden>
        <caption id="lb-caption"></caption>
        <thead>
            <tr><th scope="col" class="num">Rank</th><th scope="col">Player</th><th scope="col" class="num">Time (s)</th><th scope="col" class="num">Moves</th><th scope="col">Finished</th></tr>
        </thead>
        <tbody id="lb-body"></tbody>
    </table>
</div>
<?php page_foot(['assets/js/leaderboard.js']); ?>
