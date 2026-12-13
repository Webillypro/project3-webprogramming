<?php
/**
 * DEV ONLY. Used by tests/ui_check.js so pages can be rendered without a database.
 * It fakes a logged-in session, so it refuses to do anything unless DEV_PREVIEW=1 is set
 * in the environment of the `php -S` process. Never deploy this with DEV_PREVIEW set.
 */
if (getenv('DEV_PREVIEW') !== '1') {
    http_response_code(404);
    exit;
}
session_id('previewsession');
session_start();
$_SESSION['user_id'] = 1;
$_SESSION['username'] = 'Tester';
session_write_close();
$_COOKIE[session_name()] = 'previewsession';
return false;
