const assetVersion =
    (typeof window !== 'undefined' && window.__SB_ASSET_V) ||
    new URL(import.meta.url).searchParams.get('v') ||
    '';

function versionedModule(relPath) {
    const url = new URL(relPath, import.meta.url);
    if (assetVersion) {
        url.searchParams.set('v', String(assetVersion));
    }
    return url.href;
}

const [{ escapeHtml }] = await Promise.all([
    import(versionedModule('./markdown.js')),
]);

const DOCS_SECTIONS = [
    {
        id: 'dashboard',
        badge: 'Inicio',
        title: 'Dashboard inicial',
        summary: 'Vista ejecutiva principal al abrir Second Brain con métricas en tiempo real, gráficos interactivos y accesos rápidos.',
        keywords: 'dashboard inicio kpi graficos chartjs salud organizacion indice recientes fijadas acciones rapidas',
        items: [
            {
                label: 'KPIs clicables',
                text: 'Las cinco tarjetas superiores resumen Tareas (% completadas), Cuadernos (y páginas), Notas Rápidas, Enlaces y Bóveda. Haz clic en cualquiera para ir directamente a ese módulo.',
            },
            {
                label: 'Gráficos interactivos',
                text: 'Visualiza la distribución de Tareas por estado (gráfico de dona) y los Cuadernos por Espacio (barras horizontales con los colores de cada Espacio y conteo de páginas en el tooltip).',
            },
            {
                label: 'Salud del Segundo Cerebro',
                text: 'El Índice de organización (0–100%) mide qué porcentaje de tus registros está clasificado. Debajo muestra una lista clicable de pendientes: notas rápidas, páginas sueltas, elementos sin espacio y tareas de prioridad Alta.',
            },
            {
                label: 'Acceso directo a páginas y filtrado por Espacio',
                text: 'Los bloques "Últimas páginas editadas" y "Páginas fijadas ★" abren la página directamente en Editor.js. Al elegir un Espacio en el menú lateral, todas las métricas y gráficos se recalculan al instante para ese Espacio.',
            },
        ],
        tip: 'Usa la barra superior de acciones rápidas (+ Tarea, + Nota rápida, + Cuaderno, + Enlace) para capturar o crear sin pasar antes por otro menú.',
    },
    {
        id: 'espacios',
        badge: 'Organización',
        title: 'Espacios',
        summary: 'Los Espacios agrupan tus tareas, cuadernos, páginas y enlaces por frente de trabajo o proyecto personal.',
        keywords: 'espacios areas filtro color crear editar eliminar sin espacio',
        items: [
            {
                label: 'Filtrado global',
                text: 'Selecciona un Espacio en la barra lateral izquierda para filtrar en vivo Tareas, Cuadernos y Enlaces. Pulsa "Todos los espacios" para volver a la vista completa.',
            },
            {
                label: 'Crear o editar',
                text: 'Usa el botón + junto al encabezado "Espacios" para crear uno nuevo con color identificador. Al pasar el cursor sobre un Espacio existente, pulsa el icono de lápiz para renombrarlo o cambiar su color.',
            },
            {
                label: 'Eliminación segura',
                text: 'Dentro del modal de edición de un Espacio aparece el botón rojo "Eliminar". Al confirmar, el Espacio se borra pero todos sus cuadernos, páginas, tareas y enlaces se conservan intactos en "Sin espacio".',
            },
        ],
        tip: 'Mantén entre 4 y 8 Espacios claros (por ejemplo: Web WP, Servidores/NOC, Clientes, IA/Interno) para evitar ruido en los filtros.',
    },
    {
        id: 'cuadernos',
        badge: 'Conocimiento',
        title: 'Cuadernos y Editor por bloques',
        summary: 'Gestiona documentación estructurada en un árbol vertical desplegable con un editor visual por bloques estilo Notion.',
        keywords: 'cuadernos paginas arbol editor bloques checklist encabezado lista codigo cita tabla separador mover drag drop fijadas backlinks',
        items: [
            {
                label: 'Árbol vertical por Espacio',
                text: 'En "Todos los espacios" los cuadernos se agrupan bajo el encabezado de su Espacio. El estado expandido o colapsado de cada cuaderno se guarda automáticamente en tu navegador.',
            },
            {
                label: 'Acceso directo y páginas sueltas',
                text: 'Las páginas marcadas con ★ Fijar aparecen en el bloque superior "Fijadas". Las páginas sin cuaderno asignado se agrupan al final en "Páginas sueltas".',
            },
            {
                label: 'Creación inline y organización',
                text: 'Pulsa "+ Nueva página" dentro de cualquier cuaderno vacío o al pie de su lista. También puedes arrastrar páginas entre cuadernos (o hacia Páginas sueltas) y arrastrar cuadernos entre encabezados de Espacio.',
            },
            {
                label: 'Breadcrumb y menú Mover',
                text: 'En la cabecera del editor, pulsa la ruta del Espacio/Cuaderno o el botón "Mover" para abrir un buscador flotante y reubicar la página en un solo clic.',
            },
            {
                label: 'Herramientas del editor en español',
                text: 'Pulsa + dentro del lienzo para insertar bloques: Encabezado, Lista con viñetas, Lista numerada, Lista de verificación, Código, Cita, Tabla y Separador. Los cambios se autoguardan tras ~800 ms de inactividad.',
            },
            {
                label: 'Checklists heredados y enlaces internos',
                text: 'Los checklists creados con versiones anteriores se convierten automáticamente al formato unificado de lista de verificación para no perder datos. El pie de página muestra las referencias (backlinks) de otras páginas.',
            },
        ],
        tip: 'Usa el buscador superior del árbol para encontrar al instante coincidencias tanto por título de cuaderno como dentro del contenido de las páginas.',
    },
    {
        id: 'notas-rapidas',
        badge: 'Captura',
        title: 'Notas Rápidas',
        summary: 'Buzón sin fricción para volcar ideas, snippets, comandos o recordatorios al instante y clasificarlos después.',
        keywords: 'notas rapidas captura inbox ctrl enter asignar clasificar',
        items: [
            {
                label: 'Captura instantánea',
                text: 'Escribe directamente en la caja superior sin necesidad de elegir Espacio ni Cuaderno. Si dejas el título vacío, se genera automáticamente con la primera línea o la fecha/hora actual.',
            },
            {
                label: 'Atajo de teclado',
                text: 'Pulsa Ctrl + Enter (o Cmd + Enter en Mac) dentro del título o contenido para guardar la nota rápida sin tocar el ratón.',
            },
            {
                label: 'Clasificación posterior',
                text: 'Desde cada tarjeta puedes editar el contenido o pulsar "Asignar" para elegir un Espacio y un Cuaderno opcional, moviéndola al módulo Cuadernos y actualizando el contador del menú lateral.',
            },
        ],
        tip: 'Las Notas Rápidas no se mezclan con el árbol de Cuadernos hasta que las clasificas, manteniendo tu base de conocimiento ordenada.',
    },
    {
        id: 'tareas',
        badge: 'Ejecución',
        title: 'Tareas (Tabla Operativa)',
        summary: 'Gestiona tu agenda diaria en una Tabla Operativa agrupada por fecha límite con trazabilidad de Tareas Imprevistas (TI), triaje rápido y temporizador de enfoque.',
        keywords: 'tareas tabla operativa estados bandeja pendiente progreso espera revision terminada imprevistos ti pomodoro temporizador enfoque sonido triaje',
        items: [
            {
                label: 'Seis estados unificados',
                text: 'Cada tarea avanza entre Bandeja de entrada, Pendiente, En progreso, En espera, Requiere revisión y Terminada.',
            },
            {
                label: 'KPIs clicables e Impacto TI',
                text: 'La franja superior resume cantidad y porcentaje por estado, distinguiendo Terminadas planificadas, ⚡ TI activas (ámbar) y TI Terminadas (cian). Haz clic en cualquier tarjeta para filtrar al instante. El indicador "Impacto TI" calcula el % de tareas imprevistas y el tiempo enfocado invertido en ellas.',
            },
            {
                label: 'Agrupación por fecha y edición inline',
                text: 'Filtra por Hoy, Próximos 7 días, Todas o Sin fecha, activa "Solo TI" o "Mostrar terminadas". Usa la fila fija superior para crear tareas rápido con Enter. En cada fila puedes ciclar prioridad, marcar ⚡ TI, cambiar fecha, estado o espacio, pulsar el título para abrir detalles o ▶ para cargarla en el temporizador.',
            },
            {
                label: 'Panel auxiliar: Carga por Espacio y Triaje',
                text: 'El panel derecho colapsable incluye el gráfico de barras "Carga por Espacio" (clic en una barra para filtrar) y la bandeja "Sin espacio / Bandeja" para asignar espacio, fecha límite o pasar tareas a Pendiente en un clic.',
            },
            {
                label: 'Temporizador de Enfoque ajustable',
                text: 'Usa presets (15m, 25m, 45m, 60m), minutos libres (1–180) o descansos (5m / 10m). Persiste entre módulos con una píldora en la barra superior y contador en la pestaña del navegador. Al iniciar puede pasar la tarea a En progreso; al completar reproduce una campana (Web Audio), envía notificación y suma automáticamente los minutos enfocados a la tarea.',
            },
        ],
        tip: 'Colapsa el panel auxiliar con "Ocultar panel" cuando necesites máxima anchura para revisar tu tabla diaria.',
    },
    {
        id: 'enlaces',
        badge: 'Recursos',
        title: 'Enlaces y Vista Rápida',
        summary: 'Centraliza tus accesos a Gemini, NotebookLM, Drive, paneles WordPress, servidores y repositorios.',
        keywords: 'enlaces directorio drawer panel lateral vista rapida copiar url abrir herramienta',
        items: [
            {
                label: 'Directorio completo',
                text: 'El módulo "Enlaces" del menú lateral muestra una cuadrícula filtrable por herramienta, Espacio y búsqueda de texto, con botones para abrir, copiar URL, editar y eliminar.',
            },
            {
                label: 'Panel lateral de Vista Rápida',
                text: 'El botón "Enlaces" de la esquina superior derecha abre un panel deslizante sobre cualquier vista activa (incluso mientras escribes en un cuaderno o revisas el Kanban).',
            },
            {
                label: 'Gestión sincronizada desde el panel',
                text: 'Dentro del drawer puedes buscar en tiempo real, filtrar por Espacio, copiar la URL, abrir en pestaña nueva, agregar nuevos enlaces, editar o eliminar. Cualquier cambio sincroniza automáticamente la vista principal de Enlaces.',
            },
        ],
        tip: 'Cierra el panel lateral rápidamente pulsando la tecla Escape o haciendo clic fuera del drawer.',
    },
    {
        id: 'texto',
        badge: 'Interfaz',
        title: 'Ajuste de texto y atajos',
        summary: 'Personaliza la densidad tipográfica de lectura y aprovecha los atajos del entorno.',
        keywords: 'texto fuente tamano escala compacto normal grande a- a a+ atajos teclado escape sidebar',
        items: [
            {
                label: 'Selector A- / A / A+',
                text: 'Ubicado en la barra superior derecha, ajusta la tipografía en tres niveles: Compacto (sm), Normal (md) y Grande (lg). Escala de forma armónica tanto la interfaz como el contenido del editor por bloques.',
            },
            {
                label: 'Persistencia local',
                text: 'Tu preferencia de tamaño de texto se guarda en localStorage (sb_font_scale) y se aplica antes de pintar la página para evitar parpadeos al recargar.',
            },
            {
                label: 'Atajos principales',
                text: 'Ctrl + Enter guarda una Nota Rápida al instante. Escape cierra modales, el menú flotante Mover y el panel lateral de Enlaces rápidos. El icono junto al título colapsa o despliega la barra lateral.',
            },
        ],
        tip: 'Si trabajas en pantallas pequeñas o en sesiones largas de lectura en Cuadernos, cambia a "Grande" (A+) y colapsa la barra lateral izquierda.',
    },
    {
        id: 'boveda',
        badge: 'Seguridad',
        title: 'Bóveda de Contraseñas',
        summary: 'Almacena usuarios, contraseñas, URLs y notas sensibles con cifrado real de conocimiento cero en el navegador (Web Crypto API).',
        keywords: 'boveda contraseñas vault maestra pbkdf2 aes-gcm cifrado conocimiento cero bloqueo automatico portapapeles generador',
        items: [
            {
                label: 'Configuración inicial y Contraseña Maestra',
                text: 'La primera vez que abres la Bóveda creas tu Contraseña Maestra (mínimo 8 caracteres, ideal 14+). Se verifica cifrando una cadena testigo con PBKDF2 (SHA-256, 250,000 iteraciones) + AES-256-GCM. Si la olvidas no existe recuperación posible.',
            },
            {
                label: 'Cifrado local de conocimiento cero',
                text: 'La Contraseña Maestra y la clave derivada viven únicamente en la memoria RAM de la pestaña mientras está desbloqueada. Nunca se envían al servidor ni se guardan en localStorage, sessionStorage o MySQL; la base de datos solo almacena datos cifrados con un IV único por registro.',
            },
            {
                label: 'Requisito de contexto seguro',
                text: 'Web Crypto API requiere HTTPS (por ejemplo https://sb.test en Laragon o tu dominio con SSL en Hostinger) o localhost. Si accedes por HTTP sin cifrado, la Bóveda muestra un aviso preventivo.',
            },
            {
                label: 'Bloqueo automático y portapapeles',
                text: 'La Bóveda se bloquea automáticamente tras 5 minutos de inactividad o al pulsar "Bloquear". Al copiar una contraseña, se intenta limpiar del portapapeles automáticamente pasados 30 segundos si la pestaña sigue activa.',
            },
            {
                label: 'Generador de contraseñas y Espacios',
                text: 'El modal de creación/edición incluye un generador criptográfico (longitud 12–32, mayúsculas, minúsculas, números y símbolos) y permite asociar cada credencial a un Espacio para filtrarla desde el menú lateral.',
            },
        ],
        tip: 'Usa una frase de paso larga y única como Contraseña Maestra, y pulsa "Bloquear" cuando termines de consultar tus accesos en un equipo compartido.',
    },
];

const DOCS_CHANGELOG = [
    {
        version: 'Tareas Ops',
        date: 'Diciembre 2026',
        title: 'Tabla Operativa de Tareas, Tareas Imprevistas (TI), Triaje y Temporizador de Enfoque',
        highlights: [
            'Migración SQL idempotente (database/migration_tasks_ops.sql) unificando 6 estados (inbox, pending, in_progress, waiting, review, done), is_unplanned (TI) y focus_minutes.',
            'Reemplazado el tablero Kanban por la Tabla Operativa agrupada por fecha límite con KPIs clicables, Impacto TI, fila fija de creación rápida y edición inline sin modales.',
            'Añadido panel auxiliar colapsable con Temporizador de Enfoque (Web Audio, notificaciones, persistencia global y registro automático de focus_minutes), gráfico de Carga por Espacio y bandeja de triaje.',
        ],
    },
    {
        version: 'Dashboard',
        date: 'Diciembre 2026',
        title: 'Dashboard inicial con KPIs, Índice de organización y gráficos Chart.js',
        highlights: [
            'Nuevo endpoint agregado api/dashboard.php (protegido con sesión y compatible con filtro ?area_id=...) sin cambios en el esquema SQL ni exposición de secretos de la Bóveda.',
            'Establecido Dashboard como vista inicial por defecto con 5 KPIs clicables, dona de Tareas por estado y barras horizontales de Cuadernos por Espacio (Chart.js v4).',
            'Añadidos bloque Salud del Segundo Cerebro (Índice de organización %), listas de Últimas páginas editadas / Páginas fijadas ★ y acciones rápidas.',
        ],
    },
    {
        version: 'Bóveda',
        date: 'Diciembre 2026',
        title: 'Bóveda de Contraseñas con cifrado Zero-Knowledge',
        highlights: [
            'Nuevo módulo Bóveda protegido con Contraseña Maestra y cifrado en cliente mediante Web Crypto API (PBKDF2 SHA-256 250,000 iteraciones + AES-256-GCM).',
            'Añadidas tablas vault_meta y vault_items (solo ciphertext e IV) con API REST api/vault.php protegida con sesión.',
            'Incorporados bloqueo automático tras 5 minutos de inactividad, botón Bloquear, limpieza de portapapeles a los 30 s, filtro por Espacio y generador de contraseñas (12–32 caracteres).',
        ],
    },
    {
        version: 'Bloque 1',
        date: 'Diciembre 2026',
        title: 'Escala de texto, Vista Rápida de Enlaces, Guía de uso y Editor.js en español',
        highlights: [
            'Eliminada la duplicación del bloque checklist en Editor.js (unificado en @editorjs/list v2 con migración automática de bloques antiguos).',
            'Traducidos al español los títulos del menú + y las acciones principales de Editor.js (Encabezado, Lista con viñetas, Lista numerada, Lista de verificación, Código, Cita, Tabla, Separador).',
            'Añadido selector de tamaño de texto en 3 niveles (A- / A / A+) persistido en localStorage y aplicado tanto a la UI como al lienzo del editor.',
            'Incorporado panel lateral derecho de Vista Rápida de Enlaces accesible desde cualquier módulo con creación, edición, eliminación y sincronización automática.',
            'Creado el módulo Guía de uso (docs.js) con buscador, índice de secciones e historial de cambios vivo.',
        ],
    },
    {
        version: 'Espacios',
        date: 'Diciembre 2026',
        title: 'Renombrado a Espacios y eliminación segura',
        highlights: [
            'Actualizada toda la interfaz visible de "Áreas" a "Espacios" conservando compatibilidad interna.',
            'Añadida eliminación segura de Espacios mediante transacción PDO que preserva cuadernos, páginas, tareas y enlaces en "Sin espacio".',
        ],
    },
    {
        version: 'Cuadernos',
        date: 'Diciembre 2026',
        title: 'Árbol vertical desplegable, menú Mover y Drag & Drop',
        highlights: [
            'Reemplazada la barra horizontal por un árbol vertical agrupado por Espacio con bloques Fijadas y Páginas sueltas.',
            'Añadidos creación inline (+ Nueva página), breadcrumb con buscador flotante Mover y arrastrar y soltar de páginas y cuadernos.',
            'Resueltas condiciones de carrera concurrentes en la API de notas y sanitización de bloques vacíos en Editor.js.',
        ],
    },
    {
        version: 'Base MVP',
        date: 'Diciembre 2026',
        title: 'Arquitectura inicial, Kanban, Notas Rápidas, Enlaces y seguridad',
        highlights: [
            'Implementados módulos de Tareas (Kanban 5 columnas), Notas Rápidas (Ctrl + Enter), Directorio de Enlaces y Cuadernos con Editor.js.',
            'Añadida autenticación por sesión segura, protección CSRF, reglas .htaccess para Hostinger y versionado de módulos ES.',
        ],
    },
];

export function initDocsModule() {
    const state = {
        searchQuery: '',
        activeSectionId: DOCS_SECTIONS[0].id,
        initialized: false,
    };

    const dom = {
        searchInput: document.getElementById('docsSearchInput'),
        toc: document.getElementById('docsToc'),
        content: document.getElementById('docsContent'),
        contentPane: document.querySelector('#view-docs .docs-content-pane'),
    };

    function sectionMatches(section, needle) {
        if (!needle) {
            return true;
        }
        const haystack = [
            section.badge,
            section.title,
            section.summary,
            section.keywords,
            section.tip,
            ...section.items.map((item) => `${item.label} ${item.text}`),
        ]
            .join(' ')
            .toLowerCase();
        return haystack.includes(needle);
    }

    function changelogMatches(entry, needle) {
        if (!needle) {
            return true;
        }
        const haystack = [entry.version, entry.date, entry.title, ...entry.highlights]
            .join(' ')
            .toLowerCase();
        return haystack.includes(needle);
    }

    function setActiveTocLink(sectionId) {
        state.activeSectionId = sectionId;
        dom.toc.querySelectorAll('.docs-toc-link').forEach((btn) => {
            btn.classList.toggle('is-active', btn.dataset.docTarget === sectionId);
        });
    }

    function scrollToSection(sectionId) {
        const targetEl = document.getElementById(`doc-section-${sectionId}`);
        if (!targetEl) {
            return;
        }
        setActiveTocLink(sectionId);
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function render() {
        const needle = state.searchQuery.trim().toLowerCase();
        const filteredSections = DOCS_SECTIONS.filter((sec) => sectionMatches(sec, needle));
        const filteredChangelog = DOCS_CHANGELOG.filter((entry) => changelogMatches(entry, needle));

        dom.toc.innerHTML = '';

        const sectionsGroupLabel = document.createElement('div');
        sectionsGroupLabel.className = 'docs-toc-label';
        sectionsGroupLabel.textContent = 'Módulos y funciones';
        dom.toc.appendChild(sectionsGroupLabel);

        filteredSections.forEach((section) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'docs-toc-link';
            if (state.activeSectionId === section.id) {
                btn.classList.add('is-active');
            }
            btn.dataset.docTarget = section.id;
            btn.textContent = section.title;
            btn.addEventListener('click', () => scrollToSection(section.id));
            dom.toc.appendChild(btn);
        });

        if (filteredChangelog.length > 0) {
            const chgLabel = document.createElement('div');
            chgLabel.className = 'docs-toc-label docs-toc-label--spaced';
            chgLabel.textContent = 'Historial';
            dom.toc.appendChild(chgLabel);

            const chgBtn = document.createElement('button');
            chgBtn.type = 'button';
            chgBtn.className = 'docs-toc-link';
            if (state.activeSectionId === 'changelog') {
                chgBtn.classList.add('is-active');
            }
            chgBtn.dataset.docTarget = 'changelog';
            chgBtn.textContent = 'Novedades / Changelog';
            chgBtn.addEventListener('click', () => scrollToSection('changelog'));
            dom.toc.appendChild(chgBtn);
        }

        if (filteredSections.length === 0 && filteredChangelog.length === 0) {
            dom.content.innerHTML = `
                <div class="docs-empty-state">
                    <h2>Sin resultados en la guía</h2>
                    <p>No se encontraron secciones ni cambios que coincidan con "${escapeHtml(state.searchQuery.trim())}".</p>
                </div>
            `;
            return;
        }

        const sectionsHtml = filteredSections
            .map((section) => {
                const itemsHtml = section.items
                    .map(
                        (item) => `
                        <li class="docs-item">
                            <strong>${escapeHtml(item.label)}:</strong>
                            <span>${escapeHtml(item.text)}</span>
                        </li>
                    `
                    )
                    .join('');

                return `
                    <article class="docs-section-card" id="doc-section-${escapeHtml(section.id)}">
                        <div class="docs-section-meta">
                            <span class="docs-badge">${escapeHtml(section.badge)}</span>
                        </div>
                        <h2 class="docs-section-title">${escapeHtml(section.title)}</h2>
                        <p class="docs-section-summary">${escapeHtml(section.summary)}</p>
                        <ul class="docs-item-list">${itemsHtml}</ul>
                        <div class="docs-tip">
                            <strong>Consejo:</strong> ${escapeHtml(section.tip)}
                        </div>
                    </article>
                `;
            })
            .join('');

        const changelogHtml =
            filteredChangelog.length > 0
                ? `
                <section class="docs-section-card docs-changelog-card" id="doc-section-changelog">
                    <div class="docs-section-meta">
                        <span class="docs-badge docs-badge--accent">Historial vivo</span>
                    </div>
                    <h2 class="docs-section-title">Novedades / Changelog</h2>
                    <p class="docs-section-summary">Registro de mejoras incorporadas en Second Brain. Cada nueva funcionalidad debe documentarse aquí y en su sección correspondiente.</p>
                    <div class="docs-changelog-list">
                        ${filteredChangelog
                            .map(
                                (entry) => `
                                <article class="docs-changelog-item">
                                    <header class="docs-changelog-header">
                                        <span class="docs-version-pill">${escapeHtml(entry.version)}</span>
                                        <span class="docs-changelog-date">${escapeHtml(entry.date)}</span>
                                    </header>
                                    <h3 class="docs-changelog-title">${escapeHtml(entry.title)}</h3>
                                    <ul class="docs-changelog-highlights">
                                        ${entry.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join('')}
                                    </ul>
                                </article>
                            `
                            )
                            .join('')}
                    </div>
                </section>
            `
                : '';

        dom.content.innerHTML = `
            <header class="docs-hero">
                <span class="docs-hero-eyebrow">Centro de Conocimiento · Second Brain</span>
                <h2 class="docs-hero-title">Guía de uso de la plataforma</h2>
                <p class="docs-hero-subtitle">Consulta rápidamente cómo organizar tus Espacios, Cuadernos, Notas Rápidas, Tareas, Enlaces y preferencias de lectura.</p>
            </header>
            ${sectionsHtml}
            ${changelogHtml}
        `;
    }

    function bindEvents() {
        dom.searchInput.addEventListener('input', () => {
            state.searchQuery = dom.searchInput.value;
            render();
        });
    }

    bindEvents();

    return {
        onActivate() {
            if (!state.initialized) {
                state.initialized = true;
                render();
            }
            if (dom.contentPane && !state.searchQuery) {
                dom.contentPane.scrollTop = 0;
            }
        },
    };
}
