<?php
require_once __DIR__ . '/includes/layout.php';
require_once __DIR__ . '/includes/prefs.php';
require_login();

$uid = (int)$_SESSION['user_id'];
$message = '';
$messageClass = 'ok';

// Save preferences (server validates every field).
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $theme = (string)($_POST['theme'] ?? '');
    $size = (int)($_POST['default_size'] ?? 0);
    $reduced = isset($_POST['reduced_motion']) ? 1 : 0;
    if (!csrf_ok($_POST['csrf_token'] ?? null)) {
        $message = 'Your form expired. Please try again.';
        $messageClass = 'error';
    } elseif (!in_array($theme, ['day', 'night'], true) || !in_array($size, BOARD_SIZES, true)) {
        $message = 'Please choose a valid theme and board size.';
        $messageClass = 'error';
    } else {
        try {
            db()->prepare('UPDATE preferences SET theme = ?, reduced_motion = ?, default_size = ? WHERE user_id = ?')
                ->execute([$theme, $reduced, $size, $uid]);
            $message = 'Preferences saved.';
        } catch (PDOException $ex) {
            $message = 'The database is unavailable. Your preferences were NOT saved.';
            $messageClass = 'error';
        }
    }
}

$prefs = get_prefs();
$dbOk = true;
$totals = ['completed' => 0, 'abandoned' => 0];
$groups = [];
$progress = [];
$skill = null;

try {
    $pdo = db();
    $stmt = $pdo->prepare('SELECT status, COUNT(*) AS n FROM game_sessions WHERE user_id = ? GROUP BY status');
    $stmt->execute([$uid]);
    foreach ($stmt->fetchAll() as $r) {
        $totals[$r['status']] = (int)$r['n'];
    }

    $stmt = $pdo->prepare(
        "SELECT board_size, difficulty, assisted, COUNT(*) AS n,
                MIN(time_ms) AS best_ms, AVG(time_ms) AS avg_ms, AVG(moves) AS avg_moves, AVG(efficiency) AS avg_eff
           FROM game_sessions
          WHERE user_id = ? AND status = 'completed'
          GROUP BY board_size, difficulty, assisted
          ORDER BY board_size, difficulty, assisted"
    );
    $stmt->execute([$uid]);
    $groups = $stmt->fetchAll();

    $stmt = $pdo->prepare(
        'SELECT created_at, skill_before, skill_after, window_size, avg_efficiency
           FROM analytics_events WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 20'
    );
    $stmt->execute([$uid]);
    $progress = $stmt->fetchAll();

    $stmt = $pdo->prepare('SELECT skill_level FROM profiles WHERE user_id = ?');
    $stmt->execute([$uid]);
    $row = $stmt->fetch();
    $skill = $row ? (int)$row['skill_level'] : null;
} catch (PDOException $ex) {
    $dbOk = false;
}
$sessions = $totals['completed'] + $totals['abandoned'];

page_head('Profile', 'profile', $prefs);
?>
<h1>Profile: <?= e($_SESSION['username']) ?></h1>

<?php if ($message !== ''): ?>
    <p class="notice <?= e($messageClass) ?>" role="status"><?= e($message) ?></p>
<?php endif; ?>
<?php if (!$dbOk): ?>
    <p class="notice error" role="alert">The database is unavailable, so your analytics cannot be shown right now.</p>
<?php else: ?>

<section class="card" aria-labelledby="sum-h">
    <h2 id="sum-h">Sessions</h2>
    <p>
        <strong><?= $sessions ?></strong> sessions recorded:
        <strong><?= $totals['completed'] ?></strong> completed, <strong><?= $totals['abandoned'] ?></strong> abandoned.
        Current difficulty: <strong><?= $skill ?? 'n/a' ?></strong> of <?= MAX_DIFFICULTY ?>.
    </p>
    <p><small>Only completed runs count toward your difficulty. Abandoned runs are recorded but never change it.</small></p>
</section>

<section class="card" aria-labelledby="perf-h" style="margin-top:16px">
    <h2 id="perf-h">Performance by board size, difficulty, and assistance</h2>
    <?php if (count($groups) === 0): ?>
        <p>No completed runs yet, so there is nothing to average.</p>
    <?php else: ?>
        <div class="table-scroll" role="region" aria-label="Performance table" tabindex="0">
            <table>
                <caption>Each row is one group of completed runs. “n” is the number of runs behind the averages.</caption>
                <thead>
                    <tr>
                        <th scope="col">Board</th><th scope="col" class="num">Difficulty</th><th scope="col">Assistance</th>
                        <th scope="col" class="num">n (runs)</th><th scope="col" class="num">Best time (s)</th>
                        <th scope="col" class="num">Avg time (s)</th><th scope="col" class="num">Avg moves</th><th scope="col" class="num">Avg efficiency</th>
                    </tr>
                </thead>
                <tbody>
                <?php foreach ($groups as $g): ?>
                    <tr>
                        <td><?= (int)$g['board_size'] ?>×<?= (int)$g['board_size'] ?></td>
                        <td class="num"><?= (int)$g['difficulty'] ?></td>
                        <td><?= (int)$g['assisted'] === 1 ? 'Assisted' : 'Unassisted' ?></td>
                        <td class="num"><?= (int)$g['n'] ?></td>
                        <td class="num"><?= number_format($g['best_ms'] / 1000, 1) ?></td>
                        <td class="num"><?= number_format($g['avg_ms'] / 1000, 1) ?></td>
                        <td class="num"><?= number_format((float)$g['avg_moves'], 1) ?></td>
                        <td class="num"><?= number_format((float)$g['avg_eff'], 2) ?></td>
                    </tr>
                <?php endforeach; ?>
                </tbody>
            </table>
        </div>
        <p><small>Efficiency 1.00 = exactly par for that board size (time and moves averaged). Averages over very small n are not reliable.</small></p>
    <?php endif; ?>
</section>

<section class="card" aria-labelledby="prog-h" style="margin-top:16px">
    <h2 id="prog-h">Difficulty progression</h2>
    <?php if (count($progress) === 0): ?>
        <p>No adaptation events yet. Each completed run records one.</p>
    <?php else: ?>
        <div class="table-scroll" role="region" aria-label="Difficulty progression table" tabindex="0">
            <table>
                <caption>Your last <?= count($progress) ?> adaptation events, newest first.</caption>
                <thead>
                    <tr><th scope="col">When</th><th scope="col" class="num">Before</th><th scope="col" class="num">After</th>
                        <th scope="col" class="num">Runs averaged</th><th scope="col" class="num">Avg efficiency</th></tr>
                </thead>
                <tbody>
                <?php foreach ($progress as $p): ?>
                    <tr>
                        <td><?= e($p['created_at']) ?></td>
                        <td class="num"><?= (int)$p['skill_before'] ?></td>
                        <td class="num"><?= (int)$p['skill_after'] ?></td>
                        <td class="num"><?= (int)$p['window_size'] ?></td>
                        <td class="num"><?= number_format((float)$p['avg_efficiency'], 2) ?></td>
                    </tr>
                <?php endforeach; ?>
                </tbody>
            </table>
        </div>
    <?php endif; ?>
</section>
<?php endif; ?>

<section class="card" aria-labelledby="pref-h" style="margin-top:16px">
    <h2 id="pref-h">Preferences</h2>
    <form method="post" action="profile.php" class="stack">
        <input type="hidden" name="csrf_token" value="<?= e(csrf_token()) ?>">
        <div class="field">
            <label for="p-theme">Theme</label>
            <select id="p-theme" name="theme">
                <option value="day" <?= $prefs['theme'] === 'day' ? 'selected' : '' ?>>Day</option>
                <option value="night" <?= $prefs['theme'] === 'night' ? 'selected' : '' ?>>Night</option>
            </select>
        </div>
        <div class="field">
            <label for="p-size">Default board size</label>
            <select id="p-size" name="default_size">
                <?php foreach (BOARD_SIZES as $n): ?>
                    <option value="<?= $n ?>" <?= $n === $prefs['default_size'] ? 'selected' : '' ?>><?= $n ?>×<?= $n ?></option>
                <?php endforeach; ?>
            </select>
        </div>
        <label><input type="checkbox" name="reduced_motion" value="1" <?= $prefs['reduced_motion'] ? 'checked' : '' ?>> Reduce motion</label>
        <p><small>This browser's own day/night and motion choices (the buttons on each page) take priority over these saved defaults.</small></p>
        <button type="submit" class="btn primary">Save preferences</button>
    </form>
</section>
<?php page_foot(); ?>
