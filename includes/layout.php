<?php
require_once __DIR__ . '/auth.php';

/**
 * Shared page chrome. $active is the nav item to mark with aria-current.
 * $prefs (optional) supplies the saved theme and motion defaults; localStorage overrides them in the browser.
 */
function page_head(string $title, string $active = '', array $prefs = [], bool $nav = true): void
{
    $theme  = e($prefs['theme'] ?? 'day');
    $motion = !empty($prefs['reduced_motion']) ? 'reduced' : 'full';
    ?>
<!DOCTYPE html>
<html lang="en" data-default-theme="<?= $theme ?>" data-default-motion="<?= $motion ?>">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title><?= e($title) ?> – Santa's Workshop</title>
    <link rel="stylesheet" href="assets/css/style.css">
    <script src="assets/js/theme.js"></script>
</head>
<body>
<a class="skip" href="#main">Skip to main content</a>
<header class="site-header">
    <p class="brand"><span aria-hidden="true">🎅</span> Santa's Workshop</p>
    <?php if ($nav): ?>
    <nav aria-label="Main">
        <?php
        $items = ['dashboard' => ['dashboard.php', 'Dashboard'], 'game' => ['game.php', 'Play'],
                  'leaderboard' => ['leaderboard.php', 'Leaderboard'], 'profile' => ['profile.php', 'Profile'],
                  'logout' => ['logout.php', 'Log out']];
        foreach ($items as $key => [$href, $label]) {
            $cur = $key === $active ? ' aria-current="page"' : '';
            echo '<a href="' . e($href) . '"' . $cur . '>' . e($label) . '</a>';
        }
        ?>
    </nav>
    <?php endif; ?>
    <div class="header-tools">
        <button type="button" id="theme-toggle" class="btn small" aria-pressed="false">Night mode</button>
    </div>
</header>
<main id="main" tabindex="-1">
<?php
}

/** @param string[] $scripts script paths (deferred) */
function page_foot(array $scripts = []): void
{
    echo "</main>\n";
    foreach ($scripts as $s) {
        echo '<script src="' . e($s) . '" defer></script>' . "\n";
    }
    echo "</body>\n</html>\n";
}
