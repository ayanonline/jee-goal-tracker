const CACHE_NAME = "pretrack-v39";

const STATIC_FILES = [
    "/",
    "/index.html",
    "/login.html",
    "/css/landing.css",
    "/css/home.css",
    "/css/app.css",
    "/css/challenge.css",
    "/css/workspace.css",
    "/js/landing.js",
    "/js/public-nav.js",
    "/js/firebase-config.js",
    "/js/auth.js",
    "/js/app.js",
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

    // Do not handle cross-origin requests or the runtime config route.
    if (url.origin !== self.location.origin) return;
    if (url.pathname === "/config.js") return;

    // Pages: network first, fall back to cache when offline.
    if (request.mode === "navigate") {
        event.respondWith(
            fetch(request)
                .then((response) => {
                    const copy = response.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
                    return response;
                })
                .catch(() => caches.match(request).then((cached) => cached || caches.match("/index.html")))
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
