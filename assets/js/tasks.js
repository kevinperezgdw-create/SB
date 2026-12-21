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

const [
    {
        fetchAreas,
        createArea,
        updateArea,
        deleteArea,
        fetchTasks,
        createTask,
        updateTask,
        deleteTask,
        addTaskFocusMinutes,
    },
    { initNotesModule },
    { initQuickNotesModule },
    { initLinksModule },
    { initVaultModule },
    { initDocsModule },
    { initDashboardModule },
    { initFocusTimer },
] = await Promise.all([
    import(versionedModule('./api.js')),
    import(versionedModule('./notes.js')),
    import(versionedModule('./quick-notes.js')),
    import(versionedModule('./links.js')),
    import(versionedModule('./vault.js')),
    import(versionedModule('./docs.js')),
    import(versionedModule('./dashboard.js')),
    import(versionedModule('./timer.js')),
]);

const STATUSES = ['inbox', 'pending', 'in_progress', 'waiting', 'review', 'done'];
const STATUS_LABELS = {
    inbox: 'Bandeja',
    pending: 'Pendiente',
    in_progress: 'En progreso',
    waiting: 'En espera',
    review: 'Revisión',
    done: 'Terminada',
};
const PRIORITIES = ['high', 'medium', 'low'];
const PRIORITY_LABELS = {
    high: 'Alta',
    medium: 'Media',
    low: 'Baja',
};
const SIDEBAR_STORAGE_KEY = 'sb_sidebar_collapsed';
const FONT_SCALE_STORAGE_KEY = 'sb_font_scale';
const AUX_PANEL_STORAGE_KEY = 'sb_tasks_aux_collapsed';
const VALID_FONT_SCALES = ['sm', 'md', 'lg'];

const state = {
    areas: [],
    tasks: [],
    activeModule: 'dashboard',
    filters: {
        areaId: null,
        priority: '',
    },
    taskView: {
        kpiFilter: 'all',
        timeframe: 'all',
        onlyTi: false,
        searchQuery: '',
        showDone: false,
        quickAddTi: false,
        auxCollapsed: false,
        spaceChart: null,
    },
    editingTaskId: null,
    editingAreaId: null,
};

let notesController = null;
let quickNotesController = null;
let linksController = null;
let vaultController = null;
let docsController = null;
let dashboardController = null;
let focusTimerController = null;

const dom = {
    appShell: document.getElementById('appShell'),
    sidebarToggleBtn: document.getElementById('sidebarToggleBtn'),
    sidebarBackdrop: document.getElementById('sidebarBackdrop'),
    navItems: document.querySelectorAll('[data-module]'),
    areaFilters: document.getElementById('areaFilters'),
    allAreasBtn: document.getElementById('allAreasBtn'),
    newAreaBtn: document.getElementById('newAreaBtn'),
    areaModal: document.getElementById('areaModal'),
    areaModalTitle: document.getElementById('areaModalTitle'),
    areaModalCloseBtn: document.getElementById('areaModalCloseBtn'),
    areaForm: document.getElementById('areaForm'),
    areaIdInput: document.getElementById('areaId'),
    areaNameInput: document.getElementById('areaName'),
    areaColorSwatches: document.getElementById('areaColorSwatches'),
    areaColorInput: document.getElementById('areaColorInput'),
    areaColorHex: document.getElementById('areaColorHex'),
    areaDeleteBtn: document.getElementById('areaDeleteBtn'),
    areaCancelBtn: document.getElementById('areaCancelBtn'),
    activeAreaChip: document.getElementById('activeAreaChip'),
    activeTasksCount: document.getElementById('activeTasksCount'),
    priorityFilterGroup: document.getElementById('priorityFilterGroup'),
    newTaskBtn: document.getElementById('newTaskBtn'),
    auxPanelToggleBtn: document.getElementById('tasksAuxPanelToggleBtn'),
    topbarTasksActions: document.getElementById('topbarTasksActions'),
    fontScaleControl: document.getElementById('fontScaleControl'),
    viewTitle: document.getElementById('viewTitle'),
    views: {
        dashboard: document.getElementById('view-dashboard'),
        tasks: document.getElementById('view-tasks'),
        notes: document.getElementById('view-notes'),
        'quick-notes': document.getElementById('view-quick-notes'),
        links: document.getElementById('view-links'),
        vault: document.getElementById('view-vault'),
        docs: document.getElementById('view-docs'),
    },
    // Vista operativa de Tareas
    tasksOpsLayout: document.getElementById('tasksOpsLayout'),
    tasksAuxPanel: document.getElementById('tasksAuxPanel'),
    tasksKpiStrip: document.getElementById('tasksKpiStrip'),
    tasksTiImpactPct: document.getElementById('tasksTiImpactPct'),
    tasksTiImpactMins: document.getElementById('tasksTiImpactMins'),
    tasksTimeframeGroup: document.getElementById('tasksTimeframeGroup'),
    tasksOnlyTiBtn: document.getElementById('tasksOnlyTiBtn'),
    tasksSearchInput: document.getElementById('tasksSearchInput'),
    tasksShowDoneToggle: document.getElementById('tasksShowDoneToggle'),
    quickAddForm: document.getElementById('taskQuickAddForm'),
    quickAddTitle: document.getElementById('quickAddTitle'),
    quickAddTiBtn: document.getElementById('quickAddTiBtn'),
    quickAddDueDate: document.getElementById('quickAddDueDate'),
    quickAddPriority: document.getElementById('quickAddPriority'),
    quickAddStatus: document.getElementById('quickAddStatus'),
    quickAddArea: document.getElementById('quickAddArea'),
    tasksTableGroups: document.getElementById('tasksTableGroups'),
    tasksSpaceChartCanvas: document.getElementById('tasksSpaceChart'),
    tasksSpaceChartEmpty: document.getElementById('tasksSpaceChartEmpty'),
    tasksTriageCount: document.getElementById('tasksTriageCount'),
    tasksTriageList: document.getElementById('tasksTriageList'),
    // Modal Tarea
    taskModal: document.getElementById('taskModal'),
    taskModalTitle: document.getElementById('taskModalTitle'),
    taskForm: document.getElementById('taskForm'),
    taskIdInput: document.getElementById('taskId'),
    taskTitleInput: document.getElementById('taskTitle'),
    taskAreaSelect: document.getElementById('taskArea'),
    taskStatusSelect: document.getElementById('taskStatus'),
    taskPrioritySelect: document.getElementById('taskPriority'),
    taskDueDateInput: document.getElementById('taskDueDate'),
    taskIsUnplannedInput: document.getElementById('taskIsUnplanned'),
    taskFocusMinutesHint: document.getElementById('taskFocusMinutesHint'),
    taskDetailsInput: document.getElementById('taskDetails'),
    taskDeleteBtn: document.getElementById('taskDeleteBtn'),
    taskCancelBtn: document.getElementById('taskCancelBtn'),
    taskModalCloseBtn: document.getElementById('taskModalCloseBtn'),
    toastContainer: document.getElementById('toastContainer'),
};

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function sanitizeColor(color) {
    return typeof color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(color)
        ? color
        : '#64748b';
}

function showToast(message, type = 'ok') {
    const toast = document.createElement('div');
    toast.className = `toast toast--${type}`;
    toast.textContent = message;
    dom.toastContainer.appendChild(toast);

    window.setTimeout(() => {
        toast.remove();
    }, 3200);
}

function getTodayIso() {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

function addDaysIso(baseIso, days) {
    const [y, m, d] = baseIso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + days);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

function formatReadableDate(isoDate) {
    if (!isoDate) {
        return '';
    }
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (Number.isNaN(dt.getTime())) {
        return isoDate;
    }
    return dt.toLocaleDateString('es-ES', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
    });
}

function formatMinutesLabel(minutes) {
    const m = Math.max(0, Math.round(Number(minutes) || 0));
    if (m >= 60) {
        const hrs = Math.floor(m / 60);
        const rem = m % 60;
        return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
    }
    return `${m}m`;
}

/* Sidebar, escala de texto, panel auxiliar y navegación */
function applyFontScale(scale, { persist = true } = {}) {
    const normalized = VALID_FONT_SCALES.includes(scale) ? scale : 'md';
    document.documentElement.dataset.fontScale = normalized;

    if (persist) {
        try {
            window.localStorage.setItem(FONT_SCALE_STORAGE_KEY, normalized);
        } catch {
            // Ignorar errores de almacenamiento
        }
    }

    if (dom.fontScaleControl) {
        dom.fontScaleControl.querySelectorAll('[data-font-scale]').forEach((btn) => {
            const isActive = btn.dataset.fontScale === normalized;
            btn.classList.toggle('is-active', isActive);
            btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        });
    }
}

function applyAuxPanelState(collapsed, { persist = true } = {}) {
    state.taskView.auxCollapsed = Boolean(collapsed);
    dom.tasksOpsLayout.classList.toggle('is-aux-collapsed', state.taskView.auxCollapsed);
    dom.tasksAuxPanel.hidden = state.taskView.auxCollapsed;
    if (dom.auxPanelToggleBtn) {
        dom.auxPanelToggleBtn.textContent = state.taskView.auxCollapsed ? 'Mostrar panel' : 'Ocultar panel';
        dom.auxPanelToggleBtn.setAttribute('aria-expanded', state.taskView.auxCollapsed ? 'false' : 'true');
    }

    if (persist) {
        try {
            window.localStorage.setItem(AUX_PANEL_STORAGE_KEY, state.taskView.auxCollapsed ? '1' : '0');
        } catch {
            // Ignorar errores de almacenamiento
        }
    }

    if (!state.taskView.auxCollapsed && state.activeModule === 'tasks') {
        renderSpaceLoadChart();
    }
}

function applySavedSidebarState() {
    const collapsed = window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
    dom.appShell.classList.toggle('sidebar-collapsed', collapsed);
}

function toggleSidebar() {
    const isMobile = window.matchMedia('(max-width: 960px)').matches;
    if (isMobile) {
        dom.appShell.classList.toggle('sidebar-mobile-open');
        return;
    }

    const collapsed = dom.appShell.classList.toggle('sidebar-collapsed');
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? '1' : '0');
}

function closeMobileSidebar() {
    dom.appShell.classList.remove('sidebar-mobile-open');
}

function switchModule(moduleName) {
    state.activeModule = moduleName;

    dom.navItems.forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.module === moduleName);
    });

    Object.entries(dom.views).forEach(([key, section]) => {
        section.hidden = key !== moduleName;
    });

    const titles = {
        dashboard: 'Dashboard',
        tasks: 'Tareas',
        notes: 'Cuadernos',
        'quick-notes': 'Notas Rápidas',
        links: 'Enlaces',
        vault: 'Bóveda',
        docs: 'Guía de uso',
    };
    dom.viewTitle.textContent = titles[moduleName] || 'Dashboard';
    dom.topbarTasksActions.hidden = moduleName !== 'tasks';
    dom.activeTasksCount.hidden = moduleName !== 'tasks';
    dom.activeAreaChip.hidden =
        moduleName === 'quick-notes' || moduleName === 'docs' || state.filters.areaId === null;

    if (moduleName === 'dashboard' && dashboardController) {
        dashboardController.onActivate();
    } else if (moduleName === 'tasks') {
        renderTasksView();
    } else if (moduleName === 'notes' && notesController) {
        notesController.onActivate();
    } else if (moduleName === 'quick-notes' && quickNotesController) {
        quickNotesController.onActivate();
    } else if (moduleName === 'links' && linksController) {
        linksController.onActivate();
    } else if (moduleName === 'vault' && vaultController) {
        vaultController.onActivate();
    } else if (moduleName === 'docs' && docsController) {
        docsController.onActivate();
    }

    closeMobileSidebar();
}

/* Renderizado de Espacios */
function renderAreasSidebar() {
    dom.areaFilters.innerHTML = '';

    state.areas.forEach((area) => {
        const row = document.createElement('div');
        row.className = 'area-row';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'area-filter-btn';
        btn.dataset.areaId = String(area.id);
        if (Number(state.filters.areaId) === Number(area.id)) {
            btn.classList.add('is-active');
        }

        const safeColor = sanitizeColor(area.color);
        btn.innerHTML = `
            <span class="area-dot" style="background-color: ${safeColor};"></span>
            <span class="area-name">${escapeHtml(area.name)}</span>
        `;

        btn.addEventListener('click', () => {
            const clickedId = Number(area.id);
            state.filters.areaId = state.filters.areaId === clickedId ? null : clickedId;
            if (state.activeModule === 'quick-notes' || state.activeModule === 'docs') {
                switchModule('notes');
            }
            updateAreaFilterUI();
            syncQuickAddAreaDefault();
            loadTasks();
            if (notesController) {
                notesController.onAreaFilterChange(state.filters.areaId);
            }
            if (linksController) {
                linksController.onAreaFilterChange(state.filters.areaId);
            }
            if (vaultController) {
                vaultController.onAreaFilterChange(state.filters.areaId);
            }
            if (dashboardController && state.activeModule === 'dashboard') {
                dashboardController.onAreaFilterChange();
            }
            closeMobileSidebar();
        });

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'area-edit-btn';
        editBtn.title = `Editar espacio ${area.name}`;
        editBtn.setAttribute('aria-label', `Editar espacio ${area.name}`);
        editBtn.innerHTML = `
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 20h9"></path>
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"></path>
            </svg>
        `;
        editBtn.addEventListener('click', (event) => {
            event.stopPropagation();
            openEditAreaModal(area);
        });

        row.appendChild(btn);
        row.appendChild(editBtn);
        dom.areaFilters.appendChild(row);
    });

    updateAreaFilterUI();
}

function setAreaColorValue(color) {
    const normalized = /^#[0-9a-fA-F]{6}$/.test(String(color || ''))
        ? String(color).toLowerCase()
        : '#6366f1';

    dom.areaColorInput.value = normalized;
    dom.areaColorHex.value = normalized;

    dom.areaColorSwatches.querySelectorAll('.color-swatch').forEach((swatch) => {
        swatch.classList.toggle('is-selected', swatch.dataset.color === normalized);
    });
}

function openCreateAreaModal() {
    state.editingAreaId = null;
    dom.areaModalTitle.textContent = 'Crear espacio';
    dom.areaForm.reset();
    dom.areaIdInput.value = '';
    dom.areaDeleteBtn.hidden = true;
    setAreaColorValue('#6366f1');
    dom.areaModal.hidden = false;
    dom.areaNameInput.focus();
}

function openEditAreaModal(area) {
    state.editingAreaId = Number(area.id);
    dom.areaModalTitle.textContent = 'Editar espacio';
    dom.areaIdInput.value = String(area.id);
    dom.areaNameInput.value = area.name || '';
    dom.areaDeleteBtn.hidden = false;
    setAreaColorValue(area.color || '#6366f1');
    dom.areaModal.hidden = false;
    dom.areaNameInput.focus();
    dom.areaNameInput.select();
}

function closeAreaModal() {
    dom.areaModal.hidden = true;
    state.editingAreaId = null;
}

async function refreshAreasEverywhere() {
    state.areas = await fetchAreas();
    renderAreasSidebar();
    populateAreaSelect();
    if (notesController) {
        notesController.onAreasLoaded(state.areas);
        await notesController.onAreaFilterChange(state.filters.areaId);
    }
    if (linksController) {
        linksController.onAreasLoaded(state.areas);
        await linksController.onAreaFilterChange(state.filters.areaId);
    }
    if (quickNotesController) {
        quickNotesController.onAreasLoaded(state.areas);
    }
    if (vaultController) {
        vaultController.onAreasLoaded(state.areas);
    }
    await loadTasks();
    if (dashboardController) {
        dashboardController.onAreasLoaded();
        if (state.activeModule === 'dashboard') {
            await dashboardController.refresh();
        }
    }
}

async function handleDeleteArea() {
    if (!state.editingAreaId) {
        return;
    }

    const deletedId = Number(state.editingAreaId);
    const area = state.areas.find((item) => Number(item.id) === deletedId);
    const label = area?.name ? `"${area.name}"` : 'este espacio';
    const confirmed = window.confirm(
        `¿Eliminar el espacio ${label}?\n\nSus cuadernos, páginas, tareas y enlaces no se borrarán; quedarán conservados en "Sin espacio".`
    );
    if (!confirmed) {
        return;
    }

    try {
        await deleteArea(deletedId);
        if (state.filters.areaId === deletedId) {
            state.filters.areaId = null;
        }
        closeAreaModal();
        showToast('Espacio eliminado');
        await refreshAreasEverywhere();
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function handleAreaFormSubmit(event) {
    event.preventDefault();

    const name = dom.areaNameInput.value.trim();
    const color = dom.areaColorHex.value.trim().toLowerCase();

    if (!name) {
        showToast('El nombre del espacio es obligatorio.', 'error');
        dom.areaNameInput.focus();
        return;
    }

    if (!/^#[0-9a-f]{6}$/.test(color)) {
        showToast('El color debe tener formato hexadecimal #RRGGBB.', 'error');
        dom.areaColorHex.focus();
        return;
    }

    try {
        if (state.editingAreaId) {
            await updateArea(state.editingAreaId, { name, color });
            showToast('Espacio actualizado');
        } else {
            await createArea({ name, color });
            showToast('Espacio creado');
        }
        closeAreaModal();
        await refreshAreasEverywhere();
    } catch (error) {
        showToast(error.message, 'error');
    }
}

function fillSelectAreas(selectEl, keepVal = null) {
    if (!selectEl) {
        return;
    }
    const previousValue = keepVal !== null ? keepVal : selectEl.value;
    selectEl.innerHTML = '<option value="">Sin espacio</option>';

    state.areas.forEach((area) => {
        const option = document.createElement('option');
        option.value = String(area.id);
        option.textContent = area.name;
        selectEl.appendChild(option);
    });

    if (previousValue && Array.from(selectEl.options).some((opt) => opt.value === String(previousValue))) {
        selectEl.value = String(previousValue);
    } else {
        selectEl.value = '';
    }
}

function populateAreaSelect() {
    fillSelectAreas(dom.taskAreaSelect);
    fillSelectAreas(dom.quickAddArea, state.filters.areaId !== null ? String(state.filters.areaId) : '');
}

function syncQuickAddAreaDefault() {
    if (dom.quickAddArea) {
        dom.quickAddArea.value = state.filters.areaId !== null ? String(state.filters.areaId) : '';
    }
}

function updateAreaFilterUI() {
    const selectedId = state.filters.areaId;
    dom.allAreasBtn.classList.toggle('is-active', selectedId === null);

    dom.areaFilters.querySelectorAll('.area-filter-btn').forEach((btn) => {
        btn.classList.toggle('is-active', Number(btn.dataset.areaId) === selectedId);
    });

    if (selectedId === null || state.activeModule === 'quick-notes' || state.activeModule === 'docs') {
        dom.activeAreaChip.hidden = true;
        dom.activeAreaChip.innerHTML = '';
        return;
    }

    const area = state.areas.find((item) => Number(item.id) === selectedId);
    if (!area) {
        dom.activeAreaChip.hidden = true;
        return;
    }

    const safeColor = sanitizeColor(area.color);
    dom.activeAreaChip.hidden = false;
    dom.activeAreaChip.innerHTML = `
        <span class="area-dot" style="background-color: ${safeColor};"></span>
        <span>${escapeHtml(area.name)}</span>
        <button type="button" aria-label="Quitar filtro de espacio">&times;</button>
    `;

    dom.activeAreaChip.querySelector('button').addEventListener('click', () => {
        state.filters.areaId = null;
        updateAreaFilterUI();
        syncQuickAddAreaDefault();
        loadTasks();
        if (notesController) {
            notesController.onAreaFilterChange(null);
        }
        if (linksController) {
            linksController.onAreaFilterChange(null);
        }
        if (vaultController) {
            vaultController.onAreaFilterChange(null);
        }
        if (dashboardController && state.activeModule === 'dashboard') {
            dashboardController.onAreaFilterChange();
        }
    });
}

/* Helpers de filtrado de Tareas */
function getBaseScopedTasks() {
    const todayIso = getTodayIso();
    const week7Iso = addDaysIso(todayIso, 7);
    const needle = state.taskView.searchQuery.trim().toLowerCase();
    const { timeframe } = state.taskView;

    return state.tasks.filter((task) => {
        if (state.filters.priority && task.priority !== state.filters.priority) {
            return false;
        }

        if (needle) {
            const hay = `${task.title || ''} ${task.details || ''} ${task.area_name || ''}`.toLowerCase();
            if (!hay.includes(needle)) {
                return false;
            }
        }

        const due = task.due_date || null;
        if (timeframe === 'today') {
            if (task.status === 'done') {
                return due === todayIso;
            }
            return Boolean(due && due <= todayIso);
        }
        if (timeframe === 'week7') {
            return Boolean(due && due <= week7Iso);
        }
        if (timeframe === 'nodate') {
            return !due;
        }
        return true;
    });
}

function matchesKpiFilter(task, kpiFilter) {
    const isTi = Number(task.is_unplanned) === 1;
    switch (kpiFilter) {
        case 'inbox':
        case 'pending':
        case 'in_progress':
        case 'waiting':
        case 'review':
            return task.status === kpiFilter;
        case 'done_planned':
            return task.status === 'done' && !isTi;
        case 'ti_active':
            return task.status !== 'done' && isTi;
        case 'ti_done':
            return task.status === 'done' && isTi;
        default:
            return true;
    }
}

function renderTasksKpis(baseTasks) {
    const total = baseTasks.length;
    const pct = (count) => (total > 0 ? `${Math.round((count / total) * 100)}%` : '0%');

    const counts = {
        all: total,
        inbox: 0,
        pending: 0,
        in_progress: 0,
        waiting: 0,
        review: 0,
        done_planned: 0,
        ti_active: 0,
        ti_done: 0,
    };

    let tiTotal = 0;
    let tiFocusMins = 0;

    baseTasks.forEach((task) => {
        const isTi = Number(task.is_unplanned) === 1;
        if (isTi) {
            tiTotal++;
            tiFocusMins += Number(task.focus_minutes || 0);
        }
        if (task.status === 'done') {
            if (isTi) counts.ti_done++;
            else counts.done_planned++;
        } else {
            if (counts[task.status] !== undefined) {
                counts[task.status]++;
            }
            if (isTi) {
                counts.ti_active++;
            }
        }
    });

    const activeCount = state.tasks.filter((task) => task.status !== 'done').length;
    dom.activeTasksCount.textContent =
        activeCount === 1 ? '1 tarea activa' : `${activeCount} tareas activas`;

    Object.entries(counts).forEach(([key, val]) => {
        const valEl = dom.tasksKpiStrip.querySelector(`[data-kpi-val="${key}"]`);
        const pctEl = dom.tasksKpiStrip.querySelector(`[data-kpi-pct="${key}"]`);
        if (valEl) valEl.textContent = String(val);
        if (pctEl) pctEl.textContent = key === 'all' ? (total > 0 ? '100%' : '0%') : pct(val);
    });

    dom.tasksKpiStrip.querySelectorAll('[data-kpi-filter]').forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.kpiFilter === state.taskView.kpiFilter);
    });

    const tiPct = total > 0 ? Math.round((tiTotal / total) * 100) : 0;
    dom.tasksTiImpactPct.textContent = `${tiPct}%`;
    dom.tasksTiImpactMins.textContent = `${formatMinutesLabel(tiFocusMins)} en TI`;
}

/* Edición inline en fila */
async function patchTaskInline(taskId, patchData, { silent = false } = {}) {
    const idx = state.tasks.findIndex((item) => Number(item.id) === Number(taskId));
    if (idx === -1) {
        return;
    }

    const previous = { ...state.tasks[idx] };
    state.tasks[idx] = { ...state.tasks[idx], ...patchData };

    if ('area_id' in patchData) {
        if (patchData.area_id === null) {
            state.tasks[idx].area_name = null;
            state.tasks[idx].area_color = null;
        } else {
            const areaObj = state.areas.find((a) => Number(a.id) === Number(patchData.area_id));
            if (areaObj) {
                state.tasks[idx].area_name = areaObj.name;
                state.tasks[idx].area_color = areaObj.color;
            }
        }
    }

    renderTasksView();

    try {
        const updated = await updateTask(taskId, patchData);
        const updatedIdx = state.tasks.findIndex((item) => Number(item.id) === Number(taskId));
        if (updatedIdx !== -1) {
            state.tasks[updatedIdx] = updated;
        }
        if (focusTimerController) {
            focusTimerController.syncTaskTitle(updated);
        }
        renderTasksView();
        if (dashboardController && state.activeModule === 'dashboard') {
            dashboardController.refresh();
        }
    } catch (error) {
        const rollbackIdx = state.tasks.findIndex((item) => Number(item.id) === Number(taskId));
        if (rollbackIdx !== -1) {
            state.tasks[rollbackIdx] = previous;
        }
        renderTasksView();
        if (!silent) {
            showToast(`No se pudo actualizar la tarea: ${error.message}`, 'error');
        }
    }
}

function createTaskRowElement(task) {
    const row = document.createElement('div');
    const isDone = task.status === 'done';
    const isTi = Number(task.is_unplanned) === 1;
    const isTimerActive = focusTimerController && focusTimerController.getActiveTaskId() === Number(task.id);

    row.className = `task-row${isDone ? ' is-done' : ''}${isTi ? ' is-ti' : ''}${isTimerActive ? ' is-timer-active' : ''}`;
    row.dataset.taskId = String(task.id);

    const priorityKey = PRIORITY_LABELS[task.priority] ? task.priority : 'medium';

    // 1. Prioridad (ciclar al clic)
    const prioBtn = document.createElement('button');
    prioBtn.type = 'button';
    prioBtn.className = `task-prio-dot task-prio-dot--${priorityKey}`;
    prioBtn.title = `Prioridad: ${PRIORITY_LABELS[priorityKey]} (clic para cambiar)`;
    prioBtn.setAttribute('aria-label', prioBtn.title);
    prioBtn.innerHTML = '<span></span>';
    prioBtn.addEventListener('click', () => {
        const nextIdx = (PRIORITIES.indexOf(priorityKey) + 1) % PRIORITIES.length;
        patchTaskInline(task.id, { priority: PRIORITIES[nextIdx] });
    });

    // 2. Toggle TI
    const tiBtn = document.createElement('button');
    tiBtn.type = 'button';
    tiBtn.className = `task-ti-toggle${isTi ? ' is-active' : ''}`;
    tiBtn.textContent = '⚡';
    tiBtn.title = isTi ? 'Tarea Imprevista (TI) — clic para quitar' : 'Marcar como Tarea Imprevista (TI)';
    tiBtn.setAttribute('aria-pressed', isTi ? 'true' : 'false');
    tiBtn.addEventListener('click', () => {
        patchTaskInline(task.id, { is_unplanned: isTi ? 0 : 1 });
    });

    // 3. Título + badges (TI, minutos enfocados, notas)
    const titleWrap = document.createElement('div');
    titleWrap.className = 'task-row-title-cell';

    const titleBtn = document.createElement('button');
    titleBtn.type = 'button';
    titleBtn.className = 'task-row-title-btn';
    titleBtn.textContent = task.title;
    titleBtn.title = 'Clic para editar detalles';
    titleBtn.addEventListener('click', () => openEditTaskModal(task.id));
    titleWrap.appendChild(titleBtn);

    if (isTi) {
        const tiTag = document.createElement('span');
        tiTag.className = 'task-ti-badge';
        tiTag.textContent = 'TI';
        titleWrap.appendChild(tiTag);
    }

    const focusMins = Number(task.focus_minutes || 0);
    if (focusMins > 0) {
        const minsTag = document.createElement('span');
        minsTag.className = 'task-focus-badge';
        minsTag.textContent = formatMinutesLabel(focusMins);
        minsTag.title = `${focusMins} minutos enfocados acumulados`;
        titleWrap.appendChild(minsTag);
    }

    if (task.details) {
        const noteTag = document.createElement('span');
        noteTag.className = 'task-notes-dot';
        noteTag.textContent = 'Notas';
        noteTag.title = 'Tiene descripción o notas';
        titleWrap.appendChild(noteTag);
    }

    // 4. Fecha límite inline
    const dateInput = document.createElement('input');
    dateInput.type = 'date';
    dateInput.className = 'task-inline-date';
    dateInput.value = task.due_date || '';
    dateInput.ariaLabel = `Fecha límite de ${task.title}`;
    dateInput.addEventListener('change', () => {
        patchTaskInline(task.id, { due_date: dateInput.value || null });
    });

    // 5. Estado inline
    const statusSelect = document.createElement('select');
    statusSelect.className = `task-inline-select task-inline-status task-status--${task.status}`;
    statusSelect.ariaLabel = `Estado de ${task.title}`;
    STATUSES.forEach((st) => {
        const opt = document.createElement('option');
        opt.value = st;
        opt.textContent = STATUS_LABELS[st];
        if (task.status === st) opt.selected = true;
        statusSelect.appendChild(opt);
    });
    statusSelect.addEventListener('change', () => {
        patchTaskInline(task.id, { status: statusSelect.value });
    });

    // 6. Espacio inline
    const areaSelect = document.createElement('select');
    areaSelect.className = 'task-inline-select task-inline-area';
    areaSelect.ariaLabel = `Espacio de ${task.title}`;
    const emptyOpt = document.createElement('option');
    emptyOpt.value = '';
    emptyOpt.textContent = 'Sin espacio';
    areaSelect.appendChild(emptyOpt);
    state.areas.forEach((area) => {
        const opt = document.createElement('option');
        opt.value = String(area.id);
        opt.textContent = area.name;
        if (Number(task.area_id) === Number(area.id)) opt.selected = true;
        areaSelect.appendChild(opt);
    });
    areaSelect.addEventListener('change', () => {
        patchTaskInline(task.id, { area_id: areaSelect.value ? Number(areaSelect.value) : null });
    });

    // 7. Botón ▶ cargar en temporizador
    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = `task-timer-play-btn${isTimerActive ? ' is-active' : ''}`;
    playBtn.textContent = '▶';
    playBtn.title = 'Cargar esta tarea en el Temporizador de Enfoque';
    playBtn.setAttribute('aria-label', `Enfocar ${task.title}`);
    playBtn.addEventListener('click', () => {
        if (focusTimerController) {
            focusTimerController.loadTask(task);
            renderTasksTable(getBaseScopedTasks());
        }
    });

    row.appendChild(prioBtn);
    row.appendChild(tiBtn);
    row.appendChild(titleWrap);
    row.appendChild(dateInput);
    row.appendChild(statusSelect);
    row.appendChild(areaSelect);
    row.appendChild(playBtn);

    return row;
}

function renderTasksTable(baseTasks) {
    const { kpiFilter, onlyTi, showDone } = state.taskView;
    const forceShowDone = kpiFilter === 'done_planned' || kpiFilter === 'ti_done';

    const visibleTasks = baseTasks.filter((task) => {
        if (!matchesKpiFilter(task, kpiFilter)) {
            return false;
        }
        if (onlyTi && Number(task.is_unplanned) !== 1) {
            return false;
        }
        if (!showDone && !forceShowDone && task.status === 'done') {
            return false;
        }
        return true;
    });

    dom.tasksTableGroups.innerHTML = '';

    if (visibleTasks.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'tasks-empty-state';
        empty.textContent = 'No hay tareas que coincidan con los filtros actuales.';
        dom.tasksTableGroups.appendChild(empty);
        return;
    }

    const todayIso = getTodayIso();
    const tomorrowIso = addDaysIso(todayIso, 1);

    const overdueActive = [];
    const pastDone = [];
    const byDate = new Map();
    const noDate = [];

    visibleTasks.forEach((task) => {
        const due = task.due_date || null;
        if (!due) {
            noDate.push(task);
        } else if (due < todayIso) {
            if (task.status === 'done') {
                pastDone.push(task);
            } else {
                overdueActive.push(task);
            }
        } else {
            if (!byDate.has(due)) {
                byDate.set(due, []);
            }
            byDate.get(due).push(task);
        }
    });

    const sortRows = (arr) =>
        arr.sort((a, b) => {
            const pDiff = PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority);
            if (pDiff !== 0) return pDiff;
            const tiDiff = Number(b.is_unplanned) - Number(a.is_unplanned);
            if (tiDiff !== 0) return tiDiff;
            return Number(b.id) - Number(a.id);
        });

    const renderGroup = (label, items, modClass = '') => {
        if (items.length === 0) {
            return;
        }
        const section = document.createElement('section');
        section.className = `tasks-date-group${modClass ? ` ${modClass}` : ''}`;

        const header = document.createElement('div');
        header.className = 'tasks-date-header';
        header.innerHTML = `
            <span class="tasks-date-title">${escapeHtml(label)}</span>
            <span class="tasks-date-count">${items.length}</span>
        `;
        section.appendChild(header);

        const body = document.createElement('div');
        body.className = 'tasks-date-rows';
        sortRows(items).forEach((task) => {
            body.appendChild(createTaskRowElement(task));
        });
        section.appendChild(body);
        dom.tasksTableGroups.appendChild(section);
    };

    renderGroup('Vencidas', overdueActive, 'tasks-date-group--overdue');

    const sortedDates = Array.from(byDate.keys()).sort();
    sortedDates.forEach((iso) => {
        const readable = formatReadableDate(iso);
        if (iso === todayIso) {
            renderGroup(`Hoy · ${readable}`, byDate.get(iso), 'tasks-date-group--today');
        } else if (iso === tomorrowIso) {
            renderGroup(`Mañana · ${readable}`, byDate.get(iso));
        } else {
            renderGroup(readable, byDate.get(iso));
        }
    });

    renderGroup('Sin fecha límite', noDate, 'tasks-date-group--nodate');
    renderGroup('Anteriores terminadas', pastDone, 'tasks-date-group--past-done');
}

/* Gráfico Carga por Espacio (Chart.js) */
function destroySpaceChart() {
    if (state.taskView.spaceChart) {
        state.taskView.spaceChart.destroy();
        state.taskView.spaceChart = null;
    }
}

function renderSpaceLoadChart() {
    if (state.taskView.auxCollapsed) {
        return;
    }
    destroySpaceChart();

    const hasChartLib = typeof window.Chart === 'function';
    const countsByKey = new Map();

    state.tasks.forEach((task) => {
        if (!state.taskView.showDone && task.status === 'done') {
            return;
        }
        const key = task.area_id !== null ? String(task.area_id) : '__none__';
        if (!countsByKey.has(key)) {
            countsByKey.set(key, {
                areaId: task.area_id !== null ? Number(task.area_id) : null,
                name: task.area_name || 'Sin espacio',
                color: task.area_id !== null ? sanitizeColor(task.area_color) : '#64748b',
                count: 0,
            });
        }
        countsByKey.get(key).count++;
    });

    const rows = Array.from(countsByKey.values()).sort((a, b) => b.count - a.count);

    if (rows.length === 0 || !hasChartLib) {
        dom.tasksSpaceChartCanvas.hidden = true;
        dom.tasksSpaceChartEmpty.hidden = false;
        dom.tasksSpaceChartEmpty.textContent = !hasChartLib
            ? 'Chart.js no disponible.'
            : 'Sin tareas activas para graficar.';
        return;
    }

    dom.tasksSpaceChartCanvas.hidden = false;
    dom.tasksSpaceChartEmpty.hidden = true;

    state.taskView.spaceChart = new window.Chart(dom.tasksSpaceChartCanvas, {
        type: 'bar',
        data: {
            labels: rows.map((r) => r.name),
            datasets: [
                {
                    label: 'Tareas',
                    data: rows.map((r) => r.count),
                    backgroundColor: rows.map((r) => r.color),
                    borderRadius: 6,
                    barThickness: 'flex',
                    maxBarThickness: 22,
                },
            ],
        },
        options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            onClick: (_event, elements) => {
                if (!elements || elements.length === 0) {
                    return;
                }
                const picked = rows[elements[0].index];
                if (!picked || picked.areaId === null) {
                    return;
                }
                state.filters.areaId =
                    state.filters.areaId === picked.areaId ? null : picked.areaId;
                updateAreaFilterUI();
                syncQuickAddAreaDefault();
                loadTasks();
            },
            scales: {
                x: {
                    beginAtZero: true,
                    ticks: { stepSize: 1, precision: 0, color: '#9aa4b2', font: { size: 11 } },
                    grid: { color: 'rgba(255,255,255,0.05)' },
                },
                y: {
                    ticks: { color: '#edf0f5', font: { size: 11 } },
                    grid: { display: false },
                },
            },
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: '#1e2430',
                    borderColor: '#2f3849',
                    borderWidth: 1,
                    titleColor: '#f8fafc',
                    bodyColor: '#e2e8f0',
                },
            },
        },
    });
}

/* Bandeja de triaje ("Sin espacio / Bandeja de entrada") */
function renderTriageList() {
    const items = state.tasks.filter(
        (task) => task.status !== 'done' && (task.status === 'inbox' || task.area_id === null)
    );

    dom.tasksTriageCount.textContent = String(items.length);
    dom.tasksTriageList.innerHTML = '';

    if (items.length === 0) {
        const ok = document.createElement('div');
        ok.className = 'triage-empty';
        ok.textContent = 'Bandeja limpia: todas las tareas activas están clasificadas.';
        dom.tasksTriageList.appendChild(ok);
        return;
    }

    items.forEach((task) => {
        const card = document.createElement('div');
        card.className = 'triage-item';

        const titleRow = document.createElement('div');
        titleRow.className = 'triage-item-top';

        const titleBtn = document.createElement('button');
        titleBtn.type = 'button';
        titleBtn.className = 'triage-item-title';
        titleBtn.textContent = task.title;
        titleBtn.addEventListener('click', () => openEditTaskModal(task.id));

        const checkBtn = document.createElement('button');
        checkBtn.type = 'button';
        checkBtn.className = 'triage-check-btn';
        checkBtn.textContent = '✓';
        checkBtn.title = 'Pasar a Pendiente';
        checkBtn.setAttribute('aria-label', `Pasar ${task.title} a Pendiente`);
        checkBtn.addEventListener('click', () => {
            patchTaskInline(task.id, { status: 'pending' });
            showToast('Tarea movida a Pendiente');
        });

        titleRow.appendChild(titleBtn);
        titleRow.appendChild(checkBtn);

        const controlsRow = document.createElement('div');
        controlsRow.className = 'triage-item-controls';

        const areaSelect = document.createElement('select');
        areaSelect.className = 'triage-select';
        const emptyOpt = document.createElement('option');
        emptyOpt.value = '';
        emptyOpt.textContent = 'Sin espacio';
        areaSelect.appendChild(emptyOpt);
        state.areas.forEach((area) => {
            const opt = document.createElement('option');
            opt.value = String(area.id);
            opt.textContent = area.name;
            if (Number(task.area_id) === Number(area.id)) opt.selected = true;
            areaSelect.appendChild(opt);
        });
        areaSelect.addEventListener('change', () => {
            patchTaskInline(task.id, { area_id: areaSelect.value ? Number(areaSelect.value) : null });
        });

        const dateInput = document.createElement('input');
        dateInput.type = 'date';
        dateInput.className = 'triage-date';
        dateInput.value = task.due_date || '';
        dateInput.addEventListener('change', () => {
            patchTaskInline(task.id, { due_date: dateInput.value || null });
        });

        controlsRow.appendChild(areaSelect);
        controlsRow.appendChild(dateInput);

        card.appendChild(titleRow);
        card.appendChild(controlsRow);
        dom.tasksTriageList.appendChild(card);
    });
}

function renderTasksView() {
    const baseTasks = getBaseScopedTasks();
    renderTasksKpis(baseTasks);
    renderTasksTable(baseTasks);
    renderSpaceLoadChart();
    renderTriageList();
}

/* Fila de creación rápida */
async function handleQuickAddSubmit(event) {
    event.preventDefault();
    const title = dom.quickAddTitle.value.trim();
    if (!title) {
        dom.quickAddTitle.focus();
        return;
    }

    const payload = {
        title,
        is_unplanned: state.taskView.quickAddTi ? 1 : 0,
        due_date: dom.quickAddDueDate.value || null,
        priority: dom.quickAddPriority.value || 'medium',
        status: dom.quickAddStatus.value || 'pending',
        area_id: dom.quickAddArea.value ? Number(dom.quickAddArea.value) : null,
    };

    try {
        const created = await createTask(payload);
        state.tasks.unshift(created);
        dom.quickAddTitle.value = '';
        state.taskView.quickAddTi = false;
        dom.quickAddTiBtn.classList.remove('is-active');
        dom.quickAddTiBtn.setAttribute('aria-pressed', 'false');
        renderTasksView();
        showToast('Tarea creada');
        dom.quickAddTitle.focus();
        if (dashboardController && state.activeModule === 'dashboard') {
            dashboardController.refresh();
        }
    } catch (error) {
        showToast(error.message, 'error');
    }
}

/* Modal CRUD */
function openCreateTaskModal(defaultStatus = 'pending') {
    state.editingTaskId = null;
    dom.taskModalTitle.textContent = 'Nueva tarea';
    dom.taskForm.reset();
    dom.taskIdInput.value = '';
    dom.taskStatusSelect.value = STATUSES.includes(defaultStatus) ? defaultStatus : 'pending';
    dom.taskPrioritySelect.value = state.filters.priority || 'medium';
    dom.taskAreaSelect.value = state.filters.areaId !== null ? String(state.filters.areaId) : '';
    dom.taskDueDateInput.value = getTodayIso();
    dom.taskIsUnplannedInput.checked = false;
    dom.taskFocusMinutesHint.hidden = true;
    dom.taskDeleteBtn.hidden = true;
    dom.taskModal.hidden = false;
    dom.taskTitleInput.focus();
}

function openEditTaskModal(taskId) {
    const task = state.tasks.find((item) => Number(item.id) === Number(taskId));
    if (!task) {
        return;
    }

    state.editingTaskId = Number(task.id);
    dom.taskModalTitle.textContent = 'Editar tarea';
    dom.taskIdInput.value = String(task.id);
    dom.taskTitleInput.value = task.title || '';
    dom.taskAreaSelect.value = task.area_id ? String(task.area_id) : '';
    dom.taskStatusSelect.value = STATUSES.includes(task.status) ? task.status : 'pending';
    dom.taskPrioritySelect.value = task.priority || 'medium';
    dom.taskDueDateInput.value = task.due_date || '';
    dom.taskIsUnplannedInput.checked = Number(task.is_unplanned) === 1;
    const mins = Number(task.focus_minutes || 0);
    dom.taskFocusMinutesHint.hidden = mins <= 0;
    dom.taskFocusMinutesHint.textContent = `${formatMinutesLabel(mins)} enfocados`;
    dom.taskDetailsInput.value = task.details || '';
    dom.taskDeleteBtn.hidden = false;
    dom.taskModal.hidden = false;
    dom.taskTitleInput.focus();
}

function closeTaskModal() {
    dom.taskModal.hidden = true;
    state.editingTaskId = null;
}

async function handleTaskFormSubmit(event) {
    event.preventDefault();

    const title = dom.taskTitleInput.value.trim();
    if (!title) {
        showToast('El título de la tarea es obligatorio.', 'error');
        dom.taskTitleInput.focus();
        return;
    }

    const payload = {
        title,
        area_id: dom.taskAreaSelect.value ? Number(dom.taskAreaSelect.value) : null,
        status: dom.taskStatusSelect.value,
        priority: dom.taskPrioritySelect.value,
        due_date: dom.taskDueDateInput.value || null,
        is_unplanned: dom.taskIsUnplannedInput.checked ? 1 : 0,
        details: dom.taskDetailsInput.value.trim() || null,
    };

    try {
        if (state.editingTaskId) {
            const updated = await updateTask(state.editingTaskId, payload);
            if (focusTimerController) {
                focusTimerController.syncTaskTitle(updated);
            }
            showToast('Tarea actualizada');
        } else {
            await createTask(payload);
            showToast('Tarea creada');
        }
        closeTaskModal();
        await loadTasks();
        if (dashboardController && state.activeModule === 'dashboard') {
            await dashboardController.refresh();
        }
    } catch (error) {
        showToast(error.message, 'error');
    }
}

async function handleDeleteTask() {
    if (!state.editingTaskId) {
        return;
    }

    const confirmed = window.confirm('¿Eliminar esta tarea de forma permanente?');
    if (!confirmed) {
        return;
    }

    const deletedId = state.editingTaskId;
    try {
        await deleteTask(deletedId);
        if (focusTimerController) {
            focusTimerController.clearIfTaskDeleted(deletedId);
        }
        closeTaskModal();
        showToast('Tarea eliminada');
        await loadTasks();
        if (dashboardController && state.activeModule === 'dashboard') {
            await dashboardController.refresh();
        }
    } catch (error) {
        showToast(error.message, 'error');
    }
}

/* Carga de datos */
async function loadTasks() {
    try {
        state.tasks = await fetchTasks({
            areaId: state.filters.areaId,
        });
        renderTasksView();
    } catch (error) {
        showToast(`Error cargando tareas: ${error.message}`, 'error');
    }
}

async function init() {
    applySavedSidebarState();

    let savedScale = 'md';
    try {
        savedScale = window.localStorage.getItem(FONT_SCALE_STORAGE_KEY) || 'md';
    } catch {
        savedScale = 'md';
    }
    applyFontScale(savedScale, { persist: false });

    let savedAuxCollapsed = false;
    try {
        savedAuxCollapsed = window.localStorage.getItem(AUX_PANEL_STORAGE_KEY) === '1';
    } catch {
        savedAuxCollapsed = false;
    }
    applyAuxPanelState(savedAuxCollapsed, { persist: false });

    dom.quickAddDueDate.value = getTodayIso();

    if (dom.fontScaleControl) {
        dom.fontScaleControl.querySelectorAll('[data-font-scale]').forEach((btn) => {
            btn.addEventListener('click', () => applyFontScale(btn.dataset.fontScale));
        });
    }

    focusTimerController = initFocusTimer({
        onFocusTasksView: () => {
            if (state.activeModule !== 'tasks') {
                switchModule('tasks');
            }
            if (state.taskView.auxCollapsed) {
                applyAuxPanelState(false);
            }
        },
        onStartTask: async (taskId) => {
            const task = state.tasks.find((item) => Number(item.id) === Number(taskId));
            if (task && task.status !== 'in_progress' && task.status !== 'done') {
                await patchTaskInline(taskId, { status: 'in_progress' }, { silent: true });
            }
        },
        onSessionComplete: async ({ taskId, minutes }) => {
            try {
                const updated = await addTaskFocusMinutes(taskId, minutes);
                const idx = state.tasks.findIndex((item) => Number(item.id) === Number(taskId));
                if (idx !== -1) {
                    state.tasks[idx] = updated;
                }
                renderTasksView();
                if (dashboardController && state.activeModule === 'dashboard') {
                    dashboardController.refresh();
                }
            } catch (error) {
                showToast(`No se pudo registrar el tiempo de enfoque: ${error.message}`, 'error');
            }
        },
        showToast,
    });

    notesController = initNotesModule({
        getAreas: () => state.areas,
        getAreaFilter: () => state.filters.areaId,
        showToast,
    });

    quickNotesController = initQuickNotesModule({
        getAreas: () => state.areas,
        showToast,
        onAssignedToNotes: () => {
            if (notesController) {
                notesController.onAreaFilterChange(state.filters.areaId);
            }
        },
    });

    linksController = initLinksModule({
        getAreas: () => state.areas,
        getAreaFilter: () => state.filters.areaId,
        showToast,
    });

    vaultController = initVaultModule({
        getAreas: () => state.areas,
        getAreaFilter: () => state.filters.areaId,
        showToast,
    });

    docsController = initDocsModule();

    dashboardController = initDashboardModule({
        getAreas: () => state.areas,
        getAreaFilter: () => state.filters.areaId,
        onNavigateModule: (mod) => switchModule(mod),
        onOpenPage: async (noteId) => {
            switchModule('notes');
            if (notesController) {
                await notesController.openNoteDirect(noteId);
            }
        },
        onQuickAction: (action) => {
            if (action === 'task') {
                openCreateTaskModal('pending');
            } else if (action === 'quick-note') {
                switchModule('quick-notes');
            } else if (action === 'notebook') {
                switchModule('notes');
                if (notesController) {
                    notesController.openCreateNotebook();
                }
            } else if (action === 'link') {
                switchModule('links');
                if (linksController) {
                    linksController.openCreateModal();
                }
            }
        },
        showToast,
    });

    dom.sidebarToggleBtn.addEventListener('click', toggleSidebar);
    dom.sidebarBackdrop.addEventListener('click', closeMobileSidebar);

    dom.navItems.forEach((btn) => {
        btn.addEventListener('click', () => switchModule(btn.dataset.module));
    });

    if (dom.auxPanelToggleBtn) {
        dom.auxPanelToggleBtn.addEventListener('click', () => {
            applyAuxPanelState(!state.taskView.auxCollapsed);
        });
    }

    dom.allAreasBtn.addEventListener('click', () => {
        state.filters.areaId = null;
        updateAreaFilterUI();
        syncQuickAddAreaDefault();
        loadTasks();
        if (notesController) {
            notesController.onAreaFilterChange(null);
        }
        if (linksController) {
            linksController.onAreaFilterChange(null);
        }
        if (vaultController) {
            vaultController.onAreaFilterChange(null);
        }
        if (dashboardController && state.activeModule === 'dashboard') {
            dashboardController.onAreaFilterChange();
        }
        closeMobileSidebar();
    });

    // KPIs clicables
    dom.tasksKpiStrip.querySelectorAll('[data-kpi-filter]').forEach((card) => {
        card.addEventListener('click', () => {
            const picked = card.dataset.kpiFilter;
            state.taskView.kpiFilter =
                state.taskView.kpiFilter === picked && picked !== 'all' ? 'all' : picked;
            renderTasksView();
        });
    });

    // Enfoque temporal
    dom.tasksTimeframeGroup.querySelectorAll('[data-timeframe]').forEach((pill) => {
        pill.addEventListener('click', () => {
            dom.tasksTimeframeGroup.querySelectorAll('[data-timeframe]').forEach((p) => {
                p.classList.remove('is-active');
            });
            pill.classList.add('is-active');
            state.taskView.timeframe = pill.dataset.timeframe || 'all';
            renderTasksView();
        });
    });

    // Solo TI
    dom.tasksOnlyTiBtn.addEventListener('click', () => {
        state.taskView.onlyTi = !state.taskView.onlyTi;
        dom.tasksOnlyTiBtn.classList.toggle('is-active', state.taskView.onlyTi);
        dom.tasksOnlyTiBtn.setAttribute('aria-pressed', state.taskView.onlyTi ? 'true' : 'false');
        renderTasksView();
    });

    // Buscador
    dom.tasksSearchInput.addEventListener('input', () => {
        state.taskView.searchQuery = dom.tasksSearchInput.value;
        renderTasksView();
    });

    // Prioridad
    dom.priorityFilterGroup.querySelectorAll('.filter-pill').forEach((pill) => {
        pill.addEventListener('click', () => {
            dom.priorityFilterGroup.querySelectorAll('.filter-pill').forEach((item) => {
                item.classList.remove('is-active');
            });
            pill.classList.add('is-active');
            state.filters.priority = pill.dataset.priority || '';
            renderTasksView();
        });
    });

    // Mostrar terminadas
    dom.tasksShowDoneToggle.addEventListener('change', () => {
        state.taskView.showDone = dom.tasksShowDoneToggle.checked;
        renderTasksView();
    });

    // Fila rápida
    dom.quickAddTiBtn.addEventListener('click', () => {
        state.taskView.quickAddTi = !state.taskView.quickAddTi;
        dom.quickAddTiBtn.classList.toggle('is-active', state.taskView.quickAddTi);
        dom.quickAddTiBtn.setAttribute('aria-pressed', state.taskView.quickAddTi ? 'true' : 'false');
    });
    dom.quickAddForm.addEventListener('submit', handleQuickAddSubmit);

    dom.newTaskBtn.addEventListener('click', () => openCreateTaskModal('pending'));
    dom.taskForm.addEventListener('submit', handleTaskFormSubmit);
    dom.taskDeleteBtn.addEventListener('click', handleDeleteTask);
    dom.taskCancelBtn.addEventListener('click', closeTaskModal);
    dom.taskModalCloseBtn.addEventListener('click', closeTaskModal);

    dom.taskModal.addEventListener('click', (event) => {
        if (event.target === dom.taskModal) {
            closeTaskModal();
        }
    });

    dom.newAreaBtn.addEventListener('click', openCreateAreaModal);
    dom.areaForm.addEventListener('submit', handleAreaFormSubmit);
    dom.areaDeleteBtn.addEventListener('click', handleDeleteArea);
    dom.areaCancelBtn.addEventListener('click', closeAreaModal);
    dom.areaModalCloseBtn.addEventListener('click', closeAreaModal);

    dom.areaModal.addEventListener('click', (event) => {
        if (event.target === dom.areaModal) {
            closeAreaModal();
        }
    });

    dom.areaColorSwatches.querySelectorAll('.color-swatch').forEach((swatch) => {
        swatch.addEventListener('click', () => setAreaColorValue(swatch.dataset.color));
    });

    dom.areaColorInput.addEventListener('input', () => {
        setAreaColorValue(dom.areaColorInput.value);
    });

    dom.areaColorHex.addEventListener('input', () => {
        const val = dom.areaColorHex.value.trim();
        if (/^#[0-9a-fA-F]{6}$/.test(val)) {
            setAreaColorValue(val);
        }
    });

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            if (!dom.taskModal.hidden) {
                closeTaskModal();
            }
            if (!dom.areaModal.hidden) {
                closeAreaModal();
            }
        }
    });

    try {
        state.areas = await fetchAreas();
        renderAreasSidebar();
        populateAreaSelect();
        if (notesController) {
            notesController.onAreasLoaded(state.areas);
        }
        if (quickNotesController) {
            quickNotesController.onAreasLoaded(state.areas);
        }
        if (linksController) {
            linksController.onAreasLoaded(state.areas);
        }
        if (vaultController) {
            vaultController.onAreasLoaded(state.areas);
        }
        if (dashboardController) {
            dashboardController.onAreasLoaded();
        }
    } catch (error) {
        showToast(`Error cargando espacios: ${error.message}`, 'error');
    }

    await Promise.all([
        dashboardController ? dashboardController.onActivate() : Promise.resolve(),
        loadTasks(),
        quickNotesController ? quickNotesController.refreshCount() : Promise.resolve(),
    ]);
}

init();
