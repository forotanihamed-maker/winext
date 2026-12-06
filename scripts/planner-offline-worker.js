// The production build supplies the static files needed by the two guest routes.
const files = /* planner-files */ [];
const scope = new URL(self.registration.scope);
const prefix = "winext-planner:" + scope.pathname + ":";
const cacheName = prefix + /* planner-version */ "dev";
const urls = new Set(files.map(file => new URL(file, scope).href));
const shell = new URL("index.html", scope).href;

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...urls].map(url => new Request(url, {cache:"reload"})));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== scope.origin) return;
  const planner = ["personal","routines"].includes(url.searchParams.get("view"));
  const appLaunch = url.pathname === scope.pathname && url.searchParams.get("view") === "account" && url.searchParams.get("launch") === "pwa";
  if (event.request.mode === "navigate" && appLaunch) {
    event.respondWith(fetch(event.request).catch(() => Response.redirect(new URL("?view=personal", scope).href)));
  } else if (event.request.mode === "navigate" && planner && (url.pathname === scope.pathname || url.href.split("?")[0] === shell)) {
    event.respondWith(fetch(event.request).catch(async () => (await (await caches.open(cacheName)).match(shell)) || Response.error()));
  } else if (event.request.mode !== "navigate" && urls.has(url.href)) {
    event.respondWith((async () => (await (await caches.open(cacheName)).match(event.request.url, {ignoreVary:true})) || fetch(event.request))());
  }
});
