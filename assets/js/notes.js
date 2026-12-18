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
    { escapeHtml },
] = await Promise.all([
    import(versionedModule('./api.js')),
    import(versionedModule('./markdown.js')),
]);

const AUTOSAVE_DELAY_MS = 800;

function stripHtmlTags(html) {
    return String(html || '')
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#0?39;/gi, "'")
        .replace(/\s+/g, ' ')
        .trim();
}

function parseContentToEditorData(rawContent) {
    const text = String(rawContent || '');
    const trimmed = text.trim();

    if (!trimmed) {
        return { blocks: [] };
    }

    if (trimmed.startsWith('{')) {
        try {
            const parsed = JSON.parse(trimmed);
            if (parsed && Array.isArray(parsed.blocks)) {
                return parsed;
            }
        } catch {
            // Si no es JSON válido, se trata como texto plano/Markdown antiguo
        }
    }

    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    const blocks = [];
    let buffer = [];

    const flushBuffer = () => {
        if (buffer.length === 0) {
            return;
        }
        const paragraphText = escapeHtml(buffer.join('\n')).replace(/\n/g, '<br>');
        blocks.push({
            type: 'paragraph',
            data: { text: paragraphText },
        });
        buffer = [];
    };

    for (const line of lines) {
        if (line.trim() === '') {
            flushBuffer();
        } else {
            buffer.push(line);
        }
    }
    flushBuffer();

    return {
        time: Date.now(),
        blocks,
    };
}

function extractPlainTextFromBlocks(blocks) {
    const fragments = [];

    for (const block of blocks) {
        if (!block || !block.data) {
            continue;
        }

        const data = block.data;
        switch (block.type) {
            case 'paragraph':
            case 'header':
            case 'quote': {
                const txt = stripHtmlTags(data.text);
                if (txt) {
                    fragments.push(txt);
                }
                break;
            }
            case 'code': {
                const code = String(data.code || '').replace(/\s+/g, ' ').trim();
                if (code) {
                    fragments.push(code);
                }
                break;
            }
            case 'list': {
                const items = Array.isArray(data.items) ? data.items : [];
                for (const item of items) {
                    const txt = typeof item === 'string'
                        ? stripHtmlTags(item)
                        : stripHtmlTags(item?.content || '');
                    if (txt) {
                        fragments.push(txt);
                    }
                }
                break;
            }
            case 'checklist': {
                const items = Array.isArray(data.items) ? data.items : [];
                for (const item of items) {
                    const txt = stripHtmlTags(item?.text || '');
                    if (txt) {
                        fragments.push(txt);
                    }
                }
                break;
            }
            case 'table': {
                const rows = Array.isArray(data.content) ? data.content : [];
                for (const row of rows) {
                    if (!Array.isArray(row)) {
                        continue;
                    }
                    const cells = row.map((cell) => stripHtmlTags(cell)).filter(Boolean);
                    if (cells.length > 0) {
                        fragments.push(cells.join(' · '));
                    }
                }
                break;
            }
            default:
                break;
        }

        if (fragments.join(' ').length >= 140) {
            break;
        }
    }

    return fragments.join(' ').replace(/\s+/g, ' ').trim();
}

function extractPlainTextPreview(rawContent, maxLen = 96) {
    const trimmed = String(rawContent || '').trim();
    if (!trimmed) {
        return '';
    }

    let plain = '';
    if (trimmed.startsWith('{')) {
        try {
            const parsed = JSON.parse(trimmed);
            if (parsed && Array.isArray(parsed.blocks)) {
                plain = extractPlainTextFromBlocks(parsed.blocks);
            }
        } catch {
            plain = '';
        }
    }

    if (!plain && !trimmed.startsWith('{')) {
        plain = trimmed
            .replace(/```[\s\S]*?```/g, ' ')
            .replace(/[#>*_`~]/g, '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    if (plain.length > maxLen) {
        return `${plain.slice(0, maxLen - 3).trimEnd()}...`;
    }

    return plain;
}

function buildEditorTools() {
    const tools = {};
    const headerTool = window.Header;
    const listTool = window.EditorjsList || window.List;
    const checklistTool = window.Checklist;
    const codeTool = window.CodeTool || window.Code;
    const quoteTool = window.Quote;
    const tableTool = window.Table;
    const delimiterTool = window.Delimiter;

    if (headerTool) {
        tools.header = {
            class: headerTool,
            inlineToolbar: true,
            config: {
                placeholder: 'Encabezado...',
                levels: [1, 2, 3],
                defaultLevel: 2,
            },
        };
    }

    if (listTool) {
        tools.list = {
            class: listTool,
            inlineToolbar: true,
        };
    }

    if (checklistTool) {
        tools.checklist = {
            class: checklistTool,
            inlineToolbar: true,
        };
    }

    if (codeTool) {
        tools.code = {
            class: codeTool,
            config: {
                placeholder: 'Pega o escribe código aquí...',
            },
        };
    }

    if (quoteTool) {
        tools.quote = {
            class: quoteTool,
            inlineToolbar: true,
            config: {
                quotePlaceholder: 'Escribe una cita...',
                captionPlaceholder: 'Autor o fuente',
            },
        };
    }

    if (tableTool) {
        tools.table = {
            class: tableTool,
            inlineToolbar: true,
        };
    }

    if (delimiterTool) {
        tools.delimiter = delimiterTool;
    }

    return tools;
}

export function initNotesModule({ getAreas, getAreaFilter, showToast }) {
    const state = {
        notes: [],
        notebooks: [],
        allNotebooks: [],
        selectedNotebookId: null,
        editingNotebookId: null,
        activeNote: null,
        searchQuery: '',
        dirty: false,
        autosaveTimer: null,
        searchTimer: null,
        isSaving: false,
        initialized: false,
        editorInstance: null,
        isHydratingEditor: false,
        editorLoadToken: 0,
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
        saveStatus: document.getElementById('noteSaveStatus'),
        editorHolder: document.getElementById('editorjs'),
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

    function renderNotebooksBar() {
        const showingAllAreas = getAreaFilter() === null;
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

            let areaMarkup = '';
            if (showingAllAreas && notebook.area_name) {
                areaMarkup = `<span class="notebook-chip-area">
                    <span class="area-dot" style="background-color: ${sanitizeColor(notebook.area_color)};"></span>
                    <span>${escapeHtml(notebook.area_name)}</span>
                </span>`;
            } else if (notebook.area_color) {
                areaMarkup = `<span class="area-dot" style="background-color: ${sanitizeColor(notebook.area_color)};"></span>`;
            }

            btn.innerHTML = `
                <span class="notebook-chip-title">${escapeHtml(notebook.title)}</span>
                ${areaMarkup}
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
                    : 'No hay páginas en esta vista.';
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
                ? '<span class="note-pin-indicator" title="Página fijada">&#9733;</span>'
                : '';

            const previewText = extractPlainTextPreview(note.content_md);
            const previewHtml = previewText
                ? `<div class="note-list-preview">${escapeHtml(previewText)}</div>`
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
                ${previewHtml}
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
            empty.textContent = 'Ninguna página enlaza todavía a esta página.';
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
        dom.pinBtn.title = pinned ? 'Desfijar página' : 'Fijar página';
        dom.pinBtn.textContent = pinned ? '★ Fijada' : '☆ Fijar';
    }

    async function destroyEditor() {
        const instance = state.editorInstance;
        state.editorInstance = null;

        if (!instance) {
            dom.editorHolder.innerHTML = '';
            return;
        }

        try {
            if (instance.isReady) {
                await instance.isReady;
            }
            if (typeof instance.destroy === 'function') {
                instance.destroy();
            }
        } catch {
            // Limpiar el DOM aunque la instancia anterior ya se haya desmontado
        } finally {
            dom.editorHolder.innerHTML = '';
        }
    }

    async function mountEditor(rawContent) {
        const token = ++state.editorLoadToken;
        state.isHydratingEditor = true;

        await destroyEditor();

        if (token !== state.editorLoadToken) {
            return;
        }

        if (typeof window.EditorJS !== 'function') {
            state.isHydratingEditor = false;
            showToast('No se pudo cargar Editor.js desde el CDN.', 'error');
            return;
        }

        const initialData = parseContentToEditorData(rawContent);

        const editor = new window.EditorJS({
            holder: 'editorjs',
            autofocus: false,
            placeholder: 'Escribe aquí o pulsa + para añadir bloques (títulos, listas, código, citas, tablas)...',
            tools: buildEditorTools(),
            data: initialData,
            onChange: () => {
                if (state.isHydratingEditor || token !== state.editorLoadToken) {
                    return;
                }
                scheduleAutosave();
            },
        });

        state.editorInstance = editor;

        try {
            await editor.isReady;
        } catch (error) {
            if (token === state.editorLoadToken) {
                showToast(`Error iniciando el editor: ${error?.message || error}`, 'error');
            }
        } finally {
            if (token === state.editorLoadToken) {
                state.isHydratingEditor = false;
            }
        }
    }

    async function renderActiveNote() {
        if (!state.activeNote) {
            dom.editorShell.hidden = true;
            dom.emptyState.hidden = false;
            await destroyEditor();
            return;
        }

        dom.emptyState.hidden = true;
        dom.editorShell.hidden = false;

        dom.titleInput.value = state.activeNote.title || '';
        dom.areaSelect.value = state.activeNote.area_id ? String(state.activeNote.area_id) : '';
        dom.notebookSelect.value = state.activeNote.notebook_id ? String(state.activeNote.notebook_id) : '';
        updatePinButton(state.activeNote.is_pinned);
        renderBacklinks(state.activeNote.backlinks);
        setSaveStatus('Guardado', 'saved');

        await mountEditor(state.activeNote.content_md || '');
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

        let serializedContent = state.activeNote.content_md || '';
        if (state.editorInstance && !state.isHydratingEditor) {
            try {
                await state.editorInstance.isReady;
                const savedOutput = await state.editorInstance.save();
                serializedContent = JSON.stringify(savedOutput);
            } catch (error) {
                setSaveStatus('Error al leer bloques', 'error');
                showToast(`No se pudo leer el contenido: ${error.message}`, 'error');
                return;
            }
        }

        const payload = {
            title,
            area_id: dom.areaSelect.value ? Number(dom.areaSelect.value) : null,
            notebook_id: nextNotebookId,
            content_md: serializedContent,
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
            showToast(`No se pudo guardar la página: ${error.message}`, 'error');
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
            showToast(`Error cargando páginas: ${error.message}`, 'error');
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
            renderNotesList();
            await renderActiveNote();
        } catch (error) {
            showToast(`No se pudo abrir la página: ${error.message}`, 'error');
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
        const resolvedTitle = customTitle || 'Página sin título';
        const resolvedAreaId = selectedNotebook?.area_id
            ? Number(selectedNotebook.area_id)
            : getAreaFilter();

        const serializedInitial = initialContent
            ? JSON.stringify(parseContentToEditorData(initialContent))
            : JSON.stringify({ time: Date.now(), blocks: [] });

        try {
            const created = await createNote({
                title: resolvedTitle,
                area_id: resolvedAreaId,
                notebook_id: targetNotebookId,
                content_md: serializedInitial,
                is_pinned: 0,
            });

            state.activeNote = created;
            state.dirty = false;
            await Promise.all([loadNotesList(), loadNotebooks()]);
            renderNotesList();
            await renderActiveNote();

            if (!customTitle) {
                dom.titleInput.focus();
                dom.titleInput.select();
            }
        } catch (error) {
            showToast(`No se pudo crear la página: ${error.message}`, 'error');
        }
    }

    async function handleDeleteActiveNote() {
        if (!state.activeNote) {
            return;
        }

        const confirmed = window.confirm(`¿Eliminar la página "${state.activeNote.title}" de forma permanente?`);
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
            showToast('Página eliminada');
            await Promise.all([
                loadNotesList({ selectFirstIfEmpty: true }),
                loadNotebooks(),
            ]);
            await renderActiveNote();
        } catch (error) {
            showToast(`No se pudo eliminar la página: ${error.message}`, 'error');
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
                    dom.areaSelect.value = refreshedActive.area_id ? String(refreshedActive.area_id) : '';
                    dom.notebookSelect.value = refreshedActive.notebook_id ? String(refreshedActive.notebook_id) : '';
                    renderBacklinks(refreshedActive.backlinks);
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
                dom.notebookSelect.value = '';
            }
            closeNotebookModal();
            showToast('Cuaderno eliminado');
            await Promise.all([loadNotebooks(), loadNotesList()]);
        } catch (error) {
            showToast(`No se pudo eliminar el cuaderno: ${error.message}`, 'error');
        }
    }

    function bindEvents() {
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
    }

    bindEvents();

    return {
        async onActivate() {
            populateAreasSelect();
            await loadNotebooks();
            if (!state.initialized) {
                state.initialized = true;
                await loadNotesList({ selectFirstIfEmpty: true });
                if (!state.activeNote) {
                    await renderActiveNote();
                }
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
