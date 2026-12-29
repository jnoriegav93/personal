// La app se mudó: borra la versión guardada en el teléfono y muestra el aviso. Los álbumes no se tocan.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const n of await caches.keys()) if (n.startsWith("figuras-")) await caches.delete(n);
  const paginas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  await self.clients.claim();
  await Promise.all(paginas.map(c => c.navigate(c.url).catch(() => {})));
  await self.registration.unregister();
})()));
