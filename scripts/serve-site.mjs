// Serves the marketing site and the prototype together, like the live layout:
//   http://localhost:4331/site/  and  http://localhost:4331/prototype/   (local machine only)
// Usage: npm run site
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const allowed = ["site", "prototype"].map((d) => join(root, d) + sep);
const port = Number(process.env.PORT) || 4331;
const types = { ".webp": "image/webp", ".woff2": "font/woff2", ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  if (url.pathname === "/") {
    res.writeHead(302, { Location: "/site/" }).end();
    return;
  }
  let file = normalize(join(root, decodeURIComponent(url.pathname)));
  if (!allowed.some((dir) => file.startsWith(dir) || file + sep === dir)) {
    res.writeHead(404).end("Not found");
    return;
  }
  try {
    if ((await stat(file)).isDirectory()) {
      if (!url.pathname.endsWith("/")) {
        res.writeHead(301, { Location: url.pathname + "/" + url.search }).end();
        return;
      }
      file = join(file, "index.html");
    }
    const body = await readFile(file);
    res.writeHead(200, {
      "Content-Type": `${types[extname(file)] ?? "application/octet-stream"}; charset=utf-8`,
      "X-Content-Type-Options": "nosniff",
    }).end(body);
  } catch {
    res.writeHead(404).end("Not found");
  }
}).listen(port, "127.0.0.1", () => console.log(`Site on http://localhost:${port}/site/`));
