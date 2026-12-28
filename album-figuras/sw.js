// Guarda la app en el teléfono para usarla sin internet. Cambiar VERSION publica una actualización.
const VERSION = "1228.012", APP = "figuras-" + VERSION, EXTRA = "figuras-lector";
const ARCHIVOS = ["./", "style.css", "digitos.js", "novedades.js", "voz.js", "vision.js", "plantillas.js", "tutorial.js", "app.js", "cambios.js", "perfil.js", "extras.js", "lib/qrcode.js", "lib/jsQR.js", "logo.svg", "icon.svg", "icon.png", "icon-512.png", "icon-maskable.png", "manifest.webmanifest"];
self.addEventListener("install", e => e.waitUntil(caches.open(APP).then(c => c.addAll(ARCHIVOS.map(a => new Request(a, { cache: "reload" }))))));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(n => n.startsWith("figuras-") && n !== APP && n !== EXTRA).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener("message", e => { if (e.data === "actualizar") self.skipWaiting(); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (u.origin === location.origin) e.respondWith(caches.open(APP).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r ?? fetch(e.request)));
  else if (u.hostname === "cdn.jsdelivr.net") e.respondWith(caches.open(EXTRA).then(async c => await c.match(e.request) ?? fetch(e.request).then(r => { if (r.ok || r.type === "opaque") c.put(e.request, r.clone()); return r; })));
});
