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
const EXPANDED_NOTEBOOKS_KEY = 'sb_tree_expanded_notebooks';
const COLLAPSED_SECTIONS_KEY = 'sb_tree_collapsed_sections';

function loadExpandedNotebooks() {
    try {
        const raw = window.localStorage.getItem(EXPANDED_NOTEBOOKS_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return new Set(Array.isArray(parsed) ? parsed.map((id) => Number(id)).filter((id) => id > 0) : []);
    } catch {
        return new Set();
    }
}

function saveExpandedNotebooks(expandedSet) {
    try {
        window.localStorage.setItem(EXPANDED_NOTEBOOKS_KEY, JSON.stringify([...expandedSet]));
    } catch {
        // Ignorar errores de almacenamiento
    }
}

function loadCollapsedSections() {
    try {
        const raw = window.localStorage.getItem(COLLAPSED_SECTIONS_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        return {
            pinned: Boolean(parsed?.pinned),
            loose: Boolean(parsed?.loose),
        };
    } catch {
        return { pinned: false, loose: false };
    }
}

function saveCollapsedSections(sections) {
    try {
        window.localStorage.setItem(COLLAPSED_SECTIONS_KEY, JSON.stringify(sections));
    } catch {
        // Ignorar errores de almacenamiento
    }
}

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

function sanitizeEditorBlocks(blocks) {
    if (!Array.isArray(blocks)) {
        return [];
    }

    const clean = [];
    for (const block of blocks) {
        if (!block || typeof block !== 'object' || typeof block.type !== 'string' || !block.data || typeof block.data !== 'object') {
            continue;
        }

        const { type, data } = block;
        switch (type) {
            case 'paragraph': {
                if (typeof data.text !== 'string') {
                    continue;
                }
                const plain = stripHtmlTags(data.text);
                if (!plain) {
                    continue;
                }
                clean.push({
                    ...block,
                    data: { ...data, text: data.text },
                });
                break;
            }
            case 'header':
            case 'quote': {
                if (typeof data.text !== 'string' || !stripHtmlTags(data.text)) {
                    continue;
                }
                clean.push(block);
                break;
            }
            case 'code': {
                if (typeof data.code !== 'string') {
                    continue;
                }
                clean.push(block);
                break;
            }
            case 'list': {
                if (!Array.isArray(data.items) || data.items.length === 0) {
                    continue;
                }
                clean.push(block);
                break;
            }
            case 'checklist': {
                if (!Array.isArray(data.items) || data.items.length === 0) {
                    continue;
                }
                clean.push({
                    ...block,
                    type: 'list',
                    data: {
                        style: 'checklist',
                        meta: {},
                        items: data.items.map((item) => ({
                            content: typeof item === 'string' ? item : String(item?.text ?? item?.content ?? ''),
                            meta: {
                                checked: Boolean(item?.checked ?? item?.meta?.checked),
                            },
                            items: Array.isArray(item?.items) ? item.items : [],
                        })),
                    },
                });
                break;
            }
            case 'table': {
                if (!Array.isArray(data.content) || data.content.length === 0) {
                    continue;
                }
                clean.push(block);
                break;
            }
            default:
                clean.push(block);
                break;
        }
    }

    return clean;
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
                return {
                    ...parsed,
                    blocks: sanitizeEditorBlocks(parsed.blocks),
                };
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
        if (stripHtmlTags(paragraphText)) {
            blocks.push({
                type: 'paragraph',
                data: { text: paragraphText },
            });
        }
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
        blocks: sanitizeEditorBlocks(blocks),
    };
}

function extractPlainTextFromBlocks(blocks, maxLength = Infinity) {
    const fragments = [];
    let totalLen = 0;

    for (const block of blocks) {
        if (!block || !block.data) {
            continue;
        }

        const data = block.data;
        let chunk = '';

        switch (block.type) {
            case 'paragraph':
            case 'header':
            case 'quote': {
                chunk = stripHtmlTags(data.text);
                break;
            }
            case 'code': {
                chunk = String(data.code || '').replace(/\s+/g, ' ').trim();
                break;
            }
            case 'list': {
                const items = Array.isArray(data.items) ? data.items : [];
                const parts = items
                    .map((item) => (typeof item === 'string' ? stripHtmlTags(item) : stripHtmlTags(item?.content || '')))
                    .filter(Boolean);
                chunk = parts.join(' ');
                break;
            }
            case 'checklist': {
                const items = Array.isArray(data.items) ? data.items : [];
                chunk = items.map((item) => stripHtmlTags(item?.text || '')).filter(Boolean).join(' ');
                break;
            }
            case 'table': {
                const rows = Array.isArray(data.content) ? data.content : [];
                const rowParts = [];
                for (const row of rows) {
                    if (!Array.isArray(row)) {
                        continue;
                    }
                    const cells = row.map((cell) => stripHtmlTags(cell)).filter(Boolean);
                    if (cells.length > 0) {
                        rowParts.push(cells.join(' · '));
                    }
                }
                chunk = rowParts.join(' ');
                break;
            }
            default:
                break;
        }

        if (chunk) {
            fragments.push(chunk);
            totalLen += chunk.length + 1;
        }

        if (totalLen >= maxLength) {
            break;
        }
    }

    return fragments.join(' ').replace(/\s+/g, ' ').trim();
}

function extractFullPlainText(rawContent) {
    const trimmed = String(rawContent || '').trim();
    if (!trimmed) {
        return '';
    }

    if (trimmed.startsWith('{')) {
        try {
            const parsed = JSON.parse(trimmed);
            if (parsed && Array.isArray(parsed.blocks)) {
                return extractPlainTextFromBlocks(parsed.blocks, Infinity);
            }
        } catch {
            // Continuar como texto plano
        }
    }

    return trimmed
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/[#>*_`~]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function extractPlainTextPreview(rawContent, maxLen = 72) {
    const plain = extractFullPlainText(rawContent);
    if (plain.length > maxLen) {
        return `${plain.slice(0, maxLen - 3).trimEnd()}...`;
    }
    return plain;
}

function buildEditorTools() {
    const tools = {};
    const headerTool = window.Header;
    const listTool = window.EditorjsList || window.List;
    const codeTool = window.CodeTool || window.Code;
    const quoteTool = window.Quote;
    const tableTool = window.Table;
    const delimiterTool = window.Delimiter;

    if (headerTool) {
        tools.header = {
            class: headerTool,
            inlineToolbar: true,
            toolbox: {
                title: 'Encabezado',
            },
            config: {
                placeholder: 'Encabezado...',
                levels: [1, 2, 3],
                defaultLevel: 2,
            },
        };
    }

    if (listTool) {
        const listTitleMap = {
            'Unordered List': 'Lista con viñetas',
            'Ordered List': 'Lista numerada',
            Checklist: 'Lista de verificación',
            List: 'Lista con viñetas',
        };
        const rawToolbox = listTool.toolbox;
        const localizedToolbox = Array.isArray(rawToolbox)
            ? rawToolbox.map((entry) => ({
                  ...entry,
                  title: listTitleMap[entry?.title] || entry?.title || 'Lista',
              }))
            : {
                  title: 'Lista con viñetas',
              };

        tools.list = {
            class: listTool,
            inlineToolbar: true,
            toolbox: localizedToolbox,
        };
    }

    if (codeTool) {
        tools.code = {
            class: codeTool,
            toolbox: {
                title: 'Código',
            },
            config: {
                placeholder: 'Pega o escribe código aquí...',
            },
        };
    }

    if (quoteTool) {
        tools.quote = {
            class: quoteTool,
            inlineToolbar: true,
            toolbox: {
                title: 'Cita',
            },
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
            toolbox: {
                title: 'Tabla',
            },
        };
    }

    if (delimiterTool) {
        tools.delimiter = {
            class: delimiterTool,
            toolbox: {
                title: 'Separador',
            },
        };
    }

    return tools;
}

export function initNotesModule({ getAreas, getAreaFilter, showToast }) {
    const state = {
        notes: [],
        notebooks: [],
        allNotebooks: [],
        expandedNotebooks: loadExpandedNotebooks(),
        collapsedSections: loadCollapsedSections(),
        editingNotebookId: null,
        activeNote: null,
        searchQuery: '',
        moveSearchQuery: '',
        dirty: false,
        autosaveTimer: null,
        isSaving: false,
        initialized: false,
        editorInstance: null,
        isHydratingEditor: false,
        editorLoadToken: 0,
        dragPayload: null,
    };

    const dom = {
        workspace: document.getElementById('notesWorkspace'),
        treeContainer: document.getElementById('notebooksTree'),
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
        emptyNewNoteBtn: document.getElementById('emptyNewNoteBtn'),
        emptyState: document.getElementById('noteEmptyState'),
        editorShell: document.getElementById('noteEditorShell'),
        titleInput: document.getElementById('noteTitleInput'),
        locationWrap: document.getElementById('noteLocationWrap'),
        breadcrumbBtn: document.getElementById('noteBreadcrumbBtn'),
        breadcrumbContent: document.getElementById('noteBreadcrumbContent'),
        moveBtn: document.getElementById('noteMoveBtn'),
        movePopover: document.getElementById('noteMovePopover'),
        moveSearchInput: document.getElementById('noteMoveSearchInput'),
        moveList: document.getElementById('noteMoveList'),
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

    function setSaveStatus(text, statusClass = 'saved') {
        dom.saveStatus.textContent = text;
        dom.saveStatus.className = `note-save-status note-save-status--${statusClass}`;
    }

    function expandNotebook(notebookId) {
        const id = Number(notebookId);
        if (!id) {
            return;
        }
        if (!state.expandedNotebooks.has(id)) {
            state.expandedNotebooks.add(id);
            saveExpandedNotebooks(state.expandedNotebooks);
        }
    }

    function toggleNotebookExpanded(notebookId) {
        const id = Number(notebookId);
        if (!id) {
            return;
        }
        if (state.expandedNotebooks.has(id)) {
            state.expandedNotebooks.delete(id);
        } else {
            state.expandedNotebooks.add(id);
        }
        saveExpandedNotebooks(state.expandedNotebooks);
        renderTree();
    }

    function toggleSectionCollapsed(sectionKey) {
        state.collapsedSections[sectionKey] = !state.collapsedSections[sectionKey];
        saveCollapsedSections(state.collapsedSections);
        renderTree();
    }

    function clearDragState() {
        state.dragPayload = null;
        dom.treeContainer.classList.remove('is-dragging-page', 'is-dragging-notebook');
        dom.treeContainer.querySelectorAll('.is-dragging, .is-drop-target').forEach((el) => {
            el.classList.remove('is-dragging', 'is-drop-target');
        });
    }

    function syncActiveNoteArea() {
        if (!state.activeNote) {
            return;
        }
        const areaId = state.activeNote.area_id ? Number(state.activeNote.area_id) : null;
        if (areaId === null) {
            state.activeNote.area_name = null;
            state.activeNote.area_color = null;
            return;
        }
        const matchedArea = getAreas().find((a) => Number(a.id) === areaId);
        if (!matchedArea) {
            state.activeNote.area_id = null;
            state.activeNote.area_name = null;
            state.activeNote.area_color = null;
        } else {
            state.activeNote.area_name = matchedArea.name;
            state.activeNote.area_color = matchedArea.color;
        }
    }

    function populateAreasSelect() {
        const currentNotebookArea = dom.notebookAreaSelect.value;
        dom.notebookAreaSelect.innerHTML = '<option value="">Sin espacio</option>';

        getAreas().forEach((area) => {
            const opt = document.createElement('option');
            opt.value = String(area.id);
            opt.textContent = area.name;
            dom.notebookAreaSelect.appendChild(opt);
        });

        if (currentNotebookArea) {
            dom.notebookAreaSelect.value = currentNotebookArea;
        }

        if (state.activeNote) {
            syncActiveNoteArea();
            renderBreadcrumb();
        }
        if (!dom.movePopover.hidden) {
            renderMovePopoverList();
        }
    }

    /* Breadcrumb + Popover "Mover" */
    function renderBreadcrumb() {
        if (!state.activeNote) {
            dom.breadcrumbContent.innerHTML = '<span class="crumb-muted">Sin cuaderno</span>';
            return;
        }

        const areaId = state.activeNote.area_id ? Number(state.activeNote.area_id) : null;
        const notebookId = state.activeNote.notebook_id ? Number(state.activeNote.notebook_id) : null;
        const areaObj = areaId ? getAreas().find((a) => Number(a.id) === areaId) : null;
        const nbObj = notebookId ? state.allNotebooks.find((nb) => Number(nb.id) === notebookId) : null;

        const areaName = areaObj?.name || state.activeNote.area_name || '';
        const areaColor = sanitizeColor(areaObj?.color || state.activeNote.area_color || '#64748b');
        const nbTitle = nbObj?.title || state.activeNote.notebook_title || '';

        const areaPart = areaName
            ? `<span class="crumb-area"><span class="area-dot" style="background-color: ${areaColor};"></span><span>${escapeHtml(areaName)}</span></span>`
            : `<span class="crumb-area crumb-muted"><span class="area-dot" style="background-color: #64748b;"></span><span>Sin espacio</span></span>`;

        const nbPart = nbTitle
            ? `<span class="crumb-notebook">${escapeHtml(nbTitle)}</span>`
            : `<span class="crumb-notebook crumb-muted">Sin cuaderno</span>`;

        dom.breadcrumbContent.innerHTML = `${areaPart}<span class="crumb-sep" aria-hidden="true">/</span>${nbPart}`;
    }

    function setMovePopoverExpanded(isOpen) {
        dom.movePopover.hidden = !isOpen;
        dom.breadcrumbBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        dom.moveBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    }

    function closeMovePopover() {
        if (dom.movePopover.hidden) {
            return;
        }
        setMovePopoverExpanded(false);
        state.moveSearchQuery = '';
        dom.moveSearchInput.value = '';
    }

    function openMovePopover() {
        if (!state.activeNote) {
            return;
        }
        if (!dom.movePopover.hidden) {
            closeMovePopover();
            return;
        }
        state.moveSearchQuery = '';
        dom.moveSearchInput.value = '';
        renderMovePopoverList();
        setMovePopoverExpanded(true);
        dom.moveSearchInput.focus();
    }

    function createMoveOptionButton({ label, isCurrent, colorDot = null, onClick }) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'move-option';
        if (isCurrent) {
            btn.classList.add('is-current');
        }

        const dotHtml = colorDot
            ? `<span class="area-dot" style="background-color: ${sanitizeColor(colorDot)};"></span>`
            : '';

        const checkHtml = isCurrent
            ? '<span class="move-option-check" aria-label="Ubicación actual">✓</span>'
            : '';

        btn.innerHTML = `
            <span class="move-option-main">
                ${dotHtml}
                <span class="move-option-label">${escapeHtml(label)}</span>
            </span>
            ${checkHtml}
        `;

        btn.addEventListener('click', onClick);
        return btn;
    }

    function renderMovePopoverList() {
        const list = dom.moveList;
        list.innerHTML = '';

        if (!state.activeNote) {
            return;
        }

        const currentAreaId = state.activeNote.area_id ? Number(state.activeNote.area_id) : null;
        const currentNotebookId = state.activeNote.notebook_id ? Number(state.activeNote.notebook_id) : null;
        const needle = state.moveSearchQuery.trim().toLowerCase();

        const areas = getAreas();
        const groups = new Map();

        areas.forEach((area) => {
            groups.set(Number(area.id), {
                id: Number(area.id),
                name: area.name,
                color: sanitizeColor(area.color),
                notebooks: [],
            });
        });

        const unassignedNotebooks = [];
        state.allNotebooks.forEach((nb) => {
            const nbAreaId = nb.area_id ? Number(nb.area_id) : null;
            if (nbAreaId && groups.has(nbAreaId)) {
                groups.get(nbAreaId).notebooks.push(nb);
            } else if (nbAreaId && nb.area_name) {
                groups.set(nbAreaId, {
                    id: nbAreaId,
                    name: nb.area_name,
                    color: sanitizeColor(nb.area_color),
                    notebooks: [nb],
                });
            } else {
                unassignedNotebooks.push(nb);
            }
        });

        let hasResults = false;

        // Cuadernos agrupados por Área
        groups.forEach((group) => {
            const areaMatches = !needle || group.name.toLowerCase().includes(needle);
            const matchedNotebooks = areaMatches
                ? group.notebooks
                : group.notebooks.filter((nb) => String(nb.title || '').toLowerCase().includes(needle));

            if (matchedNotebooks.length === 0) {
                return;
            }

            hasResults = true;
            const groupEl = document.createElement('div');
            groupEl.className = 'move-group';

            const header = document.createElement('div');
            header.className = 'move-group-header';
            header.innerHTML = `
                <span class="area-dot" style="background-color: ${group.color};"></span>
                <span>${escapeHtml(group.name)}</span>
            `;
            groupEl.appendChild(header);

            matchedNotebooks.forEach((nb) => {
                const nbId = Number(nb.id);
                const isCurrent = currentNotebookId === nbId;
                groupEl.appendChild(
                    createMoveOptionButton({
                        label: nb.title,
                        isCurrent,
                        onClick: () => moveActiveNoteTo({ areaId: group.id, notebookId: nbId }),
                    })
                );
            });

            list.appendChild(groupEl);
        });

        if (unassignedNotebooks.length > 0) {
            const sinAreaMatches = !needle || 'sin espacio'.includes(needle);
            const matchedUnassigned = sinAreaMatches
                ? unassignedNotebooks
                : unassignedNotebooks.filter((nb) => String(nb.title || '').toLowerCase().includes(needle));

            if (matchedUnassigned.length > 0) {
                hasResults = true;
                const groupEl = document.createElement('div');
                groupEl.className = 'move-group';
                const header = document.createElement('div');
                header.className = 'move-group-header';
                header.innerHTML = '<span class="area-dot" style="background-color: #64748b;"></span><span>Sin espacio</span>';
                groupEl.appendChild(header);

                matchedUnassigned.forEach((nb) => {
                    const nbId = Number(nb.id);
                    const isCurrent = currentNotebookId === nbId;
                    groupEl.appendChild(
                        createMoveOptionButton({
                            label: nb.title,
                            isCurrent,
                            onClick: () => moveActiveNoteTo({ areaId: null, notebookId: nbId }),
                        })
                    );
                });

                list.appendChild(groupEl);
            }
        }

        // Sección "Sin cuaderno" (páginas sueltas)
        const looseGroupMatches = !needle || 'sin cuaderno'.includes(needle) || 'suelta'.includes(needle);
        const looseAreaMatches = areas.filter((a) => !needle || a.name.toLowerCase().includes(needle));

        if (looseGroupMatches || looseAreaMatches.length > 0) {
            const looseSection = document.createElement('div');
            looseSection.className = 'move-group move-group--loose';

            const header = document.createElement('div');
            header.className = 'move-group-header';
            header.textContent = 'Sin cuaderno';
            looseSection.appendChild(header);

            let looseItemsCount = 0;

            if (looseGroupMatches) {
                looseSection.appendChild(
                    createMoveOptionButton({
                        label: 'Dejar sin cuaderno (sin espacio)',
                        isCurrent: currentNotebookId === null && currentAreaId === null,
                        colorDot: '#64748b',
                        onClick: () => moveActiveNoteTo({ areaId: null, notebookId: null }),
                    })
                );
                looseItemsCount++;
            }

            looseAreaMatches.forEach((area) => {
                const aId = Number(area.id);
                looseSection.appendChild(
                    createMoveOptionButton({
                        label: `Solo en espacio: ${area.name}`,
                        isCurrent: currentNotebookId === null && currentAreaId === aId,
                        colorDot: area.color,
                        onClick: () => moveActiveNoteTo({ areaId: aId, notebookId: null }),
                    })
                );
                looseItemsCount++;
            });

            if (looseItemsCount > 0) {
                hasResults = true;
                list.appendChild(looseSection);
            }
        }

        if (!hasResults) {
            const empty = document.createElement('div');
            empty.className = 'move-empty';
            empty.textContent = 'Sin espacios ni cuadernos coincidentes.';
            list.appendChild(empty);
        }
    }

    async function moveActiveNoteTo({ areaId, notebookId }) {
        if (!state.activeNote) {
            return;
        }

        const currentAreaId = state.activeNote.area_id ? Number(state.activeNote.area_id) : null;
        const currentNotebookId = state.activeNote.notebook_id ? Number(state.activeNote.notebook_id) : null;
        const nextAreaId = areaId ? Number(areaId) : null;
        const nextNotebookId = notebookId ? Number(notebookId) : null;

        if (currentAreaId === nextAreaId && currentNotebookId === nextNotebookId) {
            closeMovePopover();
            return;
        }

        await flushPendingSave();

        try {
            const updated = await updateNote(state.activeNote.id, {
                area_id: nextAreaId,
                notebook_id: nextNotebookId,
            });
            state.activeNote = updated;
            if (nextNotebookId) {
                expandNotebook(nextNotebookId);
            } else {
                state.collapsedSections.loose = false;
                saveCollapsedSections(state.collapsedSections);
            }
            closeMovePopover();
            renderBreadcrumb();
            await loadTreeData();
            showToast('Página movida');
        } catch (error) {
            showToast(`No se pudo mover la página: ${error.message}`, 'error');
        }
    }

    /* Drag & Drop helpers */
    async function movePageByDrag(pageId, targetNotebookId, targetAreaId, { isLoose = false } = {}) {
        const noteId = Number(pageId);
        if (!noteId) {
            return;
        }

        const isActive = state.activeNote && Number(state.activeNote.id) === noteId;
        if (isActive) {
            await flushPendingSave();
        }

        const payload = isLoose
            ? { notebook_id: null }
            : { notebook_id: Number(targetNotebookId), area_id: targetAreaId ? Number(targetAreaId) : null };

        try {
            const updated = await updateNote(noteId, payload);
            if (isActive) {
                state.activeNote = updated;
                renderBreadcrumb();
            }
            if (isLoose) {
                state.collapsedSections.loose = false;
                saveCollapsedSections(state.collapsedSections);
            } else {
                expandNotebook(targetNotebookId);
            }
            await loadTreeData();
            showToast(isLoose ? 'Página movida a Páginas sueltas' : 'Página movida');
        } catch (error) {
            showToast(`No se pudo mover la página: ${error.message}`, 'error');
        }
    }

    async function moveNotebookToArea(notebookId, targetAreaId) {
        const nbId = Number(notebookId);
        const nextAreaId = targetAreaId ? Number(targetAreaId) : null;
        if (!nbId) {
            return;
        }

        try {
            await updateNotebook(nbId, { area_id: nextAreaId });
            await loadTreeData();
            if (state.activeNote && Number(state.activeNote.notebook_id) === nbId) {
                const refreshed = await fetchNote({ id: state.activeNote.id }).catch(() => null);
                if (refreshed) {
                    state.activeNote = refreshed;
                    renderBreadcrumb();
                }
            }
            showToast('Cuaderno reubicado');
        } catch (error) {
            showToast(`No se pudo mover el cuaderno: ${error.message}`, 'error');
        }
    }

    /* Renderizado del árbol */
    function noteMatchesQuery(note, needle) {
        if (!needle) {
            return true;
        }
        const title = String(note.title || '').toLowerCase();
        if (title.includes(needle)) {
            return true;
        }
        const plainContent = extractFullPlainText(note.content_md).toLowerCase();
        return plainContent.includes(needle);
    }

    function notebookMatchesQuery(notebook, needle) {
        if (!needle) {
            return true;
        }
        const title = String(notebook.title || '').toLowerCase();
        const desc = String(notebook.description || '').toLowerCase();
        return title.includes(needle) || desc.includes(needle);
    }

    function createInlineAddPageButton(notebookId, areaId) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tree-inline-add-btn';
        btn.textContent = '+ Nueva página';
        btn.addEventListener('click', (event) => {
            event.stopPropagation();
            if (notebookId) {
                expandNotebook(notebookId);
            }
            createAndOpenNote(null, '', {
                notebookId: notebookId ? Number(notebookId) : null,
                areaId,
            });
        });
        return btn;
    }

    function createPageItemElement(note, { showNotebookHint = false } = {}) {
        const activeId = state.activeNote ? Number(state.activeNote.id) : null;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tree-page-item';
        btn.draggable = true;
        btn.setAttribute('role', 'treeitem');
        if (Number(note.id) === activeId) {
            btn.classList.add('is-active');
            btn.setAttribute('aria-selected', 'true');
        } else {
            btn.setAttribute('aria-selected', 'false');
        }

        const previewText = extractPlainTextPreview(note.content_md);
        const hintParts = [];
        if (showNotebookHint && note.notebook_title) {
            hintParts.push(note.notebook_title);
        }
        if (previewText) {
            btn.title = `${note.title}\n${previewText}`;
        }

        const pinIcon = Number(note.is_pinned) === 1
            ? '<span class="tree-page-pin" aria-hidden="true">★</span>'
            : '<span class="tree-page-bullet" aria-hidden="true"></span>';

        const metaHtml = hintParts.length > 0
            ? `<span class="tree-page-meta">${escapeHtml(hintParts[0])}</span>`
            : '';

        btn.innerHTML = `
            ${pinIcon}
            <span class="tree-page-title">${escapeHtml(note.title)}</span>
            ${metaHtml}
        `;

        btn.addEventListener('click', () => openNoteById(note.id));

        btn.addEventListener('dragstart', (event) => {
            event.stopPropagation();
            state.dragPayload = {
                type: 'page',
                id: Number(note.id),
                notebookId: note.notebook_id ? Number(note.notebook_id) : null,
                areaId: note.area_id ? Number(note.area_id) : null,
            };
            btn.classList.add('is-dragging');
            dom.treeContainer.classList.add('is-dragging-page');
            if (event.dataTransfer) {
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', `page:${note.id}`);
            }
        });

        btn.addEventListener('dragend', clearDragState);

        return btn;
    }

    function createNotebookNodeElement(notebook, pages, { isSearching, showingAllAreas }) {
        const notebookId = Number(notebook.id);
        const notebookAreaId = notebook.area_id ? Number(notebook.area_id) : null;
        const isExpanded = isSearching || state.expandedNotebooks.has(notebookId);

        const group = document.createElement('div');
        group.className = 'tree-notebook-group';
        group.setAttribute('role', 'treeitem');
        group.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');

        const row = document.createElement('div');
        row.className = 'tree-notebook-row';
        row.draggable = showingAllAreas;
        if (state.activeNote && Number(state.activeNote.notebook_id) === notebookId) {
            row.classList.add('has-active-page');
        }

        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'tree-notebook-toggle';
        if (notebook.description) {
            toggleBtn.title = notebook.description;
        }
        toggleBtn.innerHTML = `
            <span class="tree-chevron" aria-hidden="true">${isExpanded ? '▾' : '▸'}</span>
            <span class="tree-notebook-title">${escapeHtml(notebook.title)}</span>
            <span class="tree-count">${pages.length}</span>
        `;
        toggleBtn.addEventListener('click', () => toggleNotebookExpanded(notebookId));

        const actions = document.createElement('div');
        actions.className = 'tree-notebook-actions';

        const addPageBtn = document.createElement('button');
        addPageBtn.type = 'button';
        addPageBtn.className = 'tree-action-btn';
        addPageBtn.title = `Nueva página en ${notebook.title}`;
        addPageBtn.setAttribute('aria-label', `Nueva página en ${notebook.title}`);
        addPageBtn.innerHTML = '+';
        addPageBtn.addEventListener('click', (event) => {
            event.stopPropagation();
            expandNotebook(notebookId);
            createAndOpenNote(null, '', {
                notebookId,
                areaId: notebookAreaId ?? getAreaFilter(),
            });
        });

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'tree-action-btn';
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

        actions.appendChild(addPageBtn);
        actions.appendChild(editBtn);

        row.appendChild(toggleBtn);
        row.appendChild(actions);

        // Drag cuaderno (solo en "Todas las áreas")
        row.addEventListener('dragstart', (event) => {
            if (!showingAllAreas || event.target.closest('.tree-action-btn')) {
                event.preventDefault();
                return;
            }
            event.stopPropagation();
            state.dragPayload = {
                type: 'notebook',
                id: notebookId,
                areaId: notebookAreaId,
            };
            row.classList.add('is-dragging');
            dom.treeContainer.classList.add('is-dragging-notebook');
            if (event.dataTransfer) {
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', `notebook:${notebookId}`);
            }
        });

        row.addEventListener('dragend', clearDragState);

        // Drop página sobre cuaderno
        row.addEventListener('dragover', (event) => {
            const payload = state.dragPayload;
            if (!payload || payload.type !== 'page' || payload.notebookId === notebookId) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            if (event.dataTransfer) {
                event.dataTransfer.dropEffect = 'move';
            }
            row.classList.add('is-drop-target');
        });

        row.addEventListener('dragleave', (event) => {
            if (!row.contains(event.relatedTarget)) {
                row.classList.remove('is-drop-target');
            }
        });

        row.addEventListener('drop', (event) => {
            const payload = state.dragPayload;
            if (!payload || payload.type !== 'page' || payload.notebookId === notebookId) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            clearDragState();
            movePageByDrag(payload.id, notebookId, notebookAreaId);
        });

        group.appendChild(row);

        if (isExpanded) {
            const pagesList = document.createElement('div');
            pagesList.className = 'tree-pages';
            pagesList.setAttribute('role', 'group');

            if (pages.length === 0) {
                if (isSearching) {
                    const emptyPage = document.createElement('div');
                    emptyPage.className = 'tree-pages-empty';
                    emptyPage.textContent = 'Sin páginas coincidentes';
                    pagesList.appendChild(emptyPage);
                } else {
                    pagesList.appendChild(
                        createInlineAddPageButton(notebookId, notebookAreaId ?? getAreaFilter())
                    );
                }
            } else {
                pages.forEach((note) => {
                    pagesList.appendChild(createPageItemElement(note));
                });
                if (!isSearching) {
                    pagesList.appendChild(
                        createInlineAddPageButton(notebookId, notebookAreaId ?? getAreaFilter())
                    );
                }
            }

            group.appendChild(pagesList);
        }

        return group;
    }

    function bindLooseDropTarget(el) {
        el.addEventListener('dragover', (event) => {
            const payload = state.dragPayload;
            if (!payload || payload.type !== 'page' || payload.notebookId === null) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            if (event.dataTransfer) {
                event.dataTransfer.dropEffect = 'move';
            }
            el.classList.add('is-drop-target');
        });

        el.addEventListener('dragleave', (event) => {
            if (!el.contains(event.relatedTarget)) {
                el.classList.remove('is-drop-target');
            }
        });

        el.addEventListener('drop', (event) => {
            const payload = state.dragPayload;
            if (!payload || payload.type !== 'page' || payload.notebookId === null) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            clearDragState();
            movePageByDrag(payload.id, null, null, { isLoose: true });
        });
    }

    function bindAreaDropTarget(groupEl, targetAreaId) {
        groupEl.addEventListener('dragover', (event) => {
            const payload = state.dragPayload;
            if (!payload || payload.type !== 'notebook') {
                return;
            }
            const normalizedTarget = targetAreaId ? Number(targetAreaId) : null;
            if (payload.areaId === normalizedTarget) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            if (event.dataTransfer) {
                event.dataTransfer.dropEffect = 'move';
            }
            groupEl.classList.add('is-drop-target');
        });

        groupEl.addEventListener('dragleave', (event) => {
            if (!groupEl.contains(event.relatedTarget)) {
                groupEl.classList.remove('is-drop-target');
            }
        });

        groupEl.addEventListener('drop', (event) => {
            const payload = state.dragPayload;
            if (!payload || payload.type !== 'notebook') {
                return;
            }
            const normalizedTarget = targetAreaId ? Number(targetAreaId) : null;
            if (payload.areaId === normalizedTarget) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            clearDragState();
            moveNotebookToArea(payload.id, normalizedTarget);
        });
    }

    function createCollapsibleSection({
        key,
        label,
        count,
        pages,
        isSearching,
        accentClass = '',
        showNotebookHint = false,
        addLooseAction = false,
        acceptLooseDrop = false,
    }) {
        const isCollapsed = !isSearching && Boolean(state.collapsedSections[key]);
        const section = document.createElement('div');
        section.className = `tree-section ${accentClass}`.trim();

        const headerRow = document.createElement('div');
        headerRow.className = 'tree-section-row';

        const headerBtn = document.createElement('button');
        headerBtn.type = 'button';
        headerBtn.className = 'tree-section-header';
        headerBtn.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
        headerBtn.innerHTML = `
            <span class="tree-chevron" aria-hidden="true">${isCollapsed ? '▸' : '▾'}</span>
            <span class="tree-section-label">${escapeHtml(label)}</span>
            <span class="tree-count">${count}</span>
        `;
        headerBtn.addEventListener('click', () => toggleSectionCollapsed(key));
        headerRow.appendChild(headerBtn);

        if (addLooseAction) {
            const addBtn = document.createElement('button');
            addBtn.type = 'button';
            addBtn.className = 'tree-action-btn tree-section-add';
            addBtn.title = 'Nueva página suelta';
            addBtn.setAttribute('aria-label', 'Nueva página suelta');
            addBtn.textContent = '+';
            addBtn.addEventListener('click', (event) => {
                event.stopPropagation();
                state.collapsedSections.loose = false;
                saveCollapsedSections(state.collapsedSections);
                createAndOpenNote(null, '', { notebookId: null, areaId: getAreaFilter() });
            });
            headerRow.appendChild(addBtn);
        }

        section.appendChild(headerRow);

        if (!isCollapsed) {
            const list = document.createElement('div');
            list.className = 'tree-pages tree-pages--section';
            pages.forEach((note) => {
                list.appendChild(createPageItemElement(note, { showNotebookHint }));
            });
            section.appendChild(list);
        }

        if (acceptLooseDrop) {
            bindLooseDropTarget(section);
        }

        return section;
    }

    function renderTree() {
        const container = dom.treeContainer;
        container.innerHTML = '';

        const needle = state.searchQuery.trim().toLowerCase();
        const isSearching = needle.length > 0;
        const areaFilter = getAreaFilter();
        const showingAllAreas = areaFilter === null;

        const pagesByNotebook = new Map();
        const loosePages = [];

        state.notes.forEach((note) => {
            if (note.notebook_id !== null && note.notebook_id !== undefined && Number(note.notebook_id) > 0) {
                const nbId = Number(note.notebook_id);
                if (!pagesByNotebook.has(nbId)) {
                    pagesByNotebook.set(nbId, []);
                }
                pagesByNotebook.get(nbId).push(note);
            } else {
                loosePages.push(note);
            }
        });

        const visibleNotebookEntries = [];
        state.notebooks.forEach((notebook) => {
            const nbId = Number(notebook.id);
            const allPages = pagesByNotebook.get(nbId) || [];
            if (!isSearching) {
                visibleNotebookEntries.push({ notebook, pages: allPages });
                return;
            }
            const nbMatches = notebookMatchesQuery(notebook, needle);
            const matchedPages = allPages.filter((note) => noteMatchesQuery(note, needle));
            if (nbMatches) {
                visibleNotebookEntries.push({
                    notebook,
                    pages: matchedPages.length > 0 ? matchedPages : allPages,
                });
            } else if (matchedPages.length > 0) {
                visibleNotebookEntries.push({ notebook, pages: matchedPages });
            }
        });

        const visibleLoosePages = isSearching
            ? loosePages.filter((note) => noteMatchesQuery(note, needle))
            : loosePages;

        const pinnedPages = state.notes.filter(
            (note) => Number(note.is_pinned) === 1 && (!isSearching || noteMatchesQuery(note, needle))
        );

        let renderedAny = false;

        // 1. Bloque ★ Fijadas
        if (pinnedPages.length > 0) {
            container.appendChild(
                createCollapsibleSection({
                    key: 'pinned',
                    label: '★ Fijadas',
                    count: pinnedPages.length,
                    pages: pinnedPages,
                    isSearching,
                    accentClass: 'tree-section--pinned',
                    showNotebookHint: true,
                })
            );
            renderedAny = true;
        }

        // 2. Cuadernos agrupados por Área
        if (visibleNotebookEntries.length > 0) {
            renderedAny = true;
            if (showingAllAreas) {
                const areaOrder = getAreas();
                const groupsMap = new Map();

                areaOrder.forEach((area) => {
                    groupsMap.set(Number(area.id), {
                        id: Number(area.id),
                        name: area.name,
                        color: sanitizeColor(area.color),
                        entries: [],
                    });
                });

                const unassignedEntries = [];

                visibleNotebookEntries.forEach((entry) => {
                    const nbAreaId = entry.notebook.area_id ? Number(entry.notebook.area_id) : null;
                    if (nbAreaId && groupsMap.has(nbAreaId)) {
                        groupsMap.get(nbAreaId).entries.push(entry);
                    } else if (nbAreaId && entry.notebook.area_name) {
                        groupsMap.set(nbAreaId, {
                            id: nbAreaId,
                            name: entry.notebook.area_name,
                            color: sanitizeColor(entry.notebook.area_color),
                            entries: [entry],
                        });
                    } else {
                        unassignedEntries.push(entry);
                    }
                });

                groupsMap.forEach((groupData) => {
                    if (groupData.entries.length === 0) {
                        return;
                    }
                    const areaGroupEl = document.createElement('div');
                    areaGroupEl.className = 'tree-area-group';
                    areaGroupEl.dataset.areaId = String(groupData.id);

                    const areaHeader = document.createElement('div');
                    areaHeader.className = 'tree-area-header';
                    areaHeader.innerHTML = `
                        <span class="area-dot" style="background-color: ${groupData.color};"></span>
                        <span class="tree-area-name">${escapeHtml(groupData.name)}</span>
                    `;
                    areaGroupEl.appendChild(areaHeader);

                    groupData.entries.forEach(({ notebook, pages }) => {
                        areaGroupEl.appendChild(
                            createNotebookNodeElement(notebook, pages, { isSearching, showingAllAreas })
                        );
                    });

                    bindAreaDropTarget(areaGroupEl, groupData.id);
                    container.appendChild(areaGroupEl);
                });

                if (unassignedEntries.length > 0) {
                    const areaGroupEl = document.createElement('div');
                    areaGroupEl.className = 'tree-area-group';
                    areaGroupEl.dataset.areaId = '';

                    const areaHeader = document.createElement('div');
                    areaHeader.className = 'tree-area-header';
                    areaHeader.innerHTML = `
                        <span class="area-dot" style="background-color: #64748b;"></span>
                        <span class="tree-area-name">Sin espacio</span>
                    `;
                    areaGroupEl.appendChild(areaHeader);

                    unassignedEntries.forEach(({ notebook, pages }) => {
                        areaGroupEl.appendChild(
                            createNotebookNodeElement(notebook, pages, { isSearching, showingAllAreas })
                        );
                    });

                    bindAreaDropTarget(areaGroupEl, null);
                    container.appendChild(areaGroupEl);
                }
            } else {
                const directGroup = document.createElement('div');
                directGroup.className = 'tree-area-group';
                visibleNotebookEntries.forEach(({ notebook, pages }) => {
                    directGroup.appendChild(
                        createNotebookNodeElement(notebook, pages, { isSearching, showingAllAreas: false })
                    );
                });
                container.appendChild(directGroup);
            }
        }

        // 3. Bloque Páginas sueltas (con dropzone fallback si aún no hay páginas sueltas)
        if (visibleLoosePages.length > 0) {
            container.appendChild(
                createCollapsibleSection({
                    key: 'loose',
                    label: 'Páginas sueltas',
                    count: visibleLoosePages.length,
                    pages: visibleLoosePages,
                    isSearching,
                    accentClass: 'tree-section--loose',
                    addLooseAction: true,
                    acceptLooseDrop: true,
                })
            );
            renderedAny = true;
        } else if (!isSearching) {
            const dropzone = document.createElement('div');
            dropzone.id = 'treeLooseDropzone';
            dropzone.className = 'tree-loose-dropzone';
            dropzone.textContent = 'Soltar aquí para dejar como página suelta';
            bindLooseDropTarget(dropzone);
            container.appendChild(dropzone);
        }

        if (!renderedAny) {
            const empty = document.createElement('div');
            empty.className = 'notes-list-empty';
            empty.textContent = isSearching
                ? 'Sin coincidencias para tu búsqueda.'
                : 'No hay cuadernos ni páginas en esta vista.';
            container.appendChild(empty);
        }
    }

    async function loadTreeData({ selectFirstIfEmpty = false } = {}) {
        try {
            const areaFilter = getAreaFilter();
            const [filteredNotebooks, allNotebooks, notes] = await Promise.all([
                fetchNotebooks({ areaId: areaFilter }),
                areaFilter !== null ? fetchNotebooks() : Promise.resolve(null),
                fetchNotes({ areaId: areaFilter }),
            ]);

            state.notebooks = filteredNotebooks;
            state.allNotebooks = allNotebooks ?? filteredNotebooks;
            state.notes = notes;

            if (state.activeNote?.notebook_id) {
                expandNotebook(state.activeNote.notebook_id);
            }

            if (state.activeNote) {
                syncActiveNoteArea();
                renderBreadcrumb();
            }
            if (!dom.movePopover.hidden) {
                renderMovePopoverList();
            }
            renderTree();

            if (selectFirstIfEmpty && !state.activeNote && state.notes.length > 0) {
                await openNoteById(state.notes[0].id);
            }
        } catch (error) {
            showToast(`Error cargando cuadernos: ${error.message}`, 'error');
        }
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
            i18n: {
                messages: {
                    ui: {
                        blockTunes: {
                            toggler: {
                                'Click to tune': 'Ajustar bloque',
                                'or drag to move': 'o arrastra para mover',
                            },
                        },
                        inlineToolbar: {
                            converter: {
                                'Convert to': 'Convertir a',
                            },
                        },
                        toolbar: {
                            toolbox: {
                                Add: 'Añadir bloque',
                            },
                        },
                        popover: {
                            Filter: 'Filtrar bloques...',
                            'Nothing found': 'Sin resultados',
                        },
                    },
                    toolNames: {
                        Text: 'Texto',
                        Heading: 'Encabezado',
                        'Unordered List': 'Lista con viñetas',
                        'Ordered List': 'Lista numerada',
                        Checklist: 'Lista de verificación',
                        List: 'Lista',
                        Code: 'Código',
                        Quote: 'Cita',
                        Table: 'Tabla',
                        Delimiter: 'Separador',
                        Bold: 'Negrita',
                        Italic: 'Cursiva',
                        Link: 'Enlace',
                    },
                    blockTunes: {
                        delete: {
                            Delete: 'Eliminar',
                            'Click to delete': 'Confirmar eliminación',
                        },
                        moveUp: {
                            'Move up': 'Subir',
                        },
                        moveDown: {
                            'Move down': 'Bajar',
                        },
                    },
                },
            },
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
        closeMovePopover();

        if (!state.activeNote) {
            dom.editorShell.hidden = true;
            dom.emptyState.hidden = false;
            await destroyEditor();
            return;
        }

        dom.emptyState.hidden = true;
        dom.editorShell.hidden = false;

        dom.titleInput.value = state.activeNote.title || '';
        renderBreadcrumb();
        updatePinButton(state.activeNote.is_pinned);
        renderBacklinks(state.activeNote.backlinks);
        setSaveStatus('Guardado', 'saved');

        await mountEditor(state.activeNote.content_md || '');
    }

    function syncNoteInState(updatedNote) {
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

        if (updatedNote.notebook_id) {
            expandNotebook(updatedNote.notebook_id);
        }

        renderTree();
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

        let serializedContent = state.activeNote.content_md || '';
        if (state.editorInstance && !state.isHydratingEditor) {
            try {
                await state.editorInstance.isReady;
                const savedOutput = await state.editorInstance.save();
                serializedContent = JSON.stringify({
                    ...savedOutput,
                    blocks: sanitizeEditorBlocks(savedOutput?.blocks),
                });
            } catch (error) {
                setSaveStatus('Error al leer bloques', 'error');
                showToast(`No se pudo leer el contenido: ${error.message}`, 'error');
                return;
            }
        }

        const payload = {
            title,
            area_id: state.activeNote.area_id ? Number(state.activeNote.area_id) : null,
            notebook_id: state.activeNote.notebook_id ? Number(state.activeNote.notebook_id) : null,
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
                renderBreadcrumb();
                renderBacklinks(updated.backlinks);
                updatePinButton(updated.is_pinned);
                setSaveStatus(state.dirty ? 'Sin guardar' : 'Guardado', state.dirty ? 'dirty' : 'saved');
            }
            syncNoteInState(updated);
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

    async function openNoteById(id) {
        if (state.activeNote && Number(state.activeNote.id) === Number(id)) {
            return;
        }

        await flushPendingSave();

        try {
            const fullNote = await fetchNote({ id });
            state.activeNote = fullNote;
            state.dirty = false;
            if (fullNote.notebook_id) {
                expandNotebook(fullNote.notebook_id);
            }
            renderTree();
            await renderActiveNote();
        } catch (error) {
            showToast(`No se pudo abrir la página: ${error.message}`, 'error');
        }
    }

    async function createAndOpenNote(
        customTitle = null,
        initialContent = '',
        { notebookId = null, areaId = undefined } = {}
    ) {
        await flushPendingSave();

        const targetNotebookId = notebookId ? Number(notebookId) : null;
        const resolvedTitle = customTitle || 'Página sin título';
        const resolvedAreaId = areaId !== undefined ? areaId : getAreaFilter();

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
            if (targetNotebookId) {
                expandNotebook(targetNotebookId);
            }
            await loadTreeData();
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
            await loadTreeData({ selectFirstIfEmpty: true });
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
                expandNotebook(created.id);
                showToast('Cuaderno creado');
            }

            closeNotebookModal();
            await loadTreeData();
            if (state.activeNote) {
                const refreshedActive = await fetchNote({ id: state.activeNote.id }).catch(() => null);
                if (refreshedActive) {
                    state.activeNote = refreshedActive;
                    renderBreadcrumb();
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
            '¿Eliminar este cuaderno? Sus páginas no se borrarán y pasarán a "Páginas sueltas".'
        );
        if (!confirmed) {
            return;
        }

        try {
            await deleteNotebook(deletedId);
            state.expandedNotebooks.delete(deletedId);
            saveExpandedNotebooks(state.expandedNotebooks);
            if (state.activeNote && Number(state.activeNote.notebook_id) === deletedId) {
                state.activeNote.notebook_id = null;
                state.activeNote.notebook_title = null;
                renderBreadcrumb();
            }
            closeNotebookModal();
            showToast('Cuaderno eliminado');
            await loadTreeData();
        } catch (error) {
            showToast(`No se pudo eliminar el cuaderno: ${error.message}`, 'error');
        }
    }

    function bindEvents() {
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

        dom.breadcrumbBtn.addEventListener('click', openMovePopover);
        dom.moveBtn.addEventListener('click', openMovePopover);
        dom.moveSearchInput.addEventListener('input', () => {
            state.moveSearchQuery = dom.moveSearchInput.value;
            renderMovePopoverList();
        });

        document.addEventListener('click', (event) => {
            if (!dom.movePopover.hidden && !dom.locationWrap.contains(event.target)) {
                closeMovePopover();
            }
        });

        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                if (!dom.movePopover.hidden) {
                    closeMovePopover();
                }
                if (!dom.notebookModal.hidden) {
                    closeNotebookModal();
                }
            }
        });

        dom.searchInput.addEventListener('input', () => {
            state.searchQuery = dom.searchInput.value;
            renderTree();
        });

        dom.emptyNewNoteBtn.addEventListener('click', () => {
            createAndOpenNote(null, '', { notebookId: null, areaId: getAreaFilter() });
        });

        dom.titleInput.addEventListener('input', scheduleAutosave);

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
            if (!state.initialized) {
                state.initialized = true;
                await loadTreeData({ selectFirstIfEmpty: true });
                if (!state.activeNote) {
                    await renderActiveNote();
                }
            } else {
                await loadTreeData();
            }
        },
        onAreasLoaded() {
            populateAreasSelect();
            if (state.initialized) {
                renderTree();
            }
        },
        async onAreaFilterChange() {
            if (state.initialized) {
                await loadTreeData();
            }
        },
        async openNoteDirect(noteId) {
            populateAreasSelect();
            if (!state.initialized) {
                state.initialized = true;
                await loadTreeData();
            } else {
                await loadTreeData();
            }
            await openNoteById(Number(noteId));
        },
        openCreateNotebook() {
            populateAreasSelect();
            openCreateNotebookModal();
        },
    };
}
