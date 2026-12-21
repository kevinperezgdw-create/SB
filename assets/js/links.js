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
        fetchLinks,
        createLink,
        updateLink,
        deleteLink,
    },
    { escapeHtml },
] = await Promise.all([
    import(versionedModule('./api.js')),
    import(versionedModule('./markdown.js')),
]);

export function initLinksModule({ getAreas, getAreaFilter, showToast }) {
    const state = {
        links: [],
        searchQuery: '',
        toolFilter: '',
        editingLinkId: null,
        searchTimer: null,
        initialized: false,
        drawer: {
            isOpen: false,
            links: [],
            searchQuery: '',
            areaFilter: '',
            editingId: null,
            formVisible: false,
            searchTimer: null,
        },
    };

    const dom = {
        searchInput: document.getElementById('linkSearchInput'),
        toolFilterSelect: document.getElementById('linkToolFilter'),
        countBadge: document.getElementById('linksCountBadge'),
        newLinkBtn: document.getElementById('newLinkBtn'),
        grid: document.getElementById('linksGrid'),
        modal: document.getElementById('linkModal'),
        modalTitle: document.getElementById('linkModalTitle'),
        modalCloseBtn: document.getElementById('linkModalCloseBtn'),
        form: document.getElementById('linkForm'),
        idInput: document.getElementById('linkId'),
        titleInput: document.getElementById('linkTitle'),
        urlInput: document.getElementById('linkUrl'),
        toolSelect: document.getElementById('linkTool'),
        areaSelect: document.getElementById('linkArea'),
        notesInput: document.getElementById('linkNotes'),
        deleteBtn: document.getElementById('linkDeleteBtn'),
        cancelBtn: document.getElementById('linkCancelBtn'),
        drawerToggleBtn: document.getElementById('quickLinksToggleBtn'),
        drawerBackdrop: document.getElementById('quickLinksBackdrop'),
        drawer: document.getElementById('quickLinksDrawer'),
        drawerCloseBtn: document.getElementById('quickLinksCloseBtn'),
        drawerCountBadge: document.getElementById('quickLinksCountBadge'),
        drawerAddToggleBtn: document.getElementById('quickLinksAddToggleBtn'),
        drawerSearchInput: document.getElementById('quickLinksSearchInput'),
        drawerAreaFilter: document.getElementById('quickLinksAreaFilter'),
        drawerForm: document.getElementById('quickLinksForm'),
        drawerFormTitle: document.getElementById('quickLinksFormTitle'),
        drawerFormCancelBtn: document.getElementById('quickLinksFormCancelBtn'),
        drawerFormId: document.getElementById('quickLinkFormId'),
        drawerFormTitleInput: document.getElementById('quickLinkFormTitle'),
        drawerFormUrlInput: document.getElementById('quickLinkFormUrl'),
        drawerFormToolSelect: document.getElementById('quickLinkFormTool'),
        drawerFormAreaSelect: document.getElementById('quickLinkFormArea'),
        drawerFormNotesInput: document.getElementById('quickLinkFormNotes'),
        drawerFormSubmitBtn: document.getElementById('quickLinkFormSubmitBtn'),
        drawerList: document.getElementById('quickLinksList'),
    };

    function sanitizeColor(color) {
        return typeof color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(color)
            ? color
            : '#64748b';
    }

    function sanitizeSafeUrl(rawUrl) {
        const trimmed = String(rawUrl || '').trim();
        return /^https?:\/\//i.test(trimmed) ? trimmed : '#';
    }

    function formatDisplayUrl(rawUrl) {
        try {
            const parsed = new URL(rawUrl);
            const path = parsed.pathname === '/' ? '' : parsed.pathname;
            const combined = `${parsed.hostname}${path}${parsed.search}`;
            return combined.length > 48 ? `${combined.slice(0, 45)}...` : combined;
        } catch {
            return String(rawUrl || '');
        }
    }

    function fillSelectWithAreas(selectEl, emptyLabel, keepValue = null) {
        if (!selectEl) {
            return;
        }
        const previousValue = keepValue !== null ? keepValue : selectEl.value;
        selectEl.innerHTML = `<option value="">${escapeHtml(emptyLabel)}</option>`;

        getAreas().forEach((area) => {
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
        fillSelectWithAreas(dom.areaSelect, 'Sin espacio');
        fillSelectWithAreas(dom.drawerAreaFilter, 'Todos los espacios', state.drawer.areaFilter);
        state.drawer.areaFilter = dom.drawerAreaFilter ? dom.drawerAreaFilter.value : '';
        fillSelectWithAreas(dom.drawerFormAreaSelect, 'Sin espacio');
    }

    async function copyToClipboard(text) {
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
            return;
        }

        const temp = document.createElement('textarea');
        temp.value = text;
        temp.setAttribute('readonly', '');
        temp.style.position = 'fixed';
        temp.style.opacity = '0';
        document.body.appendChild(temp);
        temp.select();
        document.execCommand('copy');
        temp.remove();
    }

    function renderGrid() {
        const total = state.links.length;
        dom.countBadge.textContent = total === 1 ? '1 recurso' : `${total} recursos`;
        dom.grid.innerHTML = '';

        if (total === 0) {
            const empty = document.createElement('div');
            empty.className = 'links-empty-state';
            empty.innerHTML = `
                <div class="placeholder-card">
                    <span class="placeholder-tag">Directorio de Enlaces</span>
                    <h2>${state.searchQuery || state.toolFilter ? 'Sin coincidencias' : 'Aún no hay enlaces guardados'}</h2>
                    <p>Guarda chats de Gemini, cuadernos de NotebookLM, carpetas de Drive, paneles WP o accesos clave.</p>
                    <button type="button" class="btn-primary" id="emptyNewLinkBtn">+ Agregar enlace</button>
                </div>
            `;
            dom.grid.appendChild(empty);
            empty.querySelector('#emptyNewLinkBtn').addEventListener('click', openCreateModal);
            return;
        }

        state.links.forEach((link) => {
            const card = document.createElement('article');
            card.className = 'link-card';

            const safeUrl = sanitizeSafeUrl(link.url);
            const toolBadge = link.tool
                ? `<span class="badge badge-tool">${escapeHtml(link.tool)}</span>`
                : '';

            const areaBadge = link.area_name
                ? `<span class="badge badge-area">
                       <span class="badge-area-dot" style="background-color: ${sanitizeColor(link.area_color)};"></span>
                       <span>${escapeHtml(link.area_name)}</span>
                   </span>`
                : '';

            const notesHtml = link.notes
                ? `<p class="link-card-notes">${escapeHtml(link.notes)}</p>`
                : '';

            card.innerHTML = `
                <div class="link-card-top">
                    <h2 class="link-card-title">${escapeHtml(link.title)}</h2>
                    <div class="link-card-badges">
                        ${toolBadge}
                        ${areaBadge}
                    </div>
                </div>
                <div class="link-card-url" title="${escapeHtml(link.url)}">${escapeHtml(formatDisplayUrl(link.url))}</div>
                ${notesHtml}
                <div class="link-card-actions">
                    <a class="link-action-btn link-action-btn--primary" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">Abrir</a>
                    <button type="button" class="link-action-btn" data-action="copy">Copiar URL</button>
                    <button type="button" class="link-action-btn" data-action="edit">Editar</button>
                    <button type="button" class="link-action-btn link-action-btn--danger" data-action="delete">Eliminar</button>
                </div>
            `;

            const copyBtn = card.querySelector('[data-action="copy"]');
            copyBtn.addEventListener('click', async () => {
                try {
                    await copyToClipboard(link.url);
                    copyBtn.textContent = '¡Copiado!';
                    copyBtn.classList.add('is-copied');
                    showToast('URL copiada al portapapeles');
                    window.setTimeout(() => {
                        copyBtn.textContent = 'Copiar URL';
                        copyBtn.classList.remove('is-copied');
                    }, 1600);
                } catch {
                    showToast('No se pudo copiar la URL.', 'error');
                }
            });

            card.querySelector('[data-action="edit"]').addEventListener('click', () => {
                openEditModal(link);
            });

            card.querySelector('[data-action="delete"]').addEventListener('click', () => {
                handleDelete(link);
            });

            dom.grid.appendChild(card);
        });
    }

    function openCreateModal() {
        state.editingLinkId = null;
        dom.modalTitle.textContent = 'Nuevo enlace';
        dom.form.reset();
        dom.idInput.value = '';
        dom.toolSelect.value = state.toolFilter || 'Gemini';
        dom.areaSelect.value = getAreaFilter() !== null ? String(getAreaFilter()) : '';
        dom.deleteBtn.hidden = true;
        dom.modal.hidden = false;
        dom.titleInput.focus();
    }

    function openEditModal(link) {
        state.editingLinkId = Number(link.id);
        dom.modalTitle.textContent = 'Editar enlace';
        dom.idInput.value = String(link.id);
        dom.titleInput.value = link.title || '';
        dom.urlInput.value = link.url || '';
        dom.toolSelect.value = link.tool || 'Otro';
        dom.areaSelect.value = link.area_id ? String(link.area_id) : '';
        dom.notesInput.value = link.notes || '';
        dom.deleteBtn.hidden = false;
        dom.modal.hidden = false;
        dom.titleInput.focus();
    }

    function closeModal() {
        dom.modal.hidden = true;
        state.editingLinkId = null;
    }

    async function loadLinks() {
        try {
            state.links = await fetchLinks({
                areaId: getAreaFilter(),
                tool: state.toolFilter,
                q: state.searchQuery,
            });
            renderGrid();
        } catch (error) {
            showToast(`Error cargando enlaces: ${error.message}`, 'error');
        }
    }

    function renderDrawerList() {
        const total = state.drawer.links.length;
        dom.drawerCountBadge.textContent = total === 1 ? '1 recurso' : `${total} recursos`;
        dom.drawerList.innerHTML = '';

        if (total === 0) {
            const empty = document.createElement('div');
            empty.className = 'drawer-empty';
            empty.textContent = state.drawer.searchQuery || state.drawer.areaFilter
                ? 'Sin enlaces coincidentes con el filtro actual.'
                : 'Aún no hay enlaces guardados. Pulsa "+ Nuevo" para agregar uno.';
            dom.drawerList.appendChild(empty);
            return;
        }

        state.drawer.links.forEach((link) => {
            const card = document.createElement('article');
            card.className = 'drawer-link-card';

            const safeUrl = sanitizeSafeUrl(link.url);
            const toolBadge = link.tool
                ? `<span class="badge badge-tool">${escapeHtml(link.tool)}</span>`
                : '';

            const areaBadge = link.area_name
                ? `<span class="badge badge-area">
                       <span class="badge-area-dot" style="background-color: ${sanitizeColor(link.area_color)};"></span>
                       <span>${escapeHtml(link.area_name)}</span>
                   </span>`
                : '';

            const notesHtml = link.notes
                ? `<p class="drawer-link-notes">${escapeHtml(link.notes)}</p>`
                : '';

            card.innerHTML = `
                <h3 class="drawer-link-title">${escapeHtml(link.title)}</h3>
                <div class="drawer-link-badges">${toolBadge}${areaBadge}</div>
                <div class="drawer-link-url" title="${escapeHtml(link.url)}">${escapeHtml(formatDisplayUrl(link.url))}</div>
                ${notesHtml}
                <div class="drawer-link-actions">
                    <a class="link-action-btn link-action-btn--primary" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">Abrir</a>
                    <button type="button" class="link-action-btn" data-action="copy">Copiar URL</button>
                    <button type="button" class="link-action-btn" data-action="edit">Editar</button>
                    <button type="button" class="link-action-btn link-action-btn--danger" data-action="delete">Eliminar</button>
                </div>
            `;

            const copyBtn = card.querySelector('[data-action="copy"]');
            copyBtn.addEventListener('click', async () => {
                try {
                    await copyToClipboard(link.url);
                    copyBtn.textContent = '¡Copiado!';
                    copyBtn.classList.add('is-copied');
                    showToast('URL copiada al portapapeles');
                    window.setTimeout(() => {
                        copyBtn.textContent = 'Copiar URL';
                        copyBtn.classList.remove('is-copied');
                    }, 1600);
                } catch {
                    showToast('No se pudo copiar la URL.', 'error');
                }
            });

            card.querySelector('[data-action="edit"]').addEventListener('click', () => {
                openDrawerForm(link);
            });

            card.querySelector('[data-action="delete"]').addEventListener('click', () => {
                handleDelete(link);
            });

            dom.drawerList.appendChild(card);
        });
    }

    async function loadDrawerLinks() {
        try {
            state.drawer.links = await fetchLinks({
                areaId: state.drawer.areaFilter ? Number(state.drawer.areaFilter) : null,
                q: state.drawer.searchQuery,
            });
            renderDrawerList();
        } catch (error) {
            showToast(`Error cargando enlaces rápidos: ${error.message}`, 'error');
        }
    }

    function openDrawerForm(link = null) {
        state.drawer.formVisible = true;
        dom.drawerForm.hidden = false;

        if (link) {
            state.drawer.editingId = Number(link.id);
            dom.drawerFormTitle.textContent = 'Editar enlace';
            dom.drawerFormSubmitBtn.textContent = 'Actualizar';
            dom.drawerFormId.value = String(link.id);
            dom.drawerFormTitleInput.value = link.title || '';
            dom.drawerFormUrlInput.value = link.url || '';
            dom.drawerFormToolSelect.value = link.tool || 'Otro';
            dom.drawerFormAreaSelect.value = link.area_id ? String(link.area_id) : '';
            dom.drawerFormNotesInput.value = link.notes || '';
        } else {
            state.drawer.editingId = null;
            dom.drawerFormTitle.textContent = 'Nuevo enlace rápido';
            dom.drawerFormSubmitBtn.textContent = 'Guardar enlace';
            dom.drawerForm.reset();
            dom.drawerFormId.value = '';
            dom.drawerFormToolSelect.value = 'Gemini';
            dom.drawerFormAreaSelect.value = state.drawer.areaFilter || '';
        }

        dom.drawerFormTitleInput.focus();
    }

    function closeDrawerForm() {
        state.drawer.formVisible = false;
        state.drawer.editingId = null;
        dom.drawerForm.hidden = true;
        dom.drawerForm.reset();
        dom.drawerFormId.value = '';
    }

    async function openDrawer() {
        state.drawer.isOpen = true;
        populateAreaSelect();

        const globalArea = getAreaFilter();
        state.drawer.areaFilter = globalArea !== null ? String(globalArea) : '';
        dom.drawerAreaFilter.value = state.drawer.areaFilter;

        dom.drawerBackdrop.hidden = false;
        dom.drawer.hidden = false;
        dom.drawerToggleBtn.setAttribute('aria-expanded', 'true');
        dom.drawerToggleBtn.classList.add('is-active');

        await loadDrawerLinks();
        dom.drawerSearchInput.focus();
    }

    function closeDrawer() {
        if (!state.drawer.isOpen) {
            return;
        }
        state.drawer.isOpen = false;
        closeDrawerForm();
        dom.drawerBackdrop.hidden = true;
        dom.drawer.hidden = true;
        dom.drawerToggleBtn.setAttribute('aria-expanded', 'false');
        dom.drawerToggleBtn.classList.remove('is-active');
    }

    function toggleDrawer() {
        if (state.drawer.isOpen) {
            closeDrawer();
        } else {
            openDrawer();
        }
    }

    async function handleDrawerFormSubmit(event) {
        event.preventDefault();

        const title = dom.drawerFormTitleInput.value.trim();
        const url = dom.drawerFormUrlInput.value.trim();

        if (!title) {
            showToast('El título es obligatorio.', 'error');
            dom.drawerFormTitleInput.focus();
            return;
        }

        if (!/^https?:\/\/.+/i.test(url)) {
            showToast('La URL debe empezar por http:// o https://.', 'error');
            dom.drawerFormUrlInput.focus();
            return;
        }

        const payload = {
            title,
            url,
            tool: dom.drawerFormToolSelect.value || null,
            area_id: dom.drawerFormAreaSelect.value ? Number(dom.drawerFormAreaSelect.value) : null,
            notes: dom.drawerFormNotesInput.value.trim() || null,
        };

        try {
            if (state.drawer.editingId) {
                await updateLink(state.drawer.editingId, payload);
                showToast('Enlace actualizado');
            } else {
                await createLink(payload);
                showToast('Enlace guardado');
            }
            closeDrawerForm();
            await loadDrawerLinks();
            if (state.initialized) {
                await loadLinks();
            }
        } catch (error) {
            showToast(error.message, 'error');
        }
    }

    async function handleFormSubmit(event) {
        event.preventDefault();

        const title = dom.titleInput.value.trim();
        const url = dom.urlInput.value.trim();

        if (!title) {
            showToast('El título es obligatorio.', 'error');
            dom.titleInput.focus();
            return;
        }

        if (!/^https?:\/\/.+/i.test(url)) {
            showToast('La URL debe empezar por http:// o https://.', 'error');
            dom.urlInput.focus();
            return;
        }

        const payload = {
            title,
            url,
            tool: dom.toolSelect.value || null,
            area_id: dom.areaSelect.value ? Number(dom.areaSelect.value) : null,
            notes: dom.notesInput.value.trim() || null,
        };

        try {
            if (state.editingLinkId) {
                await updateLink(state.editingLinkId, payload);
                showToast('Enlace actualizado');
            } else {
                await createLink(payload);
                showToast('Enlace guardado');
            }
            closeModal();
            await loadLinks();
            if (state.drawer.isOpen) {
                await loadDrawerLinks();
            }
        } catch (error) {
            showToast(error.message, 'error');
        }
    }

    async function handleDelete(link) {
        const target =
            link ||
            state.links.find((item) => Number(item.id) === state.editingLinkId) ||
            state.drawer.links.find((item) => Number(item.id) === state.editingLinkId);
        if (!target) {
            return;
        }

        const confirmed = window.confirm(`¿Eliminar el enlace "${target.title}"?`);
        if (!confirmed) {
            return;
        }

        try {
            await deleteLink(target.id);
            closeModal();
            if (state.drawer.editingId === Number(target.id)) {
                closeDrawerForm();
            }
            showToast('Enlace eliminado');
            const reloads = [];
            if (state.initialized) {
                reloads.push(loadLinks());
            }
            if (state.drawer.isOpen) {
                reloads.push(loadDrawerLinks());
            }
            await Promise.all(reloads);
        } catch (error) {
            showToast(`No se pudo eliminar el enlace: ${error.message}`, 'error');
        }
    }

    function bindEvents() {
        dom.searchInput.addEventListener('input', () => {
            state.searchQuery = dom.searchInput.value;
            if (state.searchTimer) {
                window.clearTimeout(state.searchTimer);
            }
            state.searchTimer = window.setTimeout(() => {
                loadLinks();
            }, 250);
        });

        dom.toolFilterSelect.addEventListener('change', () => {
            state.toolFilter = dom.toolFilterSelect.value;
            loadLinks();
        });

        dom.newLinkBtn.addEventListener('click', openCreateModal);
        dom.form.addEventListener('submit', handleFormSubmit);
        dom.deleteBtn.addEventListener('click', () => handleDelete(null));
        dom.cancelBtn.addEventListener('click', closeModal);
        dom.modalCloseBtn.addEventListener('click', closeModal);

        dom.modal.addEventListener('click', (event) => {
            if (event.target === dom.modal) {
                closeModal();
            }
        });

        dom.drawerToggleBtn.addEventListener('click', toggleDrawer);
        dom.drawerCloseBtn.addEventListener('click', closeDrawer);
        dom.drawerBackdrop.addEventListener('click', closeDrawer);
        dom.drawerAddToggleBtn.addEventListener('click', () => {
            if (state.drawer.formVisible && state.drawer.editingId === null) {
                closeDrawerForm();
            } else {
                openDrawerForm(null);
            }
        });
        dom.drawerFormCancelBtn.addEventListener('click', closeDrawerForm);
        dom.drawerForm.addEventListener('submit', handleDrawerFormSubmit);

        dom.drawerSearchInput.addEventListener('input', () => {
            state.drawer.searchQuery = dom.drawerSearchInput.value;
            if (state.drawer.searchTimer) {
                window.clearTimeout(state.drawer.searchTimer);
            }
            state.drawer.searchTimer = window.setTimeout(() => {
                loadDrawerLinks();
            }, 220);
        });

        dom.drawerAreaFilter.addEventListener('change', () => {
            state.drawer.areaFilter = dom.drawerAreaFilter.value;
            loadDrawerLinks();
        });

        document.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape') {
                return;
            }
            if (!dom.modal.hidden) {
                closeModal();
            } else if (state.drawer.isOpen) {
                closeDrawer();
            }
        });
    }

    bindEvents();

    return {
        async onActivate() {
            populateAreaSelect();
            state.initialized = true;
            await loadLinks();
        },
        onAreasLoaded() {
            populateAreaSelect();
            if (state.drawer.isOpen) {
                loadDrawerLinks();
            }
        },
        async onAreaFilterChange() {
            if (state.initialized) {
                await loadLinks();
            }
        },
        openCreateModal() {
            populateAreaSelect();
            openCreateModal();
        },
    };
}
