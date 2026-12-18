import {
    fetchNotes,
    fetchNote,
    createNote,
    updateNote,
    deleteNote,
} from './api.js';
import { renderMarkdown, escapeHtml } from './markdown.js';

const MODE_STORAGE_KEY = 'sb_notes_mode';
const AUTOSAVE_DELAY_MS = 800;

export function initNotesModule({ getAreas, getAreaFilter, showToast }) {
    const state = {
        notes: [],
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
        searchInput: document.getElementById('noteSearchInput'),
        newNoteBtn: document.getElementById('newNoteBtn'),
        emptyNewNoteBtn: document.getElementById('emptyNewNoteBtn'),
        notesList: document.getElementById('notesList'),
        emptyState: document.getElementById('noteEmptyState'),
        editorShell: document.getElementById('noteEditorShell'),
        titleInput: document.getElementById('noteTitleInput'),
        areaSelect: document.getElementById('noteAreaSelect'),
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
        const currentValue = dom.areaSelect.value;
        dom.areaSelect.innerHTML = '<option value="">Sin área</option>';

        getAreas().forEach((area) => {
            const option = document.createElement('option');
            option.value = String(area.id);
            option.textContent = area.name;
            dom.areaSelect.appendChild(option);
        });

        if (state.activeNote) {
            dom.areaSelect.value = state.activeNote.area_id ? String(state.activeNote.area_id) : '';
        } else if (currentValue) {
            dom.areaSelect.value = currentValue;
        }
    }

    function renderNotesList() {
        dom.notesList.innerHTML = '';

        if (state.notes.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'notes-list-empty';
            empty.textContent = state.searchQuery
                ? 'Sin coincidencias para tu búsqueda.'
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

            item.innerHTML = `
                <div class="note-list-item-head">
                    <span class="note-list-item-title">${escapeHtml(note.title)}</span>
                    ${pinBadge}
                </div>
                <div class="note-list-item-meta">
                    ${areaBadge}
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
        dom.contentInput.value = state.activeNote.content_md || '';
        updatePinButton(state.activeNote.is_pinned);
        dom.preview.innerHTML = renderMarkdown(state.activeNote.content_md || '');
        renderBacklinks(state.activeNote.backlinks);
        setSaveStatus('Guardado', 'saved');
    }

    function syncNoteInList(updatedNote) {
        const index = state.notes.findIndex((item) => Number(item.id) === Number(updatedNote.id));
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

        const payload = {
            title,
            area_id: dom.areaSelect.value ? Number(dom.areaSelect.value) : null,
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

    async function createAndOpenNote(customTitle = 'Nota sin título', initialContent = '') {
        await flushPendingSave();

        try {
            const created = await createNote({
                title: customTitle,
                area_id: getAreaFilter(),
                content_md: initialContent,
                is_pinned: 0,
            });

            state.activeNote = created;
            state.dirty = false;
            await loadNotesList();
            renderActiveNote();
            renderNotesList();

            if (customTitle === 'Nota sin título') {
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
            await loadNotesList({ selectFirstIfEmpty: true });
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
            await createAndOpenNote(cleanTarget, `# ${cleanTarget}\n\n`);
        }
    }

    function bindEvents() {
        applyMode(state.mode);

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
                await loadNotesList();
            }
        },
    };
}
