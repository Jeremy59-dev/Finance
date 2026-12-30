const cacheName = "finance-2027-v2";
const appShell = [
    "./",
    "./index.html",
    "./CSS/style.css",
    "./Script/script.js",
    "./Script/cloud-sync.js",
    "./manifest.webmanifest",
    "./supabase-config.js",
    "./assets/icon.svg"
];

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(cacheName)
            .then((cache) => cache.addAll(appShell))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys()
            .then((cacheNames) => Promise.all(
                cacheNames
                    .filter((name) => name.startsWith("finance-2027-") && name !== cacheName)
                    .map((name) => caches.delete(name))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", (event) => {
    const requestUrl = new URL(event.request.url);
    if (event.request.method !== "GET" || requestUrl.origin !== self.location.origin) {
        return;
    }

    event.respondWith(
        fetch(event.request)
            .then((response) => {
                if (!response.ok) {
                    return response;
                }
                return caches.open(cacheName)
                    .then((cache) => cache.put(event.request, response.clone()))
                    .then(() => response);
            })
            .catch(() => caches.match(event.request).then((cachedResponse) => {
                if (cachedResponse) {
                    return cachedResponse;
                }
                if (event.request.mode === "navigate") {
                    return caches.match("./index.html");
                }
                return Response.error();
            }))
    );
});
