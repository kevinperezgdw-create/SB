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
        fetchNote,
        createNote,
        updateNote,
        deleteNote,
        fetchNotebooks,
        createNotebook,
        updateNotebook,
        deleteNotebook,
    },
    { renderMarkdown, escapeHtml },
] = await Promise.all([
    import(versionedModule('./api.js')),
    import(versionedModule('./markdown.js')),
]);

const MODE_STORAGE_KEY = 'sb_notes_mode';
const AUTOSAVE_DELAY_MS = 800;

export function initNotesModule({ getAreas, getAreaFilter, showToast }) {
    const state = {
        notes: [],
        notebooks: [],
        allNotebooks: [],
        selectedNotebookId: null,
        editingNotebookId: null,
        activeNote: null,
        searchQuery: '',
        mode: window.localStorage.getItem(MODE_STORAGE_KEY) || 'split',
        dirty: false,
        autosaveTimer: null,
        searchTimer: null,
        isSaving: false,
        initialized: false,
    };

    const dom = {
        workspace: document.getElementById('notesWorkspace'),
        allNotesNotebookBtn: document.getElementById('allNotesNotebookBtn'),
        notebooksList: document.getElementById('notebooksList'),
        newNotebookBtn: document.getElementById('newNotebookBtn'),
        notebookModal: document.getElementById('notebookModal'),
        notebookModalTitle: document.getElementById('notebookModalTitle'),
        notebookModalCloseBtn: document.getElementById('notebookModalCloseBtn'),
        notebookForm: document.getElementById('notebookForm'),
        notebookIdInput: document.getElementById('notebookId'),
        notebookTitleInput: document.getElementById('notebookTitle'),
        notebookAreaSelect: document.getElementById('notebookArea'),
        notebookDescriptionInput: document.getElementById('notebookDescription'),
        notebookDeleteBtn: document.getElementById('notebookDeleteBtn'),
        notebookCancelBtn: document.getElementById('notebookCancelBtn'),
        searchInput: document.getElementById('noteSearchInput'),
        newNoteBtn: document.getElementById('newNoteBtn'),
        emptyNewNoteBtn: document.getElementById('emptyNewNoteBtn'),
        notesList: document.getElementById('notesList'),
        emptyState: document.getElementById('noteEmptyState'),
        editorShell: document.getElementById('noteEditorShell'),
        titleInput: document.getElementById('noteTitleInput'),
        areaSelect: document.getElementById('noteAreaSelect'),
        notebookSelect: document.getElementById('noteNotebookSelect'),
        pinBtn: document.getElementById('notePinBtn'),
        deleteBtn: document.getElementById('noteDeleteBtn'),
        modeGroup: document.getElementById('noteModeGroup'),
        saveStatus: document.getElementById('noteSaveStatus'),
        editorBody: document.getElementById('noteEditorBody'),
        contentInput: document.getElementById('noteContentInput'),
        preview: document.getElementById('notePreview'),
        backlinksCount: document.getElementById('backlinksCount'),
        backlinksList: document.getElementById('noteBacklinksList'),
    };

    function sanitizeColor(color) {
        return typeof color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(color)
            ? color
            : '#64748b';
    }

    function formatShortDate(dateTimeStr) {
        if (!dateTimeStr) {
            return '';
        }
        const datePart = String(dateTimeStr).split(' ')[0];
        const [year, month, day] = datePart.split('-');
        if (!year || !month || !day) {
            return dateTimeStr;
        }
        return `${day}/${month}/${year}`;
    }

    function setSaveStatus(text, statusClass = 'saved') {
        dom.saveStatus.textContent = text;
        dom.saveStatus.className = `note-save-status note-save-status--${statusClass}`;
    }

    function applyMode(mode) {
        const validMode = ['edit', 'split', 'preview'].includes(mode) ? mode : 'split';
        state.mode = validMode;
        window.localStorage.setItem(MODE_STORAGE_KEY, validMode);

        dom.editorBody.dataset.mode = validMode;
        dom.modeGroup.querySelectorAll('.filter-pill').forEach((btn) => {
            btn.classList.toggle('is-active', btn.dataset.mode === validMode);
        });
    }

    function populateAreasSelect() {
        const currentNoteArea = dom.areaSelect.value;
        const currentNotebookArea = dom.notebookAreaSelect.value;

        dom.areaSelect.innerHTML = '<option value="">Sin área</option>';
        dom.notebookAreaSelect.innerHTML = '<option value="">Sin área</option>';

        getAreas().forEach((area) => {
            const opt1 = document.createElement('option');
            opt1.value = String(area.id);
            opt1.textContent = area.name;
            dom.areaSelect.appendChild(opt1);

            const opt2 = document.createElement('option');
            opt2.value = String(area.id);
            opt2.textContent = area.name;
            dom.notebookAreaSelect.appendChild(opt2);
        });

        if (state.activeNote) {
            dom.areaSelect.value = state.activeNote.area_id ? String(state.activeNote.area_id) : '';
        } else if (currentNoteArea) {
            dom.areaSelect.value = currentNoteArea;
        }

        if (currentNotebookArea) {
            dom.notebookAreaSelect.value = currentNotebookArea;
        }
    }

    function populateNotebooksSelect() {
        const previousValue = dom.notebookSelect.value;
        dom.notebookSelect.innerHTML = '<option value="">Sin cuaderno</option>';

        state.allNotebooks.forEach((notebook) => {
            const option = document.createElement('option');
            option.value = String(notebook.id);
            option.textContent = notebook.area_name
                ? `${notebook.title} (${notebook.area_name})`
                : notebook.title;
            dom.notebookSelect.appendChild(option);
        });

        if (state.activeNote) {
            dom.notebookSelect.value = state.activeNote.notebook_id
                ? String(state.activeNote.notebook_id)
                : '';
        } else if (previousValue) {
            dom.notebookSelect.value = previousValue;
        }
    }

    function updateNewNoteButtonLabel() {
        const label = state.selectedNotebookId !== null ? '+ Nueva página' : '+ Nueva nota';
        dom.newNoteBtn.textContent = label;
    }

    function renderNotebooksBar() {
        dom.allNotesNotebookBtn.classList.toggle('is-active', state.selectedNotebookId === null);
        dom.notebooksList.innerHTML = '';

        state.notebooks.forEach((notebook) => {
            const wrap = document.createElement('div');
            wrap.className = 'notebook-chip-wrap';

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'notebook-chip';
            if (Number(state.selectedNotebookId) === Number(notebook.id)) {
                btn.classList.add('is-active');
            }
            if (notebook.description) {
                btn.title = notebook.description;
            }

            const dotHtml = notebook.area_color
                ? `<span class="area-dot" style="background-color: ${sanitizeColor(notebook.area_color)};"></span>`
                : '';

            btn.innerHTML = `
                ${dotHtml}
                <span class="notebook-chip-title">${escapeHtml(notebook.title)}</span>
                <span class="notebook-chip-count">${Number(notebook.pages_count || 0)}</span>
            `;

            btn.addEventListener('click', () => selectNotebook(Number(notebook.id)));

            const editBtn = document.createElement('button');
            editBtn.type = 'button';
            editBtn.className = 'notebook-chip-edit';
            editBtn.title = `Editar cuaderno ${notebook.title}`;
            editBtn.setAttribute('aria-label', `Editar cuaderno ${notebook.title}`);
            editBtn.innerHTML = `
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M12 20h9"></path>
                    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"></path>
                </svg>
            `;
            editBtn.addEventListener('click', (event) => {
                event.stopPropagation();
                openEditNotebookModal(notebook);
            });

            wrap.appendChild(btn);
            wrap.appendChild(editBtn);
            dom.notebooksList.appendChild(wrap);
        });

        updateNewNoteButtonLabel();
    }

    async function loadNotebooks() {
        try {
            const areaFilter = getAreaFilter();
            const [filteredNotebooks, allNotebooks] = await Promise.all([
                fetchNotebooks({ areaId: areaFilter }),
                areaFilter !== null ? fetchNotebooks() : Promise.resolve(null),
            ]);

            state.notebooks = filteredNotebooks;
            state.allNotebooks = allNotebooks ?? filteredNotebooks;

            if (
                state.selectedNotebookId !== null &&
                !state.notebooks.some((nb) => Number(nb.id) === Number(state.selectedNotebookId))
            ) {
                state.selectedNotebookId = null;
            }

            renderNotebooksBar();
            populateNotebooksSelect();
        } catch (error) {
            showToast(`Error cargando cuadernos: ${error.message}`, 'error');
        }
    }

    async function selectNotebook(notebookId) {
        if (state.selectedNotebookId === notebookId) {
            return;
        }

        await flushPendingSave();
        state.selectedNotebookId = notebookId;
        renderNotebooksBar();
        await loadNotesList({ selectFirstIfEmpty: false });
    }

    function renderNotesList() {
        dom.notesList.innerHTML = '';

        if (state.notes.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'notes-list-empty';
            empty.textContent = state.searchQuery
                ? 'Sin coincidencias para tu búsqueda.'
                : state.selectedNotebookId !== null
                    ? 'Este cuaderno aún no tiene páginas.'
                    : 'No hay notas en esta vista.';
            dom.notesList.appendChild(empty);
            return;
        }

        const activeId = state.activeNote ? Number(state.activeNote.id) : null;

        state.notes.forEach((note) => {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'note-list-item';
            if (Number(note.id) === activeId) {
                item.classList.add('is-active');
            }

            const isPinned = Number(note.is_pinned) === 1;
            const pinBadge = isPinned
                ? '<span class="note-pin-indicator" title="Nota fijada">&#9733;</span>'
                : '';

            const areaBadge = note.area_name
                ? `<span class="badge badge-area">
                       <span class="badge-area-dot" style="background-color: ${sanitizeColor(note.area_color)};"></span>
                       <span>${escapeHtml(note.area_name)}</span>
                   </span>`
                : '';

            const notebookBadge = state.selectedNotebookId === null && note.notebook_title
                ? `<span class="badge badge-notebook">${escapeHtml(note.notebook_title)}</span>`
                : '';

            item.innerHTML = `
                <div class="note-list-item-head">
                    <span class="note-list-item-title">${escapeHtml(note.title)}</span>
                    ${pinBadge}
                </div>
                <div class="note-list-item-meta">
                    ${areaBadge}
                    ${notebookBadge}
                    <span class="note-list-date">${escapeHtml(formatShortDate(note.updated_at))}</span>
                </div>
            `;

            item.addEventListener('click', () => openNoteById(note.id));
            dom.notesList.appendChild(item);
        });
    }

    function renderBacklinks(backlinks) {
        const items = Array.isArray(backlinks) ? backlinks : [];
        dom.backlinksCount.textContent = String(items.length);
        dom.backlinksList.innerHTML = '';

        if (items.length === 0) {
            const empty = document.createElement('span');
            empty.className = 'backlinks-empty';
            empty.textContent = 'Ninguna nota enlaza todavía a esta nota.';
            dom.backlinksList.appendChild(empty);
            return;
        }

        items.forEach((linkNote) => {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'backlink-chip';
            chip.textContent = `[[${linkNote.title}]]`;
            chip.addEventListener('click', () => openNoteById(linkNote.id));
            dom.backlinksList.appendChild(chip);
        });
    }

    function updatePinButton(isPinned) {
        const pinned = Number(isPinned) === 1;
        dom.pinBtn.classList.toggle('is-pinned', pinned);
        dom.pinBtn.setAttribute('aria-pressed', pinned ? 'true' : 'false');
        dom.pinBtn.title = pinned ? 'Desfijar nota' : 'Fijar nota';
        dom.pinBtn.textContent = pinned ? '★ Fijada' : '☆ Fijar';
    }

    function renderActiveNote() {
        if (!state.activeNote) {
            dom.editorShell.hidden = true;
            dom.emptyState.hidden = false;
            return;
        }

        dom.emptyState.hidden = true;
        dom.editorShell.hidden = false;

        dom.titleInput.value = state.activeNote.title || '';
        dom.areaSelect.value = state.activeNote.area_id ? String(state.activeNote.area_id) : '';
        dom.notebookSelect.value = state.activeNote.notebook_id ? String(state.activeNote.notebook_id) : '';
        dom.contentInput.value = state.activeNote.content_md || '';
        updatePinButton(state.activeNote.is_pinned);
        dom.preview.innerHTML = renderMarkdown(state.activeNote.content_md || '');
        renderBacklinks(state.activeNote.backlinks);
        setSaveStatus('Guardado', 'saved');
    }

    function syncNoteInList(updatedNote) {
        const matchesNotebook =
            state.selectedNotebookId === null ||
            Number(updatedNote.notebook_id) === Number(state.selectedNotebookId);

        const index = state.notes.findIndex((item) => Number(item.id) === Number(updatedNote.id));
        if (!matchesNotebook) {
            if (index !== -1) {
                state.notes.splice(index, 1);
            }
            renderNotesList();
            return;
        }

        if (index !== -1) {
            state.notes[index] = {
                ...state.notes[index],
                ...updatedNote,
            };
        } else {
            state.notes.unshift(updatedNote);
        }

        state.notes.sort((a, b) => {
            const pinDiff = Number(b.is_pinned) - Number(a.is_pinned);
            if (pinDiff !== 0) {
                return pinDiff;
            }
            return String(b.updated_at || '').localeCompare(String(a.updated_at || ''));
        });

        renderNotesList();
    }

    async function persistActiveNote() {
        if (!state.activeNote || state.isSaving) {
            return;
        }

        const noteId = Number(state.activeNote.id);
        const title = dom.titleInput.value.trim();

        if (!title) {
            setSaveStatus('Título requerido', 'error');
            return;
        }

        const previousNotebookId = state.activeNote.notebook_id
            ? Number(state.activeNote.notebook_id)
            : null;
        const nextNotebookId = dom.notebookSelect.value ? Number(dom.notebookSelect.value) : null;

        const payload = {
            title,
            area_id: dom.areaSelect.value ? Number(dom.areaSelect.value) : null,
            notebook_id: nextNotebookId,
            content_md: dom.contentInput.value,
            is_pinned: Number(state.activeNote.is_pinned) === 1 ? 1 : 0,
        };

        state.isSaving = true;
        state.dirty = false;
        setSaveStatus('Guardando...', 'saving');

        try {
            const updated = await updateNote(noteId, payload);
            if (state.activeNote && Number(state.activeNote.id) === noteId) {
                state.activeNote = updated;
                renderBacklinks(updated.backlinks);
                updatePinButton(updated.is_pinned);
                setSaveStatus(state.dirty ? 'Sin guardar' : 'Guardado', state.dirty ? 'dirty' : 'saved');
            }
            syncNoteInList(updated);
            if (previousNotebookId !== nextNotebookId) {
                await loadNotebooks();
            }
        } catch (error) {
            state.dirty = true;
            setSaveStatus('Error al guardar', 'error');
            showToast(`No se pudo guardar la nota: ${error.message}`, 'error');
        } finally {
            state.isSaving = false;
        }
    }

    async function flushPendingSave() {
        if (state.autosaveTimer) {
            window.clearTimeout(state.autosaveTimer);
            state.autosaveTimer = null;
        }

        if (state.dirty && state.activeNote) {
            await persistActiveNote();
        }
    }

    function scheduleAutosave() {
        if (!state.activeNote) {
            return;
        }

        state.dirty = true;
        setSaveStatus('Sin guardar', 'dirty');

        if (state.autosaveTimer) {
            window.clearTimeout(state.autosaveTimer);
        }

        state.autosaveTimer = window.setTimeout(() => {
            state.autosaveTimer = null;
            persistActiveNote();
        }, AUTOSAVE_DELAY_MS);
    }

    async function loadNotesList({ selectFirstIfEmpty = false } = {}) {
        try {
            state.notes = await fetchNotes({
                areaId: getAreaFilter(),
                notebookId: state.selectedNotebookId,
                q: state.searchQuery,
            });
            renderNotesList();

            if (selectFirstIfEmpty && !state.activeNote && state.notes.length > 0) {
                await openNoteById(state.notes[0].id);
            }
        } catch (error) {
            showToast(`Error cargando notas: ${error.message}`, 'error');
        }
    }

    async function openNoteById(id) {
        if (state.activeNote && Number(state.activeNote.id) === Number(id)) {
            return;
        }

        await flushPendingSave();

        try {
            const fullNote = await fetchNote({ id });
            state.activeNote = fullNote;
            state.dirty = false;
            renderActiveNote();
            renderNotesList();
        } catch (error) {
            showToast(`No se pudo abrir la nota: ${error.message}`, 'error');
        }
    }

    async function createAndOpenNote(
        customTitle = null,
        initialContent = '',
        { ignoreSelectedNotebook = false } = {}
    ) {
        await flushPendingSave();

        const targetNotebookId = ignoreSelectedNotebook ? null : state.selectedNotebookId;
        const selectedNotebook = targetNotebookId !== null
            ? state.notebooks.find((nb) => Number(nb.id) === Number(targetNotebookId))
            : null;
        const resolvedTitle = customTitle || (targetNotebookId !== null ? 'Página sin título' : 'Nota sin título');
        const resolvedAreaId = selectedNotebook?.area_id
            ? Number(selectedNotebook.area_id)
            : getAreaFilter();

        try {
            const created = await createNote({
                title: resolvedTitle,
                area_id: resolvedAreaId,
                notebook_id: targetNotebookId,
                content_md: initialContent,
                is_pinned: 0,
            });

            state.activeNote = created;
            state.dirty = false;
            await Promise.all([loadNotesList(), loadNotebooks()]);
            renderActiveNote();
            renderNotesList();

            if (!customTitle) {
                dom.titleInput.focus();
                dom.titleInput.select();
            } else {
                dom.contentInput.focus();
            }
        } catch (error) {
            showToast(`No se pudo crear la nota: ${error.message}`, 'error');
        }
    }

    async function handleDeleteActiveNote() {
        if (!state.activeNote) {
            return;
        }

        const confirmed = window.confirm(`¿Eliminar la nota "${state.activeNote.title}" de forma permanente?`);
        if (!confirmed) {
            return;
        }

        if (state.autosaveTimer) {
            window.clearTimeout(state.autosaveTimer);
            state.autosaveTimer = null;
        }
        state.dirty = false;

        try {
            await deleteNote(state.activeNote.id);
            state.activeNote = null;
            showToast('Nota eliminada');
            await Promise.all([
                loadNotesList({ selectFirstIfEmpty: true }),
                loadNotebooks(),
            ]);
            renderActiveNote();
        } catch (error) {
            showToast(`No se pudo eliminar la nota: ${error.message}`, 'error');
        }
    }

    async function handleWikilinkClick(targetName) {
        const cleanTarget = String(targetName || '').trim();
        if (!cleanTarget) {
            return;
        }

        await flushPendingSave();

        const targetLower = cleanTarget.toLowerCase();
        let match = state.notes.find(
            (n) =>
                String(n.title || '').toLowerCase() === targetLower ||
                String(n.slug || '').toLowerCase() === targetLower
        );

        if (!match) {
            try {
                const allMatches = await fetchNotes({ q: cleanTarget });
                match = allMatches.find(
                    (n) =>
                        String(n.title || '').toLowerCase() === targetLower ||
                        String(n.slug || '').toLowerCase() === targetLower
                );
            } catch (error) {
                showToast(`Error buscando nota enlazada: ${error.message}`, 'error');
                return;
            }
        }

        if (match) {
            await openNoteById(match.id);
            return;
        }

        const createConfirm = window.confirm(
            `La nota "[[${cleanTarget}]]" no existe todavía. ¿Quieres crearla y abrirla ahora?`
        );
        if (createConfirm) {
            await createAndOpenNote(cleanTarget, `# ${cleanTarget}\n\n`, {
                ignoreSelectedNotebook: true,
            });
        }
    }

    /* Modal de Cuaderno */
    function openCreateNotebookModal() {
        state.editingNotebookId = null;
        dom.notebookModalTitle.textContent = 'Nuevo cuaderno';
        dom.notebookForm.reset();
        dom.notebookIdInput.value = '';
        dom.notebookAreaSelect.value = getAreaFilter() !== null ? String(getAreaFilter()) : '';
        dom.notebookDeleteBtn.hidden = true;
        dom.notebookModal.hidden = false;
        dom.notebookTitleInput.focus();
    }

    function openEditNotebookModal(notebook) {
        state.editingNotebookId = Number(notebook.id);
        dom.notebookModalTitle.textContent = 'Editar cuaderno';
        dom.notebookIdInput.value = String(notebook.id);
        dom.notebookTitleInput.value = notebook.title || '';
        dom.notebookAreaSelect.value = notebook.area_id ? String(notebook.area_id) : '';
        dom.notebookDescriptionInput.value = notebook.description || '';
        dom.notebookDeleteBtn.hidden = false;
        dom.notebookModal.hidden = false;
        dom.notebookTitleInput.focus();
        dom.notebookTitleInput.select();
    }

    function closeNotebookModal() {
        dom.notebookModal.hidden = true;
        state.editingNotebookId = null;
    }

    async function handleNotebookFormSubmit(event) {
        event.preventDefault();

        const title = dom.notebookTitleInput.value.trim();
        if (!title) {
            showToast('El título del cuaderno es obligatorio.', 'error');
            dom.notebookTitleInput.focus();
            return;
        }

        const payload = {
            title,
            area_id: dom.notebookAreaSelect.value ? Number(dom.notebookAreaSelect.value) : null,
            description: dom.notebookDescriptionInput.value.trim() || null,
        };

        try {
            if (state.editingNotebookId) {
                await updateNotebook(state.editingNotebookId, payload);
                showToast('Cuaderno actualizado');
            } else {
                const created = await createNotebook(payload);
                state.selectedNotebookId = Number(created.id);
                showToast('Cuaderno creado');
            }

            closeNotebookModal();
            await loadNotebooks();
            await loadNotesList();
            if (state.activeNote) {
                const refreshedActive = await fetchNote({ id: state.activeNote.id }).catch(() => null);
                if (refreshedActive) {
                    state.activeNote = refreshedActive;
                    renderActiveNote();
                }
            }
        } catch (error) {
            showToast(error.message, 'error');
        }
    }

    async function handleDeleteNotebook() {
        if (!state.editingNotebookId) {
            return;
        }

        const deletedId = state.editingNotebookId;
        const confirmed = window.confirm(
            '¿Eliminar este cuaderno? Sus páginas no se borrarán y pasarán a "Sin cuaderno".'
        );
        if (!confirmed) {
            return;
        }

        try {
            await deleteNotebook(deletedId);
            if (Number(state.selectedNotebookId) === deletedId) {
                state.selectedNotebookId = null;
            }
            if (state.activeNote && Number(state.activeNote.notebook_id) === deletedId) {
                state.activeNote.notebook_id = null;
                state.activeNote.notebook_title = null;
                renderActiveNote();
            }
            closeNotebookModal();
            showToast('Cuaderno eliminado');
            await Promise.all([loadNotebooks(), loadNotesList()]);
        } catch (error) {
            showToast(`No se pudo eliminar el cuaderno: ${error.message}`, 'error');
        }
    }

    function bindEvents() {
        applyMode(state.mode);

        dom.allNotesNotebookBtn.addEventListener('click', () => selectNotebook(null));
        dom.newNotebookBtn.addEventListener('click', openCreateNotebookModal);
        dom.notebookForm.addEventListener('submit', handleNotebookFormSubmit);
        dom.notebookDeleteBtn.addEventListener('click', handleDeleteNotebook);
        dom.notebookCancelBtn.addEventListener('click', closeNotebookModal);
        dom.notebookModalCloseBtn.addEventListener('click', closeNotebookModal);

        dom.notebookModal.addEventListener('click', (event) => {
            if (event.target === dom.notebookModal) {
                closeNotebookModal();
            }
        });

        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && !dom.notebookModal.hidden) {
                closeNotebookModal();
            }
        });

        dom.searchInput.addEventListener('input', () => {
            state.searchQuery = dom.searchInput.value;
            if (state.searchTimer) {
                window.clearTimeout(state.searchTimer);
            }
            state.searchTimer = window.setTimeout(() => {
                loadNotesList();
            }, 250);
        });

        dom.newNoteBtn.addEventListener('click', () => createAndOpenNote());
        dom.emptyNewNoteBtn.addEventListener('click', () => createAndOpenNote());

        dom.titleInput.addEventListener('input', scheduleAutosave);

        dom.contentInput.addEventListener('input', () => {
            dom.preview.innerHTML = renderMarkdown(dom.contentInput.value);
            scheduleAutosave();
        });

        dom.areaSelect.addEventListener('change', () => {
            if (!state.activeNote) {
                return;
            }
            state.dirty = true;
            flushPendingSave();
        });

        dom.notebookSelect.addEventListener('change', () => {
            if (!state.activeNote) {
                return;
            }
            state.dirty = true;
            flushPendingSave();
        });

        dom.pinBtn.addEventListener('click', () => {
            if (!state.activeNote) {
                return;
            }
            state.activeNote.is_pinned = Number(state.activeNote.is_pinned) === 1 ? 0 : 1;
            updatePinButton(state.activeNote.is_pinned);
            state.dirty = true;
            flushPendingSave();
        });

        dom.deleteBtn.addEventListener('click', handleDeleteActiveNote);

        dom.modeGroup.querySelectorAll('.filter-pill').forEach((btn) => {
            btn.addEventListener('click', () => applyMode(btn.dataset.mode));
        });

        dom.preview.addEventListener('click', (event) => {
            const wikilink = event.target.closest('.md-wikilink');
            if (!wikilink) {
                return;
            }
            event.preventDefault();
            handleWikilinkClick(wikilink.dataset.wikilink);
        });
    }

    bindEvents();

    return {
        async onActivate() {
            populateAreasSelect();
            await loadNotebooks();
            if (!state.initialized) {
                state.initialized = true;
                await loadNotesList({ selectFirstIfEmpty: true });
                renderActiveNote();
            } else {
                await loadNotesList();
            }
        },
        onAreasLoaded() {
            populateAreasSelect();
        },
        async onAreaFilterChange() {
            if (state.initialized) {
                await loadNotebooks();
                await loadNotesList();
            }
        },
    };
}
