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
    },
    { initNotesModule },
    { initQuickNotesModule },
    { initLinksModule },
    { initVaultModule },
    { initDocsModule },
    { initDashboardModule },
] = await Promise.all([
    import(versionedModule('./api.js')),
    import(versionedModule('./notes.js')),
    import(versionedModule('./quick-notes.js')),
    import(versionedModule('./links.js')),
    import(versionedModule('./vault.js')),
    import(versionedModule('./docs.js')),
    import(versionedModule('./dashboard.js')),
]);

const STATUSES = ['inbox', 'week', 'doing', 'waiting', 'done'];
const PRIORITY_LABELS = {
    high: 'Alta',
    medium: 'Media',
    low: 'Baja',
};
const SIDEBAR_STORAGE_KEY = 'sb_sidebar_collapsed';
const FONT_SCALE_STORAGE_KEY = 'sb_font_scale';
const VALID_FONT_SCALES = ['sm', 'md', 'lg'];

const state = {
    areas: [],
    tasks: [],
    activeModule: 'dashboard',
    filters: {
        areaId: null,
        priority: '',
    },
    editingTaskId: null,
    editingAreaId: null,
    draggedTaskId: null,
};

let notesController = null;
let quickNotesController = null;
let linksController = null;
let vaultController = null;
let docsController = null;
let dashboardController = null;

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
    kanbanBoard: document.getElementById('kanbanBoard'),
    taskModal: document.getElementById('taskModal'),
    taskModalTitle: document.getElementById('taskModalTitle'),
    taskForm: document.getElementById('taskForm'),
    taskIdInput: document.getElementById('taskId'),
    taskTitleInput: document.getElementById('taskTitle'),
    taskAreaSelect: document.getElementById('taskArea'),
    taskStatusSelect: document.getElementById('taskStatus'),
    taskPrioritySelect: document.getElementById('taskPriority'),
    taskDueDateInput: document.getElementById('taskDueDate'),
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

function isOverdue(dueDate, status) {
    if (!dueDate || status === 'done') {
        return false;
    }
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    return dueDate < `${yyyy}-${mm}-${dd}`;
}

function formatDate(dueDate) {
    if (!dueDate) {
        return '';
    }
    const [year, month, day] = dueDate.split('-');
    if (!year || !month || !day) {
        return dueDate;
    }
    return `${day}/${month}/${year}`;
}

/* Sidebar, escala de texto y navegación */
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

/* Renderizado de áreas */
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

function populateAreaSelect() {
    const previousValue = dom.taskAreaSelect.value;
    dom.taskAreaSelect.innerHTML = '<option value="">Sin espacio</option>';

    state.areas.forEach((area) => {
        const option = document.createElement('option');
        option.value = String(area.id);
        option.textContent = area.name;
        dom.taskAreaSelect.appendChild(option);
    });

    if (previousValue) {
        dom.taskAreaSelect.value = previousValue;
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

/* Renderizado del tablero Kanban */
function createTaskCardElement(task) {
    const card = document.createElement('article');
    card.className = 'task-card';
    card.draggable = true;
    card.tabIndex = 0;
    card.dataset.taskId = String(task.id);

    const priorityKey = PRIORITY_LABELS[task.priority] ? task.priority : 'medium';
    const priorityText = PRIORITY_LABELS[priorityKey];

    const areaBadge = task.area_name
        ? `<span class="badge badge-area">
               <span class="badge-area-dot" style="background-color: ${sanitizeColor(task.area_color)};"></span>
               <span>${escapeHtml(task.area_name)}</span>
           </span>`
        : '';

    const overdueClass = isOverdue(task.due_date, task.status) ? ' is-overdue' : '';
    const dateBadge = task.due_date
        ? `<span class="badge badge-date${overdueClass}">${escapeHtml(formatDate(task.due_date))}</span>`
        : '';

    const detailsHint = task.details
        ? '<span class="badge-notes" title="Tiene detalles">Notas</span>'
        : '';

    card.innerHTML = `
        <div class="task-card-title">${escapeHtml(task.title)}</div>
        <div class="task-card-meta">
            ${areaBadge}
            <span class="badge badge-priority--${priorityKey}">${escapeHtml(priorityText)}</span>
            ${dateBadge}
            ${detailsHint}
        </div>
    `;

    card.addEventListener('click', () => openEditTaskModal(task.id));
    card.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            openEditTaskModal(task.id);
        }
    });

    card.addEventListener('dragstart', (event) => {
        state.draggedTaskId = Number(task.id);
        card.classList.add('is-dragging');
        if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', String(task.id));
        }
    });

    card.addEventListener('dragend', () => {
        state.draggedTaskId = null;
        card.classList.remove('is-dragging');
        dom.kanbanBoard.querySelectorAll('.kanban-column.is-drag-over').forEach((col) => {
            col.classList.remove('is-drag-over');
        });
    });

    return card;
}

function renderBoard() {
    const grouped = Object.fromEntries(STATUSES.map((status) => [status, []]));

    state.tasks.forEach((task) => {
        const key = grouped[task.status] ? task.status : 'inbox';
        grouped[key].push(task);
    });

    const activeCount = state.tasks.filter((task) => task.status !== 'done').length;
    dom.activeTasksCount.textContent =
        activeCount === 1 ? '1 tarea activa' : `${activeCount} tareas activas`;

    STATUSES.forEach((status) => {
        const column = dom.kanbanBoard.querySelector(`.kanban-column[data-status="${status}"]`);
        if (!column) {
            return;
        }

        const listEl = column.querySelector('.kanban-cards');
        const countEl = column.querySelector('.column-count');
        const items = grouped[status];

        countEl.textContent = String(items.length);
        listEl.innerHTML = '';

        if (items.length === 0) {
            const emptyEl = document.createElement('div');
            emptyEl.className = 'column-empty';
            emptyEl.textContent = 'Sin tareas';
            listEl.appendChild(emptyEl);
            return;
        }

        items.forEach((task) => {
            listEl.appendChild(createTaskCardElement(task));
        });
    });
}

/* Drag & Drop */
function bindKanbanDropZones() {
    dom.kanbanBoard.querySelectorAll('.kanban-column').forEach((column) => {
        const targetStatus = column.dataset.status;

        column.addEventListener('dragover', (event) => {
            event.preventDefault();
            if (event.dataTransfer) {
                event.dataTransfer.dropEffect = 'move';
            }
            column.classList.add('is-drag-over');
        });

        column.addEventListener('dragleave', (event) => {
            if (!column.contains(event.relatedTarget)) {
                column.classList.remove('is-drag-over');
            }
        });

        column.addEventListener('drop', async (event) => {
            event.preventDefault();
            column.classList.remove('is-drag-over');

            const rawId = event.dataTransfer?.getData('text/plain') || state.draggedTaskId;
            const taskId = Number(rawId);
            if (!taskId || !targetStatus) {
                return;
            }

            const task = state.tasks.find((item) => Number(item.id) === taskId);
            if (!task || task.status === targetStatus) {
                return;
            }

            const previousStatus = task.status;
            task.status = targetStatus;
            renderBoard();

            try {
                const updated = await updateTask(taskId, { status: targetStatus });
                const index = state.tasks.findIndex((item) => Number(item.id) === taskId);
                if (index !== -1) {
                    state.tasks[index] = updated;
                    renderBoard();
                }
            } catch (error) {
                task.status = previousStatus;
                renderBoard();
                showToast(`No se pudo mover la tarea: ${error.message}`, 'error');
            }
        });
    });
}

/* Modal CRUD */
function openCreateTaskModal(defaultStatus = 'inbox') {
    state.editingTaskId = null;
    dom.taskModalTitle.textContent = 'Nueva tarea';
    dom.taskForm.reset();
    dom.taskIdInput.value = '';
    dom.taskStatusSelect.value = STATUSES.includes(defaultStatus) ? defaultStatus : 'inbox';
    dom.taskPrioritySelect.value = state.filters.priority || 'medium';
    dom.taskAreaSelect.value = state.filters.areaId !== null ? String(state.filters.areaId) : '';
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
    dom.taskStatusSelect.value = task.status || 'inbox';
    dom.taskPrioritySelect.value = task.priority || 'medium';
    dom.taskDueDateInput.value = task.due_date || '';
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
        details: dom.taskDetailsInput.value.trim() || null,
    };

    try {
        if (state.editingTaskId) {
            await updateTask(state.editingTaskId, payload);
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

    try {
        await deleteTask(state.editingTaskId);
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
            priority: state.filters.priority,
        });
        renderBoard();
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
    if (dom.fontScaleControl) {
        dom.fontScaleControl.querySelectorAll('[data-font-scale]').forEach((btn) => {
            btn.addEventListener('click', () => applyFontScale(btn.dataset.fontScale));
        });
    }
    bindKanbanDropZones();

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
                openCreateTaskModal('inbox');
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

    dom.allAreasBtn.addEventListener('click', () => {
        state.filters.areaId = null;
        updateAreaFilterUI();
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

    dom.priorityFilterGroup.querySelectorAll('.filter-pill').forEach((pill) => {
        pill.addEventListener('click', () => {
            dom.priorityFilterGroup.querySelectorAll('.filter-pill').forEach((item) => {
                item.classList.remove('is-active');
            });
            pill.classList.add('is-active');
            state.filters.priority = pill.dataset.priority || '';
            loadTasks();
        });
    });

    dom.newTaskBtn.addEventListener('click', () => openCreateTaskModal('inbox'));

    dom.kanbanBoard.querySelectorAll('.column-add-btn').forEach((btn) => {
        btn.addEventListener('click', () => openCreateTaskModal(btn.dataset.status));
    });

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
