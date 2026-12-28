// Permite usar la app sin internet. Siempre intenta traer lo más nuevo y, si no hay red, usa la copia guardada.
// Por eso basta con editar canciones.json: no hay que cambiar ninguna versión aquí.
const CAJA = "jmranking-14";
const ARCHIVOS = ["./", "style.css?v=1228.02", "app.js?v=1228.02", "canciones.json", "manifest.webmanifest", "icon.svg", "icon.png", "icon-512.png", "qr-lemon.png", "fuentes/titulos.woff2", "fuentes/texto.woff2"];

self.addEventListener("install", e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CAJA).then(c => c.addAll(ARCHIVOS.map(a => new Request(a, { cache: "reload" })))));
});
self.addEventListener("activate", e => e.waitUntil(
  caches.keys()
    .then(l => Promise.all(l.filter(n => n.startsWith("jmranking-") && n !== CAJA).map(n => caches.delete(n))))
    .then(() => self.clients.claim())
));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const caja = await caches.open(CAJA);
    const guardado = await caja.match(e.request, { ignoreSearch: true });
    const red = fetch(e.request.url, { cache: "no-cache" }).then(r => {
      if (r.ok) e.waitUntil(caja.put(e.request, r.clone()));
      return r;
    });
    if (!guardado) return red;
    const espera = new Promise(ok => setTimeout(() => ok(guardado), 2500));
    return Promise.race([red.then(r => r.ok ? r : guardado, () => guardado), espera]);
  })());
});
