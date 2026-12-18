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
        fetchNotes,
        fetchNotebooks,
        createNote,
        updateNote,
        deleteNote,
    },
    { escapeHtml },
] = await Promise.all([
    import(versionedModule('./api.js')),
    import(versionedModule('./markdown.js')),
]);

export function initQuickNotesModule({ getAreas, showToast, onAssignedToNotes }) {
    const state = {
        quickNotes: [],
        notebooks: [],
        editingId: null,
        assigningNote: null,
    };

    const dom = {
        countBadge: document.getElementById('quickNotesCount'),
        titleInput: document.getElementById('quickNoteTitleInput'),
        contentInput: document.getElementById('quickNoteContentInput'),
        saveBtn: document.getElementById('quickNoteSaveBtn'),
        grid: document.getElementById('quickNotesGrid'),
        assignModal: document.getElementById('assignQuickNoteModal'),
        assignModalCloseBtn: document.getElementById('assignQuickNoteCloseBtn'),
        assignCancelBtn: document.getElementById('assignQuickNoteCancelBtn'),
        assignForm: document.getElementById('assignQuickNoteForm'),
        assignIdInput: document.getElementById('assignQuickNoteId'),
        assignTitleInput: document.getElementById('assignQuickNoteTitle'),
        assignAreaSelect: document.getElementById('assignQuickNoteArea'),
        assignNotebookSelect: document.getElementById('assignQuickNoteNotebook'),
    };

    function formatDateTime(dateTimeStr) {
        if (!dateTimeStr) {
            return '';
        }
        const [datePart, timePart = ''] = String(dateTimeStr).split(' ');
        const [year, month, day] = datePart.split('-');
        if (!year || !month || !day) {
            return dateTimeStr;
        }
        const hm = timePart.slice(0, 5);
        return hm ? `${day}/${month}/${year} ${hm}` : `${day}/${month}/${year}`;
    }

    function updateCounter(count) {
        const total = Number(count || 0);
        dom.countBadge.textContent = String(total);
        dom.countBadge.hidden = total <= 0;
    }

    function populateAssignAreas() {
        const prev = dom.assignAreaSelect.value;
        dom.assignAreaSelect.innerHTML = '<option value="">Sin área</option>';

        getAreas().forEach((area) => {
            const opt = document.createElement('option');
            opt.value = String(area.id);
            opt.textContent = area.name;
            dom.assignAreaSelect.appendChild(opt);
        });

        if (prev) {
            dom.assignAreaSelect.value = prev;
        }
    }

    function populateAssignNotebooks(areaIdFilter = null) {
        const prev = dom.assignNotebookSelect.value;
        dom.assignNotebookSelect.innerHTML = '<option value="">Sin cuaderno</option>';

        const filtered = areaIdFilter
            ? state.notebooks.filter((nb) => Number(nb.area_id) === Number(areaIdFilter))
            : state.notebooks;

        filtered.forEach((notebook) => {
            const opt = document.createElement('option');
            opt.value = String(notebook.id);
            opt.textContent = notebook.area_name && !areaIdFilter
                ? `${notebook.title} (${notebook.area_name})`
                : notebook.title;
            dom.assignNotebookSelect.appendChild(opt);
        });

        if (prev && filtered.some((nb) => String(nb.id) === prev)) {
            dom.assignNotebookSelect.value = prev;
        }
    }

    function renderQuickNotes() {
        updateCounter(state.quickNotes.length);
        dom.grid.innerHTML = '';

        if (state.quickNotes.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'links-empty-state';
            empty.innerHTML = `
                <div class="placeholder-card">
                    <span class="placeholder-tag">Bandeja limpia</span>
                    <h2>No hay notas rápidas pendientes</h2>
                    <p>Captura arriba cualquier idea, fragmento, comando o recordatorio con <code>Ctrl + Enter</code> y clasifícalo después.</p>
                </div>
            `;
            dom.grid.appendChild(empty);
            return;
        }

        state.quickNotes.forEach((note) => {
            const card = document.createElement('article');
            card.className = 'quick-note-card';
            const isEditing = Number(state.editingId) === Number(note.id);

            if (isEditing) {
                card.classList.add('is-editing');
                card.innerHTML = `
                    <input type="text" class="quick-edit-title" maxlength="255" value="${escapeHtml(note.title || '')}" aria-label="Título de nota rápida">
                    <textarea class="quick-edit-content" rows="5" aria-label="Contenido de nota rápida">${escapeHtml(note.content_md || '')}</textarea>
                    <div class="quick-note-actions">
                        <button type="button" class="btn-primary btn-sm" data-action="save-edit">Guardar</button>
                        <button type="button" class="btn-secondary btn-sm" data-action="cancel-edit">Cancelar</button>
                    </div>
                `;

                const editTitleInput = card.querySelector('.quick-edit-title');
                const editContentInput = card.querySelector('.quick-edit-content');

                card.querySelector('[data-action="save-edit"]').addEventListener('click', async () => {
                    const nextTitle = editTitleInput.value.trim();
                    const nextContent = editContentInput.value;
                    if (!nextTitle && !nextContent.trim()) {
                        showToast('La nota no puede quedar vacía.', 'error');
                        return;
                    }
                    try {
                        const updated = await updateNote(note.id, {
                            title: nextTitle || note.title,
                            content_md: nextContent,
                        });
                        const idx = state.quickNotes.findIndex((item) => Number(item.id) === Number(note.id));
                        if (idx !== -1) {
                            state.quickNotes[idx] = updated;
                        }
                        state.editingId = null;
                        renderQuickNotes();
                        showToast('Nota rápida actualizada');
                    } catch (error) {
                        showToast(error.message, 'error');
                    }
                });

                card.querySelector('[data-action="cancel-edit"]').addEventListener('click', () => {
                    state.editingId = null;
                    renderQuickNotes();
                });

                dom.grid.appendChild(card);
                editContentInput.focus();
                return;
            }

            const bodyText = (note.content_md || '').trim();
            card.innerHTML = `
                <div class="quick-note-head">
                    <h3 class="quick-note-title">${escapeHtml(note.title)}</h3>
                    <span class="quick-note-date">${escapeHtml(formatDateTime(note.created_at))}</span>
                </div>
                <div class="quick-note-body">${bodyText ? escapeHtml(bodyText) : '<span class="quick-note-empty-body">Sin contenido adicional</span>'}</div>
                <div class="quick-note-actions">
                    <button type="button" class="link-action-btn link-action-btn--primary" data-action="assign">Asignar</button>
                    <button type="button" class="link-action-btn" data-action="edit">Editar</button>
                    <button type="button" class="link-action-btn link-action-btn--danger" data-action="delete">Eliminar</button>
                </div>
            `;

            card.querySelector('[data-action="assign"]').addEventListener('click', () => openAssignModal(note));
            card.querySelector('[data-action="edit"]').addEventListener('click', () => {
                state.editingId = Number(note.id);
                renderQuickNotes();
            });
            card.querySelector('[data-action="delete"]').addEventListener('click', () => handleDeleteQuickNote(note));

            dom.grid.appendChild(card);
        });
    }

    async function loadQuickNotes() {
        try {
            state.quickNotes = await fetchNotes({ isQuick: true });
            renderQuickNotes();
        } catch (error) {
            showToast(`Error cargando notas rápidas: ${error.message}`, 'error');
        }
    }

    async function handleQuickCapture() {
        const title = dom.titleInput.value.trim();
        const contentMd = dom.contentInput.value;

        if (!title && !contentMd.trim()) {
            showToast('Escribe una idea o un título antes de guardar.', 'error');
            dom.contentInput.focus();
            return;
        }

        try {
            const created = await createNote({
                title,
                content_md: contentMd,
                is_quick: 1,
            });
            state.quickNotes.unshift(created);
            dom.titleInput.value = '';
            dom.contentInput.value = '';
            renderQuickNotes();
            dom.contentInput.focus();
            showToast('Nota rápida capturada');
        } catch (error) {
            showToast(`No se pudo guardar: ${error.message}`, 'error');
        }
    }

    async function handleDeleteQuickNote(note) {
        const confirmed = window.confirm(`¿Eliminar la nota rápida "${note.title}"?`);
        if (!confirmed) {
            return;
        }

        try {
            await deleteNote(note.id);
            state.quickNotes = state.quickNotes.filter((item) => Number(item.id) !== Number(note.id));
            if (Number(state.editingId) === Number(note.id)) {
                state.editingId = null;
            }
            renderQuickNotes();
            showToast('Nota rápida eliminada');
        } catch (error) {
            showToast(`No se pudo eliminar: ${error.message}`, 'error');
        }
    }

    async function openAssignModal(note) {
        state.assigningNote = note;
        populateAssignAreas();
        try {
            state.notebooks = await fetchNotebooks();
        } catch {
            state.notebooks = [];
        }

        dom.assignIdInput.value = String(note.id);
        dom.assignTitleInput.value = note.title || '';
        dom.assignAreaSelect.value = note.area_id ? String(note.area_id) : '';
        populateAssignNotebooks(dom.assignAreaSelect.value || null);
        dom.assignModal.hidden = false;
        dom.assignAreaSelect.focus();
    }

    function closeAssignModal() {
        dom.assignModal.hidden = true;
        state.assigningNote = null;
    }

    async function handleAssignSubmit(event) {
        event.preventDefault();
        if (!state.assigningNote) {
            return;
        }

        const title = dom.assignTitleInput.value.trim();
        if (!title) {
            showToast('El título es obligatorio.', 'error');
            dom.assignTitleInput.focus();
            return;
        }

        const payload = {
            title,
            area_id: dom.assignAreaSelect.value ? Number(dom.assignAreaSelect.value) : null,
            notebook_id: dom.assignNotebookSelect.value ? Number(dom.assignNotebookSelect.value) : null,
            is_quick: 0,
        };

        try {
            await updateNote(state.assigningNote.id, payload);
            state.quickNotes = state.quickNotes.filter(
                (item) => Number(item.id) !== Number(state.assigningNote.id)
            );
            closeAssignModal();
            renderQuickNotes();
            showToast('Nota movida al módulo de Notas');
            if (onAssignedToNotes) {
                onAssignedToNotes();
            }
        } catch (error) {
            showToast(`No se pudo asignar la nota: ${error.message}`, 'error');
        }
    }

    function bindEvents() {
        dom.saveBtn.addEventListener('click', handleQuickCapture);

        [dom.titleInput, dom.contentInput].forEach((input) => {
            input.addEventListener('keydown', (event) => {
                if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                    event.preventDefault();
                    handleQuickCapture();
                }
            });
        });

        dom.assignAreaSelect.addEventListener('change', () => {
            populateAssignNotebooks(dom.assignAreaSelect.value || null);
        });

        dom.assignForm.addEventListener('submit', handleAssignSubmit);
        dom.assignCancelBtn.addEventListener('click', closeAssignModal);
        dom.assignModalCloseBtn.addEventListener('click', closeAssignModal);

        dom.assignModal.addEventListener('click', (event) => {
            if (event.target === dom.assignModal) {
                closeAssignModal();
            }
        });

        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && !dom.assignModal.hidden) {
                closeAssignModal();
            }
        });
    }

    bindEvents();

    return {
        async onActivate() {
            populateAssignAreas();
            await loadQuickNotes();
            dom.contentInput.focus();
        },
        onAreasLoaded() {
            populateAssignAreas();
        },
        async refreshCount() {
            await loadQuickNotes();
        },
    };
}
