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
        fetchVault,
        setupVault,
        createVaultItem,
        updateVaultItem,
        deleteVaultItem,
    },
    { escapeHtml },
] = await Promise.all([
    import(versionedModule('./api.js')),
    import(versionedModule('./markdown.js')),
]);

const KDF_ITERATIONS = 250000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const VERIFIER_PLAINTEXT = 'SECOND_BRAIN_VAULT_OK';
const AUTO_LOCK_MS = 5 * 60 * 1000;
const CLIPBOARD_CLEAR_MS = 30 * 1000;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function hasWebCrypto() {
    return Boolean(window.crypto && window.crypto.subtle && typeof window.crypto.getRandomValues === 'function');
}

function bytesToBase64(bytes) {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
        const sub = bytes.subarray(i, i + chunkSize);
        binary += String.fromCharCode(...sub);
    }
    return window.btoa(binary);
}

function base64ToBytes(b64) {
    const binary = window.atob(String(b64 || ''));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

async function deriveVaultKey(masterPassword, saltBytes, iterations) {
    const baseKey = await window.crypto.subtle.importKey(
        'raw',
        textEncoder.encode(masterPassword),
        { name: 'PBKDF2' },
        false,
        ['deriveKey']
    );

    return window.crypto.subtle.deriveKey(
        {
            name: 'PBKDF2',
            salt: saltBytes,
            iterations,
            hash: 'SHA-256',
        },
        baseKey,
        {
            name: 'AES-GCM',
            length: 256,
        },
        false,
        ['encrypt', 'decrypt']
    );
}

async function encryptString(key, plaintext) {
    const iv = window.crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const buffer = await window.crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        key,
        textEncoder.encode(plaintext)
    );
    return {
        iv: bytesToBase64(iv),
        ciphertext: bytesToBase64(new Uint8Array(buffer)),
    };
}

async function decryptString(key, ivB64, ctB64) {
    const iv = base64ToBytes(ivB64);
    const ct = base64ToBytes(ctB64);
    const buffer = await window.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv },
        key,
        ct
    );
    return textDecoder.decode(buffer);
}

function evaluatePasswordStrength(password) {
    const value = String(password || '');
    if (!value) {
        return { score: 0, label: '—', level: 'none' };
    }

    let points = 0;
    if (value.length >= 8) points++;
    if (value.length >= 12) points++;
    if (value.length >= 16) points++;
    if (/[a-z]/.test(value) && /[A-Z]/.test(value)) points++;
    if (/\d/.test(value)) points++;
    if (/[^A-Za-z0-9]/.test(value)) points++;

    if (points <= 2) {
        return { score: 25, label: 'Débil', level: 'weak' };
    }
    if (points <= 3) {
        return { score: 50, label: 'Aceptable', level: 'fair' };
    }
    if (points <= 4) {
        return { score: 75, label: 'Fuerte', level: 'good' };
    }
    return { score: 100, label: 'Muy fuerte', level: 'strong' };
}

function secureRandomInt(max) {
    const array = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / max) * max;
    let rand = 0;
    do {
        window.crypto.getRandomValues(array);
        rand = array[0];
    } while (rand >= limit);
    return rand % max;
}

function generateSecurePassword({ length, upper, lower, numbers, symbols }) {
    const sets = [];
    if (upper) sets.push('ABCDEFGHJKLMNPQRSTUVWXYZ');
    if (lower) sets.push('abcdefghijkmnopqrstuvwxyz');
    if (numbers) sets.push('23456789');
    if (symbols) sets.push('!@#$%^&*()-_=+[]{}.,;:?');

    if (sets.length === 0) {
        return '';
    }

    const pool = sets.join('');
    const targetLen = Math.min(32, Math.max(12, Number(length) || 20));
    const chars = [];

    for (const set of sets) {
        chars.push(set[secureRandomInt(set.length)]);
    }

    while (chars.length < targetLen) {
        chars.push(pool[secureRandomInt(pool.length)]);
    }

    for (let i = chars.length - 1; i > 0; i--) {
        const j = secureRandomInt(i + 1);
        const tmp = chars[i];
        chars[i] = chars[j];
        chars[j] = tmp;
    }

    return chars.join('');
}

export function initVaultModule({ getAreas, getAreaFilter, showToast }) {
    const state = {
        loaded: false,
        configured: false,
        meta: null,
        cryptoKey: null,
        rawItems: [],
        decryptedItems: [],
        revealedIds: new Set(),
        searchQuery: '',
        editingId: null,
        inactivityTimer: null,
        lastActivityReset: 0,
        clipboardTimer: null,
        lastCopiedSecret: '',
    };

    const dom = {
        insecurePanel: document.getElementById('vaultInsecurePanel'),
        setupPanel: document.getElementById('vaultSetupPanel'),
        setupForm: document.getElementById('vaultSetupForm'),
        setupPassword: document.getElementById('vaultSetupPassword'),
        setupConfirm: document.getElementById('vaultSetupConfirm'),
        setupSubmitBtn: document.getElementById('vaultSetupSubmitBtn'),
        strengthBar: document.getElementById('vaultStrengthBar'),
        strengthText: document.getElementById('vaultStrengthText'),
        lockedPanel: document.getElementById('vaultLockedPanel'),
        unlockForm: document.getElementById('vaultUnlockForm'),
        unlockPassword: document.getElementById('vaultUnlockPassword'),
        unlockError: document.getElementById('vaultUnlockError'),
        unlockSubmitBtn: document.getElementById('vaultUnlockSubmitBtn'),
        unlockedPanel: document.getElementById('vaultUnlockedPanel'),
        searchInput: document.getElementById('vaultSearchInput'),
        countBadge: document.getElementById('vaultCountBadge'),
        lockBtn: document.getElementById('vaultLockBtn'),
        newItemBtn: document.getElementById('newVaultItemBtn'),
        itemsGrid: document.getElementById('vaultItemsGrid'),
        modal: document.getElementById('vaultItemModal'),
        modalTitle: document.getElementById('vaultItemModalTitle'),
        modalCloseBtn: document.getElementById('vaultItemModalCloseBtn'),
        form: document.getElementById('vaultItemForm'),
        idInput: document.getElementById('vaultItemId'),
        titleInput: document.getElementById('vaultItemTitle'),
        areaSelect: document.getElementById('vaultItemArea'),
        usernameInput: document.getElementById('vaultItemUsername'),
        passwordInput: document.getElementById('vaultItemPassword'),
        toggleModalPwdBtn: document.getElementById('vaultToggleModalPwdBtn'),
        genToggleBtn: document.getElementById('vaultGenToggleBtn'),
        genBox: document.getElementById('vaultGeneratorBox'),
        genLength: document.getElementById('vaultGenLength'),
        genLengthVal: document.getElementById('vaultGenLengthVal'),
        genUpper: document.getElementById('vaultGenUpper'),
        genLower: document.getElementById('vaultGenLower'),
        genNumbers: document.getElementById('vaultGenNumbers'),
        genSymbols: document.getElementById('vaultGenSymbols'),
        genApplyBtn: document.getElementById('vaultGenApplyBtn'),
        urlInput: document.getElementById('vaultItemUrl'),
        notesInput: document.getElementById('vaultItemNotes'),
        deleteBtn: document.getElementById('vaultItemDeleteBtn'),
        cancelBtn: document.getElementById('vaultItemCancelBtn'),
        submitBtn: document.getElementById('vaultItemSubmitBtn'),
    };

    function sanitizeColor(color) {
        return typeof color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(color)
            ? color
            : '#64748b';
    }

    function sanitizeSafeUrl(rawUrl) {
        const trimmed = String(rawUrl || '').trim();
        return /^https?:\/\//i.test(trimmed) ? trimmed : '';
    }

    function showPanel(panelName) {
        dom.insecurePanel.hidden = panelName !== 'insecure';
        dom.setupPanel.hidden = panelName !== 'setup';
        dom.lockedPanel.hidden = panelName !== 'locked';
        dom.unlockedPanel.hidden = panelName !== 'unlocked';
    }

    function updateStrengthMeter() {
        const result = evaluatePasswordStrength(dom.setupPassword.value);
        dom.strengthBar.style.width = `${result.score}%`;
        dom.strengthBar.dataset.level = result.level;
        dom.strengthText.textContent = `Fortaleza: ${result.label}`;
    }

    function clearInactivityTimer() {
        if (state.inactivityTimer) {
            window.clearTimeout(state.inactivityTimer);
            state.inactivityTimer = null;
        }
    }

    function resetInactivityTimer() {
        if (!state.cryptoKey) {
            return;
        }
        clearInactivityTimer();
        state.inactivityTimer = window.setTimeout(() => {
            lockVault({ reason: 'inactivity' });
        }, AUTO_LOCK_MS);
    }

    function handleUserActivity() {
        if (!state.cryptoKey) {
            return;
        }
        const now = Date.now();
        if (now - state.lastActivityReset < 1000) {
            return;
        }
        state.lastActivityReset = now;
        resetInactivityTimer();
    }

    function populateAreaSelect() {
        const prev = dom.areaSelect.value;
        dom.areaSelect.innerHTML = '<option value="">Sin espacio</option>';

        getAreas().forEach((area) => {
            const opt = document.createElement('option');
            opt.value = String(area.id);
            opt.textContent = area.name;
            dom.areaSelect.appendChild(opt);
        });

        if (prev && Array.from(dom.areaSelect.options).some((opt) => opt.value === prev)) {
            dom.areaSelect.value = prev;
        } else {
            dom.areaSelect.value = '';
        }
    }

    function syncItemAreasMetadata() {
        const areasMap = new Map(getAreas().map((a) => [Number(a.id), a]));
        state.decryptedItems.forEach((item) => {
            if (item.area_id === null) {
                item.area_name = null;
                item.area_color = null;
                return;
            }
            const area = areasMap.get(Number(item.area_id));
            if (area) {
                item.area_name = area.name;
                item.area_color = area.color;
            } else {
                item.area_id = null;
                item.area_name = null;
                item.area_color = null;
            }
        });
    }

    async function copyText(text) {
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

    function scheduleClipboardClear(secretValue) {
        if (state.clipboardTimer) {
            window.clearTimeout(state.clipboardTimer);
        }
        state.lastCopiedSecret = secretValue;

        state.clipboardTimer = window.setTimeout(async () => {
            try {
                if (
                    document.visibilityState === 'visible' &&
                    navigator.clipboard &&
                    window.isSecureContext &&
                    typeof navigator.clipboard.writeText === 'function'
                ) {
                    if (typeof navigator.clipboard.readText === 'function') {
                        const current = await navigator.clipboard.readText().catch(() => null);
                        if (current === null || current === state.lastCopiedSecret) {
                            await navigator.clipboard.writeText('');
                        }
                    } else {
                        await navigator.clipboard.writeText('');
                    }
                }
            } catch {
                // Ignorar si el navegador restringe el acceso al portapapeles
            } finally {
                state.lastCopiedSecret = '';
                state.clipboardTimer = null;
            }
        }, CLIPBOARD_CLEAR_MS);
    }

    function lockVault({ reason = 'manual' } = {}) {
        clearInactivityTimer();
        state.cryptoKey = null;
        state.decryptedItems = [];
        state.revealedIds.clear();
        closeModal();
        dom.itemsGrid.innerHTML = '';
        dom.unlockPassword.value = '';
        dom.unlockError.hidden = true;
        dom.unlockError.textContent = '';

        if (state.configured) {
            showPanel('locked');
        } else {
            showPanel('setup');
        }

        if (reason === 'inactivity') {
            showToast('Bóveda bloqueada automáticamente tras 5 minutos de inactividad');
        } else if (reason === 'manual') {
            showToast('Bóveda bloqueada');
        }
    }

    async function decryptAllRawItems() {
        if (!state.cryptoKey) {
            return;
        }

        const results = [];
        for (const row of state.rawItems) {
            try {
                const jsonStr = await decryptString(state.cryptoKey, row.iv, row.ciphertext);
                const parsed = JSON.parse(jsonStr);
                results.push({
                    id: Number(row.id),
                    area_id: row.area_id !== null ? Number(row.area_id) : null,
                    area_name: row.area_name || null,
                    area_color: row.area_color || null,
                    created_at: row.created_at,
                    updated_at: row.updated_at,
                    title: String(parsed?.title || 'Sin título'),
                    username: String(parsed?.username || ''),
                    password: String(parsed?.password || ''),
                    url: String(parsed?.url || ''),
                    notes: String(parsed?.notes || ''),
                    decryptError: false,
                });
            } catch {
                results.push({
                    id: Number(row.id),
                    area_id: row.area_id !== null ? Number(row.area_id) : null,
                    area_name: row.area_name || null,
                    area_color: row.area_color || null,
                    created_at: row.created_at,
                    updated_at: row.updated_at,
                    title: 'Registro ilegible',
                    username: '',
                    password: '',
                    url: '',
                    notes: 'No se pudo descifrar con la contraseña maestra actual.',
                    decryptError: true,
                });
            }
        }

        state.decryptedItems = results;
        syncItemAreasMetadata();
    }

    function renderItems() {
        if (!state.cryptoKey) {
            return;
        }

        const areaFilter = getAreaFilter();
        const needle = state.searchQuery.trim().toLowerCase();

        const filtered = state.decryptedItems.filter((item) => {
            if (areaFilter !== null && Number(item.area_id) !== Number(areaFilter)) {
                return false;
            }
            if (!needle) {
                return true;
            }
            const haystack = `${item.title} ${item.username} ${item.url} ${item.notes}`.toLowerCase();
            return haystack.includes(needle);
        });

        const total = filtered.length;
        dom.countBadge.textContent = total === 1 ? '1 credencial' : `${total} credenciales`;
        dom.itemsGrid.innerHTML = '';

        if (total === 0) {
            const empty = document.createElement('div');
            empty.className = 'links-empty-state';
            empty.innerHTML = `
                <div class="placeholder-card">
                    <span class="placeholder-tag">Bóveda cifrada</span>
                    <h2>${needle || areaFilter !== null ? 'Sin coincidencias' : 'Aún no tienes credenciales guardadas'}</h2>
                    <p>Tus usuarios, contraseñas y notas sensibles se cifran en tu navegador antes de enviarse al servidor.</p>
                    <button type="button" class="btn-primary" id="vaultEmptyNewBtn">+ Nueva credencial</button>
                </div>
            `;
            dom.itemsGrid.appendChild(empty);
            empty.querySelector('#vaultEmptyNewBtn').addEventListener('click', () => openModal(null));
            return;
        }

        filtered.forEach((item) => {
            const card = document.createElement('article');
            card.className = 'vault-card';

            const isRevealed = state.revealedIds.has(item.id);
            const maskedPwd = item.password ? '•'.repeat(Math.min(18, Math.max(8, item.password.length))) : '—';
            const displayPwd = isRevealed ? item.password : maskedPwd;

            const areaBadge = item.area_name
                ? `<span class="badge badge-area">
                       <span class="badge-area-dot" style="background-color: ${sanitizeColor(item.area_color)};"></span>
                       <span>${escapeHtml(item.area_name)}</span>
                   </span>`
                : '';

            const safeUrl = sanitizeSafeUrl(item.url);
            const urlHtml = safeUrl
                ? `<a class="vault-card-url" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.url)}</a>`
                : item.url
                    ? `<div class="vault-card-url">${escapeHtml(item.url)}</div>`
                    : '';

            const notesHtml = item.notes
                ? `<p class="vault-card-notes">${escapeHtml(item.notes)}</p>`
                : '';

            card.innerHTML = `
                <div class="vault-card-top">
                    <h2 class="vault-card-title">${escapeHtml(item.title)}</h2>
                    ${areaBadge}
                </div>
                ${item.username ? `
                    <div class="vault-meta-row">
                        <span class="vault-meta-label">Usuario</span>
                        <span class="vault-meta-value" title="${escapeHtml(item.username)}">${escapeHtml(item.username)}</span>
                        <button type="button" class="vault-inline-btn" data-action="copy-user">Copiar</button>
                    </div>
                ` : ''}
                ${!item.decryptError ? `
                    <div class="vault-secret-row">
                        <span class="vault-meta-label">Clave</span>
                        <code class="vault-secret-value ${isRevealed ? 'is-revealed' : ''}">${escapeHtml(displayPwd)}</code>
                    </div>
                ` : ''}
                ${urlHtml}
                ${notesHtml}
                <div class="vault-card-actions">
                    ${!item.decryptError ? `
                        <button type="button" class="link-action-btn" data-action="toggle-reveal">${isRevealed ? 'Ocultar' : 'Mostrar'}</button>
                        <button type="button" class="link-action-btn link-action-btn--primary" data-action="copy-pwd">Copiar contraseña</button>
                    ` : ''}
                    ${safeUrl ? `<a class="link-action-btn" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">Abrir URL</a>` : ''}
                    <button type="button" class="link-action-btn" data-action="edit">Editar</button>
                    <button type="button" class="link-action-btn link-action-btn--danger" data-action="delete">Eliminar</button>
                </div>
            `;

            const copyUserBtn = card.querySelector('[data-action="copy-user"]');
            if (copyUserBtn) {
                copyUserBtn.addEventListener('click', async () => {
                    try {
                        await copyText(item.username);
                        showToast('Usuario copiado');
                    } catch {
                        showToast('No se pudo copiar el usuario.', 'error');
                    }
                });
            }

            const revealBtn = card.querySelector('[data-action="toggle-reveal"]');
            if (revealBtn) {
                revealBtn.addEventListener('click', () => {
                    if (state.revealedIds.has(item.id)) {
                        state.revealedIds.delete(item.id);
                    } else {
                        state.revealedIds.add(item.id);
                    }
                    renderItems();
                });
            }

            const copyPwdBtn = card.querySelector('[data-action="copy-pwd"]');
            if (copyPwdBtn) {
                copyPwdBtn.addEventListener('click', async () => {
                    try {
                        await copyText(item.password);
                        scheduleClipboardClear(item.password);
                        copyPwdBtn.textContent = '¡Copiado!';
                        copyPwdBtn.classList.add('is-copied');
                        showToast('Contraseña copiada (se limpiará del portapapeles en 30 s)');
                        window.setTimeout(() => {
                            copyPwdBtn.textContent = 'Copiar contraseña';
                            copyPwdBtn.classList.remove('is-copied');
                        }, 1800);
                    } catch {
                        showToast('No se pudo copiar la contraseña.', 'error');
                    }
                });
            }

            card.querySelector('[data-action="edit"]').addEventListener('click', () => openModal(item));
            card.querySelector('[data-action="delete"]').addEventListener('click', () => handleDeleteItem(item));

            dom.itemsGrid.appendChild(card);
        });
    }

    async function loadVaultState() {
        if (!hasWebCrypto()) {
            showPanel('insecure');
            return;
        }

        try {
            const data = await fetchVault();
            state.configured = Boolean(data?.configured);
            state.meta = data?.meta || null;
            state.rawItems = Array.isArray(data?.items) ? data.items : [];
            state.loaded = true;

            if (!state.configured) {
                showPanel('setup');
                return;
            }

            if (state.cryptoKey) {
                await decryptAllRawItems();
                showPanel('unlocked');
                renderItems();
                resetInactivityTimer();
            } else {
                showPanel('locked');
                dom.unlockPassword.focus();
            }
        } catch (error) {
            showToast(`Error cargando la bóveda: ${error.message}`, 'error');
        }
    }

    async function handleSetupSubmit(event) {
        event.preventDefault();
        if (!hasWebCrypto()) {
            showPanel('insecure');
            return;
        }

        const password = dom.setupPassword.value;
        const confirm = dom.setupConfirm.value;

        if (password.length < 8) {
            showToast('La contraseña maestra debe tener al menos 8 caracteres.', 'error');
            dom.setupPassword.focus();
            return;
        }

        if (password !== confirm) {
            showToast('Las contraseñas maestras no coinciden.', 'error');
            dom.setupConfirm.focus();
            return;
        }

        dom.setupSubmitBtn.disabled = true;
        dom.setupSubmitBtn.textContent = 'Cifrando bóveda...';

        try {
            const saltBytes = window.crypto.getRandomValues(new Uint8Array(SALT_BYTES));
            const key = await deriveVaultKey(password, saltBytes, KDF_ITERATIONS);
            const verifier = await encryptString(key, VERIFIER_PLAINTEXT);

            const payload = {
                kdf_salt: bytesToBase64(saltBytes),
                kdf_iterations: KDF_ITERATIONS,
                verifier_iv: verifier.iv,
                verifier_ct: verifier.ciphertext,
            };

            const res = await setupVault(payload);
            state.configured = true;
            state.meta = res?.meta || payload;
            state.cryptoKey = key;
            state.rawItems = [];
            state.decryptedItems = [];

            dom.setupPassword.value = '';
            dom.setupConfirm.value = '';
            updateStrengthMeter();

            showPanel('unlocked');
            renderItems();
            resetInactivityTimer();
            showToast('Bóveda cifrada creada correctamente');
        } catch (error) {
            showToast(error.message, 'error');
        } finally {
            dom.setupSubmitBtn.disabled = false;
            dom.setupSubmitBtn.textContent = 'Crear bóveda cifrada';
        }
    }

    async function handleUnlockSubmit(event) {
        event.preventDefault();
        if (!state.meta) {
            await loadVaultState();
            return;
        }

        const password = dom.unlockPassword.value;
        if (!password) {
            return;
        }

        dom.unlockError.hidden = true;
        dom.unlockError.textContent = '';
        dom.unlockSubmitBtn.disabled = true;
        dom.unlockSubmitBtn.textContent = 'Verificando...';

        try {
            const saltBytes = base64ToBytes(state.meta.kdf_salt);
            const iterations = Number(state.meta.kdf_iterations) || KDF_ITERATIONS;
            const key = await deriveVaultKey(password, saltBytes, iterations);
            const verified = await decryptString(key, state.meta.verifier_iv, state.meta.verifier_ct);

            if (verified !== VERIFIER_PLAINTEXT) {
                throw new Error('Verificador inválido');
            }

            state.cryptoKey = key;
            dom.unlockPassword.value = '';
            await decryptAllRawItems();
            showPanel('unlocked');
            renderItems();
            resetInactivityTimer();
        } catch {
            state.cryptoKey = null;
            dom.unlockError.textContent = 'Contraseña maestra incorrecta.';
            dom.unlockError.hidden = false;
            dom.unlockPassword.select();
        } finally {
            dom.unlockSubmitBtn.disabled = false;
            dom.unlockSubmitBtn.textContent = 'Desbloquear bóveda';
        }
    }

    function openModal(item = null) {
        if (!state.cryptoKey) {
            return;
        }
        populateAreaSelect();
        dom.genBox.hidden = true;
        dom.passwordInput.type = 'password';
        dom.toggleModalPwdBtn.textContent = 'Mostrar';

        if (item) {
            state.editingId = Number(item.id);
            dom.modalTitle.textContent = 'Editar credencial';
            dom.idInput.value = String(item.id);
            dom.titleInput.value = item.title || '';
            dom.areaSelect.value = item.area_id ? String(item.area_id) : '';
            dom.usernameInput.value = item.username || '';
            dom.passwordInput.value = item.password || '';
            dom.urlInput.value = item.url || '';
            dom.notesInput.value = item.notes || '';
            dom.deleteBtn.hidden = false;
        } else {
            state.editingId = null;
            dom.modalTitle.textContent = 'Nueva credencial';
            dom.form.reset();
            dom.idInput.value = '';
            dom.areaSelect.value = getAreaFilter() !== null ? String(getAreaFilter()) : '';
            dom.deleteBtn.hidden = true;
        }

        dom.modal.hidden = false;
        dom.titleInput.focus();
    }

    function closeModal() {
        dom.modal.hidden = true;
        dom.form.reset();
        dom.idInput.value = '';
        dom.genBox.hidden = true;
        dom.passwordInput.type = 'password';
        dom.toggleModalPwdBtn.textContent = 'Mostrar';
        state.editingId = null;
    }

    async function handleItemFormSubmit(event) {
        event.preventDefault();
        if (!state.cryptoKey) {
            showToast('La bóveda está bloqueada.', 'error');
            return;
        }

        const title = dom.titleInput.value.trim();
        const password = dom.passwordInput.value;
        const url = dom.urlInput.value.trim();

        if (!title) {
            showToast('El título es obligatorio.', 'error');
            dom.titleInput.focus();
            return;
        }

        if (!password) {
            showToast('La contraseña no puede estar vacía.', 'error');
            dom.passwordInput.focus();
            return;
        }

        if (url && !/^https?:\/\/.+/i.test(url)) {
            showToast('La URL debe empezar por http:// o https://.', 'error');
            dom.urlInput.focus();
            return;
        }

        const secretObject = {
            title,
            username: dom.usernameInput.value.trim(),
            password,
            url,
            notes: dom.notesInput.value.trim(),
        };

        const areaId = dom.areaSelect.value ? Number(dom.areaSelect.value) : null;

        dom.submitBtn.disabled = true;

        try {
            const encrypted = await encryptString(state.cryptoKey, JSON.stringify(secretObject));
            const payload = {
                area_id: areaId,
                iv: encrypted.iv,
                ciphertext: encrypted.ciphertext,
            };

            let savedRow = null;
            if (state.editingId) {
                savedRow = await updateVaultItem(state.editingId, payload);
                state.rawItems = state.rawItems.map((r) => (Number(r.id) === Number(savedRow.id) ? savedRow : r));
                showToast('Credencial actualizada y cifrada');
            } else {
                savedRow = await createVaultItem(payload);
                state.rawItems.unshift(savedRow);
                showToast('Credencial cifrada guardada');
            }

            await decryptAllRawItems();
            closeModal();
            renderItems();
            resetInactivityTimer();
        } catch (error) {
            showToast(`No se pudo guardar la credencial: ${error.message}`, 'error');
        } finally {
            dom.submitBtn.disabled = false;
        }
    }

    async function handleDeleteItem(item) {
        const target =
            item || state.decryptedItems.find((entry) => Number(entry.id) === Number(state.editingId));
        if (!target) {
            return;
        }

        const confirmed = window.confirm(`¿Eliminar permanentemente la credencial "${target.title}"?`);
        if (!confirmed) {
            return;
        }

        try {
            await deleteVaultItem(target.id);
            state.rawItems = state.rawItems.filter((r) => Number(r.id) !== Number(target.id));
            state.decryptedItems = state.decryptedItems.filter((entry) => Number(entry.id) !== Number(target.id));
            state.revealedIds.delete(Number(target.id));
            closeModal();
            renderItems();
            resetInactivityTimer();
            showToast('Credencial eliminada');
        } catch (error) {
            showToast(`No se pudo eliminar la credencial: ${error.message}`, 'error');
        }
    }

    function bindEvents() {
        dom.setupPassword.addEventListener('input', updateStrengthMeter);
        dom.setupForm.addEventListener('submit', handleSetupSubmit);
        dom.unlockForm.addEventListener('submit', handleUnlockSubmit);
        dom.lockBtn.addEventListener('click', () => lockVault({ reason: 'manual' }));
        dom.newItemBtn.addEventListener('click', () => openModal(null));
        dom.searchInput.addEventListener('input', () => {
            state.searchQuery = dom.searchInput.value;
            renderItems();
        });

        dom.form.addEventListener('submit', handleItemFormSubmit);
        dom.deleteBtn.addEventListener('click', () => handleDeleteItem(null));
        dom.cancelBtn.addEventListener('click', closeModal);
        dom.modalCloseBtn.addEventListener('click', closeModal);
        dom.modal.addEventListener('click', (event) => {
            if (event.target === dom.modal) {
                closeModal();
            }
        });

        dom.toggleModalPwdBtn.addEventListener('click', () => {
            const show = dom.passwordInput.type === 'password';
            dom.passwordInput.type = show ? 'text' : 'password';
            dom.toggleModalPwdBtn.textContent = show ? 'Ocultar' : 'Mostrar';
        });

        dom.genToggleBtn.addEventListener('click', () => {
            dom.genBox.hidden = !dom.genBox.hidden;
        });

        dom.genLength.addEventListener('input', () => {
            dom.genLengthVal.textContent = dom.genLength.value;
        });

        dom.genApplyBtn.addEventListener('click', () => {
            const pwd = generateSecurePassword({
                length: Number(dom.genLength.value),
                upper: dom.genUpper.checked,
                lower: dom.genLower.checked,
                numbers: dom.genNumbers.checked,
                symbols: dom.genSymbols.checked,
            });
            if (!pwd) {
                showToast('Activa al menos un tipo de carácter.', 'error');
                return;
            }
            dom.passwordInput.value = pwd;
            dom.passwordInput.type = 'text';
            dom.toggleModalPwdBtn.textContent = 'Ocultar';
            showToast('Contraseña segura generada');
        });

        ['pointerdown', 'keydown', 'mousemove', 'scroll'].forEach((evtName) => {
            document.addEventListener(evtName, handleUserActivity, { passive: true });
        });

        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && !dom.modal.hidden) {
                closeModal();
            }
        });
    }

    bindEvents();

    return {
        async onActivate() {
            populateAreaSelect();
            await loadVaultState();
        },
        onAreasLoaded() {
            populateAreaSelect();
            if (state.cryptoKey) {
                syncItemAreasMetadata();
                renderItems();
            }
        },
        onAreaFilterChange() {
            if (state.cryptoKey) {
                renderItems();
            }
        },
    };
}
