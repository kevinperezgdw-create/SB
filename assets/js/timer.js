const STORAGE_KEY = 'sb_focus_timer_state';
const DEFAULT_TITLE = 'Second Brain — Tareas y Conocimiento';
const MAX_FOCUS_MINUTES = 180;

function loadSavedState() {
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) {
            return null;
        }
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') {
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
}

function saveState(payload) {
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
        // Ignorar errores de almacenamiento
    }
}

function formatClock(totalSeconds) {
    const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function clampMinutes(val, fallback = 25) {
    const num = Math.round(Number(val));
    if (!Number.isFinite(num) || num < 1) {
        return fallback;
    }
    return Math.min(MAX_FOCUS_MINUTES, num);
}

export function initFocusTimer({ onFocusTasksView, onStartTask, onSessionComplete, showToast }) {
    const saved = loadSavedState();

    const state = {
        mode: saved?.mode === 'break' ? 'break' : 'focus',
        durationMinutes: clampMinutes(saved?.durationMinutes, 25),
        remainingSeconds:
            typeof saved?.remainingSeconds === 'number' && saved.remainingSeconds >= 0
                ? Math.floor(saved.remainingSeconds)
                : 25 * 60,
        endTimestamp: typeof saved?.endTimestamp === 'number' ? saved.endTimestamp : null,
        running: Boolean(saved?.running && typeof saved?.endTimestamp === 'number'),
        taskId: saved?.taskId ? Number(saved.taskId) : null,
        taskTitle: typeof saved?.taskTitle === 'string' ? saved.taskTitle : '',
        muted: Boolean(saved?.muted),
        autoInProgress: saved?.autoInProgress !== false,
        startedAt: typeof saved?.startedAt === 'number' ? saved.startedAt : null,
        tickInterval: null,
        audioCtx: null,
        notificationRequested: false,
    };

    const dom = {
        topbarPill: document.getElementById('topbarTimerPill'),
        topbarPillTime: document.getElementById('topbarTimerPillTime'),
        topbarPillLabel: document.getElementById('topbarTimerPillLabel'),
        dock: document.getElementById('focusTimerDock'),
        taskLabel: document.getElementById('timerTaskLabel'),
        clearTaskBtn: document.getElementById('timerClearTaskBtn'),
        display: document.getElementById('timerDisplay'),
        modeBtns: document.querySelectorAll('[data-timer-mode]'),
        presetBtns: document.querySelectorAll('[data-timer-preset]'),
        customMinutes: document.getElementById('timerCustomMinutes'),
        startPauseBtn: document.getElementById('timerStartPauseBtn'),
        resetBtn: document.getElementById('timerResetBtn'),
        finishBtn: document.getElementById('timerFinishBtn'),
        testSoundBtn: document.getElementById('timerTestSoundBtn'),
        muteBtn: document.getElementById('timerMuteBtn'),
        autoProgressCheck: document.getElementById('timerAutoProgressCheck'),
    };

    function persist() {
        saveState({
            mode: state.mode,
            durationMinutes: state.durationMinutes,
            remainingSeconds: state.remainingSeconds,
            endTimestamp: state.endTimestamp,
            running: state.running,
            taskId: state.taskId,
            taskTitle: state.taskTitle,
            muted: state.muted,
            autoInProgress: state.autoInProgress,
            startedAt: state.startedAt,
        });
    }

    function ensureAudioContext() {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) {
            return null;
        }
        if (!state.audioCtx) {
            state.audioCtx = new AudioCtx();
        }
        if (state.audioCtx.state === 'suspended') {
            state.audioCtx.resume().catch(() => {});
        }
        return state.audioCtx;
    }

    function playChime({ force = false } = {}) {
        if (state.muted && !force) {
            return;
        }
        const ctx = ensureAudioContext();
        if (!ctx) {
            return;
        }

        const now = ctx.currentTime;
        const notes = [
            { freq: 659.25, start: 0, duration: 0.42 },
            { freq: 880.0, start: 0.22, duration: 0.55 },
        ];

        notes.forEach(({ freq, start, duration }) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now + start);
            gain.gain.setValueAtTime(0.001, now + start);
            gain.gain.exponentialRampToValueAtTime(0.22, now + start + 0.025);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + start);
            osc.stop(now + start + duration + 0.04);
        });
    }

    function maybeRequestNotificationPermission() {
        if (state.notificationRequested) {
            return;
        }
        state.notificationRequested = true;
        if (typeof window.Notification === 'function' && window.Notification.permission === 'default') {
            window.Notification.requestPermission().catch(() => {});
        }
    }

    function sendDesktopNotification(title, body) {
        if (typeof window.Notification !== 'function' || window.Notification.permission !== 'granted') {
            return;
        }
        try {
            const notif = new window.Notification(title, { body });
            notif.onclick = () => {
                window.focus();
                if (onFocusTasksView) {
                    onFocusTasksView();
                }
                notif.close();
            };
        } catch {
            // Ignorar restricciones de notificaciones en el navegador
        }
    }

    function updateDocumentTitle(clockStr) {
        if (state.running) {
            const shortLabel = state.mode === 'break'
                ? 'Descanso'
                : (state.taskTitle ? state.taskTitle.slice(0, 26) : 'Enfoque');
            document.title = `[${clockStr}] ${shortLabel} — Second Brain`;
        } else {
            document.title = DEFAULT_TITLE;
        }
    }

    function render() {
        const clockStr = formatClock(state.remainingSeconds);

        if (dom.display) {
            dom.display.textContent = clockStr;
            dom.display.classList.toggle('is-running', state.running);
            dom.display.classList.toggle('is-break', state.mode === 'break');
        }

        if (dom.taskLabel) {
            if (state.taskTitle) {
                dom.taskLabel.textContent = state.taskTitle;
                dom.taskLabel.title = state.taskTitle;
                dom.taskLabel.classList.add('has-task');
            } else {
                dom.taskLabel.textContent = 'Sin tarea vinculada (sesión libre)';
                dom.taskLabel.title = '';
                dom.taskLabel.classList.remove('has-task');
            }
        }

        if (dom.clearTaskBtn) {
            dom.clearTaskBtn.hidden = !state.taskId;
        }

        if (dom.startPauseBtn) {
            dom.startPauseBtn.textContent = state.running ? 'Pausar' : 'Iniciar';
            dom.startPauseBtn.classList.toggle('is-running', state.running);
        }

        if (dom.customMinutes) {
            dom.customMinutes.value = String(state.durationMinutes);
        }

        if (dom.muteBtn) {
            dom.muteBtn.textContent = state.muted ? 'Silenciado' : 'Sonido activo';
            dom.muteBtn.classList.toggle('is-muted', state.muted);
            dom.muteBtn.setAttribute('aria-pressed', state.muted ? 'true' : 'false');
        }

        if (dom.autoProgressCheck) {
            dom.autoProgressCheck.checked = state.autoInProgress;
        }

        dom.modeBtns.forEach((btn) => {
            const targetMode = btn.dataset.timerMode;
            const targetMin = Number(btn.dataset.timerMinutes || 0);
            const isActive = targetMode === state.mode && (targetMode === 'focus' || targetMin === state.durationMinutes);
            btn.classList.toggle('is-active', isActive);
        });

        dom.presetBtns.forEach((btn) => {
            const mins = Number(btn.dataset.timerPreset || 0);
            btn.classList.toggle('is-active', state.mode === 'focus' && mins === state.durationMinutes);
        });

        const showTopbarPill = state.running || (state.remainingSeconds > 0 && state.remainingSeconds < state.durationMinutes * 60);
        if (dom.topbarPill) {
            dom.topbarPill.hidden = !showTopbarPill;
            dom.topbarPill.classList.toggle('is-running', state.running);
            dom.topbarPill.classList.toggle('is-break', state.mode === 'break');
        }
        if (dom.topbarPillTime) {
            dom.topbarPillTime.textContent = clockStr;
        }
        if (dom.topbarPillLabel) {
            dom.topbarPillLabel.textContent =
                state.mode === 'break'
                    ? 'Descanso'
                    : (state.taskTitle ? state.taskTitle : 'Enfoque');
        }

        updateDocumentTitle(clockStr);
    }

    function stopInterval() {
        if (state.tickInterval) {
            window.clearInterval(state.tickInterval);
            state.tickInterval = null;
        }
    }

    async function completeSession({ manualFinish = false } = {}) {
        stopInterval();

        const elapsedSeconds = Math.max(0, state.durationMinutes * 60 - state.remainingSeconds);
        const completedMinutes = manualFinish
            ? Math.floor(elapsedSeconds / 60)
            : state.durationMinutes;

        const prevMode = state.mode;
        const linkedTaskId = state.taskId;
        const linkedTaskTitle = state.taskTitle;

        state.running = false;
        state.endTimestamp = null;
        state.startedAt = null;
        state.remainingSeconds = state.durationMinutes * 60;
        persist();
        render();

        if (!manualFinish) {
            playChime();
            const heading = prevMode === 'break' ? 'Descanso finalizado' : 'Sesión de enfoque completada';
            const detail =
                prevMode === 'break'
                    ? 'Listo para retomar tu siguiente bloque de enfoque.'
                    : linkedTaskTitle
                        ? `${completedMinutes}m registrados en "${linkedTaskTitle}".`
                        : `${completedMinutes}m de enfoque completados.`;
            sendDesktopNotification(heading, detail);
            showToast(detail);
        } else if (prevMode === 'focus' && completedMinutes >= 1) {
            showToast(`Sesión finalizada (${completedMinutes}m)`);
        }

        if (prevMode === 'focus' && linkedTaskId && completedMinutes >= 1 && onSessionComplete) {
            await onSessionComplete({
                taskId: linkedTaskId,
                minutes: completedMinutes,
            });
        }
    }

    function tick() {
        if (!state.running || !state.endTimestamp) {
            stopInterval();
            return;
        }

        const remainingMs = state.endTimestamp - Date.now();
        if (remainingMs <= 0) {
            state.remainingSeconds = 0;
            completeSession({ manualFinish: false });
            return;
        }

        state.remainingSeconds = Math.ceil(remainingMs / 1000);
        render();
    }

    function startInterval() {
        stopInterval();
        state.tickInterval = window.setInterval(tick, 500);
    }

    function startTimer() {
        if (state.remainingSeconds <= 0) {
            state.remainingSeconds = state.durationMinutes * 60;
        }
        maybeRequestNotificationPermission();
        ensureAudioContext();

        state.running = true;
        state.startedAt = state.startedAt || Date.now();
        state.endTimestamp = Date.now() + state.remainingSeconds * 1000;
        persist();
        render();
        startInterval();

        if (state.mode === 'focus' && state.taskId && state.autoInProgress && onStartTask) {
            onStartTask(state.taskId);
        }
    }

    function pauseTimer() {
        if (!state.running) {
            return;
        }
        if (state.endTimestamp) {
            state.remainingSeconds = Math.max(0, Math.ceil((state.endTimestamp - Date.now()) / 1000));
        }
        state.running = false;
        state.endTimestamp = null;
        stopInterval();
        persist();
        render();
    }

    function resetTimer() {
        stopInterval();
        state.running = false;
        state.endTimestamp = null;
        state.startedAt = null;
        state.remainingSeconds = state.durationMinutes * 60;
        persist();
        render();
    }

    function setModeAndDuration(mode, minutes) {
        stopInterval();
        state.running = false;
        state.endTimestamp = null;
        state.startedAt = null;
        state.mode = mode === 'break' ? 'break' : 'focus';
        state.durationMinutes = clampMinutes(minutes, state.mode === 'break' ? 5 : 25);
        state.remainingSeconds = state.durationMinutes * 60;
        persist();
        render();
    }

    function loadTask(task) {
        if (!task) {
            return;
        }
        const switchingTask = state.taskId !== Number(task.id);
        state.taskId = Number(task.id);
        state.taskTitle = String(task.title || 'Sin título');
        state.mode = 'focus';
        if (switchingTask && !state.running) {
            state.remainingSeconds = state.durationMinutes * 60;
        }
        persist();
        render();
        if (onFocusTasksView) {
            onFocusTasksView();
        }
    }

    function clearTask() {
        state.taskId = null;
        state.taskTitle = '';
        persist();
        render();
    }

    function bindEvents() {
        if (dom.topbarPill) {
            dom.topbarPill.addEventListener('click', () => {
                if (onFocusTasksView) {
                    onFocusTasksView();
                }
            });
        }

        if (dom.clearTaskBtn) {
            dom.clearTaskBtn.addEventListener('click', clearTask);
        }

        dom.modeBtns.forEach((btn) => {
            btn.addEventListener('click', () => {
                const mode = btn.dataset.timerMode;
                const mins = Number(btn.dataset.timerMinutes || (mode === 'break' ? 5 : 25));
                setModeAndDuration(mode, mins);
            });
        });

        dom.presetBtns.forEach((btn) => {
            btn.addEventListener('click', () => {
                setModeAndDuration('focus', Number(btn.dataset.timerPreset || 25));
            });
        });

        if (dom.customMinutes) {
            dom.customMinutes.addEventListener('change', () => {
                const mins = clampMinutes(dom.customMinutes.value, state.durationMinutes);
                setModeAndDuration('focus', mins);
            });
        }

        if (dom.startPauseBtn) {
            dom.startPauseBtn.addEventListener('click', () => {
                if (state.running) {
                    pauseTimer();
                } else {
                    startTimer();
                }
            });
        }

        if (dom.resetBtn) {
            dom.resetBtn.addEventListener('click', resetTimer);
        }

        if (dom.finishBtn) {
            dom.finishBtn.addEventListener('click', () => completeSession({ manualFinish: true }));
        }

        if (dom.testSoundBtn) {
            dom.testSoundBtn.addEventListener('click', () => {
                playChime({ force: true });
                showToast('Sonido de prueba reproducido');
            });
        }

        if (dom.muteBtn) {
            dom.muteBtn.addEventListener('click', () => {
                state.muted = !state.muted;
                persist();
                render();
            });
        }

        if (dom.autoProgressCheck) {
            dom.autoProgressCheck.addEventListener('change', () => {
                state.autoInProgress = dom.autoProgressCheck.checked;
                persist();
            });
        }
    }

    bindEvents();

    // Restaurar sesión activa si la página se recargó
    if (state.running && state.endTimestamp) {
        if (state.endTimestamp <= Date.now()) {
            state.remainingSeconds = 0;
            completeSession({ manualFinish: false });
        } else {
            tick();
            startInterval();
        }
    } else {
        render();
    }

    return {
        loadTask,
        syncTaskTitle(task) {
            if (task && state.taskId === Number(task.id)) {
                state.taskTitle = String(task.title || 'Sin título');
                persist();
                render();
            }
        },
        clearIfTaskDeleted(taskId) {
            if (state.taskId === Number(taskId)) {
                clearTask();
            }
        },
        getActiveTaskId() {
            return state.taskId;
        },
    };
}
