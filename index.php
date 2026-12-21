<?php
declare(strict_types=1);

require_once __DIR__ . '/config/auth.php';
requireAuthWeb();

$phpVersion = htmlspecialchars(PHP_VERSION, ENT_QUOTES, 'UTF-8');
$authUser = htmlspecialchars((string) (getAuthenticatedUser() ?? 'admin'), ENT_QUOTES, 'UTF-8');
$cssVersion = (string) (@filemtime(__DIR__ . '/assets/css/app.css') ?: time());
$jsFiles = glob(__DIR__ . '/assets/js/*.js') ?: [];
$jsVersion = (string) ($jsFiles !== [] ? max(array_map(static fn (string $f): int => (int) (@filemtime($f) ?: 0), $jsFiles)) : (@filemtime(__DIR__ . '/assets/js/tasks.js') ?: time()));
?>
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Second Brain — Tareas y Conocimiento</title>
    <script>
        (function () {
            try {
                var s = window.localStorage.getItem('sb_font_scale');
                document.documentElement.dataset.fontScale = (s === 'sm' || s === 'md' || s === 'lg') ? s : 'md';
            } catch (e) {
                document.documentElement.dataset.fontScale = 'md';
            }
        })();
    </script>
    <link rel="stylesheet" href="assets/css/app.css?v=<?= $cssVersion ?>">
</head>
<body>
    <div class="app-shell" id="appShell">
        <div class="sidebar-backdrop" id="sidebarBackdrop"></div>

        <aside class="sidebar" aria-label="Navegación principal">
            <div class="sidebar-inner">
                <div class="brand">
                    <div class="brand-mark">
                        <span class="brand-icon" aria-hidden="true">SB</span>
                        <span>Second Brain</span>
                    </div>
                </div>

                <nav class="sidebar-section" aria-label="Módulos">
                    <span class="sidebar-label">Módulos</span>
                    <button type="button" class="nav-item is-active" data-module="dashboard">
                        <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <rect x="3" y="3" width="7" height="7" rx="1.5"></rect>
                            <rect x="14" y="3" width="7" height="7" rx="1.5"></rect>
                            <rect x="3" y="14" width="7" height="7" rx="1.5"></rect>
                            <rect x="14" y="14" width="7" height="7" rx="1.5"></rect>
                        </svg>
                        <span>Dashboard</span>
                    </button>
                    <button type="button" class="nav-item" data-module="tasks">
                        <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <rect x="3" y="4" width="18" height="16" rx="2"></rect>
                            <path d="M9 4v16M15 4v16"></path>
                        </svg>
                        <span>Tareas</span>
                    </button>
                    <button type="button" class="nav-item" data-module="notes">
                        <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
                            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
                        </svg>
                        <span>Cuadernos</span>
                    </button>
                    <button type="button" class="nav-item" data-module="quick-notes">
                        <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"></path>
                        </svg>
                        <span>Notas Rápidas</span>
                        <span class="nav-count" id="quickNotesCount" hidden>0</span>
                    </button>
                    <button type="button" class="nav-item" data-module="links">
                        <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
                            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
                        </svg>
                        <span>Enlaces</span>
                    </button>
                    <button type="button" class="nav-item" data-module="vault">
                        <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                            <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                        </svg>
                        <span>Bóveda</span>
                    </button>
                    <button type="button" class="nav-item" data-module="docs">
                        <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="12" cy="12" r="10"></circle>
                            <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path>
                            <line x1="12" y1="17" x2="12.01" y2="17"></line>
                        </svg>
                        <span>Guía de uso</span>
                    </button>
                </nav>

                <section class="sidebar-section sidebar-section--scroll" aria-label="Filtros por Espacio">
                    <div class="sidebar-label-row">
                        <span class="sidebar-label">Espacios</span>
                        <button type="button" class="sidebar-add-btn" id="newAreaBtn" title="Nuevo espacio" aria-label="Nuevo espacio">+</button>
                    </div>
                    <button type="button" class="area-filter-btn is-active" id="allAreasBtn">
                        <span class="area-dot" style="background-color: #6366f1;"></span>
                        <span class="area-name">Todos los espacios</span>
                    </button>
                    <div id="areaFilters"></div>
                </section>

                <footer class="sidebar-footer">
                    <div class="sidebar-footer-meta">
                        <span><?= $authUser ?></span>
                        <span class="sidebar-footer-sep">·</span>
                        <span>PHP <?= $phpVersion ?></span>
                    </div>
                    <a href="logout.php" class="logout-link">Cerrar sesión</a>
                </footer>
            </div>
        </aside>

        <div class="main-workspace">
            <header class="topbar">
                <div class="topbar-left">
                    <button type="button" class="icon-btn" id="sidebarToggleBtn" title="Mostrar u ocultar barra lateral" aria-label="Mostrar u ocultar barra lateral">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <rect x="3" y="3" width="18" height="18" rx="2"></rect>
                            <path d="M9 3v18"></path>
                        </svg>
                    </button>
                    <h1 class="view-title" id="viewTitle">Dashboard</h1>
                    <span class="active-count-badge" id="activeTasksCount" hidden>0 tareas activas</span>
                    <div class="area-active-chip" id="activeAreaChip" hidden></div>
                </div>

                <div class="topbar-right">
                    <div class="topbar-actions" id="topbarTasksActions" hidden>
                        <button type="button" class="btn-secondary btn-sm" id="tasksAuxPanelToggleBtn" aria-expanded="true" aria-controls="tasksAuxPanel">Ocultar panel</button>
                        <button type="button" class="btn-primary" id="newTaskBtn">+ Nueva tarea</button>
                    </div>

                    <div class="topbar-global-controls">
                        <button type="button" class="topbar-timer-pill" id="topbarTimerPill" title="Ir al temporizador de enfoque" hidden>
                            <span class="timer-pill-dot" aria-hidden="true"></span>
                            <span class="timer-pill-time" id="topbarTimerPillTime">25:00</span>
                            <span class="timer-pill-label" id="topbarTimerPillLabel">Enfoque</span>
                        </button>
                        <div class="font-scale-control" id="fontScaleControl" role="group" aria-label="Tamaño de texto">
                            <button type="button" class="font-scale-btn" data-font-scale="sm" title="Texto compacto" aria-label="Texto compacto" aria-pressed="false">A-</button>
                            <button type="button" class="font-scale-btn is-active" data-font-scale="md" title="Texto normal" aria-label="Texto normal" aria-pressed="true">A</button>
                            <button type="button" class="font-scale-btn" data-font-scale="lg" title="Texto grande" aria-label="Texto grande" aria-pressed="false">A+</button>
                        </div>
                        <button type="button" class="btn-secondary btn-sm topbar-quick-links-btn" id="quickLinksToggleBtn" title="Vista rápida de enlaces" aria-haspopup="dialog" aria-expanded="false" aria-controls="quickLinksDrawer">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
                                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
                            </svg>
                            <span>Enlaces</span>
                        </button>
                    </div>
                </div>
            </header>

            <section class="module-view" id="view-dashboard">
                <div class="dashboard-workspace" id="dashboardWorkspace">
                    <div class="dashboard-scroll">
                        <div class="dashboard-container">
                            <div class="dashboard-header">
                                <div class="dashboard-header-info">
                                    <span class="dashboard-eyebrow">Resumen ejecutivo</span>
                                    <p class="dashboard-scope" id="dashScopeLabel">Vista global · Todos los espacios</p>
                                </div>
                                <div class="dashboard-quick-actions" aria-label="Acciones rápidas">
                                    <button type="button" class="btn-primary btn-sm" id="dashQuickTaskBtn">+ Tarea</button>
                                    <button type="button" class="btn-secondary btn-sm" id="dashQuickNoteBtn">+ Nota rápida</button>
                                    <button type="button" class="btn-secondary btn-sm" id="dashQuickNotebookBtn">+ Cuaderno</button>
                                    <button type="button" class="btn-secondary btn-sm" id="dashQuickLinkBtn">+ Enlace</button>
                                    <button type="button" class="btn-secondary btn-sm" id="dashRefreshBtn">Actualizar</button>
                                </div>
                            </div>

                            <div class="dashboard-kpi-grid" id="dashKpiGrid">
                                <button type="button" class="dashboard-kpi-card" data-dash-nav="tasks">
                                    <span class="kpi-label">Tareas</span>
                                    <strong class="kpi-value" id="dashKpiTasksTotal">0</strong>
                                    <span class="kpi-meta" id="dashKpiTasksMeta">0% completadas · 0 activas</span>
                                </button>
                                <button type="button" class="dashboard-kpi-card" data-dash-nav="notes">
                                    <span class="kpi-label">Cuadernos</span>
                                    <strong class="kpi-value" id="dashKpiNotebooksTotal">0</strong>
                                    <span class="kpi-meta" id="dashKpiNotebooksMeta">0 páginas</span>
                                </button>
                                <button type="button" class="dashboard-kpi-card" data-dash-nav="quick-notes">
                                    <span class="kpi-label">Notas Rápidas</span>
                                    <strong class="kpi-value" id="dashKpiQuickTotal">0</strong>
                                    <span class="kpi-meta" id="dashKpiQuickMeta">Sin clasificar</span>
                                </button>
                                <button type="button" class="dashboard-kpi-card" data-dash-nav="links">
                                    <span class="kpi-label">Enlaces</span>
                                    <strong class="kpi-value" id="dashKpiLinksTotal">0</strong>
                                    <span class="kpi-meta" id="dashKpiLinksMeta">Recursos guardados</span>
                                </button>
                                <button type="button" class="dashboard-kpi-card" data-dash-nav="vault">
                                    <span class="kpi-label">Bóveda</span>
                                    <strong class="kpi-value" id="dashKpiVaultTotal">0</strong>
                                    <span class="kpi-meta" id="dashKpiVaultMeta">Sin configurar</span>
                                </button>
                            </div>

                            <div class="dashboard-charts-grid">
                                <article class="dashboard-card">
                                    <header class="dashboard-card-header">
                                        <h2>Tareas por estado</h2>
                                        <span class="dashboard-card-sub" id="dashTasksChartSub">Distribución actual</span>
                                    </header>
                                    <div class="dashboard-chart-wrap">
                                        <canvas id="dashTasksChart"></canvas>
                                        <div class="dashboard-chart-empty" id="dashTasksChartEmpty" hidden>No hay tareas en esta vista.</div>
                                    </div>
                                </article>

                                <article class="dashboard-card">
                                    <header class="dashboard-card-header">
                                        <h2>Cuadernos por Espacio</h2>
                                        <span class="dashboard-card-sub" id="dashNotebooksChartSub">Páginas en tooltip</span>
                                    </header>
                                    <div class="dashboard-chart-wrap">
                                        <canvas id="dashNotebooksChart"></canvas>
                                        <div class="dashboard-chart-empty" id="dashNotebooksChartEmpty" hidden>No hay cuadernos ni páginas en esta vista.</div>
                                    </div>
                                </article>
                            </div>

                            <article class="dashboard-card dashboard-health-card">
                                <header class="dashboard-card-header">
                                    <div>
                                        <h2>Salud del Segundo Cerebro</h2>
                                        <span class="dashboard-card-sub" id="dashHealthSub">Índice de organización de tus registros</span>
                                    </div>
                                    <strong class="dashboard-org-score" id="dashOrgScore">100%</strong>
                                </header>
                                <div class="dashboard-health-track">
                                    <div class="dashboard-health-bar" id="dashOrgBar" style="width: 100%;"></div>
                                </div>
                                <div class="dashboard-health-list" id="dashHealthList"></div>
                            </article>

                            <div class="dashboard-lists-grid">
                                <article class="dashboard-card">
                                    <header class="dashboard-card-header">
                                        <h2>Últimas páginas editadas</h2>
                                        <button type="button" class="dashboard-card-link" data-dash-nav="notes">Ver cuadernos</button>
                                    </header>
                                    <div class="dashboard-pages-list" id="dashRecentPagesList"></div>
                                </article>

                                <article class="dashboard-card">
                                    <header class="dashboard-card-header">
                                        <h2>Páginas fijadas ★</h2>
                                        <button type="button" class="dashboard-card-link" data-dash-nav="notes">Ver cuadernos</button>
                                    </header>
                                    <div class="dashboard-pages-list" id="dashPinnedPagesList"></div>
                                </article>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <main class="module-view" id="view-tasks" hidden>
                <div class="tasks-ops-workspace" id="tasksOpsWorkspace">
                    <div class="tasks-kpi-strip" id="tasksKpiStrip">
                        <button type="button" class="tasks-kpi-card is-active" data-kpi-filter="all">
                            <span class="tkpi-label">Total</span>
                            <strong class="tkpi-value" data-kpi-val="all">0</strong>
                            <span class="tkpi-pct" data-kpi-pct="all">100%</span>
                        </button>
                        <button type="button" class="tasks-kpi-card" data-kpi-filter="inbox">
                            <span class="tkpi-label">Bandeja</span>
                            <strong class="tkpi-value" data-kpi-val="inbox">0</strong>
                            <span class="tkpi-pct" data-kpi-pct="inbox">0%</span>
                        </button>
                        <button type="button" class="tasks-kpi-card" data-kpi-filter="pending">
                            <span class="tkpi-label">Pendientes</span>
                            <strong class="tkpi-value" data-kpi-val="pending">0</strong>
                            <span class="tkpi-pct" data-kpi-pct="pending">0%</span>
                        </button>
                        <button type="button" class="tasks-kpi-card" data-kpi-filter="in_progress">
                            <span class="tkpi-label">En progreso</span>
                            <strong class="tkpi-value" data-kpi-val="in_progress">0</strong>
                            <span class="tkpi-pct" data-kpi-pct="in_progress">0%</span>
                        </button>
                        <button type="button" class="tasks-kpi-card" data-kpi-filter="waiting">
                            <span class="tkpi-label">En espera</span>
                            <strong class="tkpi-value" data-kpi-val="waiting">0</strong>
                            <span class="tkpi-pct" data-kpi-pct="waiting">0%</span>
                        </button>
                        <button type="button" class="tasks-kpi-card" data-kpi-filter="review">
                            <span class="tkpi-label">Revisión</span>
                            <strong class="tkpi-value" data-kpi-val="review">0</strong>
                            <span class="tkpi-pct" data-kpi-pct="review">0%</span>
                        </button>
                        <button type="button" class="tasks-kpi-card tasks-kpi-card--done" data-kpi-filter="done_planned">
                            <span class="tkpi-label">Terminadas</span>
                            <strong class="tkpi-value" data-kpi-val="done_planned">0</strong>
                            <span class="tkpi-pct" data-kpi-pct="done_planned">0%</span>
                        </button>
                        <button type="button" class="tasks-kpi-card tasks-kpi-card--ti-active" data-kpi-filter="ti_active">
                            <span class="tkpi-label">⚡ TI activas</span>
                            <strong class="tkpi-value" data-kpi-val="ti_active">0</strong>
                            <span class="tkpi-pct" data-kpi-pct="ti_active">0%</span>
                        </button>
                        <button type="button" class="tasks-kpi-card tasks-kpi-card--ti-done" data-kpi-filter="ti_done">
                            <span class="tkpi-label">TI Terminadas</span>
                            <strong class="tkpi-value" data-kpi-val="ti_done">0</strong>
                            <span class="tkpi-pct" data-kpi-pct="ti_done">0%</span>
                        </button>
                        <div class="tasks-ti-impact" id="tasksTiImpact" title="Porcentaje y minutos invertidos en Tareas Imprevistas">
                            <span class="ti-impact-label">Impacto TI</span>
                            <strong class="ti-impact-value" id="tasksTiImpactPct">0%</strong>
                            <span class="ti-impact-mins" id="tasksTiImpactMins">0m enfocados</span>
                        </div>
                    </div>

                    <div class="tasks-ops-layout" id="tasksOpsLayout">
                        <div class="tasks-table-column">
                            <div class="tasks-filters-bar">
                                <div class="tasks-timeframe-group" id="tasksTimeframeGroup" role="group" aria-label="Enfoque temporal">
                                    <button type="button" class="filter-pill" data-timeframe="today">Hoy</button>
                                    <button type="button" class="filter-pill" data-timeframe="week7">Próximos 7 días</button>
                                    <button type="button" class="filter-pill is-active" data-timeframe="all">Todas</button>
                                    <button type="button" class="filter-pill" data-timeframe="nodate">Sin fecha</button>
                                </div>
                                <button type="button" class="tasks-ti-filter-btn" id="tasksOnlyTiBtn" aria-pressed="false">⚡ Solo TI</button>
                                <input type="search" id="tasksSearchInput" class="tasks-search-input" placeholder="Buscar tarea..." aria-label="Buscar tarea">
                                <div class="priority-filter-group" id="priorityFilterGroup" role="group" aria-label="Filtrar por prioridad">
                                    <button type="button" class="filter-pill is-active" data-priority="">Todas</button>
                                    <button type="button" class="filter-pill" data-priority="high">Alta</button>
                                    <button type="button" class="filter-pill" data-priority="medium">Media</button>
                                    <button type="button" class="filter-pill" data-priority="low">Baja</button>
                                </div>
                                <label class="tasks-show-done-label">
                                    <input type="checkbox" id="tasksShowDoneToggle">
                                    <span>Mostrar terminadas</span>
                                </label>
                            </div>

                            <form class="tasks-quick-add" id="taskQuickAddForm" autocomplete="off">
                                <input type="text" id="quickAddTitle" class="quick-add-title" maxlength="255" placeholder="Añadir tarea rápida y pulsar Enter..." aria-label="Título de nueva tarea" required>
                                <button type="button" class="quick-add-ti-btn" id="quickAddTiBtn" title="Marcar como Tarea Imprevista (TI)" aria-pressed="false">⚡ TI</button>
                                <input type="date" id="quickAddDueDate" class="quick-add-date" aria-label="Fecha límite">
                                <select id="quickAddPriority" class="quick-add-select" aria-label="Prioridad">
                                    <option value="high">Alta</option>
                                    <option value="medium" selected>Media</option>
                                    <option value="low">Baja</option>
                                </select>
                                <select id="quickAddStatus" class="quick-add-select" aria-label="Estado">
                                    <option value="inbox">Bandeja</option>
                                    <option value="pending" selected>Pendiente</option>
                                    <option value="in_progress">En progreso</option>
                                    <option value="waiting">En espera</option>
                                    <option value="review">Revisión</option>
                                    <option value="done">Terminada</option>
                                </select>
                                <select id="quickAddArea" class="quick-add-select" aria-label="Espacio">
                                    <option value="">Sin espacio</option>
                                </select>
                                <button type="submit" class="btn-primary btn-sm quick-add-submit" title="Crear tarea" aria-label="Crear tarea">+</button>
                            </form>

                            <div class="tasks-table-scroll">
                                <div class="tasks-table-head" aria-hidden="true">
                                    <span>Prio</span>
                                    <span>TI</span>
                                    <span>Tarea</span>
                                    <span>Fecha límite</span>
                                    <span>Estado</span>
                                    <span>Espacio</span>
                                    <span>Enfoque</span>
                                </div>
                                <div class="tasks-table-groups" id="tasksTableGroups"></div>
                            </div>
                        </div>

                        <aside class="tasks-aux-panel" id="tasksAuxPanel" aria-label="Panel auxiliar de tareas">
                            <section class="aux-card timer-dock" id="focusTimerDock">
                                <header class="aux-card-header">
                                    <h2>Temporizador de Enfoque</h2>
                                    <button type="button" class="aux-link-btn" id="timerClearTaskBtn" hidden>Quitar tarea</button>
                                </header>
                                <div class="timer-task-label" id="timerTaskLabel">Sin tarea vinculada (sesión libre)</div>
                                <div class="timer-display" id="timerDisplay">25:00</div>

                                <div class="timer-mode-tabs" role="group" aria-label="Modo del temporizador">
                                    <button type="button" class="filter-pill is-active" data-timer-mode="focus" data-timer-minutes="25">Enfoque</button>
                                    <button type="button" class="filter-pill" data-timer-mode="break" data-timer-minutes="5">Descanso 5m</button>
                                    <button type="button" class="filter-pill" data-timer-mode="break" data-timer-minutes="10">Descanso 10m</button>
                                </div>

                                <div class="timer-duration-row">
                                    <div class="timer-presets" role="group" aria-label="Duraciones rápidas">
                                        <button type="button" class="timer-preset-btn" data-timer-preset="15">15m</button>
                                        <button type="button" class="timer-preset-btn is-active" data-timer-preset="25">25m</button>
                                        <button type="button" class="timer-preset-btn" data-timer-preset="45">45m</button>
                                        <button type="button" class="timer-preset-btn" data-timer-preset="60">60m</button>
                                    </div>
                                    <label class="timer-custom-label" title="Minutos personalizados (1-180)">
                                        <input type="number" id="timerCustomMinutes" min="1" max="180" value="25" aria-label="Minutos personalizados">
                                        <span>min</span>
                                    </label>
                                </div>

                                <div class="timer-main-actions">
                                    <button type="button" class="btn-primary btn-sm timer-start-btn" id="timerStartPauseBtn">Iniciar</button>
                                    <button type="button" class="btn-secondary btn-sm" id="timerResetBtn">Reiniciar</button>
                                    <button type="button" class="btn-secondary btn-sm" id="timerFinishBtn">Terminar</button>
                                </div>

                                <div class="timer-utility-row">
                                    <button type="button" class="timer-util-btn" id="timerTestSoundBtn">Probar sonido</button>
                                    <button type="button" class="timer-util-btn" id="timerMuteBtn" aria-pressed="false">Sonido activo</button>
                                </div>

                                <label class="timer-auto-check">
                                    <input type="checkbox" id="timerAutoProgressCheck" checked>
                                    <span>Pasar tarea a <strong>En progreso</strong> al iniciar</span>
                                </label>
                            </section>

                            <section class="aux-card" id="tasksSpaceChartCard">
                                <header class="aux-card-header">
                                    <h2>Carga por Espacio</h2>
                                    <span class="aux-card-sub">Clic para filtrar</span>
                                </header>
                                <div class="tasks-space-chart-wrap">
                                    <canvas id="tasksSpaceChart"></canvas>
                                    <div class="dashboard-chart-empty" id="tasksSpaceChartEmpty" hidden>Sin tareas para graficar.</div>
                                </div>
                            </section>

                            <section class="aux-card" id="tasksTriageCard">
                                <header class="aux-card-header">
                                    <h2>Sin espacio / Bandeja</h2>
                                    <span class="active-count-badge" id="tasksTriageCount">0</span>
                                </header>
                                <div class="triage-list" id="tasksTriageList"></div>
                            </section>
                        </aside>
                    </div>
                </div>
            </main>

            <section class="module-view" id="view-notes" hidden>
                <div class="notes-workspace" id="notesWorkspace">
                    <aside class="notes-list-pane" aria-label="Explorador de cuadernos">
                        <div class="notes-tree-toolbar">
                            <input type="search" id="noteSearchInput" class="notes-search-input" placeholder="Buscar cuaderno o página..." aria-label="Buscar cuaderno o página">
                            <button type="button" class="btn-primary btn-sm" id="newNotebookBtn">+ Cuaderno</button>
                        </div>
                        <div class="notebooks-tree" id="notebooksTree" role="tree" aria-label="Árbol de cuadernos y páginas"></div>
                    </aside>

                    <div class="notes-editor-pane">
                        <div class="notes-empty-state" id="noteEmptyState">
                            <div class="placeholder-card">
                                <span class="placeholder-tag">Cuadernos · Editor por bloques</span>
                                <h2>Selecciona o crea una página</h2>
                                <p>Organiza documentación en cuadernos por espacio con bloques de texto, listas, checklists, código, citas y tablas estilo Notion.</p>
                                <button type="button" class="btn-primary" id="emptyNewNoteBtn">+ Crear primera página</button>
                            </div>
                        </div>

                        <div class="note-editor-shell" id="noteEditorShell" hidden>
                            <header class="note-editor-header">
                                <input type="text" id="noteTitleInput" class="note-title-input" maxlength="255" placeholder="Título de la página..." aria-label="Título de la página">
                                <div class="note-editor-controls">
                                    <div class="note-location-wrap" id="noteLocationWrap">
                                        <button type="button" class="note-breadcrumb-btn" id="noteBreadcrumbBtn" title="Cambiar espacio o cuaderno" aria-haspopup="dialog" aria-expanded="false" aria-controls="noteMovePopover">
                                            <span id="noteBreadcrumbContent" class="note-breadcrumb-content">Sin cuaderno</span>
                                        </button>
                                        <button type="button" class="btn-secondary btn-sm note-move-trigger" id="noteMoveBtn" aria-haspopup="dialog" aria-expanded="false" aria-controls="noteMovePopover">Mover</button>

                                        <div class="move-popover" id="noteMovePopover" role="dialog" aria-label="Mover página" hidden>
                                            <div class="move-popover-header">
                                                <input type="search" id="noteMoveSearchInput" class="move-popover-search" placeholder="Buscar espacio o cuaderno..." aria-label="Buscar espacio o cuaderno">
                                            </div>
                                            <div class="move-popover-list" id="noteMoveList"></div>
                                        </div>
                                    </div>
                                    <button type="button" class="btn-secondary btn-sm" id="notePinBtn" aria-pressed="false">☆ Fijar</button>
                                    <span class="note-save-status note-save-status--saved" id="noteSaveStatus">Guardado</span>
                                    <button type="button" class="btn-danger btn-sm" id="noteDeleteBtn">Eliminar</button>
                                </div>
                            </header>

                            <div class="note-editor-canvas">
                                <div id="editorjs" class="editorjs-surface" aria-label="Editor por bloques"></div>
                            </div>

                            <footer class="note-backlinks-panel" aria-label="Backlinks">
                                <div class="note-backlinks-header">
                                    <span>Backlinks</span>
                                    <span class="column-count" id="backlinksCount">0</span>
                                </div>
                                <div class="note-backlinks-list" id="noteBacklinksList"></div>
                            </footer>
                        </div>
                    </div>
                </div>
            </section>

            <section class="module-view" id="view-quick-notes" hidden>
                <div class="quick-notes-workspace">
                    <div class="quick-capture-card">
                        <input
                            type="text"
                            id="quickNoteTitleInput"
                            class="quick-capture-title"
                            maxlength="255"
                            placeholder="Título opcional (si lo dejas vacío se toma la primera línea)..."
                            aria-label="Título opcional de nota rápida"
                        >
                        <textarea
                            id="quickNoteContentInput"
                            class="quick-capture-textarea"
                            rows="4"
                            placeholder="Vuelca aquí cualquier idea, comando, snippet o recordatorio al instante..."
                            aria-label="Contenido de nota rápida"
                        ></textarea>
                        <div class="quick-capture-footer">
                            <span class="quick-capture-hint">Atajo: <kbd>Ctrl</kbd> + <kbd>Enter</kbd> para guardar</span>
                            <button type="button" class="btn-primary" id="quickNoteSaveBtn">Guardar nota rápida</button>
                        </div>
                    </div>

                    <div class="quick-notes-grid-scroll">
                        <div class="quick-notes-grid" id="quickNotesGrid"></div>
                    </div>
                </div>
            </section>

            <section class="module-view" id="view-links" hidden>
                <div class="links-workspace" id="linksWorkspace">
                    <div class="links-toolbar">
                        <div class="links-toolbar-filters">
                            <input type="search" id="linkSearchInput" class="links-search-input" placeholder="Buscar por título, herramienta, URL o notas..." aria-label="Buscar enlaces">
                            <select id="linkToolFilter" class="links-tool-select" aria-label="Filtrar por herramienta">
                                <option value="">Todas las herramientas</option>
                                <option value="Gemini">Gemini</option>
                                <option value="NotebookLM">NotebookLM</option>
                                <option value="Google Drive">Google Drive</option>
                                <option value="Google Docs/Sheets">Google Docs/Sheets</option>
                                <option value="WordPress / Servidor">WordPress / Servidor</option>
                                <option value="NOC / Código">NOC / Código</option>
                                <option value="Otro">Otro</option>
                            </select>
                            <span class="active-count-badge" id="linksCountBadge">0 recursos</span>
                        </div>
                        <button type="button" class="btn-primary" id="newLinkBtn">+ Nuevo enlace</button>
                    </div>

                    <div class="links-grid-scroll">
                        <div class="links-grid" id="linksGrid"></div>
                    </div>
                </div>
            </section>

            <section class="module-view" id="view-vault" hidden>
                <div class="vault-workspace" id="vaultWorkspace">
                    <div class="vault-gate" id="vaultInsecurePanel" hidden>
                        <div class="vault-gate-card">
                            <div class="vault-gate-icon vault-gate-icon--warn" aria-hidden="true">
                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
                                    <line x1="12" y1="9" x2="12" y2="13"></line>
                                    <line x1="12" y1="17" x2="12.01" y2="17"></line>
                                </svg>
                            </div>
                            <span class="placeholder-tag">Contexto seguro requerido</span>
                            <h2>Web Crypto API no disponible</h2>
                            <p>La Bóveda de Contraseñas usa cifrado <strong>AES-256-GCM</strong> en el navegador, lo cual requiere acceder mediante <code>HTTPS</code> (por ejemplo <code>https://sb.test</code> en Laragon o tu dominio SSL en Hostinger) o <code>localhost</code>.</p>
                        </div>
                    </div>

                    <div class="vault-gate" id="vaultSetupPanel" hidden>
                        <div class="vault-gate-card">
                            <div class="vault-gate-icon" aria-hidden="true">
                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                                </svg>
                            </div>
                            <span class="placeholder-tag">Configuración inicial · Conocimiento cero</span>
                            <h2>Crea tu Contraseña Maestra</h2>
                            <p>Todas tus credenciales se cifran localmente en tu navegador con <strong>PBKDF2 (SHA-256, 250,000 iteraciones) + AES-256-GCM</strong>. La contraseña maestra nunca se envía al servidor ni se almacena en ningún sitio.</p>
                            <div class="vault-warning-box" role="alert">
                                <strong>Aviso importante:</strong> si olvidas tu Contraseña Maestra no existe forma de recuperar ni descifrar los registros guardados.
                            </div>
                            <form class="vault-gate-form" id="vaultSetupForm" autocomplete="off">
                                <div class="form-field">
                                    <label for="vaultSetupPassword">Contraseña Maestra</label>
                                    <input type="password" id="vaultSetupPassword" minlength="8" autocomplete="new-password" placeholder="Mínimo 8 caracteres (ideal 14+)" required>
                                    <div class="vault-strength" aria-live="polite">
                                        <div class="vault-strength-track">
                                            <div class="vault-strength-bar" id="vaultStrengthBar"></div>
                                        </div>
                                        <span class="vault-strength-text" id="vaultStrengthText">Fortaleza: —</span>
                                    </div>
                                </div>
                                <div class="form-field">
                                    <label for="vaultSetupConfirm">Confirmar Contraseña Maestra</label>
                                    <input type="password" id="vaultSetupConfirm" minlength="8" autocomplete="new-password" placeholder="Repite tu contraseña maestra" required>
                                </div>
                                <button type="submit" class="btn-primary vault-gate-submit" id="vaultSetupSubmitBtn">Crear bóveda cifrada</button>
                            </form>
                        </div>
                    </div>

                    <div class="vault-gate" id="vaultLockedPanel" hidden>
                        <div class="vault-gate-card">
                            <div class="vault-gate-icon" aria-hidden="true">
                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                                    <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                                </svg>
                            </div>
                            <span class="placeholder-tag">Bóveda bloqueada</span>
                            <h2>Ingresa tu Contraseña Maestra</h2>
                            <p>Las credenciales permanecen cifradas en MySQL y solo se descifran en memoria mientras la bóveda esté abierta.</p>
                            <form class="vault-gate-form" id="vaultUnlockForm" autocomplete="off">
                                <div class="form-field">
                                    <label for="vaultUnlockPassword">Contraseña Maestra</label>
                                    <input type="password" id="vaultUnlockPassword" autocomplete="current-password" placeholder="Tu contraseña maestra..." required>
                                </div>
                                <div class="vault-error-msg" id="vaultUnlockError" role="alert" hidden></div>
                                <button type="submit" class="btn-primary vault-gate-submit" id="vaultUnlockSubmitBtn">Desbloquear bóveda</button>
                            </form>
                        </div>
                    </div>

                    <div class="vault-unlocked" id="vaultUnlockedPanel" hidden>
                        <div class="vault-toolbar">
                            <div class="vault-toolbar-filters">
                                <input type="search" id="vaultSearchInput" class="vault-search-input" placeholder="Buscar por título, usuario, URL o notas..." aria-label="Buscar credenciales">
                                <span class="active-count-badge" id="vaultCountBadge">0 credenciales</span>
                                <span class="vault-autolock-badge" id="vaultAutoLockBadge">Bloqueo auto: 5 min</span>
                            </div>
                            <div class="vault-toolbar-actions">
                                <button type="button" class="btn-secondary" id="vaultLockBtn">Bloquear</button>
                                <button type="button" class="btn-primary" id="newVaultItemBtn">+ Nueva credencial</button>
                            </div>
                        </div>
                        <div class="vault-grid-scroll">
                            <div class="vault-grid" id="vaultItemsGrid"></div>
                        </div>
                    </div>
                </div>
            </section>

            <section class="module-view" id="view-docs" hidden>
                <div class="docs-workspace" id="docsWorkspace">
                    <aside class="docs-sidebar-pane" aria-label="Índice de la guía de uso">
                        <div class="docs-sidebar-header">
                            <input type="search" id="docsSearchInput" class="docs-search-input" placeholder="Buscar en la guía..." aria-label="Buscar en la guía">
                        </div>
                        <nav class="docs-toc" id="docsToc" aria-label="Secciones de la guía"></nav>
                    </aside>
                    <div class="docs-content-pane">
                        <div class="docs-content" id="docsContent"></div>
                    </div>
                </div>
            </section>
        </div>
    </div>

    <!-- Modal de Tarea -->
    <div class="modal-backdrop" id="taskModal" role="dialog" aria-modal="true" aria-labelledby="taskModalTitle" hidden>
        <div class="modal-card">
            <header class="modal-header">
                <h2 id="taskModalTitle">Nueva tarea</h2>
                <button type="button" class="icon-btn" id="taskModalCloseBtn" aria-label="Cerrar modal">&times;</button>
            </header>
            <form class="modal-form" id="taskForm">
                <input type="hidden" id="taskId" value="">

                <div class="form-field">
                    <label for="taskTitle">Título</label>
                    <input type="text" id="taskTitle" name="title" maxlength="255" placeholder="Ej. Revisar certificado SSL del nodo principal" required>
                </div>

                <div class="form-grid">
                    <div class="form-field">
                        <label for="taskArea">Espacio</label>
                        <select id="taskArea" name="area_id">
                            <option value="">Sin espacio</option>
                        </select>
                    </div>
                    <div class="form-field">
                        <label for="taskStatus">Estado</label>
                        <select id="taskStatus" name="status">
                            <option value="inbox">Bandeja de entrada</option>
                            <option value="pending" selected>Pendiente</option>
                            <option value="in_progress">En progreso</option>
                            <option value="waiting">En espera</option>
                            <option value="review">Requiere revisión</option>
                            <option value="done">Terminada</option>
                        </select>
                    </div>
                </div>

                <div class="form-grid">
                    <div class="form-field">
                        <label for="taskPriority">Prioridad</label>
                        <select id="taskPriority" name="priority">
                            <option value="high">Alta</option>
                            <option value="medium" selected>Media</option>
                            <option value="low">Baja</option>
                        </select>
                    </div>
                    <div class="form-field">
                        <label for="taskDueDate">Fecha límite</label>
                        <input type="date" id="taskDueDate" name="due_date">
                    </div>
                </div>

                <div class="task-modal-ti-row">
                    <label class="vault-check-label">
                        <input type="checkbox" id="taskIsUnplanned">
                        <span>⚡ Marcar como <strong>Tarea Imprevista (TI)</strong></span>
                    </label>
                    <span class="task-focus-hint" id="taskFocusMinutesHint" hidden>0m enfocados</span>
                </div>

                <div class="form-field">
                    <label for="taskDetails">Detalles</label>
                    <textarea id="taskDetails" name="details" placeholder="Contexto, checklist o notas rápidas..."></textarea>
                </div>

                <footer class="modal-footer">
                    <button type="button" class="btn-danger" id="taskDeleteBtn" hidden>Eliminar</button>
                    <div class="modal-footer-right">
                        <button type="button" class="btn-secondary" id="taskCancelBtn">Cancelar</button>
                        <button type="submit" class="btn-primary">Guardar</button>
                    </div>
                </footer>
            </form>
        </div>
    </div>

    <!-- Modal de Enlace -->
    <div class="modal-backdrop" id="linkModal" role="dialog" aria-modal="true" aria-labelledby="linkModalTitle" hidden>
        <div class="modal-card">
            <header class="modal-header">
                <h2 id="linkModalTitle">Nuevo enlace</h2>
                <button type="button" class="icon-btn" id="linkModalCloseBtn" aria-label="Cerrar modal">&times;</button>
            </header>
            <form class="modal-form" id="linkForm">
                <input type="hidden" id="linkId" value="">

                <div class="form-field">
                    <label for="linkTitle">Título</label>
                    <input type="text" id="linkTitle" name="title" maxlength="255" placeholder="Ej. NotebookLM Arquitectura NOC" required>
                </div>

                <div class="form-field">
                    <label for="linkUrl">URL</label>
                    <input type="url" id="linkUrl" name="url" maxlength="2048" placeholder="https://..." required>
                </div>

                <div class="form-grid">
                    <div class="form-field">
                        <label for="linkTool">Herramienta</label>
                        <select id="linkTool" name="tool">
                            <option value="Gemini">Gemini</option>
                            <option value="NotebookLM">NotebookLM</option>
                            <option value="Google Drive">Google Drive</option>
                            <option value="Google Docs/Sheets">Google Docs/Sheets</option>
                            <option value="WordPress / Servidor">WordPress / Servidor</option>
                            <option value="NOC / Código">NOC / Código</option>
                            <option value="Otro">Otro</option>
                        </select>
                    </div>
                    <div class="form-field">
                        <label for="linkArea">Espacio</label>
                        <select id="linkArea" name="area_id">
                            <option value="">Sin espacio</option>
                        </select>
                    </div>
                </div>

                <div class="form-field">
                    <label for="linkNotes">Notas</label>
                    <textarea id="linkNotes" name="notes" placeholder="Descripción breve, contexto o credenciales de referencia (sin secretos)..."></textarea>
                </div>

                <footer class="modal-footer">
                    <button type="button" class="btn-danger" id="linkDeleteBtn" hidden>Eliminar</button>
                    <div class="modal-footer-right">
                        <button type="button" class="btn-secondary" id="linkCancelBtn">Cancelar</button>
                        <button type="submit" class="btn-primary">Guardar</button>
                    </div>
                </footer>
            </form>
        </div>
    </div>

    <!-- Modal de Espacio -->
    <div class="modal-backdrop" id="areaModal" role="dialog" aria-modal="true" aria-labelledby="areaModalTitle" hidden>
        <div class="modal-card modal-card--sm">
            <header class="modal-header">
                <h2 id="areaModalTitle">Crear espacio</h2>
                <button type="button" class="icon-btn" id="areaModalCloseBtn" aria-label="Cerrar modal">&times;</button>
            </header>
            <form class="modal-form" id="areaForm">
                <input type="hidden" id="areaId" value="">

                <div class="form-field">
                    <label for="areaName">Nombre del espacio</label>
                    <input type="text" id="areaName" name="name" maxlength="100" placeholder="Ej. Proyectos Personales" required>
                </div>

                <div class="form-field">
                    <label>Color identificador</label>
                    <div class="color-swatches" id="areaColorSwatches" role="group" aria-label="Paleta rápida de colores">
                        <button type="button" class="color-swatch" data-color="#3b82f6" style="background-color: #3b82f6;" aria-label="Azul"></button>
                        <button type="button" class="color-swatch" data-color="#10b981" style="background-color: #10b981;" aria-label="Esmeralda"></button>
                        <button type="button" class="color-swatch" data-color="#f59e0b" style="background-color: #f59e0b;" aria-label="Ámbar"></button>
                        <button type="button" class="color-swatch" data-color="#ec4899" style="background-color: #ec4899;" aria-label="Rosa"></button>
                        <button type="button" class="color-swatch" data-color="#8b5cf6" style="background-color: #8b5cf6;" aria-label="Violeta"></button>
                        <button type="button" class="color-swatch is-selected" data-color="#6366f1" style="background-color: #6366f1;" aria-label="Índigo"></button>
                        <button type="button" class="color-swatch" data-color="#06b6d4" style="background-color: #06b6d4;" aria-label="Cian"></button>
                        <button type="button" class="color-swatch" data-color="#ef4444" style="background-color: #ef4444;" aria-label="Rojo"></button>
                        <button type="button" class="color-swatch" data-color="#84cc16" style="background-color: #84cc16;" aria-label="Lima"></button>
                        <button type="button" class="color-swatch" data-color="#f97316" style="background-color: #f97316;" aria-label="Naranja"></button>
                    </div>
                    <div class="color-custom-row">
                        <input type="color" id="areaColorInput" class="color-input-native" value="#6366f1" aria-label="Selector de color">
                        <input type="text" id="areaColorHex" class="color-hex-input" value="#6366f1" maxlength="7" pattern="^#[0-9a-fA-F]{6}$" placeholder="#6366f1" aria-label="Código hexadecimal">
                    </div>
                </div>

                <footer class="modal-footer">
                    <button type="button" class="btn-danger" id="areaDeleteBtn" hidden>Eliminar</button>
                    <div class="modal-footer-right">
                        <button type="button" class="btn-secondary" id="areaCancelBtn">Cancelar</button>
                        <button type="submit" class="btn-primary">Guardar</button>
                    </div>
                </footer>
            </form>
        </div>
    </div>

    <!-- Modal de Cuaderno -->
    <div class="modal-backdrop" id="notebookModal" role="dialog" aria-modal="true" aria-labelledby="notebookModalTitle" hidden>
        <div class="modal-card modal-card--sm">
            <header class="modal-header">
                <h2 id="notebookModalTitle">Nuevo cuaderno</h2>
                <button type="button" class="icon-btn" id="notebookModalCloseBtn" aria-label="Cerrar modal">&times;</button>
            </header>
            <form class="modal-form" id="notebookForm">
                <input type="hidden" id="notebookId" value="">

                <div class="form-field">
                    <label for="notebookTitle">Título</label>
                    <input type="text" id="notebookTitle" name="title" maxlength="150" placeholder="Ej. Runbooks Servidores" required>
                </div>

                <div class="form-field">
                    <label for="notebookArea">Espacio</label>
                    <select id="notebookArea" name="area_id">
                        <option value="">Sin espacio</option>
                    </select>
                </div>

                <div class="form-field">
                    <label for="notebookDescription">Descripción corta</label>
                    <input type="text" id="notebookDescription" name="description" maxlength="255" placeholder="Ej. Procedimientos operativos y alertas">
                </div>

                <footer class="modal-footer">
                    <button type="button" class="btn-danger" id="notebookDeleteBtn" hidden>Eliminar</button>
                    <div class="modal-footer-right">
                        <button type="button" class="btn-secondary" id="notebookCancelBtn">Cancelar</button>
                        <button type="submit" class="btn-primary">Guardar</button>
                    </div>
                </footer>
            </form>
        </div>
    </div>

    <!-- Modal de Asignar Nota Rápida -->
    <div class="modal-backdrop" id="assignQuickNoteModal" role="dialog" aria-modal="true" aria-labelledby="assignQuickNoteTitleHeading" hidden>
        <div class="modal-card modal-card--sm">
            <header class="modal-header">
                <h2 id="assignQuickNoteTitleHeading">Clasificar nota rápida</h2>
                <button type="button" class="icon-btn" id="assignQuickNoteCloseBtn" aria-label="Cerrar modal">&times;</button>
            </header>
            <form class="modal-form" id="assignQuickNoteForm">
                <input type="hidden" id="assignQuickNoteId" value="">

                <div class="form-field">
                    <label for="assignQuickNoteTitle">Título</label>
                    <input type="text" id="assignQuickNoteTitle" maxlength="255" required>
                </div>

                <div class="form-field">
                    <label for="assignQuickNoteArea">Espacio destino</label>
                    <select id="assignQuickNoteArea">
                        <option value="">Sin espacio</option>
                    </select>
                </div>

                <div class="form-field">
                    <label for="assignQuickNoteNotebook">Cuaderno (opcional)</label>
                    <select id="assignQuickNoteNotebook">
                        <option value="">Sin cuaderno</option>
                    </select>
                </div>

                <footer class="modal-footer">
                    <div class="modal-footer-right">
                        <button type="button" class="btn-secondary" id="assignQuickNoteCancelBtn">Cancelar</button>
                        <button type="submit" class="btn-primary">Mover a Cuadernos</button>
                    </div>
                </footer>
            </form>
        </div>
    </div>

    <!-- Modal de Credencial (Bóveda) -->
    <div class="modal-backdrop" id="vaultItemModal" role="dialog" aria-modal="true" aria-labelledby="vaultItemModalTitle" hidden>
        <div class="modal-card">
            <header class="modal-header">
                <h2 id="vaultItemModalTitle">Nueva credencial</h2>
                <button type="button" class="icon-btn" id="vaultItemModalCloseBtn" aria-label="Cerrar modal">&times;</button>
            </header>
            <form class="modal-form" id="vaultItemForm" autocomplete="off">
                <input type="hidden" id="vaultItemId" value="">

                <div class="form-grid">
                    <div class="form-field">
                        <label for="vaultItemTitle">Título / Servicio</label>
                        <input type="text" id="vaultItemTitle" maxlength="200" placeholder="Ej. Panel Hosting Hostinger" required>
                    </div>
                    <div class="form-field">
                        <label for="vaultItemArea">Espacio</label>
                        <select id="vaultItemArea">
                            <option value="">Sin espacio</option>
                        </select>
                    </div>
                </div>

                <div class="form-field">
                    <label for="vaultItemUsername">Usuario / Email</label>
                    <input type="text" id="vaultItemUsername" maxlength="255" placeholder="usuario@dominio.com" autocomplete="off">
                </div>

                <div class="form-field">
                    <label for="vaultItemPassword">Contraseña</label>
                    <div class="vault-password-input-row">
                        <input type="password" id="vaultItemPassword" maxlength="512" placeholder="Contraseña o token secreto..." autocomplete="new-password" required>
                        <button type="button" class="btn-secondary btn-sm" id="vaultToggleModalPwdBtn">Mostrar</button>
                        <button type="button" class="btn-secondary btn-sm" id="vaultGenToggleBtn">Generar</button>
                    </div>

                    <div class="vault-generator-box" id="vaultGeneratorBox" hidden>
                        <div class="vault-gen-row">
                            <label for="vaultGenLength">Longitud: <strong id="vaultGenLengthVal">20</strong></label>
                            <input type="range" id="vaultGenLength" min="12" max="32" value="20">
                        </div>
                        <div class="vault-gen-options">
                            <label class="vault-check-label"><input type="checkbox" id="vaultGenUpper" checked> Mayúsculas (A-Z)</label>
                            <label class="vault-check-label"><input type="checkbox" id="vaultGenLower" checked> Minúsculas (a-z)</label>
                            <label class="vault-check-label"><input type="checkbox" id="vaultGenNumbers" checked> Números (0-9)</label>
                            <label class="vault-check-label"><input type="checkbox" id="vaultGenSymbols" checked> Símbolos (!@#$...)</label>
                        </div>
                        <div class="vault-gen-actions">
                            <button type="button" class="btn-primary btn-sm" id="vaultGenApplyBtn">Generar y aplicar</button>
                        </div>
                    </div>
                </div>

                <div class="form-field">
                    <label for="vaultItemUrl">URL (opcional)</label>
                    <input type="url" id="vaultItemUrl" maxlength="2048" placeholder="https://...">
                </div>

                <div class="form-field">
                    <label for="vaultItemNotes">Notas seguras (opcional)</label>
                    <textarea id="vaultItemNotes" placeholder="PIN, códigos de respaldo, preguntas de seguridad o contexto cifrado..."></textarea>
                </div>

                <footer class="modal-footer">
                    <button type="button" class="btn-danger" id="vaultItemDeleteBtn" hidden>Eliminar</button>
                    <div class="modal-footer-right">
                        <button type="button" class="btn-secondary" id="vaultItemCancelBtn">Cancelar</button>
                        <button type="submit" class="btn-primary" id="vaultItemSubmitBtn">Guardar cifrado</button>
                    </div>
                </footer>
            </form>
        </div>
    </div>

    <!-- Panel lateral derecho de Vista Rápida de Enlaces -->
    <div class="drawer-backdrop" id="quickLinksBackdrop" hidden></div>
    <aside class="quick-links-drawer" id="quickLinksDrawer" role="dialog" aria-modal="true" aria-labelledby="quickLinksDrawerTitle" hidden>
        <header class="drawer-header">
            <div class="drawer-header-title">
                <h2 id="quickLinksDrawerTitle">Enlaces rápidos</h2>
                <span class="active-count-badge" id="quickLinksCountBadge">0 recursos</span>
            </div>
            <div class="drawer-header-actions">
                <button type="button" class="btn-primary btn-sm" id="quickLinksAddToggleBtn">+ Nuevo</button>
                <button type="button" class="icon-btn" id="quickLinksCloseBtn" aria-label="Cerrar panel de enlaces">&times;</button>
            </div>
        </header>

        <div class="drawer-controls">
            <input type="search" id="quickLinksSearchInput" class="drawer-search-input" placeholder="Buscar enlace por título, URL o nota..." aria-label="Buscar enlaces rápidos">
            <select id="quickLinksAreaFilter" class="drawer-area-select" aria-label="Filtrar enlaces por espacio">
                <option value="">Todos los espacios</option>
            </select>
        </div>

        <form class="drawer-link-form" id="quickLinksForm" hidden>
            <div class="drawer-form-header">
                <span id="quickLinksFormTitle">Nuevo enlace rápido</span>
                <button type="button" class="drawer-form-cancel-link" id="quickLinksFormCancelBtn">Cancelar</button>
            </div>
            <input type="hidden" id="quickLinkFormId" value="">
            <div class="form-field">
                <label for="quickLinkFormTitle">Título</label>
                <input type="text" id="quickLinkFormTitle" maxlength="255" placeholder="Ej. Panel cPanel producción" required>
            </div>
            <div class="form-field">
                <label for="quickLinkFormUrl">URL</label>
                <input type="url" id="quickLinkFormUrl" maxlength="2048" placeholder="https://..." required>
            </div>
            <div class="form-grid drawer-form-grid">
                <div class="form-field">
                    <label for="quickLinkFormTool">Herramienta</label>
                    <select id="quickLinkFormTool">
                        <option value="Gemini">Gemini</option>
                        <option value="NotebookLM">NotebookLM</option>
                        <option value="Google Drive">Google Drive</option>
                        <option value="Google Docs/Sheets">Google Docs/Sheets</option>
                        <option value="WordPress / Servidor">WordPress / Servidor</option>
                        <option value="NOC / Código">NOC / Código</option>
                        <option value="Otro">Otro</option>
                    </select>
                </div>
                <div class="form-field">
                    <label for="quickLinkFormArea">Espacio</label>
                    <select id="quickLinkFormArea">
                        <option value="">Sin espacio</option>
                    </select>
                </div>
            </div>
            <div class="form-field">
                <label for="quickLinkFormNotes">Notas (opcional)</label>
                <input type="text" id="quickLinkFormNotes" maxlength="500" placeholder="Referencia breve...">
            </div>
            <div class="drawer-form-actions">
                <button type="submit" class="btn-primary btn-sm" id="quickLinkFormSubmitBtn">Guardar enlace</button>
            </div>
        </form>

        <div class="drawer-body" id="quickLinksList"></div>
    </aside>

    <div class="toast-container" id="toastContainer" aria-live="polite"></div>

    <script src="https://cdn.jsdelivr.net/npm/@editorjs/editorjs@2"></script>
    <script src="https://cdn.jsdelivr.net/npm/@editorjs/header@2"></script>
    <script src="https://cdn.jsdelivr.net/npm/@editorjs/list@2"></script>
    <script src="https://cdn.jsdelivr.net/npm/@editorjs/code@2"></script>
    <script src="https://cdn.jsdelivr.net/npm/@editorjs/quote@2"></script>
    <script src="https://cdn.jsdelivr.net/npm/@editorjs/table@2"></script>
    <script src="https://cdn.jsdelivr.net/npm/@editorjs/delimiter@1"></script>
    <script src="https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js"></script>
    <script>window.__SB_ASSET_V = <?= json_encode($jsVersion, JSON_UNESCAPED_SLASHES) ?>;</script>
    <script type="module" src="assets/js/tasks.js?v=<?= $jsVersion ?>"></script>
</body>
</html>
