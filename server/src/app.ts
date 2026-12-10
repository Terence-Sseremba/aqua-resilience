import { createServer } from "node:http";
import type { ApiFailure } from "@aquaresilience/shared";

// Creating a server does not bind a port: tests can use an OS-assigned port safely.
export function createApp() {
  return createServer((request, response) => {
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    const pathname = (request.url ?? "/").split("?", 1)[0];
    if (pathname === "/api/health") {
      if (request.method === "GET") {
        response.writeHead(200).end(JSON.stringify({ status: "ok" }));
        return;
      }
      response.setHeader("Allow", "GET");
      const error: ApiFailure = {
        ok: false, error: { code: "METHOD_NOT_ALLOWED", message: "Use GET for this endpoint." },
      };
      response.writeHead(405).end(JSON.stringify(error));
      return;
    }
    // No action routes or Notion connectivity are installed by the foundation.
    const error: ApiFailure = {
      ok: false, error: { code: "NOT_FOUND", message: "Endpoint not found." },
    };
    response.writeHead(404).end(JSON.stringify(error));
  });
}
