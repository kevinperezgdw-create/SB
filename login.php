<?php
declare(strict_types=1);

require_once __DIR__ . '/config/auth.php';

if (isAuthenticated()) {
    header('Location: index.php', true, 302);
    exit;
}

$error = null;
$usernameInput = '';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    $csrfToken = isset($_POST['csrf_token']) && is_string($_POST['csrf_token']) ? $_POST['csrf_token'] : null;
    $usernameInput = isset($_POST['username']) && is_string($_POST['username']) ? trim($_POST['username']) : '';
    $password = isset($_POST['password']) && is_string($_POST['password']) ? $_POST['password'] : '';

    if (!verifyCsrfToken($csrfToken)) {
        http_response_code(400);
        $error = 'Solicitud inválida. Recarga la página e intenta de nuevo.';
    } elseif (attemptLogin($usernameInput, $password)) {
        header('Location: index.php', true, 302);
        exit;
    } else {
        http_response_code(401);
        $error = 'Credenciales inválidas. Verifica tu usuario y contraseña.';
    }
}

$csrfToken = htmlspecialchars(getCsrfToken(), ENT_QUOTES, 'UTF-8');
$safeUsername = htmlspecialchars($usernameInput, ENT_QUOTES, 'UTF-8');
$cssVersion = (string) (@filemtime(__DIR__ . '/assets/css/app.css') ?: time());
?>
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Second Brain — Iniciar sesión</title>
    <link rel="stylesheet" href="assets/css/app.css?v=<?= $cssVersion ?>">
</head>
<body class="login-page">
    <main class="login-card">
        <div class="login-brand">
            <span class="brand-icon" aria-hidden="true">SB</span>
            <div>
                <h1>Second Brain</h1>
                <p class="login-subtitle">Espacio privado de tareas, notas y recursos</p>
            </div>
        </div>

        <?php if ($error !== null): ?>
            <div class="login-error" role="alert">
                <?= htmlspecialchars($error, ENT_QUOTES, 'UTF-8') ?>
            </div>
        <?php endif; ?>

        <form method="post" action="login.php" class="login-form" autocomplete="on">
            <input type="hidden" name="csrf_token" value="<?= $csrfToken ?>">

            <div class="form-field">
                <label for="username">Usuario</label>
                <input
                    type="text"
                    id="username"
                    name="username"
                    value="<?= $safeUsername ?>"
                    autocomplete="username"
                    required
                    autofocus
                >
            </div>

            <div class="form-field">
                <label for="password">Contraseña</label>
                <input
                    type="password"
                    id="password"
                    name="password"
                    autocomplete="current-password"
                    required
                >
            </div>

            <button type="submit" class="btn-primary login-submit">Entrar</button>
        </form>
    </main>
</body>
</html>
