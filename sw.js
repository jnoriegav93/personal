// Primero la red y, si no hay, la copia guardada. dispositivos.json nunca se guarda: el acceso se comprueba en línea.
const CACHE_NAME = "jnv-apps-v3";
const urlsToCache = ["./", "./manifest.json", "./icon-192.png", "./icon-512.png", "./menu.css?v=1", "./acceso.js?v=1"];

self.addEventListener("install", event => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(urlsToCache.map(u => new Request(u, { cache: "reload" })))));
});
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith("jnv-apps-") && k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin || url.pathname.endsWith("/dispositivos.json")) return;
  event.respondWith(fetch(event.request).catch(async () => {
    const copia = await (await caches.open(CACHE_NAME)).match(event.request);
    if (copia) return copia;
    throw new Error("sin conexión");
  }));
});
