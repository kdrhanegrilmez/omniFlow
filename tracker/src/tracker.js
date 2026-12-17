
(function () {
    "use strict";

    // region Configuration

    if (window.OmniFlow) return;

    // Captured while the script runs: the tag that loaded the SDK carries its data-* settings.
    const SCRIPT = document.currentScript;

    const VERSION = "0.3.0";
    const SESSION_TIMEOUT = 30 * 60 * 1000;
    const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
    const IGNORED_TARGET = "form, input, textarea, select, [contenteditable], [data-omniflow-ignore]";
    const SENSITIVE_PATH = /(?:^|\/)(?:accounts?|checkout|payment|admin|login|register|profile|reset(?:-password)?|order[s]?)(?:\/|$)/i;
    const MAX_QUEUE = 200;
    const BATCH_SIZE = 10;
    const ACTIVE_WINDOW = 30_000;
    const CAMPAIGN_TAG = /^[A-Za-z0-9_.-]{1,64}$/;
    const GOALS = new Set(["view_product", "add_to_cart", "begin_checkout", "purchase", "contact_cta_click", "contact_success"]);

    let config = null;
    let initialized = false;

    let visitorId = null;
    let sessionId = null;
    let pageViewId = null;
    let currentPath = null;
    let lastActivity = 0;
    let observedPath = null;
    let queue = [];
    let flushTimer;
    let controller;
    let failures = 0;
    let scrollTimer;
    let heartbeat;
    let lastMouse = -Infinity;
    let lastPointer = null;
    let scrollDepth = -1;
    let burst = null;
    let activeMs = 0;
    let activeCheckpoint = 0;
    let activeUntil = 0;
    let lastReportedActive = 0;

    let originalPushState = null;
    let originalReplaceState = null;
    let wrappedPushState = null;
    let wrappedReplaceState = null;

    // endregion Configuration


    // region Storage Utilities

    function storageGet(type, key) {
        try {
            return window[type].getItem(key);
        } catch {
            return null;
        }
    }

    function storageSet(type, key, value) {
        try {
            window[type].setItem(key, value);
        } catch {
            // Storage unavailable: use in-memory state.
        }
    }

    function storageKey(name) {
        return `omniflow:${config.trackingKey}:${name}`;
    }

    function generateId() {
        return crypto.randomUUID();
    }

    // endregion Storage Utilities


    // region Visitor Management

    function initializeVisitor() {
        const key = storageKey("visitor");

        visitorId = storageGet("localStorage", key);

        if (!UUID.test(visitorId)) {
            visitorId = generateId();

            storageSet(
                "localStorage",
                key,
                visitorId
            );
        }
    }

    // endregion Visitor Management


    // region Session Management

    function saveSession() {
        storageSet(
            "sessionStorage",
            storageKey("session"),
            JSON.stringify({
                id: sessionId,
                lastActivity: lastActivity
            })
        );
    }

    function initializeSession() {
        const now = Date.now();

        let savedSession = null;

        try {
            savedSession = JSON.parse(
                storageGet(
                    "sessionStorage",
                    storageKey("session")
                )
            );
        } catch {
            savedSession = null;
        }

        if (
            savedSession &&
            UUID.test(savedSession.id) &&
            Number.isFinite(savedSession.lastActivity) &&
            now >= savedSession.lastActivity &&
            now - savedSession.lastActivity < SESSION_TIMEOUT
        ) {
            sessionId = savedSession.id;
        } else {
            sessionId = generateId();
        }

        lastActivity = now;

        saveSession();
    }

    function updateSession() {
        const now = Date.now();

        const expired =
            now - lastActivity >= SESSION_TIMEOUT;

        if (expired) {
            finishPage("page_exit");
            sessionId = generateId();
            pageViewId = null;
            currentPath = null;
        }

        lastActivity = now;

        saveSession();
    }

    // endregion Session Management


    // region Page Dimensions

    function getPageDimensions() {
        const html = document.documentElement;
        const body = document.body;

        return {
            viewport_width: window.innerWidth,
            viewport_height: window.innerHeight,

            page_width: Math.max(
                html.scrollWidth,
                html.clientWidth,
                body?.scrollWidth || 0,
                window.innerWidth
            ),

            page_height: Math.max(
                html.scrollHeight,
                html.clientHeight,
                body?.scrollHeight || 0,
                window.innerHeight
            )
        };
    }

    // endregion Page Dimensions


    // region Event Transport

    function sendEvent(eventType, eventData) {
        if (!initialized || !pageViewId || queue.length >= MAX_QUEUE) return false;
        queue.push({
            tracking_key: config.trackingKey,

            visitor_id: visitorId,
            session_id: sessionId,
            page_view_id: pageViewId,
            event_id: generateId(),

            page_path: currentPath,
            event_type: eventType,

            occurred_at: new Date().toISOString(),

            event_data: eventData
        });
        if (queue.length >= BATCH_SIZE && !failures) void flush();
        else scheduleFlush(2000);
        return true;
    }

    function scheduleFlush(delay) {
        if (!flushTimer && !controller && queue.length) {
            flushTimer = setTimeout(() => {
                flushTimer = null;
                void flush();
            }, delay);
        }
    }

    function request(url, body, signal, keepalive = false) {
        return fetch(url, {
            method: "POST", headers: {"Content-Type": "application/json"},
            credentials: "omit", body: JSON.stringify(body), signal, keepalive,
        });
    }

    async function flush(keepalive = false) {
        if (!config || controller || !queue.length) return;
        clearTimeout(flushTimer);
        flushTimer = null;
        const settings = config;
        const attempt = new AbortController();
        controller = attempt;
        const timeout = setTimeout(() => attempt.abort(), 10_000);
        const batch = queue.slice(0, BATCH_SIZE);
        let delivered = false;
        try {
            const response = await request(settings.batchEndpoint, {events: batch}, attempt.signal, keepalive);
            if (response.status === 404 || response.status === 422 || response.status === 409) {
                for (const event of batch) {
                    const result = await request(settings.endpoint, event, attempt.signal, keepalive);
                    if (result.status === 429 || result.status >= 500) throw new Error("Tracking is temporarily unavailable");
                }
                delivered = true;
            } else {
                delivered = response.status !== 429 && response.status < 500;
            }
            if (settings.debug && !response.ok) console.info("[OmniFlow] Batch response", response.status);
        } catch {
            // Retry the same envelopes. The server deduplicates accepted events.
        } finally {
            clearTimeout(timeout);
            if (config === settings && controller === attempt) {
                controller = null;
                failures = delivered ? 0 : failures + 1;
                if (delivered || failures >= 4) {
                    queue.splice(0, batch.length);
                    failures = 0;
                }
                scheduleFlush(failures ? 1000 * 2 ** failures + Math.random() * 500 : 0);
            }
        }
    }

    // endregion Event Transport


    // region Page View Tracking

    function entryMetadata() {
        const metadata = {};
        try {
            const referrer = new URL(document.referrer);
            if (referrer.origin !== window.location.origin && /^https?:$/.test(referrer.protocol) && referrer.origin.length <= 253) {
                metadata.referrer_origin = referrer.origin;
            }
        } catch {
            // A direct navigation may not carry a referrer.
        }
        const search = new URLSearchParams(window.location.search);
        for (const key of ["utm_source", "utm_medium", "utm_campaign"]) {
            const value = search.get(key);
            if (value && CAMPAIGN_TAG.test(value) && !UUID.test(value) && !/^\d+$/.test(value)) metadata[key] = value;
        }
        return metadata;
    }

    function trackingPath(raw) {
        let decoded;
        try {
            decoded = decodeURIComponent(raw);
        } catch {
            return null;
        }
        if (SENSITIVE_PATH.test(decoded) || config.ignorePaths.some(path => (
            decoded === path || decoded.startsWith(path + "/")
        ))) return null;
        // Allow only a known public catalog identifier, never an arbitrary numeric route.
        if (config.publicProductPaths && /^\/products\/[1-9]\d{0,9}\/?$/.test(raw)) {
            return raw.replace(/\/$/, "");
        }
        const path = raw.split("/").map(segment => (
            /^\d+$/.test(segment) || UUID.test(segment) || /[@]/.test(decodeURIComponent(segment))
                ? ":id" : segment
        )).join("/");
        return path.length > 2048 || /[?#\\]/.test(path) ? null : path;
    }

    function trackPage() {
        if (!initialized) return;
        const raw = window.location.pathname;
        if (raw === observedPath && pageViewId) return;
        finishPage("page_exit");
        resetPage();
        observedPath = raw;
        const path = trackingPath(raw);
        if (path === null) return;
        updateSession();
        currentPath = path;
        pageViewId = generateId();
        activeCheckpoint = performance.now();
        sendEvent("page_view", {...getPageDimensions(), ...entryMetadata()});
        captureScroll(true);
    }

    function trackConversion(goal) {
        if (!GOALS.has(goal) || !trackActivity()) return false;
        return sendEvent("conversion", {...getPageDimensions(), goal_name: goal});
    }

    function resetPage() {
        clearTimeout(scrollTimer);
        scrollTimer = null;
        pageViewId = null;
        currentPath = null;
        scrollDepth = -1;
        burst = null;
        activeMs = 0;
        activeUntil = 0;
        activeCheckpoint = performance.now();
        lastReportedActive = 0;
        lastPointer = null;
    }

    function trackActivity() {
        if (!initialized || document.hidden) return false;
        if (Date.now() - lastActivity >= SESSION_TIMEOUT) {
            finishPage("page_exit");
            resetPage();
            sessionId = generateId();
            lastActivity = Date.now();
        }
        trackPage();
        if (!pageViewId) return false;
        updateSession();
        updateActiveTime();
        activeUntil = performance.now() + ACTIVE_WINDOW;
        return true;
    }

    function updateActiveTime() {
        const now = performance.now();
        activeMs += Math.max(0, Math.min(now, activeUntil) - activeCheckpoint);
        activeCheckpoint = now;
    }

    function finishPage(type) {
        if (!pageViewId) return;
        updateActiveTime();
        const duration = Math.floor(activeMs);
        if (type === "engagement" && duration === lastReportedActive) return;
        lastReportedActive = duration;
        sendEvent(type, {
            ...getPageDimensions(), active_duration_ms: duration,
            max_scroll_percent: Math.max(0, scrollDepth),
        });
    }

    function captureScroll(force = false) {
        if (!pageViewId || document.hidden) return;
        const dimensions = getPageDimensions();
        const scrollY = Math.max(0, window.scrollY);
        const depth = Math.min(100, Math.round(1000 * (scrollY + dimensions.viewport_height) / dimensions.page_height) / 10);
        if (depth <= scrollDepth || (!force && depth < scrollDepth + 5)) return;
        scrollDepth = depth;
        sendEvent("scroll", {...dimensions, scroll_y: scrollY, max_scroll_percent: depth});
    }

    function handleScroll(event) {
        if (!event.isTrusted || (event.target !== document && event.target !== window) || !trackActivity()) return;
        captureScroll();
        clearTimeout(scrollTimer);
        scrollTimer = setTimeout(() => captureScroll(true), 200);
    }

    function capturePosition(event) {
        const dimensions = getPageDimensions();
        return {
            ...dimensions,
            page_x: Math.min(dimensions.page_width, Math.max(0, event.pageX)),
            page_y: Math.min(dimensions.page_height, Math.max(0, event.pageY)),
            scroll_x: Math.max(0, window.scrollX),
            scroll_y: Math.max(0, window.scrollY),
        };
    }

    function shouldIgnore(event) {
        return event.composedPath().some(node => node instanceof Element && node.matches(IGNORED_TARGET));
    }

    function linkTarget(event) {
        const anchor = event.composedPath().find(node => node instanceof HTMLAnchorElement);
        if (!anchor) return null;
        try {
            const destination = new URL(anchor.href, window.location.href);
            if (destination.origin === window.location.origin && destination.pathname !== window.location.pathname) {
                return trackingPath(destination.pathname);
            }
        } catch {
            // Unparseable destinations are not collected.
        }
        return null;
    }

    function handleMouse(event) {
        const now = performance.now();
        if (!event.isTrusted || event.pointerType !== "mouse" || now - lastMouse < 250 || shouldIgnore(event)) return;
        if (lastPointer?.x === event.pageX && lastPointer?.y === event.pageY) return;
        if (!trackActivity()) return;
        lastMouse = now;
        lastPointer = {x: event.pageX, y: event.pageY};
        sendEvent("mouse_move", capturePosition(event));
    }

    function nextRageBurst(previous, point, now) {
        const first = previous?.points[0];
        if (!first || now - previous.last > 1000 ||
            first.viewport_width !== point.viewport_width || first.viewport_height !== point.viewport_height ||
            Math.hypot(first.page_x - point.page_x, first.page_y - point.page_y) > 30 ||
            (!previous.emitted && now - previous.started > 1000)) {
            return {points: [point], started: now, last: now, emitted: false};
        }
        return {
            ...previous, last: now,
            points: previous.emitted ? previous.points : [...previous.points, point],
        };
    }

    // endregion Page View Tracking


    // region Click Tracking

    function handleClick(event) {
        if (!initialized || !event.isTrusted) {
            return;
        }

        if (event.detail === 0) {
            return;
        }

        if (shouldIgnore(event) || !trackActivity()) return;
        const point = capturePosition(event);
        const targetPath = linkTarget(event);
        sendEvent("click", targetPath ? {...point, target_path: targetPath} : point);
        const now = performance.now();
        burst = nextRageBurst(burst, point, now);
        if (burst.points.length === 3 && !burst.emitted) {
            burst.emitted = true;
            sendEvent("rage_click", {
                ...point,
                page_x: burst.points.reduce((total, sample) => total + sample.page_x, 0) / 3,
                page_y: burst.points.reduce((total, sample) => total + sample.page_y, 0) / 3,
                click_count: 3, window_ms: Math.floor(now - burst.started),
            });
        }
    }

    // endregion Click Tracking


    // region SPA Navigation

    function handleNavigation() {
        const settings = config;
        queueMicrotask(() => {
            if (settings && config === settings && window.location.pathname !== observedPath) trackPage();
        });
    }

    function initializeNavigationTracking() {
        originalPushState = history.pushState;
        originalReplaceState = history.replaceState;

        const wrap = original => function (...args) {
            const result = original.apply(this, args);
            handleNavigation();
            return result;
        };
        wrappedPushState = wrap(originalPushState);
        wrappedReplaceState = wrap(originalReplaceState);

        history.pushState = wrappedPushState;
        history.replaceState = wrappedReplaceState;

        window.addEventListener(
            "popstate",
            handleNavigation
        );
    }

    // endregion SPA Navigation


    // region SDK Initialization

    function handleVisibility() {
        if (document.hidden) {
            finishPage("engagement");
            activeUntil = 0;
            void flush(true);
        }
    }

    function handlePageHide() {
        finishPage("page_exit");
        void flush(true);
    }

    function handlePageShow(event) {
        if (event.persisted) {
            resetPage();
            trackPage();
        }
    }

    function handleResize() {
        burst = null;
        captureScroll(true);
    }

    const listeners = [
        [document, "click", handleClick, true],
        [document, "pointermove", handleMouse, {capture: true, passive: true}],
        [window, "scroll", handleScroll, {capture: true, passive: true}],
        [window, "resize", handleResize],
        [document, "visibilitychange", handleVisibility],
        [window, "pagehide", handlePageHide],
        [window, "pageshow", handlePageShow],
    ];

    function start(options = {}) {
        if (initialized || window.__omniflowPreview || options.consentGranted !== true) return;

        if (!UUID.test(options.trackingKey) || !options.endpoint) {
            throw new Error(
                "[OmniFlow] Tracking key and endpoint are required."
            );
        }

        if (typeof crypto.randomUUID !== "function") {
            throw new Error(
                "[OmniFlow] HTTPS or localhost is required."
            );
        }

        const endpoint = new URL(options.endpoint, window.location.href);
        if (!["http:", "https:"].includes(endpoint.protocol)) throw new Error("Invalid tracking endpoint");
        config = {
            trackingKey: options.trackingKey,
            endpoint: endpoint.href,
            publicProductPaths: options.publicProductPaths === true,
            batchEndpoint: new URL("batch", endpoint).href,
            ignorePaths: Array.isArray(options.ignorePaths) ? options.ignorePaths.filter(path => typeof path === "string") : [],
            debug: options.debug === true,
        };

        initializeVisitor();
        initializeSession();

        initialized = true;

        for (const [target, type, listener, settings] of listeners) target.addEventListener(type, listener, settings);
        heartbeat = setInterval(() => {
            if (!document.hidden) finishPage("engagement");
        }, 15_000);

        initializeNavigationTracking();

        trackPage();

        console.info(
            `[OmniFlow] SDK v${VERSION} initialized.`
        );
    }

    // endregion SDK Initialization


    // region SDK Shutdown

    function stop() {
        if (!initialized) {
            return;
        }

        initialized = false;

        for (const [target, type, listener, settings] of listeners) target.removeEventListener(type, listener, settings);
        clearInterval(heartbeat);
        clearTimeout(flushTimer);
        flushTimer = null;
        controller?.abort();
        controller = null;
        queue = [];
        failures = 0;

        window.removeEventListener(
            "popstate",
            handleNavigation
        );

        if (history.pushState === wrappedPushState) {
            history.pushState = originalPushState;
        }

        if (
            history.replaceState === wrappedReplaceState
        ) {
            history.replaceState = originalReplaceState;
        }

        resetPage();
        observedPath = null;
        lastMouse = -Infinity;
        config = null;

        console.info("[OmniFlow] SDK stopped.");
    }

    // endregion SDK Shutdown


    // region Script Tag Configuration

    // <script src=".../omniflow.js" data-tracking-key="..." async></script>
    // Optional: data-endpoint, data-ignore-paths="/a,/b", data-public-product-paths,
    // data-debug, data-auto-start="false" (then call OmniFlow.enable() after consent).
    function scriptOptions() {
        const data = SCRIPT?.dataset;
        if (!data?.trackingKey) return null;
        const flag = value => value !== undefined && value !== "false";
        return {
            trackingKey: data.trackingKey.trim(),
            endpoint: data.endpoint || new URL("/api/track/events", SCRIPT.src || window.location.href).href,
            ignorePaths: (data.ignorePaths || "").split(",").map(path => path.trim()).filter(Boolean),
            publicProductPaths: flag(data.publicProductPaths),
            debug: flag(data.debug),
            consentGranted: true,
            autoStart: data.autoStart !== "false",
        };
    }

    const scriptConfig = scriptOptions();

    function enable(overrides = {}) {
        if (!scriptConfig) {
            throw new Error("[OmniFlow] enable() needs a script tag with data-tracking-key; use start() instead.");
        }
        start({ ...scriptConfig, ...overrides, consentGranted: true });
    }

    // endregion Script Tag Configuration


    // region Public SDK Interface

    window.OmniFlow = Object.freeze({
        version: VERSION,
        start: start,
        stop: stop,
        enable: enable,
        disable: stop,
        trackPage: trackPage,
        trackConversion: trackConversion
    });

    if (scriptConfig?.autoStart) {
        try {
            enable();
        } catch (error) {
            console.warn(error.message);
        }
    }

    // endregion Public SDK Interface

})();
