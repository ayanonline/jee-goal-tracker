const CACHE_NAME = "pretrack-v44";

const STATIC_FILES = [
    "/",
    "/index.html",
    "/login.html",
    "/css/landing.css",
    "/css/home.css",
    "/css/app.css",
    "/css/app.css?v=44",
    "/css/challenge.css",
    "/css/workspace.css",
    "/js/api.js",
    "/js/landing.js",
    "/js/public-nav.js",
    "/js/auth.js",
    "/js/app.js?v=44",
    "/js/challenge.js",
    "/js/chart.js",
    "/js/sw-register.js",
    "/favicon/android-icon-192x192.png",
    "/favicon/manifest.json",
    "/images/app-wallpaper.jpg",
    "/images/site-background.webp",
    "/images/hero-banner.webp"
];

self.addEventListener("install", (event) => {
    self.skipWaiting();

    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) =>
            Promise.all(
                STATIC_FILES.map((url) =>
                    cache.add(url).catch(() => {
                        // Skip files that cannot be cached. Install continues.
                    })
                )
            )
        )
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.map((key) => (key !== CACHE_NAME ? caches.delete(key) : null))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", (event) => {
    const request = event.request;
    if (request.method !== "GET") return;

    const url = new URL(request.url);

    // Never handle cross-origin requests, server API calls, or legacy /config.js.
    if (url.origin !== self.location.origin) return;
    if (url.pathname.startsWith("/api/") || url.pathname === "/config.js") return;

    // Pages, JS, and CSS: network first, fall back to cache when offline. Only cache OK responses.
    const isCodeAsset = url.pathname.endsWith(".js") || url.pathname.endsWith(".css");
    if (request.mode === "navigate" || isCodeAsset) {
        event.respondWith(
            fetch(request)
                .then((response) => {
                    if (response.ok && (request.mode === "navigate" || response.type === "basic")) {
                        const copy = response.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
                    }
                    return response;
                })
                .catch(() =>
                    caches.match(request).then((cached) =>
                        cached || (request.mode === "navigate" ? caches.match("/index.html") : Response.error())
                    )
                )
        );
        return;
    }

    // Static files: cache first, then network.
    event.respondWith(
        caches.match(request).then((cached) => {
            if (cached) return cached;

            return fetch(request).then((response) => {
                if (response.ok && response.type === "basic") {
                    const copy = response.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
                }
                return response;
            });
        })
    );
});
