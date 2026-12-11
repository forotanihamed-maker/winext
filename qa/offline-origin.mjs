import { createServer, get } from "node:http";

// Break the connection at the test origin so the browser's real offline service worker still runs.
export async function offlineOrigin(address = "http://127.0.0.1:4371/") {
  const source = new URL(address);
  if (source.protocol !== "http:" || !["localhost", "127.0.0.1"].includes(source.hostname)) throw Error("Use a local build.");
  let offline = false;
  const server = createServer((req, res) => {
    if (offline) { req.socket.destroy(); return; }
    const url = new URL(req.url, source);
    if (req.method !== "GET" || url.origin !== source.origin || url.pathname.startsWith("/api/")) { res.writeHead(404).end(); return; }
    const headers = req.headers.range ? { range:req.headers.range } : {};
    const upstream = get(url, { timeout:15000, headers }, response => {
      res.writeHead(response.statusCode, response.headers);
      response.pipe(res);
    });
    upstream.on("timeout", () => upstream.destroy());
    upstream.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end(); });
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  return {
    base:new URL(source.pathname, "http://127.0.0.1:" + server.address().port),
    disconnect(value) { offline = value; if (value) server.closeAllConnections(); },
    close() { server.close(); server.closeAllConnections(); },
  };
}
