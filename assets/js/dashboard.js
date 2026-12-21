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

const [{ fetchDashboard }, { escapeHtml }] = await Promise.all([
    import(versionedModule('./api.js')),
    import(versionedModule('./markdown.js')),
]);

const STATUS_COLORS = {
    inbox: '#64748b',
    pending: '#3b82f6',
    in_progress: '#6366f1',
    waiting: '#f59e0b',
    review: '#a855f7',
    done: '#10b981',
};

function sanitizeColor(color) {
    return typeof color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(color)
        ? color
        : '#64748b';
}

function formatShortDate(rawDate) {
    if (!rawDate) {
        return '';
    }
    const iso = String(rawDate).replace(' ', 'T');
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) {
        return String(rawDate).slice(0, 10);
    }
    return parsed.toLocaleDateString('es-ES', {
        day: '2-digit',
        month: 'short',
    });
}

export function initDashboardModule({
    getAreas,
    getAreaFilter,
    onNavigateModule,
    onOpenPage,
    onQuickAction,
    showToast,
}) {
    const state = {
        data: null,
        charts: {
            tasks: null,
            notebooks: null,
        },
        isLoading: false,
    };

    const dom = {
        scopeLabel: document.getElementById('dashScopeLabel'),
        quickTaskBtn: document.getElementById('dashQuickTaskBtn'),
        quickNoteBtn: document.getElementById('dashQuickNoteBtn'),
        quickNotebookBtn: document.getElementById('dashQuickNotebookBtn'),
        quickLinkBtn: document.getElementById('dashQuickLinkBtn'),
        refreshBtn: document.getElementById('dashRefreshBtn'),
        kpiTasksTotal: document.getElementById('dashKpiTasksTotal'),
        kpiTasksMeta: document.getElementById('dashKpiTasksMeta'),
        kpiNotebooksTotal: document.getElementById('dashKpiNotebooksTotal'),
        kpiNotebooksMeta: document.getElementById('dashKpiNotebooksMeta'),
        kpiQuickTotal: document.getElementById('dashKpiQuickTotal'),
        kpiQuickMeta: document.getElementById('dashKpiQuickMeta'),
        kpiLinksTotal: document.getElementById('dashKpiLinksTotal'),
        kpiLinksMeta: document.getElementById('dashKpiLinksMeta'),
        kpiVaultTotal: document.getElementById('dashKpiVaultTotal'),
        kpiVaultMeta: document.getElementById('dashKpiVaultMeta'),
        tasksChartCanvas: document.getElementById('dashTasksChart'),
        tasksChartEmpty: document.getElementById('dashTasksChartEmpty'),
        tasksChartSub: document.getElementById('dashTasksChartSub'),
        notebooksChartCanvas: document.getElementById('dashNotebooksChart'),
        notebooksChartEmpty: document.getElementById('dashNotebooksChartEmpty'),
        notebooksChartSub: document.getElementById('dashNotebooksChartSub'),
        orgScore: document.getElementById('dashOrgScore'),
        orgBar: document.getElementById('dashOrgBar'),
        healthSub: document.getElementById('dashHealthSub'),
        healthList: document.getElementById('dashHealthList'),
        recentPagesList: document.getElementById('dashRecentPagesList'),
        pinnedPagesList: document.getElementById('dashPinnedPagesList'),
        navTriggers: document.querySelectorAll('[data-dash-nav]'),
    };

    function destroyCharts() {
        if (state.charts.tasks) {
            state.charts.tasks.destroy();
            state.charts.tasks = null;
        }
        if (state.charts.notebooks) {
            state.charts.notebooks.destroy();
            state.charts.notebooks = null;
        }
    }

    function updateScopeLabel(data) {
        const filterId = getAreaFilter();
        if (filterId === null) {
            dom.scopeLabel.textContent = 'Vista global · Todos los espacios';
            return;
        }

        const matched = data?.area_filter || getAreas().find((a) => Number(a.id) === Number(filterId));
        dom.scopeLabel.textContent = matched?.name
            ? `Filtrado por espacio · ${matched.name}`
            : 'Filtrado por espacio seleccionado';
    }

    function renderKpis(data) {
        const { tasks, notebooks, notes, links, vault } = data;

        dom.kpiTasksTotal.textContent = String(tasks.total);
        dom.kpiTasksMeta.textContent = `${tasks.completion_percent}% completadas · ${tasks.active} activas`;

        dom.kpiNotebooksTotal.textContent = String(notebooks.total);
        dom.kpiNotebooksMeta.textContent =
            notes.total_pages === 1 ? '1 página' : `${notes.total_pages} páginas`;

        dom.kpiQuickTotal.textContent = String(notes.quick_notes);
        dom.kpiQuickMeta.textContent =
            notes.quick_notes === 1 ? 'Pendiente por clasificar' : 'Pendientes por clasificar';

        dom.kpiLinksTotal.textContent = String(links.total);
        dom.kpiLinksMeta.textContent =
            links.without_space > 0 ? `${links.without_space} sin espacio` : 'Todos clasificados';

        dom.kpiVaultTotal.textContent = String(vault.total);
        dom.kpiVaultMeta.textContent = vault.configured ? 'Cifrada (Zero-Knowledge)' : 'Sin configurar';
    }

    function renderCharts(data) {
        destroyCharts();

        const hasChartLib = typeof window.Chart === 'function';
        const { tasks, notebooks } = data;

        // 1. Dona: Tareas por estado
        dom.tasksChartSub.textContent =
            tasks.total === 1 ? '1 tarea en total' : `${tasks.total} tareas en total`;

        if (tasks.total === 0 || !hasChartLib) {
            dom.tasksChartCanvas.hidden = true;
            dom.tasksChartEmpty.hidden = false;
            dom.tasksChartEmpty.textContent = !hasChartLib
                ? 'No se pudo cargar Chart.js desde el CDN.'
                : 'No hay tareas en esta vista.';
        } else {
            dom.tasksChartCanvas.hidden = false;
            dom.tasksChartEmpty.hidden = true;

            const labels = tasks.by_status.map((item) => item.label);
            const values = tasks.by_status.map((item) => item.count);
            const percents = tasks.by_status.map((item) => item.percent);
            const colors = tasks.by_status.map((item) => STATUS_COLORS[item.status] || '#64748b');

            state.charts.tasks = new window.Chart(dom.tasksChartCanvas, {
                type: 'doughnut',
                data: {
                    labels,
                    datasets: [
                        {
                            data: values,
                            backgroundColor: colors,
                            borderColor: '#12161e',
                            borderWidth: 2,
                            hoverOffset: 6,
                        },
                    ],
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    cutout: '62%',
                    plugins: {
                        legend: {
                            position: 'bottom',
                            labels: {
                                color: '#9aa4b2',
                                boxWidth: 10,
                                boxHeight: 10,
                                usePointStyle: true,
                                pointStyle: 'circle',
                                padding: 14,
                                font: { size: 12 },
                            },
                        },
                        tooltip: {
                            backgroundColor: '#1e2430',
                            borderColor: '#2f3849',
                            borderWidth: 1,
                            titleColor: '#f8fafc',
                            bodyColor: '#e2e8f0',
                            padding: 10,
                            callbacks: {
                                label: (ctx) => {
                                    const count = ctx.raw ?? 0;
                                    const pct = percents[ctx.dataIndex] ?? 0;
                                    return ` ${count} (${pct}%)`;
                                },
                            },
                        },
                    },
                },
            });
        }

        // 2. Barras horizontales: Cuadernos por Espacio
        const spacesData = Array.isArray(notebooks.by_space) ? notebooks.by_space : [];
        const hasAnyNotebookOrPage = spacesData.some(
            (item) => Number(item.notebooks_count) > 0 || Number(item.pages_count) > 0
        );
        dom.notebooksChartSub.textContent =
            spacesData.length === 1 ? '1 espacio' : `${spacesData.length} espacios`;

        if (!hasAnyNotebookOrPage || !hasChartLib) {
            dom.notebooksChartCanvas.hidden = true;
            dom.notebooksChartEmpty.hidden = false;
            dom.notebooksChartEmpty.textContent = !hasChartLib
                ? 'No se pudo cargar Chart.js desde el CDN.'
                : 'No hay cuadernos ni páginas en esta vista.';
        } else {
            dom.notebooksChartCanvas.hidden = false;
            dom.notebooksChartEmpty.hidden = true;

            const labels = spacesData.map((s) => s.name);
            const nbCounts = spacesData.map((s) => s.notebooks_count);
            const pageCounts = spacesData.map((s) => s.pages_count);
            const colors = spacesData.map((s) => sanitizeColor(s.color));

            state.charts.notebooks = new window.Chart(dom.notebooksChartCanvas, {
                type: 'bar',
                data: {
                    labels,
                    datasets: [
                        {
                            label: 'Cuadernos',
                            data: nbCounts,
                            backgroundColor: colors,
                            borderRadius: 6,
                            barThickness: 'flex',
                            maxBarThickness: 26,
                        },
                    ],
                },
                options: {
                    indexAxis: 'y',
                    responsive: true,
                    maintainAspectRatio: false,
                    scales: {
                        x: {
                            beginAtZero: true,
                            ticks: {
                                stepSize: 1,
                                precision: 0,
                                color: '#9aa4b2',
                            },
                            grid: {
                                color: 'rgba(255, 255, 255, 0.05)',
                            },
                        },
                        y: {
                            ticks: {
                                color: '#edf0f5',
                                font: { size: 12 },
                            },
                            grid: {
                                display: false,
                            },
                        },
                    },
                    plugins: {
                        legend: {
                            display: false,
                        },
                        tooltip: {
                            backgroundColor: '#1e2430',
                            borderColor: '#2f3849',
                            borderWidth: 1,
                            titleColor: '#f8fafc',
                            bodyColor: '#e2e8f0',
                            padding: 10,
                            callbacks: {
                                label: (ctx) => {
                                    const nb = nbCounts[ctx.dataIndex] ?? 0;
                                    const pg = pageCounts[ctx.dataIndex] ?? 0;
                                    const nbWord = nb === 1 ? 'cuaderno' : 'cuadernos';
                                    const pgWord = pg === 1 ? 'página' : 'páginas';
                                    return ` ${nb} ${nbWord} · ${pg} ${pgWord}`;
                                },
                            },
                        },
                    },
                },
            });
        }
    }

    function renderHealth(data) {
        const { tasks, notebooks, notes, links, organization } = data;
        const score = Number(organization?.score_percent ?? 100);
        const total = Number(organization?.total_items ?? 0);
        const unorg = Number(organization?.unorganized_items ?? 0);

        dom.orgScore.textContent = `${score}%`;
        dom.orgBar.style.width = `${score}%`;
        dom.orgBar.dataset.level = score >= 80 ? 'good' : score >= 50 ? 'fair' : 'low';
        dom.healthSub.textContent =
            total === 0
                ? 'Aún no hay registros evaluados.'
                : `${unorg} pendientes por ordenar de ${total} registros totales`;

        const actionable = [
            { label: 'Notas rápidas por procesar', count: notes.quick_notes, target: 'quick-notes', tone: 'accent' },
            { label: 'Páginas sueltas (sin cuaderno)', count: notes.loose_pages, target: 'notes', tone: 'warn' },
            { label: 'Cuadernos sin espacio', count: notebooks.without_space, target: 'notes', tone: 'warn' },
            { label: 'Tareas sin espacio', count: tasks.without_space, target: 'tasks', tone: 'warn' },
            { label: 'Enlaces sin espacio', count: links.without_space, target: 'links', tone: 'warn' },
            { label: 'Tareas prioridad Alta activas', count: tasks.high_priority_active, target: 'tasks', tone: 'danger' },
            { label: 'Imprevistos (TI) activos', count: tasks.unplanned_active || 0, target: 'tasks', tone: 'danger' },
        ];

        dom.healthList.innerHTML = '';

        const pending = actionable.filter((item) => Number(item.count) > 0);
        if (pending.length === 0) {
            const ok = document.createElement('div');
            ok.className = 'dashboard-health-ok';
            ok.textContent = 'Todo está bien clasificado y sin pendientes críticos por ordenar.';
            dom.healthList.appendChild(ok);
            return;
        }

        pending.forEach((item) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `dashboard-health-item dashboard-health-item--${item.tone}`;
            btn.innerHTML = `
                <span class="health-item-label">${escapeHtml(item.label)}</span>
                <span class="health-item-count">${item.count}</span>
            `;
            btn.addEventListener('click', () => onNavigateModule(item.target));
            dom.healthList.appendChild(btn);
        });
    }

    function renderPageList(container, pages, emptyText) {
        container.innerHTML = '';
        const list = Array.isArray(pages) ? pages : [];

        if (list.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'dashboard-list-empty';
            empty.textContent = emptyText;
            container.appendChild(empty);
            return;
        }

        list.forEach((page) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'dashboard-page-item';

            const areaHtml = page.area_name
                ? `<span class="dashboard-page-area">
                       <span class="area-dot" style="background-color: ${sanitizeColor(page.area_color)};"></span>
                       <span>${escapeHtml(page.area_name)}</span>
                   </span>`
                : `<span class="dashboard-page-area is-muted">Sin espacio</span>`;

            const nbHtml = page.notebook_title
                ? `<span class="dashboard-page-sep">·</span><span class="dashboard-page-nb">${escapeHtml(page.notebook_title)}</span>`
                : '';

            btn.innerHTML = `
                <div class="dashboard-page-main">
                    <span class="dashboard-page-title">${escapeHtml(page.title || 'Sin título')}</span>
                    <span class="dashboard-page-meta">${areaHtml}${nbHtml}</span>
                </div>
                <span class="dashboard-page-date">${escapeHtml(formatShortDate(page.updated_at))}</span>
            `;

            btn.addEventListener('click', () => onOpenPage(page.id));
            container.appendChild(btn);
        });
    }

    async function loadDashboard({ silent = false } = {}) {
        if (state.isLoading) {
            return;
        }
        state.isLoading = true;
        if (!silent) {
            dom.refreshBtn.disabled = true;
            dom.refreshBtn.textContent = 'Actualizando...';
        }

        try {
            const data = await fetchDashboard(getAreaFilter());
            state.data = data;
            updateScopeLabel(data);
            renderKpis(data);
            renderCharts(data);
            renderHealth(data);
            renderPageList(
                dom.recentPagesList,
                data.notes.recent_pages,
                'Aún no hay páginas editadas en esta vista.'
            );
            renderPageList(
                dom.pinnedPagesList,
                data.notes.pinned_pages,
                'No tienes páginas fijadas con ★ en esta vista.'
            );
        } catch (error) {
            showToast(`Error cargando dashboard: ${error.message}`, 'error');
        } finally {
            state.isLoading = false;
            dom.refreshBtn.disabled = false;
            dom.refreshBtn.textContent = 'Actualizar';
        }
    }

    function bindEvents() {
        dom.navTriggers.forEach((el) => {
            el.addEventListener('click', () => onNavigateModule(el.dataset.dashNav));
        });

        dom.quickTaskBtn.addEventListener('click', () => onQuickAction('task'));
        dom.quickNoteBtn.addEventListener('click', () => onQuickAction('quick-note'));
        dom.quickNotebookBtn.addEventListener('click', () => onQuickAction('notebook'));
        dom.quickLinkBtn.addEventListener('click', () => onQuickAction('link'));
        dom.refreshBtn.addEventListener('click', () => loadDashboard());
    }

    bindEvents();

    return {
        async onActivate() {
            await loadDashboard({ silent: true });
        },
        async refresh() {
            await loadDashboard({ silent: true });
        },
        async onAreaFilterChange() {
            await loadDashboard({ silent: true });
        },
        onAreasLoaded() {
            if (state.data) {
                updateScopeLabel(state.data);
            }
        },
    };
}
