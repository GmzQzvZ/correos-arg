(function () {
    const CONFIG = {
        endpoint: 'https://script.google.com/macros/s/AKfycbw4PbYDa5dkPxwefTMce8zBXJ_zpg0mZWXAKjcttbNLgR7cC9qq4Daea1to8uKj-jQa/exec',
        storageKey: 'web_interactions_queue_v3',
        stateKey: 'web_interactions_state_v3',
        sessionKey: 'web_interactions_session_v3',
        timezone: 'America/Argentina/Buenos_Aires',
        flushDelayMs: 300,
        flushIntervalMs: 2000,
        scrollStepPct: 1
    };

    const PAGE_NAME = window.location.pathname.split('/').pop() || 'index.html';
    const START_TIME = Date.now();
    const SESSION_ID = getOrCreateSessionId();

    let queue = readJson(CONFIG.storageKey, []);
    let state = readJson(CONFIG.stateKey, {
        sessionId: SESSION_ID,
        page: PAGE_NAME,
        firstSeen: new Date().toISOString(),
        maxScroll: 0,
        lastScrollSent: 0,
        pageViews: 0,
        clicks: 0,
        keydowns: 0,
        inputs: 0,
        changes: 0
    });

    let flushTimer = null;
    let intervalTimer = null;
    let sending = false;
    let scrollRaf = false;
    let latestScrollPct = 0;

    function getOrCreateSessionId() {
        try {
            const existing = sessionStorage.getItem(CONFIG.sessionKey);
            if (existing) return existing;

            const id = generateId();
            sessionStorage.setItem(CONFIG.sessionKey, id);
            return id;
        } catch (err) {
            return generateId();
        }
    }

    function generateId() {
        if (window.crypto && typeof window.crypto.randomUUID === 'function') {
            return window.crypto.randomUUID();
        }
        return `${Date.now()}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`;
    }

    function readJson(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            if (!raw) return fallback;
            return JSON.parse(raw);
        } catch (err) {
            return fallback;
        }
    }

    function persistQueue() {
        try {
            localStorage.setItem(CONFIG.storageKey, JSON.stringify(queue));
        } catch (err) {
            console.warn('No se pudo guardar la cola local:', err);
        }
    }

    function persistState() {
        try {
            localStorage.setItem(CONFIG.stateKey, JSON.stringify(state));
        } catch (err) {
            console.warn('No se pudo guardar el estado local:', err);
        }
    }

    function sanitizeClassName(value) {
        if (!value) return '';
        if (typeof value === 'string') return value.trim();
        if (value && typeof value.baseVal === 'string') return value.baseVal.trim();
        return String(value).trim();
    }

    function closestSectionId(target) {
        if (!target || typeof target.closest !== 'function') {
            return 'general';
        }

        const section = target.closest('section[id], article[id], main[id], header[id], footer[id], nav[id], [data-track-section], [id]');
        return section?.id || section?.dataset?.trackSection || 'general';
    }

    function textSnippet(target, maxLength = 80) {
        if (!target) return '';
        const text = (target.innerText || target.textContent || '').replace(/\s+/g, ' ').trim();
        if (!text) return '';
        return text.slice(0, maxLength);
    }

    function describeElement(target) {
        if (!target || !target.tagName) {
            return {
                tag: 'unknown',
                section: 'general'
            };
        }

        const tag = target.tagName.toLowerCase();
        const descriptor = {
            tag,
            section: closestSectionId(target),
            id: target.id || '',
            className: sanitizeClassName(target.className),
            role: target.getAttribute ? (target.getAttribute('role') || '') : '',
            name: target.getAttribute ? (target.getAttribute('name') || '') : '',
            text: textSnippet(target, 80)
        };

        if (tag === 'a') {
            descriptor.href = target.href || '';
            descriptor.target = target.target || '';
            descriptor.rel = target.rel || '';
        }

        if (tag === 'button' || tag === 'input' || tag === 'textarea' || tag === 'select') {
            descriptor.type = target.type || '';
            descriptor.valueLength = typeof target.value === 'string' ? target.value.length : 0;
        }

        if (tag === 'input') {
            descriptor.checked = !!target.checked;
            descriptor.placeholder = target.placeholder || '';
            descriptor.autocomplete = target.autocomplete || '';
        }

        if (tag === 'select') {
            descriptor.selectedIndex = typeof target.selectedIndex === 'number' ? target.selectedIndex : -1;
        }

        if (target.isContentEditable) {
            descriptor.contentEditable = true;
            descriptor.valueLength = textSnippet(target, 500).length;
        }

        return descriptor;
    }

    function snapshot() {
        return {
            sessionId: SESSION_ID,
            page: PAGE_NAME,
            url: window.location.href,
            referrer: document.referrer || '',
            title: document.title || '',
            timezone: CONFIG.timezone,
            argentinaTime: formatArgentinaTime(new Date()),
            viewport: {
                width: window.innerWidth,
                height: window.innerHeight
            },
            maxScroll: state.maxScroll || 0,
            queueLength: queue.length,
            uptimeMs: Date.now() - START_TIME
        };
    }

    function createEvent(eventType, detail) {
        return {
            eventId: generateId(),
            eventType,
            timestamp: new Date().toISOString(),
            argentinaTime: formatArgentinaTime(new Date()),
            timezone: CONFIG.timezone,
            sessionId: SESSION_ID,
            page: PAGE_NAME,
            url: window.location.href,
            referrer: document.referrer || '',
            uptimeMs: Date.now() - START_TIME,
            ...snapshot(),
            ...(detail || {})
        };
    }

    function formatArgentinaTime(date) {
        try {
            return new Intl.DateTimeFormat('es-AR', {
                timeZone: CONFIG.timezone,
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: false
            }).format(date);
        } catch (err) {
            return date.toISOString();
        }
    }

    function enqueue(eventType, detail, options) {
        const event = createEvent(eventType, detail);
        queue.push(event);
        persistQueue();

        if (options && options.immediate === false) {
            return event;
        }

        scheduleFlush();
        return event;
    }

    function scheduleFlush(delay) {
        if (flushTimer) {
            clearTimeout(flushTimer);
        }

        flushTimer = setTimeout(() => {
            flushQueue({ useBeacon: false });
        }, typeof delay === 'number' ? delay : CONFIG.flushDelayMs);
    }

    function startBackgroundFlush() {
        if (intervalTimer) return;

        intervalTimer = setInterval(() => {
            if (document.visibilityState === 'hidden') return;
            flushQueue({ useBeacon: false });
        }, CONFIG.flushIntervalMs);
    }

    function sendEvent(event, useBeacon) {
        if (!CONFIG.endpoint || CONFIG.endpoint.includes('PEGAR_AQUI')) {
            return Promise.resolve(true);
        }

        const body = JSON.stringify(event);

        if (useBeacon && navigator.sendBeacon) {
            const blob = new Blob([body], { type: 'text/plain;charset=utf-8' });
            const ok = navigator.sendBeacon(CONFIG.endpoint, blob);
            return Promise.resolve(ok);
        }

        return fetch(CONFIG.endpoint, {
            method: 'POST',
            mode: 'no-cors',
            cache: 'no-store',
            keepalive: true,
            headers: {
                'Content-Type': 'text/plain;charset=utf-8'
            },
            body
        })
            .then(() => true)
            .catch((err) => {
                console.warn('No se pudo enviar a Apps Script:', err);
                return false;
            });
    }

    async function flushQueue(options) {
        if (sending || queue.length === 0) {
            return;
        }

        sending = true;

        try {
            while (queue.length > 0) {
                const current = queue[0];
                const sent = await sendEvent(current, !!(options && options.useBeacon));

                if (!sent) {
                    break;
                }

                queue.shift();
                persistQueue();

                if (options && options.useBeacon) {
                    // Con beacon preferimos mandar solo un evento por intento para no saturar el cierre.
                    break;
                }
            }
        } finally {
            sending = false;
        }
    }

    function recordStateChange() {
        state.maxScroll = state.maxScroll || 0;
        persistState();
    }

    function updateScroll(pct) {
        const rounded = Math.max(0, Math.min(100, Math.floor(pct)));
        if (rounded > state.maxScroll) {
            state.maxScroll = rounded;
            recordStateChange();
        }

        if (rounded >= state.lastScrollSent + CONFIG.scrollStepPct || rounded === 100) {
            state.lastScrollSent = rounded;
            enqueue('scroll_depth', {
                scrollPct: rounded,
                milestone: rounded
            });
        }
    }

    function calculateScrollPct() {
        const doc = document.documentElement;
        const body = document.body;
        const scrollTop = window.scrollY || doc.scrollTop || body.scrollTop || 0;
        const scrollHeight = Math.max(doc.scrollHeight, body.scrollHeight);
        const clientHeight = doc.clientHeight || window.innerHeight || 0;
        const maxScroll = Math.max(1, scrollHeight - clientHeight);
        return (scrollTop / maxScroll) * 100;
    }

    function isPrintableKey(key) {
        return typeof key === 'string' && key.length === 1;
    }

    function keyPayload(event) {
        return {
            key: event.key,
            code: event.code,
            repeat: !!event.repeat,
            ctrlKey: !!event.ctrlKey,
            altKey: !!event.altKey,
            shiftKey: !!event.shiftKey,
            metaKey: !!event.metaKey,
            target: describeElement(event.target)
        };
    }

    function valuePayload(target) {
        const base = describeElement(target);
        const tag = base.tag;

        const payload = {
            target: base,
            valueType: tag
        };

        if (tag === 'input') {
            payload.checked = !!target.checked;
            payload.valueLength = typeof target.value === 'string' ? target.value.length : 0;
            payload.inputType = target.type || '';
        } else if (tag === 'textarea') {
            payload.valueLength = typeof target.value === 'string' ? target.value.length : 0;
        } else if (tag === 'select') {
            payload.value = target.value || '';
            payload.selectedIndex = typeof target.selectedIndex === 'number' ? target.selectedIndex : -1;
        } else if (target.isContentEditable) {
            payload.valueLength = textSnippet(target, 500).length;
        }

        return payload;
    }

    function trackPageView() {
        state.pageViews += 1;
        persistState();
        enqueue('page_view', {
            title: document.title || '',
            viewport: {
                width: window.innerWidth,
                height: window.innerHeight
            },
            language: document.documentElement.lang || ''
        });
    }

    function trackPointer(event) {
        enqueue('pointerdown', {
            button: event.button,
            buttons: event.buttons,
            pointerType: event.pointerType || 'mouse',
            target: describeElement(event.target)
        });
        state.clicks += 1;
        persistState();
    }

    function trackClick(event) {
        // Clicks con detail 0 suelen venir de teclado o accesibilidad.
        if (event.detail !== 0) {
            return;
        }

        enqueue('click_keyboard', {
            detail: event.detail,
            target: describeElement(event.target)
        });
        state.clicks += 1;
        persistState();
    }

    function trackDblClick(event) {
        enqueue('double_click', {
            target: describeElement(event.target)
        });
    }

    function trackContextMenu(event) {
        enqueue('contextmenu', {
            target: describeElement(event.target)
        });
    }

    function trackKeyDown(event) {
        state.keydowns += 1;
        persistState();
        enqueue('keydown', keyPayload(event));
    }

    function trackInput(event) {
        state.inputs += 1;
        persistState();
        enqueue('input', valuePayload(event.target));
    }

    function trackChange(event) {
        state.changes += 1;
        persistState();
        enqueue('change', valuePayload(event.target));
    }

    function trackSubmit(event) {
        const form = event.target;
        enqueue('submit', {
            form: {
                id: form.id || '',
                name: form.getAttribute ? (form.getAttribute('name') || '') : '',
                action: form.action || '',
                method: form.method || '',
                section: closestSectionId(form)
            }
        });
    }

    function trackFocus(event) {
        enqueue('focusin', {
            target: describeElement(event.target)
        });
    }

    function trackBlur(event) {
        enqueue('focusout', {
            target: describeElement(event.target)
        });
    }

    function trackCopy(event) {
        enqueue('copy', {
            target: describeElement(event.target)
        });
    }

    function trackPaste(event) {
        enqueue('paste', {
            target: describeElement(event.target)
        });
    }

    function trackCut(event) {
        enqueue('cut', {
            target: describeElement(event.target)
        });
    }

    function trackOnline() {
        enqueue('online', {});
    }

    function trackOffline() {
        enqueue('offline', {});
    }

    function trackError(event) {
        enqueue('error', {
            message: event.message || '',
            source: event.filename || '',
            lineno: event.lineno || 0,
            colno: event.colno || 0
        });
    }

    function trackUnhandledRejection(event) {
        enqueue('unhandledrejection', {
            reason: String(event.reason || '')
        });
    }

    function trackVisibility() {
        enqueue('visibilitychange', {
            visibilityState: document.visibilityState
        });
    }

    function trackHashChange() {
        enqueue('hashchange', {
            hash: window.location.hash || ''
        });
    }

    function trackScroll() {
        if (scrollRaf) return;

        scrollRaf = true;
        requestAnimationFrame(() => {
            scrollRaf = false;
            updateScroll(calculateScrollPct());
        });
    }

    function flushOnExit() {
        enqueue('session_end', {
            totalClicks: state.clicks,
            totalKeydowns: state.keydowns,
            totalInputs: state.inputs,
            totalChanges: state.changes,
            maxScroll: state.maxScroll || 0,
            pageViews: state.pageViews
        }, { immediate: false });

        persistState();

        if (flushTimer) {
            clearTimeout(flushTimer);
            flushTimer = null;
        }

        flushQueue({ useBeacon: true });
    }

    function exportLocalSnapshot() {
        const snapshot = {
            state,
            pendingQueue: queue,
            exportedAt: new Date().toISOString()
        };

        const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');

        a.href = url;
        a.download = `interacciones_${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    function bindEvents() {
        document.addEventListener('pointerdown', trackPointer, true);
        document.addEventListener('click', trackClick, true);
        document.addEventListener('dblclick', trackDblClick, true);
        document.addEventListener('contextmenu', trackContextMenu, true);
        document.addEventListener('keydown', trackKeyDown, true);
        document.addEventListener('input', trackInput, true);
        document.addEventListener('change', trackChange, true);
        document.addEventListener('submit', trackSubmit, true);
        document.addEventListener('focusin', trackFocus, true);
        document.addEventListener('focusout', trackBlur, true);
        document.addEventListener('copy', trackCopy, true);
        document.addEventListener('paste', trackPaste, true);
        document.addEventListener('cut', trackCut, true);
        document.addEventListener('visibilitychange', trackVisibility, true);
        document.addEventListener('scroll', trackScroll, { passive: true, capture: true });

        window.addEventListener('pagehide', flushOnExit, true);
        window.addEventListener('beforeunload', flushOnExit, true);
        window.addEventListener('online', trackOnline, true);
        window.addEventListener('offline', trackOffline, true);
        window.addEventListener('error', trackError, true);
        window.addEventListener('unhandledrejection', trackUnhandledRejection, true);
        window.addEventListener('hashchange', trackHashChange, true);
    }

    function bindDownloadShortcut() {
        document.addEventListener('keydown', function (e) {
            if (e.ctrlKey && e.shiftKey && e.key.toUpperCase() === 'D') {
                exportLocalSnapshot();
            }
        }, true);
    }

    function boot() {
        bindEvents();
        bindDownloadShortcut();
        trackPageView();
        persistState();
        scheduleFlush();
        startBackgroundFlush();
        console.log('Interaction tracker activo. Registro continuo habilitado.');
    }

    boot();
})();
