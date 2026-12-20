import { realpath, readFile, stat } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
  ".ico": "image/x-icon", ".webp": "image/webp", ".woff2": "font/woff2",
};

export async function validateStaticRoot(root: string): Promise<string> {
  const canonical = await realpath(root);
  const index = await realpath(resolve(canonical, "index.html"));
  if (!index.startsWith(canonical + sep) || !(await stat(index)).isFile()) throw new Error("Frontend build missing.");
  return canonical;
}

/** Only the compiled artifact directory is public. Never resolve user input outside it. */
export async function serveStatic(request: IncomingMessage, response: ServerResponse, root: string): Promise<boolean> {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  let path: string;
  try { path = decodeURIComponent((request.url ?? "/").split("?", 1)[0] ?? "/"); } catch { return false; }
  if (!path.startsWith("/") || path.includes("\\") || path.includes("\0") ||
      path.split("/").some(segment => segment === ".." || segment === "." || segment.startsWith("."))) return false;
  if (path.startsWith("//") || path === "/api" || path.startsWith("/api/") || path === "/auth" || path.startsWith("/auth/")) return false;
  const file = path === "/" ? "index.html" : path.slice(1);
  const extension = extname(file);
  const name = extension ? file : "index.html";
  if (name !== "index.html" && !name.startsWith("assets/") && !["favicon.ico", "icon.svg"].includes(name)) return false;
  const type = TYPES[extname(name)];
  if (!type) return false;
  try {
    const target = await realpath(resolve(root, name));
    if (!target.startsWith(root + sep) || !(await stat(target)).isFile()) return false;
    const body = await readFile(target);
    response.writeHead(200, { "Content-Type": type, "Content-Length": String(body.length),
      "Cache-Control": name === "index.html" ? "no-cache" : "public, max-age=3600" });
    response.end(request.method === "HEAD" ? undefined : body);
    return true;
  } catch { return false; }
}
