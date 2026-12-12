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
// The native video player requests byte ranges while loading and seeking in a cached MP4.
async function staticResponse(request, url) {
  const cached = await (await caches.open(cacheName)).match(url.href, {ignoreVary:true});
  if (!cached) return fetch(request);
  const range = request.headers.get("Range");
  if (!range || !url.pathname.endsWith(".mp4")) return cached;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(range.trim());
  if (!match || (!match[1] && !match[2])) return cached;
  const file = await cached.blob();
  const start = match[1] ? Number(match[1]) : Math.max(0, file.size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), file.size - 1) : file.size - 1;
  if (start > end || start >= file.size)
    return new Response(null, {status:416, headers:{"Content-Range":"bytes */" + file.size}});
  return new Response(file.slice(start, end + 1), {status:206, headers:{
    "Accept-Ranges":"bytes", "Content-Type":"video/mp4", "Content-Length":String(end - start + 1),
    "Content-Range":"bytes " + start + "-" + end + "/" + file.size
  }});
}

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== scope.origin) return;
  const guestView = ["home","goals","activities","personal","routines","run","run-week","yoyo","progress","mind","calm"].includes(url.searchParams.get("view") ?? "home");
  const demo = url.searchParams.get("view") === "account" && url.searchParams.get("mode") === "demo";
  const publicHelp = ["tutorial","about"].includes(url.searchParams.get("help"));
  const profilePanel = ["growth","details","public","invite","developers","support"].includes(url.searchParams.get("person")) || url.searchParams.has("invitation");
  const appLaunch = url.pathname === scope.pathname && url.searchParams.get("view") === "account" && url.searchParams.get("launch") === "pwa";
  const shellNavigation = event.request.mode === "navigate" && (url.pathname === scope.pathname || url.href.split("?")[0] === shell);
  if (shellNavigation && (profilePanel || url.searchParams.get("menu") === "profile")) {
    // All profile panels render locally. Serve the HTML from the same build as the cached assets.
    event.respondWith((async () => (await (await caches.open(cacheName)).match(shell)) || fetch(event.request))());
  } else if (event.request.mode === "navigate" && appLaunch && !publicHelp) {
    event.respondWith(fetch(event.request).catch(() => Response.redirect(new URL("?view=activities", scope).href)));
  } else if (shellNavigation && (guestView || publicHelp || demo)) {
    event.respondWith(fetch(event.request).catch(async () => (await (await caches.open(cacheName)).match(shell)) || Response.error()));
  } else if (event.request.mode !== "navigate" && urls.has(url.href)) {
    event.respondWith(staticResponse(event.request, url));
  }
});
