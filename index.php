<?php
declare(strict_types=1);

$phpVersion = htmlspecialchars(PHP_VERSION, ENT_QUOTES, 'UTF-8');
?>
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Second Brain — Entorno Activo</title>
    <style>
        :root {
            color-scheme: dark;
            --bg: #0b0e14;
            --surface: #131822;
            --border: #232a3b;
            --text: #e6edf3;
            --muted: #8b949e;
            --accent: #3fb950;
            --accent-bg: rgba(63, 185, 80, 0.12);
        }

        * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
        }

        body {
            min-height: 100vh;
            display: grid;
            place-items: center;
            padding: 1.5rem;
            background: radial-gradient(circle at top, #141b29 0%, var(--bg) 60%);
            color: var(--text);
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
            line-height: 1.6;
        }

        .card {
            width: 100%;
            max-width: 520px;
            padding: 2rem;
            background-color: var(--surface);
            border: 1px solid var(--border);
            border-radius: 14px;
            box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
        }

        .status {
            display: inline-flex;
            align-items: center;
            gap: 0.5rem;
            padding: 0.25rem 0.75rem;
            margin-bottom: 1.25rem;
            border-radius: 999px;
            background-color: var(--accent-bg);
            color: var(--accent);
            font-size: 0.8125rem;
            font-weight: 600;
            letter-spacing: 0.02em;
        }

        .dot {
            width: 8px;
            height: 8px;
            border-radius: 50%;
            background-color: var(--accent);
        }

        h1 {
            font-size: 1.625rem;
            font-weight: 650;
            letter-spacing: -0.02em;
            margin-bottom: 0.75rem;
        }

        .meta {
            color: var(--muted);
            font-size: 0.95rem;
        }

        .meta strong {
            color: var(--text);
            font-weight: 600;
        }
    </style>
</head>
<body>
    <main class="card">
        <div class="status">
            <span class="dot" aria-hidden="true"></span>
            <span>Entorno local operativo</span>
        </div>
        <h1>Second Brain — Entorno Activo</h1>
        <p class="meta">Versión instalada: <strong>PHP <?= $phpVersion ?></strong></p>
    </main>
</body>
</html>
