const AREAS_ENDPOINT = 'api/areas.php';
const TASKS_ENDPOINT = 'api/tasks.php';
const NOTEBOOKS_ENDPOINT = 'api/notebooks.php';
const NOTES_ENDPOINT = 'api/notes.php';
const LINKS_ENDPOINT = 'api/links.php';
const VAULT_ENDPOINT = 'api/vault.php';
const DASHBOARD_ENDPOINT = 'api/dashboard.php';

/**
 * Ejecuta una petición JSON y devuelve la propiedad `data` de la respuesta.
 */
async function request(url, options = {}) {
    const config = {
        credentials: 'same-origin',
        headers: {
            Accept: 'application/json',
            ...(options.body ? { 'Content-Type': 'application/json' } : {}),
            ...(options.headers || {}),
        },
        ...options,
    };

    const response = await fetch(url, config);
    if (response.status === 401) {
        window.location.href = 'login.php';
        throw new Error('Sesión expirada o no autorizada.');
    }

    const payload = await response.json().catch(() => null);

    if (!response.ok || !payload || payload.status === 'error') {
        const message = payload?.message || `Error HTTP ${response.status}`;
        throw new Error(message);
    }

    return payload.data;
}

export function fetchAreas() {
    return request(AREAS_ENDPOINT, { method: 'GET' });
}

export function createArea(areaData) {
    return request(AREAS_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify(areaData),
    });
}

export function updateArea(id, areaData) {
    const url = `${AREAS_ENDPOINT}?id=${encodeURIComponent(String(id))}`;
    return request(url, {
        method: 'PATCH',
        body: JSON.stringify(areaData),
    });
}

export function deleteArea(id) {
    const url = `${AREAS_ENDPOINT}?id=${encodeURIComponent(String(id))}`;
    return request(url, {
        method: 'DELETE',
    });
}

export function fetchTasks({ areaId = null, status = null, priority = null, isUnplanned = null } = {}) {
    const params = new URLSearchParams();
    if (areaId !== null && areaId !== '') {
        params.set('area_id', String(areaId));
    }
    if (status) {
        params.set('status', status);
    }
    if (priority) {
        params.set('priority', priority);
    }
    if (isUnplanned !== null && isUnplanned !== '') {
        params.set('is_unplanned', isUnplanned ? '1' : '0');
    }

    const query = params.toString();
    const url = query ? `${TASKS_ENDPOINT}?${query}` : TASKS_ENDPOINT;
    return request(url, { method: 'GET' });
}

export function createTask(taskData) {
    return request(TASKS_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify(taskData),
    });
}

export function updateTask(id, taskData) {
    const url = `${TASKS_ENDPOINT}?id=${encodeURIComponent(String(id))}`;
    return request(url, {
        method: 'PATCH',
        body: JSON.stringify(taskData),
    });
}

export function addTaskFocusMinutes(id, minutes) {
    return updateTask(id, { add_focus_minutes: Math.max(1, Math.round(Number(minutes) || 0)) });
}

export function deleteTask(id) {
    const url = `${TASKS_ENDPOINT}?id=${encodeURIComponent(String(id))}`;
    return request(url, {
        method: 'DELETE',
    });
}

export function fetchNotes({ areaId = null, notebookId = null, isQuick = null, q = '' } = {}) {
    const params = new URLSearchParams();
    if (areaId !== null && areaId !== '') {
        params.set('area_id', String(areaId));
    }
    if (notebookId !== null && notebookId !== '') {
        params.set('notebook_id', String(notebookId));
    }
    if (isQuick !== null && isQuick !== '') {
        params.set('is_quick', isQuick ? '1' : '0');
    }
    if (q && q.trim() !== '') {
        params.set('q', q.trim());
    }

    const query = params.toString();
    const url = query ? `${NOTES_ENDPOINT}?${query}` : NOTES_ENDPOINT;
    return request(url, { method: 'GET' });
}

export function fetchNotebooks({ areaId = null } = {}) {
    const params = new URLSearchParams();
    if (areaId !== null && areaId !== '') {
        params.set('area_id', String(areaId));
    }

    const query = params.toString();
    const url = query ? `${NOTEBOOKS_ENDPOINT}?${query}` : NOTEBOOKS_ENDPOINT;
    return request(url, { method: 'GET' });
}

export function createNotebook(notebookData) {
    return request(NOTEBOOKS_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify(notebookData),
    });
}

export function updateNotebook(id, notebookData) {
    const url = `${NOTEBOOKS_ENDPOINT}?id=${encodeURIComponent(String(id))}`;
    return request(url, {
        method: 'PATCH',
        body: JSON.stringify(notebookData),
    });
}

export function deleteNotebook(id) {
    const url = `${NOTEBOOKS_ENDPOINT}?id=${encodeURIComponent(String(id))}`;
    return request(url, {
        method: 'DELETE',
    });
}

export function fetchNote({ id = null, slug = null } = {}) {
    const params = new URLSearchParams();
    if (id !== null && id !== '') {
        params.set('id', String(id));
    } else if (slug) {
        params.set('slug', slug);
    }

    const query = params.toString();
    return request(`${NOTES_ENDPOINT}?${query}`, { method: 'GET' });
}

export function createNote(noteData) {
    return request(NOTES_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify(noteData),
    });
}

export function updateNote(id, noteData) {
    const url = `${NOTES_ENDPOINT}?id=${encodeURIComponent(String(id))}`;
    return request(url, {
        method: 'PATCH',
        body: JSON.stringify(noteData),
    });
}

export function deleteNote(id) {
    const url = `${NOTES_ENDPOINT}?id=${encodeURIComponent(String(id))}`;
    return request(url, {
        method: 'DELETE',
    });
}

export function fetchLinks({ areaId = null, tool = '', q = '' } = {}) {
    const params = new URLSearchParams();
    if (areaId !== null && areaId !== '') {
        params.set('area_id', String(areaId));
    }
    if (tool && tool.trim() !== '') {
        params.set('tool', tool.trim());
    }
    if (q && q.trim() !== '') {
        params.set('q', q.trim());
    }

    const query = params.toString();
    const url = query ? `${LINKS_ENDPOINT}?${query}` : LINKS_ENDPOINT;
    return request(url, { method: 'GET' });
}

export function createLink(linkData) {
    return request(LINKS_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify(linkData),
    });
}

export function updateLink(id, linkData) {
    const url = `${LINKS_ENDPOINT}?id=${encodeURIComponent(String(id))}`;
    return request(url, {
        method: 'PATCH',
        body: JSON.stringify(linkData),
    });
}

export function deleteLink(id) {
    const url = `${LINKS_ENDPOINT}?id=${encodeURIComponent(String(id))}`;
    return request(url, {
        method: 'DELETE',
    });
}

export function fetchVault() {
    return request(VAULT_ENDPOINT, { method: 'GET' });
}

export function setupVault(metaData) {
    return request(VAULT_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify({ action: 'setup', ...metaData }),
    });
}

export function createVaultItem(itemData) {
    return request(VAULT_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify(itemData),
    });
}

export function updateVaultItem(id, itemData) {
    const url = `${VAULT_ENDPOINT}?id=${encodeURIComponent(String(id))}`;
    return request(url, {
        method: 'PATCH',
        body: JSON.stringify(itemData),
    });
}

export function deleteVaultItem(id) {
    const url = `${VAULT_ENDPOINT}?id=${encodeURIComponent(String(id))}`;
    return request(url, {
        method: 'DELETE',
    });
}

export function fetchDashboard(areaId = null) {
    const url =
        areaId !== null && areaId !== ''
            ? `${DASHBOARD_ENDPOINT}?area_id=${encodeURIComponent(String(areaId))}`
            : DASHBOARD_ENDPOINT;
    return request(url, { method: 'GET' });
}
