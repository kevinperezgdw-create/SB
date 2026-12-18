<?php
declare(strict_types=1);

require_once __DIR__ . '/config/auth.php';

logoutUser();

header('Cache-Control: no-store');
header('Location: login.php', true, 302);
exit;
