<?php
require_once __DIR__ . '/auth.php';

const PREF_DEFAULTS = ['theme' => 'day', 'reduced_motion' => 0, 'music_enabled' => 0, 'default_size' => 4];

/**
 * Saved preferences for the logged-in user, or defaults if the database is unavailable.
 * (music_enabled is stored but never auto-starts audio; the player must press Start.)
 */
function get_prefs(): array
{
    start_session();
    try {
        $stmt = db()->prepare('SELECT theme, reduced_motion, music_enabled, default_size FROM preferences WHERE user_id = ?');
        $stmt->execute([$_SESSION['user_id'] ?? 0]);
        $row = $stmt->fetch();
        if ($row) {
            return [
                'theme'          => $row['theme'],
                'reduced_motion' => (int)$row['reduced_motion'],
                'music_enabled'  => (int)$row['music_enabled'],
                'default_size'   => (int)$row['default_size'],
            ];
        }
    } catch (PDOException $ex) {
        // fall through to defaults
    }
    return PREF_DEFAULTS;
}
