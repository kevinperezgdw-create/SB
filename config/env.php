<?php
declare(strict_types=1);

/**
 * Carga variables de entorno desde un archivo .env sin dependencias externas.
 */
function loadEnv(?string $path = null): void
{
    static $loaded = [];

    $envPath = $path ?? dirname(__DIR__) . DIRECTORY_SEPARATOR . '.env';
    $normalizedPath = realpath($envPath) ?: $envPath;

    if (isset($loaded[$normalizedPath])) {
        return;
    }

    if (!is_file($envPath) || !is_readable($envPath)) {
        return;
    }

    $lines = file($envPath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if ($lines === false) {
        return;
    }

    foreach ($lines as $line) {
        $trimmed = trim($line);
        if ($trimmed === '' || str_starts_with($trimmed, '#')) {
            continue;
        }

        if (str_starts_with($trimmed, 'export ')) {
            $trimmed = trim(substr($trimmed, 7));
        }

        $separatorPos = strpos($trimmed, '=');
        if ($separatorPos === false) {
            continue;
        }

        $key = trim(substr($trimmed, 0, $separatorPos));
        if ($key === '') {
            continue;
        }

        $rawValue = trim(substr($trimmed, $separatorPos + 1));
        $value = parseEnvValue($rawValue);

        // Evitar putenv()/getenv(): en Apache Windows (ZTS) comparten el entorno C global entre hilos
        // y provocan condiciones de carrera al finalizar peticiones concurrentes.
        if (!array_key_exists($key, $_ENV) && !array_key_exists($key, $_SERVER)) {
            $_ENV[$key] = $value;
            $_SERVER[$key] = $value;
        }
    }

    $loaded[$normalizedPath] = true;
}

/**
 * Normaliza valores con o sin comillas, eliminando comentarios en línea si no hay comillas.
 */
function parseEnvValue(string $rawValue): string
{
    if ($rawValue === '') {
        return '';
    }

    $firstChar = $rawValue[0];
    $lastChar = $rawValue[strlen($rawValue) - 1];

    if (($firstChar === '"' && $lastChar === '"') || ($firstChar === "'" && $lastChar === "'")) {
        return strlen($rawValue) >= 2 ? substr($rawValue, 1, -1) : '';
    }

    $commentPos = strpos($rawValue, ' #');
    if ($commentPos !== false) {
        $rawValue = substr($rawValue, 0, $commentPos);
    }

    return trim($rawValue);
}

/**
 * Obtiene una variable de entorno preservando cadenas vacías cuando la clave existe.
 */
function env(string $key, ?string $default = null): ?string
{
    if (array_key_exists($key, $_ENV)) {
        return (string) $_ENV[$key];
    }

    if (array_key_exists($key, $_SERVER)) {
        return (string) $_SERVER[$key];
    }

    $value = getenv($key);
    if ($value !== false) {
        return $value;
    }

    return $default;
}

loadEnv();
