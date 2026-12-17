import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

/** Find server/.env from this module, for both src and dist/src launches. */
function environmentPath(): string {
  let directory = dirname(fileURLToPath(import.meta.url));
  while (!existsSync(join(directory, "package.json"))) {
    const parent = dirname(directory);
    if (parent === directory) throw new Error("Cannot locate server environment configuration.");
    directory = parent;
  }
  return join(directory, ".env");
}

/** Node's dotenv parser silently skips malformed lines; reject those first.
 * Supports assignments, export, comments, and multiline quoted values. Diagnostics
 * deliberately omit the path, variable names and contents of the private file.
 */
function validateEnvironmentSyntax(text: string): void {
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? "";
    if (/^\s*(?:#.*)?$/.test(line)) continue;
    const match = /^\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_]*\s*=\s*(.*)$/.exec(line);
    if (!match) throw new Error("Malformed server environment file.");
    const value = match[1] ?? "";
    const quote = value[0];
    if (quote !== '"' && quote !== "'" && quote !== String.fromCharCode(96)) continue;
    let remainder = value.slice(1);
    while (!remainder.includes(quote)) {
      index++;
      if (index >= lines.length) throw new Error("Malformed server environment file.");
      remainder += "\n" + lines[index];
    }
    const afterQuote = remainder.slice(remainder.indexOf(quote) + 1);
    if (!/^\s*(?:#.*)?$/.test(afterQuote)) throw new Error("Malformed server environment file.");
  }
}

export function loadServerEnvironment(): void {
  let text: string;
  try { text = readFileSync(environmentPath(), "utf8").replace(/^\uFEFF/, ""); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw new Error("Unable to read server environment file.");
  }
  validateEnvironmentSyntax(text);
  let values: ReturnType<typeof parseEnv>;
  try { values = parseEnv(text); }
  catch { throw new Error("Malformed server environment file."); }
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined && process.env[name] === undefined) process.env[name] = value;
  }
}

/** Decimal port numbers only. Zero is intentionally supported for offline tests. */
export function parseServerPort(raw: string | undefined): number {
  const text = raw === undefined ? "3001" : raw.trim();
  const port = Number(text);
  if (!/^\d+$/.test(text) || !Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error("PORT must be an integer from 0 to 65535.");
  }
  return port;
}
