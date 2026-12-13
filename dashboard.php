<?php
require_once __DIR__ . '/includes/layout.php';
require_once __DIR__ . '/includes/prefs.php';
require_login();

$difficulty = 1;
$recent = [];
$dbNote = '';

try {
    $pdo = db();
    $stmt = $pdo->prepare('SELECT skill_level FROM profiles WHERE user_id = ?');
    $stmt->execute([$_SESSION['user_id']]);
    $row = $stmt->fetch();
    if ($row) {
        $difficulty = (int)$row['skill_level'];
    }
    $stmt = $pdo->prepare(
        "SELECT board_size, difficulty, moves, time_ms, efficiency
           FROM game_sessions
          WHERE user_id = ? AND status = 'completed'
          ORDER BY created_at DESC, id DESC
          LIMIT 3"
    );
    $stmt->execute([$_SESSION['user_id']]);
    $recent = $stmt->fetchAll();
} catch (PDOException $ex) {
    $dbNote = 'The database is unavailable, so your saved progress cannot be shown. Visit-only mode: puzzles can be played but results will not be saved.';
}
$_SESSION['current_difficulty'] = $difficulty;
$prefs = get_prefs();
$modeLabels = ['snowy-village' => 'Snowy Village', 'workshop' => "Santa's Workshop", 'northern-lights' => 'Northern Lights'];

page_head('Dashboard', 'dashboard', $prefs);
?>
<h1>Welcome, <?= e($_SESSION['username']) ?></h1>

<?php if ($dbNote !== ''): ?>
    <p class="notice error" role="alert"><?= e($dbNote) ?></p>
<?php endif; ?>

<div class="grid-2">
    <section class="card" aria-labelledby="start-h">
        <h2 id="start-h">Start a puzzle</h2>
        <p>Recommended difficulty: <strong><?= $difficulty ?></strong> of <?= MAX_DIFFICULTY ?>. It changes only after you complete a puzzle.</p>
        <form method="get" action="game.php" class="stack">
            <div class="field">
                <label for="size">Board size</label>
                <select id="size" name="size">
                    <?php foreach (BOARD_SIZES as $n): ?>
                        <option value="<?= $n ?>" <?= $n === $prefs['default_size'] ? 'selected' : '' ?>><?= $n ?>×<?= $n ?><?= $n === 4 ? ' (default)' : '' ?></option>
                    <?php endforeach; ?>
                </select>
            </div>
            <div class="field">
                <label for="mode">Picture</label>
                <select id="mode" name="mode">
                    <?php foreach (IMAGE_MODES as $m): ?>
                        <option value="<?= e($m) ?>"><?= e($modeLabels[$m]) ?></option>
                    <?php endforeach; ?>
                </select>
            </div>
            <button type="submit" class="btn primary">Play</button>
        </form>
    </section>

    <section class="card" aria-labelledby="recent-h">
        <h2 id="recent-h">Your last completed runs</h2>
        <?php if (count($recent) === 0): ?>
            <p>No completed runs yet. Abandoned runs never count toward difficulty.</p>
        <?php else: ?>
            <div class="table-scroll" role="region" aria-label="Last 3 completed runs" tabindex="0">
                <table>
                    <caption>The last 3 completed runs set your next difficulty.</caption>
                    <thead>
                        <tr><th scope="col">Board</th><th scope="col">Difficulty</th><th scope="col">Moves</th><th scope="col">Time (s)</th><th scope="col">Efficiency</th></tr>
                    </thead>
                    <tbody>
                    <?php foreach ($recent as $r): ?>
                        <tr>
                            <td><?= (int)$r['board_size'] ?>×<?= (int)$r['board_size'] ?></td>
                            <td><?= (int)$r['difficulty'] ?></td>
                            <td><?= (int)$r['moves'] ?></td>
                            <td><?= number_format($r['time_ms'] / 1000, 1) ?></td>
                            <td><?= e((string)$r['efficiency']) ?></td>
                        </tr>
                    <?php endforeach; ?>
                    </tbody>
                </table>
            </div>
            <p><small>Efficiency 1.0 = exactly par for that board size; higher is better.</small></p>
        <?php endif; ?>
    </section>
</div>
<?php page_foot(); ?>
