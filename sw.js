// Service worker PentaPICK: rende l'app installabile e utilizzabile offline.
// - app (pagina e file): rete se possibile, altrimenti copia salvata
// - stats.json: rete se possibile, altrimenti copia salvata (segnalata all'app con un header)
// - Data Dragon: immagini e dati per patch salvati una volta sola (non cambiano mai)
const SHELL = "pentapick-shell-v1";
const DATA = "pentapick-data";
const DD = "pentapick-ddragon";

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(["./", "./manifest.webmanifest"])));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("pentapick-shell-") && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(req, cacheName, { markCached = false, fallback } = {}) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    const hit = (await cache.match(req, { ignoreSearch: true })) ?? (fallback ? await cache.match(fallback) : undefined);
    if (!hit) throw new Error("offline e nessuna copia salvata");
    if (!markCached) return hit;
    const headers = new Headers(hit.headers);
    headers.set("x-pentapick-cache", "1");
    return new Response(await hit.blob(), { status: 200, headers });
  }
}

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

async function staleWhileRevalidate(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  const update = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => hit);
  return hit ?? update;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.hostname === "ddragon.leagueoflegends.com") {
    e.respondWith(url.pathname.startsWith("/cdn/") ? cacheFirst(req, DD) : networkFirst(req, DD));
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (url.pathname.endsWith("/stats.json") || url.pathname.endsWith("/builds.json")) e.respondWith(networkFirst(req, DATA, { markCached: true }));
  else if (req.mode === "navigate") e.respondWith(networkFirst(req, SHELL, { fallback: "./" }));
  else e.respondWith(staleWhileRevalidate(req, SHELL));
});
