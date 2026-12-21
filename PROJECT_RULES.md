# PROJECT_RULES.md — Second Brain

## 1. Propósito del proyecto
Aplicación web personal (**Second Brain**) inspirada en **Obsidian** (notas en Markdown con enlaces internos) y **Notion** (gestión visual de tareas y bloques), diseñada para funcionar de forma idéntica en **Laragon** (entorno local) y **Hostinger** (hosting compartido en producción).

## 2. Stack tecnológico
- **Backend:** PHP 8+ nativo usando **PDO** con sentencias preparadas obligatorias.
- **Base de datos:** MySQL / MariaDB con codificación `utf8mb4` (`utf8mb4_unicode_ci`).
- **Frontend:** HTML5 semántico, CSS3 puro y JavaScript Vanilla modular (ES Modules).
- **Cero dependencias pesadas:** Sin Node.js en producción, sin bundlers ni frameworks complejos, garantizando despliegue directo por Git/FTP en Hostinger.

## 3. Diseño UI
- **Modo oscuro prémium (Dark Mode):** Interfaz limpia, minimalista y de alta legibilidad.
- **Tipografía y contraste:** Jerarquía visual clara, espaciado generoso, bordes sutiles y paleta oscura cuidada para sesiones prolongadas de lectura y escritura.

## 4. Arquitectura y organización
- **Código modular:** Funciones y módulos pequeños, cohesivos y reutilizables tanto en PHP como en JavaScript.
- **API REST JSON:** Todos los endpoints viven dentro de `/api` y responden en JSON con códigos de estado HTTP apropiados.
- **Separación vista / lógica:** La capa de presentación (`index.php`, vistas y assets) permanece desacoplada de la lógica de negocio, acceso a datos y configuración.

### Estructura de carpetas
- `api/` — Endpoints REST en JSON.
- `assets/css/` — Hojas de estilo modulares.
- `assets/js/` — Módulos JavaScript Vanilla (ES Modules).
- `config/` — Carga de entorno, conexión PDO y configuración global.
- `database/` — Esquemas SQL, migraciones y semillas iniciales.

## 5. Configuración, seguridad y flujo de trabajo
- **Variables de entorno:** Las credenciales reales residen únicamente en `.env` (excluido en `.gitignore`). `.env.example` mantiene la plantilla sin secretos.
- **Seguridad:** Sentencias preparadas en todas las consultas SQL, escape estricto en salidas HTML (`htmlspecialchars`), y validación de entradas en cada endpoint.
- **Control de versiones:** Rama principal `main` con commits atómicos y descriptivos (estilo Conventional Commits).

## 6. Documentación viva de la plataforma
- **Actualización obligatoria:** Cada vez que se implemente o modifique una funcionalidad en **Second Brain**, es obligatorio actualizar [assets/js/docs.js](assets/js/docs.js) con su documentación de uso correspondiente y agregar una entrada en la sección de **Novedades / Changelog**.
