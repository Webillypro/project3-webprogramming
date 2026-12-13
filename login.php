<?php
require_once __DIR__ . '/includes/layout.php';
start_session();

if (!empty($_SESSION['user_id'])) {
    header('Location: dashboard.php');
    exit;
}

$error = '';
$username = '';
$mode = 'login';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $mode = ($_POST['mode'] ?? 'login') === 'register' ? 'register' : 'login';
    $username = trim((string)($_POST['username'] ?? ''));
    $password = (string)($_POST['password'] ?? '');

    if (!csrf_ok($_POST['csrf_token'] ?? null)) {
        $error = 'Your form expired. Please try again.';
    } elseif (($msg = validate_username($username)) !== null) {
        $error = $msg;
    } elseif (($msg = validate_password($password)) !== null) {
        $error = $msg;
    } else {
        try {
            $pdo = db();
            if ($mode === 'register') {
                $pdo->beginTransaction();
                $stmt = $pdo->prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)');
                $stmt->execute([$username, password_hash($password, PASSWORD_DEFAULT)]);
                $uid = (int)$pdo->lastInsertId();
                $pdo->prepare('INSERT INTO profiles (user_id) VALUES (?)')->execute([$uid]);
                $pdo->prepare('INSERT INTO preferences (user_id) VALUES (?)')->execute([$uid]);
                $pdo->commit();
                session_regenerate_id(true);
                $_SESSION['user_id'] = $uid;
                $_SESSION['username'] = $username;
                header('Location: dashboard.php');
                exit;
            }
            $stmt = $pdo->prepare('SELECT id, username, password_hash FROM users WHERE username = ?');
            $stmt->execute([$username]);
            $user = $stmt->fetch();
            if ($user && password_verify($password, $user['password_hash'])) {
                session_regenerate_id(true);
                $_SESSION['user_id'] = (int)$user['id'];
                $_SESSION['username'] = $user['username'];
                header('Location: dashboard.php');
                exit;
            }
            $error = 'Wrong name or password.';
        } catch (PDOException $ex) {
            if (isset($pdo) && $pdo->inTransaction()) {
                $pdo->rollBack();
            }
            if ($ex->getCode() === '23000') {
                $error = 'That name is already taken.';
            } else {
                $error = 'The database is unavailable right now. Please try again later.';
            }
        }
    }
}
$token = csrf_token();
?>
<?php page_head($mode === 'register' ? 'Create an account' : 'Log in', '', [], false); ?>
<section class="card narrow">
    <h1>Santa's Workshop</h1>
    <h2><?= $mode === 'register' ? 'Create an account' : 'Log in' ?></h2>

    <?php if ($error !== ''): ?>
        <p class="notice error" role="alert"><?= e($error) ?></p>
    <?php endif; ?>

    <form method="post" action="login.php" class="stack">
        <input type="hidden" name="csrf_token" value="<?= e($token) ?>">
        <div class="field">
            <label for="username">Name</label>
            <input id="username" name="username" type="text" maxlength="30" required
                   autocomplete="username" value="<?= e($username) ?>" aria-describedby="name-help">
            <small id="name-help">3 to 30 characters: letters, numbers, spaces, . _ -</small>
        </div>
        <div class="field">
            <label for="password">Password</label>
            <input id="password" name="password" type="password" minlength="8" maxlength="72" required
                   autocomplete="<?= $mode === 'register' ? 'new-password' : 'current-password' ?>">
        </div>
        <fieldset class="field">
            <legend>I want to</legend>
            <label><input type="radio" name="mode" value="login" <?= $mode === 'login' ? 'checked' : '' ?>> Log in</label>
            <label><input type="radio" name="mode" value="register" <?= $mode === 'register' ? 'checked' : '' ?>> Create an account</label>
        </fieldset>
        <button type="submit" class="btn primary">Continue</button>
    </form>
</section>
<?php page_foot(); ?>
