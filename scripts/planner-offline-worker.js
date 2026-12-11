// The production build supplies the static shell and the assets used by the guest routes.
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
  const guestView = ["home","activities","personal","routines","run","run-week","yoyo"].includes(url.searchParams.get("view") ?? "home");
  const publicHelp = ["tutorial","about"].includes(url.searchParams.get("help"));
  const profilePanel = ["details","public","invite","developers","support"].includes(url.searchParams.get("person")) || url.searchParams.has("invitation");
  const appLaunch = url.pathname === scope.pathname && url.searchParams.get("view") === "account" && url.searchParams.get("launch") === "pwa";
  const shellNavigation = event.request.mode === "navigate" && (url.pathname === scope.pathname || url.href.split("?")[0] === shell);
  if (shellNavigation && (profilePanel || url.searchParams.get("menu") === "profile")) {
    // All profile panels render locally. Serve the HTML from the same build as the cached assets.
    event.respondWith((async () => (await (await caches.open(cacheName)).match(shell)) || fetch(event.request))());
  } else if (event.request.mode === "navigate" && appLaunch && !publicHelp) {
    event.respondWith(fetch(event.request).catch(() => Response.redirect(new URL("?view=activities", scope).href)));
  } else if (shellNavigation && (guestView || publicHelp)) {
    event.respondWith(fetch(event.request).catch(async () => (await (await caches.open(cacheName)).match(shell)) || Response.error()));
  } else if (event.request.mode !== "navigate" && urls.has(url.href)) {
    event.respondWith((async () => (await (await caches.open(cacheName)).match(event.request.url, {ignoreVary:true})) || fetch(event.request))());
  }
});
