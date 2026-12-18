import {
    fetchAreas,
    fetchTasks,
    createTask,
    updateTask,
    deleteTask,
} from './api.js';
import { initNotesModule } from './notes.js';
import { initLinksModule } from './links.js';

const STATUSES = ['inbox', 'week', 'doing', 'waiting', 'done'];
const PRIORITY_LABELS = {
    high: 'Alta',
    medium: 'Media',
    low: 'Baja',
};
const SIDEBAR_STORAGE_KEY = 'sb_sidebar_collapsed';

const state = {
    areas: [],
    tasks: [],
    activeModule: 'tasks',
    filters: {
        areaId: null,
        priority: '',
    },
    editingTaskId: null,
    draggedTaskId: null,
};

let notesController = null;
let linksController = null;

const dom = {
    appShell: document.getElementById('appShell'),
    sidebarToggleBtn: document.getElementById('sidebarToggleBtn'),
    sidebarBackdrop: document.getElementById('sidebarBackdrop'),
    navItems: document.querySelectorAll('[data-module]'),
    areaFilters: document.getElementById('areaFilters'),
    allAreasBtn: document.getElementById('allAreasBtn'),
    activeAreaChip: document.getElementById('activeAreaChip'),
    activeTasksCount: document.getElementById('activeTasksCount'),
    priorityFilterGroup: document.getElementById('priorityFilterGroup'),
    newTaskBtn: document.getElementById('newTaskBtn'),
    topbarTasksActions: document.getElementById('topbarTasksActions'),
    viewTitle: document.getElementById('viewTitle'),
    views: {
        tasks: document.getElementById('view-tasks'),
        notes: document.getElementById('view-notes'),
        links: document.getElementById('view-links'),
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

/* Sidebar y navegación */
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
        tasks: 'Tareas',
        notes: 'Notas',
        links: 'Enlaces',
    };
    dom.viewTitle.textContent = titles[moduleName] || 'Tareas';
    dom.topbarTasksActions.hidden = moduleName !== 'tasks';
    dom.activeTasksCount.hidden = moduleName !== 'tasks';
    dom.activeAreaChip.hidden = state.filters.areaId === null;

    if (moduleName === 'notes' && notesController) {
        notesController.onActivate();
    } else if (moduleName === 'links' && linksController) {
        linksController.onActivate();
    }

    closeMobileSidebar();
}

/* Renderizado de áreas */
function renderAreasSidebar() {
    dom.areaFilters.innerHTML = '';

    state.areas.forEach((area) => {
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
            updateAreaFilterUI();
            loadTasks();
            if (notesController) {
                notesController.onAreaFilterChange(state.filters.areaId);
            }
            if (linksController) {
                linksController.onAreaFilterChange(state.filters.areaId);
            }
            closeMobileSidebar();
        });

        dom.areaFilters.appendChild(btn);
    });

    updateAreaFilterUI();
}

function populateAreaSelect() {
    const previousValue = dom.taskAreaSelect.value;
    dom.taskAreaSelect.innerHTML = '<option value="">Sin área</option>';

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

    if (selectedId === null) {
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
        <button type="button" aria-label="Quitar filtro de área">&times;</button>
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
    bindKanbanDropZones();

    notesController = initNotesModule({
        getAreas: () => state.areas,
        getAreaFilter: () => state.filters.areaId,
        showToast,
    });

    linksController = initLinksModule({
        getAreas: () => state.areas,
        getAreaFilter: () => state.filters.areaId,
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

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !dom.taskModal.hidden) {
            closeTaskModal();
        }
    });

    try {
        state.areas = await fetchAreas();
        renderAreasSidebar();
        populateAreaSelect();
        if (notesController) {
            notesController.onAreasLoaded(state.areas);
        }
        if (linksController) {
            linksController.onAreasLoaded(state.areas);
        }
    } catch (error) {
        showToast(`Error cargando áreas: ${error.message}`, 'error');
    }

    await loadTasks();
}

init();
