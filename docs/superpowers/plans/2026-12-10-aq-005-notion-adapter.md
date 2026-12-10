# AQ-005 Notion Adapter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A self-contained server-side adapter in `server/notion/` that creates preparedness actions in Notion and reads them back, with typed errors, unit tests and a live verification check.

**Architecture:** A plain TypeScript module wrapping the official `@notionhq/client`. `loadNotionConfig` reads the two environment settings. `createNotionAdapter` takes that config (and optionally an injected Notion client) and exposes `createAction`, `listActions` and `getAction`. Mapping and validation live in `mapping.ts`; every Notion failure is translated into one typed error from `errors.ts`. No HTTP endpoints, no shared types, no retries added by the adapter.

**Tech Stack:** Node 22, npm, TypeScript 5.9, Vitest 5, tsx 4, `@notionhq/client` 5.35.

**Spec:** `docs/superpowers/specs/2026-12-10-aq-005-notion-adapter-design.md` (approved). The plan argues from the spec; executors read both.

## Global Constraints

- Branch: `feature/aq-005-notion-integration`. Never commit to `main`. The pull request says `Closes #1`.
- All code for this issue stays in `server/notion/`, plus root `package.json`, `package-lock.json`, `tsconfig.json`, `vitest.config.ts` and `.env.example`. Do not create or edit shared type files or backend entry points.
- Versions: `@notionhq/client` `^5.35.0`, `typescript` `^5.9.3`, `vitest` `^5.1.2`, `tsx` `^4.23.15`, `@types/node` `^22.0.0`. No other dependencies without asking the human partner.
- `package.json` has `"type": "module"`; `tsconfig.json` uses `moduleResolution: "Bundler"`, `strict: true`, `noUncheckedIndexedAccess: true`, `verbatimModuleSyntax: true`. Relative imports are written without file extensions.
- Notion property names are fixed: `Title`, `Description`, `Priority`, `Status`, `Community/Scenario`.
- Allowed select values: Priority `High`, `Medium`, `Low`; Status `Not started`, `In progress`, `Done`. Create defaults: Priority `Medium`, Status `Not started`.
- Text fields are at most 2000 characters (Notion's limit). The title is required and trimmed before it is sent.
- `pageSize` defaults to 100 and must be a whole number from 1 to 100. `nextCursor` is `null` on the last page.
- On read, a priority or status that is missing or not one of the allowed values becomes `null`; it never breaks the list.
- The adapter adds no retries of its own. The SDK already retries rate-limited and overloaded responses.
- Error codes are exactly: `notion_credentials_missing`, `notion_invalid_input`, `notion_permission`, `notion_rate_limited`, `notion_network`, `notion_action_not_found`, `notion_request_failed`.
- The token is never logged, printed, or included in any error message. `.env` is never committed.
- Every Notion call passes `filter_properties` with all five property names: from 2026-12-01 Notion returns only the title otherwise.
- Every behavior change gets a failing test first (TDD). Tests need no network and no token.
- Commit identity: `YodHeVauHe <mugharold@gmail.com>` (verify with `git config user.name` and `git config user.email` before every commit; never pass `--author` and never add trailers).
- Commit messages use the standard: subject line, `Changes:` bullets, `Verification:` block.
- The section sign character must not appear in any file, message or output.
- Nothing in this issue produces or presents water figures.

## Review Focus

1. A list or get without `filter_properties` returns only the title (Notion change effective 2026-12-01), silently losing every other field. Test: Tasks 5, 6 and 7 each assert the call includes all five property names.
2. A query response can contain results that are not full pages (a page with only an ID, or a data source object). The list must skip them and get must treat them as not found. Tests: Task 6 "skips results that are not full pages", Task 7 "treats a partial page as not found".
3. A page that exists but belongs to a different data source must not be returned by `getAction`, and IDs must match with or without dashes. Tests: Task 7 "rejects a page from a different data source" and "matches IDs with different dash formats".
4. A rate limit that survives the SDK's own retries must carry the wait time, whether Notion's headers arrive as a `Headers` object or a plain record. Tests: Task 5 "reads the wait time from a Headers object" and "reads the wait time from a plain record".
5. Credentials with surrounding whitespace must work after trimming, and blank values must be treated as missing. Tests: Task 2 "trims surrounding whitespace" and "treats blank values as missing".

---

### Task 1: Project setup and the error classes

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vitest.config.ts`
- Create: `server/notion/errors.ts`
- Test: `server/notion/errors.test.ts`

**Interfaces:**
- Consumes: nothing (first task).
- Produces: `NotionAdapterError` (base), `NotionCredentialsError`, `NotionInvalidInputError` (with `field`), `NotionPermissionError`, `NotionRateLimitError` (with `retryAfterSeconds`), `NotionNetworkError`, `NotionActionNotFoundError`, `NotionRequestError`, and `NotionAdapterErrorCode`. Later tasks import these from `./errors`.

- [ ] **Step 1: Create the project files**

`package.json`:

```json
{
  "name": "aqua-resilience",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "description": "A community-driven water resilience platform that helps communities anticipate water shortages, manage available resources and coordinate preparedness actions.",
  "scripts": {
    "test": "vitest run",
    "typecheck": "tsc --noEmit",
    "notion:verify": "tsx server/notion/scripts/verify-live.ts"
  },
  "dependencies": {
    "@notionhq/client": "^5.35.0"
  },
  "devDependencies": {
    "@types/node": "^22.0.0",
    "tsx": "^4.23.15",
    "typescript": "^5.9.3",
    "vitest": "^5.1.2"
  },
  "engines": {
    "node": ">=20"
  }
}
```

`tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022"],
    "types": ["node"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noFallthroughCasesInSwitch": true,
    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["server/**/*.ts", "vitest.config.ts"]
}
```

`vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    environment: "node",
    include: ["server/**/*.test.ts"],
  },
})
```

Then install:

```bash
npm install
```

Expected: exit 0, `package-lock.json` created, `node_modules/` present (both already ignored by the repository `.gitignore`).

- [ ] **Step 2: Write the failing test**

`server/notion/errors.test.ts`:

```ts
import { describe, expect, it } from "vitest"
import {
  NotionActionNotFoundError,
  NotionAdapterError,
  NotionCredentialsError,
  NotionInvalidInputError,
  NotionNetworkError,
  NotionPermissionError,
  NotionRateLimitError,
  NotionRequestError,
} from "./errors"

describe("Notion adapter errors", () => {
  it("gives every error a stable code", () => {
    expect(new NotionCredentialsError("m").code).toBe("notion_credentials_missing")
    expect(new NotionInvalidInputError("m").code).toBe("notion_invalid_input")
    expect(new NotionPermissionError("m").code).toBe("notion_permission")
    expect(new NotionRateLimitError("m").code).toBe("notion_rate_limited")
    expect(new NotionNetworkError("m").code).toBe("notion_network")
    expect(new NotionActionNotFoundError("m").code).toBe("notion_action_not_found")
    expect(new NotionRequestError("m").code).toBe("notion_request_failed")
  })

  it("keeps the field name on invalid input errors", () => {
    expect(new NotionInvalidInputError("m").field).toBeUndefined()
    expect(new NotionInvalidInputError("m", { field: "title" }).field).toBe("title")
  })

  it("keeps the wait time on rate limit errors", () => {
    expect(new NotionRateLimitError("m").retryAfterSeconds).toBeUndefined()
    expect(new NotionRateLimitError("m", { retryAfterSeconds: 7 }).retryAfterSeconds).toBe(7)
  })

  it("keeps the original error as the cause", () => {
    const original = new Error("fetch failed")
    const error = new NotionNetworkError("Could not reach Notion.", { cause: original })
    expect(error.cause).toBe(original)
  })

  it("is catchable as the shared base type with the subclass name", () => {
    try {
      throw new NotionActionNotFoundError("missing")
    } catch (error) {
      expect(error).toBeInstanceOf(NotionAdapterError)
      expect((error as NotionAdapterError).name).toBe("NotionActionNotFoundError")
    }
  })
})
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run server/notion/errors.test.ts`
Expected: FAIL, because `./errors` does not exist (failed to resolve the import).

- [ ] **Step 4: Write the implementation**

`server/notion/errors.ts`:

```ts
/**
 * Typed errors for the Notion preparedness actions adapter.
 *
 * Every error carries a stable `code` string so callers can branch on the
 * failure without parsing messages. Messages never contain the token.
 */

export type NotionAdapterErrorCode =
  | "notion_credentials_missing"
  | "notion_invalid_input"
  | "notion_permission"
  | "notion_rate_limited"
  | "notion_network"
  | "notion_action_not_found"
  | "notion_request_failed"

export interface NotionAdapterErrorOptions {
  field?: string
  retryAfterSeconds?: number
  cause?: unknown
}

export class NotionAdapterError extends Error {
  readonly code: NotionAdapterErrorCode
  readonly field: string | undefined
  readonly retryAfterSeconds: number | undefined

  constructor(
    code: NotionAdapterErrorCode,
    message: string,
    options: NotionAdapterErrorOptions = {}
  ) {
    super(message, options.cause === undefined ? {} : { cause: options.cause })
    this.name = new.target.name
    this.code = code
    this.field = options.field
    this.retryAfterSeconds = options.retryAfterSeconds
  }
}

export class NotionCredentialsError extends NotionAdapterError {
  constructor(message: string) {
    super("notion_credentials_missing", message)
  }
}

export class NotionInvalidInputError extends NotionAdapterError {
  constructor(message: string, options: { field?: string } = {}) {
    super("notion_invalid_input", message, options)
  }
}

export class NotionPermissionError extends NotionAdapterError {
  constructor(message: string, options: { cause?: unknown } = {}) {
    super("notion_permission", message, options)
  }
}

export class NotionRateLimitError extends NotionAdapterError {
  constructor(
    message: string,
    options: { retryAfterSeconds?: number; cause?: unknown } = {}
  ) {
    super("notion_rate_limited", message, options)
  }
}

export class NotionNetworkError extends NotionAdapterError {
  constructor(message: string, options: { cause?: unknown } = {}) {
    super("notion_network", message, options)
  }
}

export class NotionActionNotFoundError extends NotionAdapterError {
  constructor(message: string, options: { cause?: unknown } = {}) {
    super("notion_action_not_found", message, options)
  }
}

export class NotionRequestError extends NotionAdapterError {
  constructor(message: string, options: { cause?: unknown } = {}) {
    super("notion_request_failed", message, options)
  }
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run server/notion/errors.test.ts`
Expected: PASS, 5 tests.

Also run: `npm run typecheck`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json tsconfig.json vitest.config.ts server/notion/errors.ts server/notion/errors.test.ts
git commit -F - <<'EOF'
Add project setup and Notion adapter error classes

Changes:
- Add the npm project setup: package.json (ESM, Node 20+), tsconfig.json (strict TypeScript), and a Vitest config that runs tests under server/.
- Add the typed error classes for the Notion adapter in server/notion/errors.ts, each with a stable code string, an optional field name for invalid input, an optional wait time for rate limits, and the original error kept as cause.

Verification:
- npx vitest run server/notion/errors.test.ts: 5 tests passed.
- npm run typecheck: passed.
EOF
```

### Task 2: Types and configuration loading

**Files:**
- Create: `server/notion/types.ts`
- Create: `server/notion/config.ts`
- Test: `server/notion/config.test.ts`

**Interfaces:**
- Consumes: `NotionCredentialsError` from `./errors` (Task 1).
- Produces: `ActionPriority`, `ActionStatus`, `PreparednessAction`, `CreatePreparednessActionInput`, `NormalizedCreateActionInput`, `NotionConfig`, `ListActionsOptions`, `ActionPage` in `./types`; `loadNotionConfig(env): NotionConfig` in `./config`. Tasks 3 to 9 use these names.

- [ ] **Step 1: Write the failing test**

`server/notion/config.test.ts`:

```ts
import { describe, expect, it } from "vitest"
import { loadNotionConfig } from "./config"
import { NotionCredentialsError } from "./errors"

const env = (values: Record<string, string>): NodeJS.ProcessEnv =>
  values as NodeJS.ProcessEnv

describe("loadNotionConfig", () => {
  it("reads both settings", () => {
    expect(
      loadNotionConfig(env({ NOTION_TOKEN: "secret-token", NOTION_DATA_SOURCE_ID: "abc123" }))
    ).toEqual({ notionToken: "secret-token", dataSourceId: "abc123" })
  })

  it("names the missing variable when the token is absent", () => {
    expect(() => loadNotionConfig(env({ NOTION_DATA_SOURCE_ID: "abc123" }))).toThrow(
      NotionCredentialsError
    )
    try {
      loadNotionConfig(env({ NOTION_DATA_SOURCE_ID: "abc123" }))
    } catch (error) {
      expect((error as Error).message).toContain("NOTION_TOKEN")
      expect((error as Error).message).toContain("NOTION_DATA_SOURCE_ID")
    }
  })

  it("names the missing variable when the data source ID is absent", () => {
    expect(() => loadNotionConfig(env({ NOTION_TOKEN: "secret-token" }))).toThrow(
      NotionCredentialsError
    )
    try {
      loadNotionConfig(env({ NOTION_TOKEN: "secret-token" }))
    } catch (error) {
      expect((error as Error).message).toContain("NOTION_DATA_SOURCE_ID")
    }
  })

  it("treats blank values as missing", () => {
    expect(() =>
      loadNotionConfig(env({ NOTION_TOKEN: "   ", NOTION_DATA_SOURCE_ID: "abc123" }))
    ).toThrow(NotionCredentialsError)
  })

  it("trims surrounding whitespace", () => {
    expect(
      loadNotionConfig(env({ NOTION_TOKEN: " secret ", NOTION_DATA_SOURCE_ID: " abc " }))
    ).toEqual({ notionToken: "secret", dataSourceId: "abc" })
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run server/notion/config.test.ts`
Expected: FAIL, because `./config` does not exist.

- [ ] **Step 3: Write the implementation**

`server/notion/types.ts`:

```ts
/** Priority of a preparedness action, matching the Notion select options. */
export type ActionPriority = "High" | "Medium" | "Low"

/** Status of a preparedness action, matching the Notion select options. */
export type ActionStatus = "Not started" | "In progress" | "Done"

/** A preparedness action as it is stored in Notion. */
export interface PreparednessAction {
  /** Notion page ID, with dashes. */
  id: string
  title: string
  description: string | null
  priority: ActionPriority | null
  status: ActionStatus | null
  communityScenario: string | null
}

/**
 * Input for creating a preparedness action. The title is required; everything
 * else is optional and gets a default on create (Priority Medium, Status Not
 * started). Values are validated at runtime so callers may pass parsed JSON.
 */
export interface CreatePreparednessActionInput {
  title: string
  description?: string | null
  priority?: ActionPriority | null
  status?: ActionStatus | null
  communityScenario?: string | null
}

/** A create input after validation, trimming and defaults. */
export interface NormalizedCreateActionInput {
  title: string
  description: string | null
  priority: ActionPriority
  status: ActionStatus
  communityScenario: string | null
}

/** Server-side Notion settings. */
export interface NotionConfig {
  notionToken: string
  dataSourceId: string
}

/** Options for listing actions, one page at a time. */
export interface ListActionsOptions {
  /** Whole number from 1 to 100. Defaults to 100. */
  pageSize?: number
  /** Cursor from a previous ActionPage. */
  startCursor?: string
}

/** One page of actions. `nextCursor` is null on the last page. */
export interface ActionPage {
  actions: PreparednessAction[]
  nextCursor: string | null
}
```

`server/notion/config.ts`:

```ts
import { NotionCredentialsError } from "./errors"
import type { NotionConfig } from "./types"

/**
 * Reads NOTION_TOKEN and NOTION_DATA_SOURCE_ID from the environment.
 * Values are trimmed; missing or blank values raise NotionCredentialsError
 * naming the missing variables.
 */
export function loadNotionConfig(env: NodeJS.ProcessEnv = process.env): NotionConfig {
  const notionToken = (env.NOTION_TOKEN ?? "").trim()
  const dataSourceId = (env.NOTION_DATA_SOURCE_ID ?? "").trim()

  const missing: string[] = []
  if (notionToken === "") missing.push("NOTION_TOKEN")
  if (dataSourceId === "") missing.push("NOTION_DATA_SOURCE_ID")

  if (missing.length > 0) {
    throw new NotionCredentialsError(
      `Missing Notion configuration: ${missing.join(" and ")}. Set ${missing.join(
        " and "
      )} in the server environment. See server/notion/README.md.`
    )
  }

  return { notionToken, dataSourceId }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run server/notion/config.test.ts`
Expected: PASS, 5 tests.
Also run: `npm run typecheck` and `npm test`. Expected: exit 0, all tests pass.

- [ ] **Step 5: Commit**

```bash
git add server/notion/types.ts server/notion/config.ts server/notion/config.test.ts
git commit -F - <<'EOF'
Add adapter types and Notion configuration loading

Changes:
- Add the adapter's public types in server/notion/types.ts: the action, the create input, the normalized create input, the config, the list options and one page of results.
- Add loadNotionConfig in server/notion/config.ts, which reads NOTION_TOKEN and NOTION_DATA_SOURCE_ID, trims them, and raises a credentials error naming the missing variables.

Verification:
- npx vitest run server/notion/config.test.ts: 5 tests passed.
- npm test: all tests passed.
- npm run typecheck: passed.
EOF
```

### Task 3: Write-side mapping and validation

**Files:**
- Create: `server/notion/mapping.ts`
- Test: `server/notion/mapping.test.ts`

**Interfaces:**
- Consumes: `NotionInvalidInputError` from `./errors` (Task 1); `ActionPriority`, `ActionStatus`, `NormalizedCreateActionInput` from `./types` (Task 2).
- Produces in `./mapping`: `ACTION_PROPERTY_NAMES` (readonly tuple of the five property names), `PRIORITIES`, `STATUSES`, `TEXT_LIMIT`, `normalizeCreateActionInput(input: unknown): NormalizedCreateActionInput`, `toPageProperties(input: NormalizedCreateActionInput): PageProperties`. Tasks 5, 6 and 7 use these names.

- [ ] **Step 1: Write the failing test**

`server/notion/mapping.test.ts`:

```ts
import { describe, expect, it } from "vitest"
import { NotionInvalidInputError } from "./errors"
import {
  ACTION_PROPERTY_NAMES,
  normalizeCreateActionInput,
  toPageProperties,
} from "./mapping"

describe("normalizeCreateActionInput", () => {
  it("keeps a complete input and trims the title", () => {
    expect(
      normalizeCreateActionInput({
        title: "  Check rainwater harvesting  ",
        description: " Before the dry season ",
        priority: "High",
        status: "In progress",
        communityScenario: "Bwaise",
      })
    ).toEqual({
      title: "Check rainwater harvesting",
      description: "Before the dry season",
      priority: "High",
      status: "In progress",
      communityScenario: "Bwaise",
    })
  })

  it("applies the defaults when priority and status are omitted", () => {
    expect(normalizeCreateActionInput({ title: "Buy filters" })).toEqual({
      title: "Buy filters",
      description: null,
      priority: "Medium",
      status: "Not started",
      communityScenario: null,
    })
  })

  it("treats blank optional text as absent", () => {
    expect(
      normalizeCreateActionInput({ title: "Buy filters", description: "   " })
    ).toMatchObject({ description: null })
  })

  it("rejects a blank title", () => {
    expect(() => normalizeCreateActionInput({ title: "   " })).toThrow(
      NotionInvalidInputError
    )
    try {
      normalizeCreateActionInput({ title: "   " })
    } catch (error) {
      expect((error as NotionInvalidInputError).field).toBe("title")
    }
  })

  it("rejects a title that is too long", () => {
    expect(() => normalizeCreateActionInput({ title: "x".repeat(2001) })).toThrow(
      NotionInvalidInputError
    )
  })

  it("rejects a description that is too long", () => {
    expect(() =>
      normalizeCreateActionInput({ title: "ok", description: "x".repeat(2001) })
    ).toThrow(NotionInvalidInputError)
  })

  it("rejects an unknown priority", () => {
    expect(() =>
      normalizeCreateActionInput({ title: "ok", priority: "Urgent" })
    ).toThrow(NotionInvalidInputError)
    try {
      normalizeCreateActionInput({ title: "ok", priority: "Urgent" })
    } catch (error) {
      expect((error as NotionInvalidInputError).field).toBe("priority")
    }
  })

  it("rejects an unknown status", () => {
    expect(() =>
      normalizeCreateActionInput({ title: "ok", status: "Finished" })
    ).toThrow(NotionInvalidInputError)
  })

  it("rejects a non-object input", () => {
    expect(() => normalizeCreateActionInput("nope")).toThrow(NotionInvalidInputError)
  })
})

describe("toPageProperties", () => {
  it("maps every field to the Notion property names", () => {
    const properties = toPageProperties({
      title: "Check rainwater harvesting",
      description: "Before the dry season",
      priority: "High",
      status: "In progress",
      communityScenario: "Bwaise",
    })

    expect(properties).toEqual({
      Title: { type: "title", title: [{ type: "text", text: { content: "Check rainwater harvesting" } }] },
      Description: { type: "rich_text", rich_text: [{ type: "text", text: { content: "Before the dry season" } }] },
      Priority: { type: "select", select: { name: "High" } },
      Status: { type: "select", select: { name: "In progress" } },
      "Community/Scenario": { type: "rich_text", rich_text: [{ type: "text", text: { content: "Bwaise" } }] },
    })
  })

  it("sends empty text for absent optional fields", () => {
    const properties = toPageProperties({
      title: "Buy filters",
      description: null,
      priority: "Medium",
      status: "Not started",
      communityScenario: null,
    })

    expect(properties.Description).toEqual({ type: "rich_text", rich_text: [] })
    expect(properties["Community/Scenario"]).toEqual({ type: "rich_text", rich_text: [] })
  })

  it("lists the five Notion property names", () => {
    expect([...ACTION_PROPERTY_NAMES]).toEqual([
      "Title",
      "Description",
      "Priority",
      "Status",
      "Community/Scenario",
    ])
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run server/notion/mapping.test.ts`
Expected: FAIL, because `./mapping` does not exist.

- [ ] **Step 3: Write the implementation**

`server/notion/mapping.ts`:

```ts
import type { CreatePageParameters, RichTextItemRequest } from "@notionhq/client"
import { NotionInvalidInputError } from "./errors"
import type {
  ActionPriority,
  ActionStatus,
  NormalizedCreateActionInput,
} from "./types"

/** Notion property names in the Preparedness Actions data source. */
export const ACTION_PROPERTY_NAMES = [
  "Title",
  "Description",
  "Priority",
  "Status",
  "Community/Scenario",
] as const

/** Allowed Priority select options. */
export const PRIORITIES = ["High", "Medium", "Low"] as const

/** Allowed Status select options. */
export const STATUSES = ["Not started", "In progress", "Done"] as const

/** Notion's limit for title and rich text values. */
export const TEXT_LIMIT = 2000

/** The `properties` object of a Notion create-page request. */
type PageProperties = NonNullable<CreatePageParameters["properties"]>

function textItem(content: string): RichTextItemRequest {
  return { type: "text", text: { content } }
}

function normalizeRequiredText(value: unknown, field: string): string {
  if (typeof value !== "string") {
    throw new NotionInvalidInputError(`The ${field} is required and must be text.`, { field })
  }
  const trimmed = value.trim()
  if (trimmed === "") {
    throw new NotionInvalidInputError(`The ${field} is required and must not be blank.`, { field })
  }
  if (trimmed.length > TEXT_LIMIT) {
    throw new NotionInvalidInputError(
      `The ${field} must be at most ${TEXT_LIMIT} characters.`,
      { field }
    )
  }
  return trimmed
}

function normalizeOptionalText(value: unknown, field: string): string | null {
  if (value === undefined || value === null) return null
  if (typeof value !== "string") {
    throw new NotionInvalidInputError(`The ${field} must be text.`, { field })
  }
  const trimmed = value.trim()
  if (trimmed === "") return null
  if (trimmed.length > TEXT_LIMIT) {
    throw new NotionInvalidInputError(
      `The ${field} must be at most ${TEXT_LIMIT} characters.`,
      { field }
    )
  }
  return trimmed
}

function normalizeEnumValue<T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string,
  fallback: T
): T {
  if (value === undefined || value === null) return fallback
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) {
    throw new NotionInvalidInputError(
      `The ${field} must be one of: ${allowed.join(", ")}.`,
      { field }
    )
  }
  return value
}

/**
 * Validates a create input at runtime (callers may pass parsed JSON),
 * trims text, applies the defaults, and returns the normalized input.
 */
export function normalizeCreateActionInput(input: unknown): NormalizedCreateActionInput {
  if (typeof input !== "object" || input === null) {
    throw new NotionInvalidInputError("The action must be an object.", { field: "action" })
  }
  const record = input as Record<string, unknown>
  return {
    title: normalizeRequiredText(record.title, "title"),
    description: normalizeOptionalText(record.description, "description"),
    priority: normalizeEnumValue(record.priority, PRIORITIES, "priority", "Medium"),
    status: normalizeEnumValue(record.status, STATUSES, "status", "Not started"),
    communityScenario: normalizeOptionalText(
      record.communityScenario,
      "communityScenario"
    ),
  }
}

/** Maps a normalized create input to the Notion page properties. */
export function toPageProperties(input: NormalizedCreateActionInput): PageProperties {
  return {
    Title: { type: "title", title: [textItem(input.title)] },
    Description: {
      type: "rich_text",
      rich_text: input.description === null ? [] : [textItem(input.description)],
    },
    Priority: { type: "select", select: { name: input.priority } },
    Status: { type: "select", select: { name: input.status } },
    "Community/Scenario": {
      type: "rich_text",
      rich_text: input.communityScenario === null ? [] : [textItem(input.communityScenario)],
    },
  }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run server/notion/mapping.test.ts`
Expected: PASS, 12 tests.
Also run: `npm test` and `npm run typecheck`. Expected: exit 0.

- [ ] **Step 5: Commit**

```bash
git add server/notion/mapping.ts server/notion/mapping.test.ts
git commit -F - <<'EOF'
Add write-side mapping and validation for preparedness actions

Changes:
- Add ACTION_PROPERTY_NAMES, the allowed priority and status values, and the 2000 character text limit in server/notion/mapping.ts.
- Add normalizeCreateActionInput, which validates the create input at runtime, trims text, and applies the Medium and Not started defaults.
- Add toPageProperties, which maps the normalized input to the five Notion properties.

Verification:
- npx vitest run server/notion/mapping.test.ts: 12 tests passed.
- npm test: all tests passed.
- npm run typecheck: passed.
EOF
```

### Task 4: Read-side mapping

**Files:**
- Modify: `server/notion/mapping.ts` (add the read-side functions)
- Test: `server/notion/mapping.test.ts` (add the read-side tests)

**Interfaces:**
- Consumes: `PageObjectResponse` from `@notionhq/client`; types from Task 2.
- Produces in `./mapping`: `fromPageObject(page: PageObjectResponse): PreparednessAction`, `isFullPageObject(result): result is PageObjectResponse`, `sameNotionId(left: string, right: string): boolean`. Tasks 5, 6 and 7 use these names.

- [ ] **Step 1: Write the failing test (append to `server/notion/mapping.test.ts`)**

Append inside the file (adding these imports at the top: `fromPageObject`, `isFullPageObject`, `sameNotionId`, and `import type { PageObjectResponse } from "@notionhq/client"`):

```ts
function makePage(args: {
  id?: string
  title?: string
  description?: string | null
  priority?: string | null
  status?: string | null
  communityScenario?: string | null
}): PageObjectResponse {
  const text = (content: string) => ({
    type: "text" as const,
    text: { content },
    annotations: {
      bold: false,
      italic: false,
      strikethrough: false,
      underline: false,
      code: false,
      color: "default" as const,
    },
    plain_text: content,
    href: null,
  })
  const select = (name: string) => ({
    id: `select-${name}`,
    name,
    color: "default" as const,
    description: null,
  })
  return {
    object: "page",
    id: args.id ?? "22222222-2222-2222-2222-222222222222",
    created_time: "2026-12-10T18:00:00.000Z",
    last_edited_time: "2026-12-10T18:00:00.000Z",
    in_trash: false,
    archived: false,
    is_archived: false,
    is_locked: false,
    url: "https://www.notion.so/222222222222",
    public_url: null,
    parent: {
      type: "data_source_id",
      data_source_id: "11111111-1111-1111-1111-111111111111",
      database_id: "33333333-3333-3333-3333-333333333333",
    },
    properties: {
      Title: {
        id: "title",
        type: "title",
        title: [text(args.title ?? "Test action")],
      },
      Description: {
        id: "desc",
        type: "rich_text",
        rich_text: args.description === null || args.description === undefined ? [] : [text(args.description)],
      },
      Priority: {
        id: "prio",
        type: "select",
        select: args.priority ? select(args.priority) : null,
      },
      Status: {
        id: "stat",
        type: "select",
        select: args.status ? select(args.status) : null,
      },
      "Community/Scenario": {
        id: "comm",
        type: "rich_text",
        rich_text: args.communityScenario === null || args.communityScenario === undefined ? [] : [text(args.communityScenario)],
      },
    },
    icon: null,
    cover: null,
    created_by: { id: "44444444-4444-4444-4444-444444444444", object: "user" },
    last_edited_by: { id: "44444444-4444-4444-4444-444444444444", object: "user" },
  }
}

describe("fromPageObject", () => {
  it("maps a complete page to an action", () => {
    expect(
      fromPageObject(
        makePage({
          title: "Check rainwater harvesting",
          description: "Before the dry season",
          priority: "High",
          status: "In progress",
          communityScenario: "Bwaise",
        })
      )
    ).toEqual({
      id: "22222222-2222-2222-2222-222222222222",
      title: "Check rainwater harvesting",
      description: "Before the dry season",
      priority: "High",
      status: "In progress",
      communityScenario: "Bwaise",
    })
  })

  it("returns null for missing or unsupported priority and status values", () => {
    const action = fromPageObject(
      makePage({ priority: "Urgent", status: null, description: null, communityScenario: null })
    )
    expect(action.priority).toBeNull()
    expect(action.status).toBeNull()
    expect(action.description).toBeNull()
    expect(action.communityScenario).toBeNull()
  })
})

describe("isFullPageObject", () => {
  it("accepts a page with properties", () => {
    expect(isFullPageObject(makePage({}))).toBe(true)
  })

  it("rejects a partial page that has only an ID", () => {
    expect(isFullPageObject({ object: "page", id: "22222222-2222-2222-2222-222222222222" })).toBe(false)
  })

  it("rejects a data source object", () => {
    expect(
      isFullPageObject({
        object: "data_source",
        id: "11111111-1111-1111-1111-111111111111",
        properties: {},
      })
    ).toBe(false)
  })
})

describe("sameNotionId", () => {
  it("matches IDs with different dash formats and case", () => {
    expect(sameNotionId("11111111111111111111111111111111", "11111111-1111-1111-1111-111111111111")).toBe(true)
    expect(sameNotionId("11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222")).toBe(false)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run server/notion/mapping.test.ts`
Expected: FAIL, because `fromPageObject`, `isFullPageObject` and `sameNotionId` are not exported from `./mapping`.

- [ ] **Step 3: Write the implementation (append to `server/notion/mapping.ts`)**

Add to the import from `@notionhq/client`: `type PageObjectResponse` and `type QueryDataSourceResponse`. Append:

```ts
function richTextToPlainText(items: ReadonlyArray<{ plain_text: string }>): string | null {
  const text = items.map(item => item.plain_text).join("")
  return text === "" ? null : text
}

function readTextProperty(page: PageObjectResponse, propertyName: string): string | null {
  const property = page.properties[propertyName]
  if (property === undefined || property.type !== "rich_text") return null
  return richTextToPlainText(property.rich_text)
}

function readEnumProperty<T extends string>(
  page: PageObjectResponse,
  propertyName: string,
  allowed: readonly T[]
): T | null {
  const property = page.properties[propertyName]
  if (property === undefined || property.type !== "select") return null
  const optionName = property.select === null ? null : property.select.name
  if (optionName === null || !(allowed as readonly string[]).includes(optionName)) {
    return null
  }
  return optionName
}

/**
 * Maps a Notion page to an action. A priority or status that is missing or
 * not one of the supported values becomes null, so one unusual row never
 * breaks the whole list.
 */
export function fromPageObject(page: PageObjectResponse): PreparednessAction {
  const titleProperty = page.properties["Title"]
  const title =
    titleProperty !== undefined && titleProperty.type === "title"
      ? titleProperty.title.map(item => item.plain_text).join("")
      : ""
  return {
    id: page.id,
    title,
    description: readTextProperty(page, "Description"),
    priority: readEnumProperty(page, "Priority", PRIORITIES),
    status: readEnumProperty(page, "Status", STATUSES),
    communityScenario: readTextProperty(page, "Community/Scenario"),
  }
}

/**
 * True when a query or retrieve result is a full page object. Results can
 * also be partial pages (only an ID) or data source objects; those are not
 * actions.
 */
export function isFullPageObject(
  result: QueryDataSourceResponse["results"][number]
): result is PageObjectResponse {
  return result.object === "page" && "properties" in result
}

/** Compares two Notion IDs ignoring dashes and case. */
export function sameNotionId(left: string, right: string): boolean {
  return (
    left.toLowerCase().replaceAll("-", "") === right.toLowerCase().replaceAll("-", "")
  )
}
```

Also add `PreparednessAction` to the type import from `./types`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run server/notion/mapping.test.ts`
Expected: PASS, 18 tests.
Also run: `npm test` and `npm run typecheck`. Expected: exit 0.

- [ ] **Step 5: Commit**

```bash
git add server/notion/mapping.ts server/notion/mapping.test.ts
git commit -F - <<'EOF'
Add read-side mapping from Notion pages to actions

Changes:
- Add fromPageObject in server/notion/mapping.ts, mapping a Notion page to an action, with missing or unsupported priority and status values read as null.
- Add isFullPageObject, which tells full pages apart from partial pages and data source objects in query results.
- Add sameNotionId, which compares Notion IDs ignoring dashes and case.

Verification:
- npx vitest run server/notion/mapping.test.ts: 18 tests passed.
- npm test: all tests passed.
- npm run typecheck: passed.
EOF
```

### Task 5: The adapter with createAction and error translation

**Files:**
- Create: `server/notion/adapter.ts`
- Create: `server/notion/test-support.ts`
- Test: `server/notion/adapter-create.test.ts`

**Interfaces:**
- Consumes: everything from Tasks 1 to 4.
- Produces in `./adapter`: `NotionClientLike`, `NotionAdapter`, `CreateNotionAdapterOptions`, `createNotionAdapter(options)`. Produces in `./test-support`: `makeNotionPage(args)`, `makeFakeClient(behavior)`, `notionApiError(args)`. Tasks 6 and 7 use the same adapter and test support without changing them.

- [ ] **Step 1: Create the test support module**

`server/notion/test-support.ts`:

```ts
import {
  APIErrorCode,
  APIResponseError,
  type CreatePageParameters,
  type CreatePageResponse,
  type GetPageParameters,
  type GetPageResponse,
  type PageObjectResponse,
  type QueryDataSourceParameters,
  type QueryDataSourceResponse,
} from "@notionhq/client"
import type { NotionClientLike } from "./adapter"

/** Builds a full Notion page object with the five action properties. */
export function makeNotionPage(args: {
  id?: string
  title?: string
  description?: string | null
  priority?: string | null
  status?: string | null
  communityScenario?: string | null
  dataSourceId?: string
}): PageObjectResponse {
  const text = (content: string) => ({
    type: "text" as const,
    text: { content },
    annotations: {
      bold: false,
      italic: false,
      strikethrough: false,
      underline: false,
      code: false,
      color: "default" as const,
    },
    plain_text: content,
    href: null,
  })
  const select = (name: string) => ({
    id: `select-${name}`,
    name,
    color: "default" as const,
    description: null,
  })
  return {
    object: "page",
    id: args.id ?? "22222222-2222-2222-2222-222222222222",
    created_time: "2026-12-10T18:00:00.000Z",
    last_edited_time: "2026-12-10T18:00:00.000Z",
    in_trash: false,
    archived: false,
    is_archived: false,
    is_locked: false,
    url: "https://www.notion.so/222222222222",
    public_url: null,
    parent: {
      type: "data_source_id",
      data_source_id: args.dataSourceId ?? "11111111-1111-1111-1111-111111111111",
      database_id: "33333333-3333-3333-3333-333333333333",
    },
    properties: {
      Title: {
        id: "title",
        type: "title",
        title: [text(args.title ?? "Test action")],
      },
      Description: {
        id: "desc",
        type: "rich_text",
        rich_text:
          args.description === null || args.description === undefined
            ? []
            : [text(args.description)],
      },
      Priority: {
        id: "prio",
        type: "select",
        select: args.priority ? select(args.priority) : null,
      },
      Status: {
        id: "stat",
        type: "select",
        select: args.status ? select(args.status) : null,
      },
      "Community/Scenario": {
        id: "comm",
        type: "rich_text",
        rich_text:
          args.communityScenario === null || args.communityScenario === undefined
            ? []
            : [text(args.communityScenario)],
      },
    },
    icon: null,
    cover: null,
    created_by: { id: "44444444-4444-4444-4444-444444444444", object: "user" },
    last_edited_by: { id: "44444444-4444-4444-4444-444444444444", object: "user" },
  }
}

/** Builds a real SDK APIResponseError, as the Notion client would throw it. */
export function notionApiError(args: {
  code: APIErrorCode
  status: number
  message?: string
  /** Real Notion responses use a Headers object; plain records also appear in tests. */
  headers?: Record<string, string> | Headers
}): APIResponseError {
  return new APIResponseError({
    code: args.code,
    status: args.status,
    message: args.message ?? "Notion error",
    headers: args.headers ?? {},
    rawBodyText: "",
    additional_data: undefined,
    request_id: undefined,
  })
}

export interface FakeClientBehavior {
  create?: (parameters: CreatePageParameters) => Promise<CreatePageResponse>
  retrieve?: (parameters: GetPageParameters) => Promise<GetPageResponse>
  query?: (parameters: QueryDataSourceParameters) => Promise<QueryDataSourceResponse>
}

export interface FakeClient extends NotionClientLike {
  createCalls: CreatePageParameters[]
  retrieveCalls: GetPageParameters[]
  queryCalls: QueryDataSourceParameters[]
}

/**
 * A fake Notion client that records every call. Behavior functions decide
 * what each call returns or throws.
 */
export function makeFakeClient(behavior: FakeClientBehavior = {}): FakeClient {
  const createCalls: CreatePageParameters[] = []
  const retrieveCalls: GetPageParameters[] = []
  const queryCalls: QueryDataSourceParameters[] = []
  return {
    createCalls,
    retrieveCalls,
    queryCalls,
    pages: {
      create: async parameters => {
        createCalls.push(parameters)
        if (behavior.create === undefined) {
          throw new Error("the fake client has no create behavior")
        }
        return behavior.create(parameters)
      },
      retrieve: async parameters => {
        retrieveCalls.push(parameters)
        if (behavior.retrieve === undefined) {
          throw new Error("the fake client has no retrieve behavior")
        }
        return behavior.retrieve(parameters)
      },
    },
    dataSources: {
      query: async parameters => {
        queryCalls.push(parameters)
        if (behavior.query === undefined) {
          throw new Error("the fake client has no query behavior")
        }
        return behavior.query(parameters)
      },
    },
  }
}
```

- [ ] **Step 2: Write the failing test**

`server/notion/adapter-create.test.ts`:

```ts
import { describe, expect, it } from "vitest"
import { APIErrorCode, RequestTimeoutError } from "@notionhq/client"
import { createNotionAdapter } from "./adapter"
import {
  NotionInvalidInputError,
  NotionNetworkError,
  NotionPermissionError,
  NotionRateLimitError,
  NotionRequestError,
} from "./errors"
import { ACTION_PROPERTY_NAMES } from "./mapping"
import { makeFakeClient, makeNotionPage, notionApiError } from "./test-support"
import type { NotionConfig } from "./types"

const config: NotionConfig = {
  notionToken: "test-token",
  dataSourceId: "11111111-1111-1111-1111-111111111111",
}

describe("createAction", () => {
  it("creates the page in the data source and returns the stored action", async () => {
    const client = makeFakeClient({
      create: async () =>
        makeNotionPage({
          title: "Check rainwater harvesting",
          description: "Before the dry season",
          priority: "High",
          status: "In progress",
          communityScenario: "Bwaise",
        }),
    })
    const adapter = createNotionAdapter({ config, client })

    const action = await adapter.createAction({
      title: "Check rainwater harvesting",
      description: "Before the dry season",
      priority: "High",
      status: "In progress",
      communityScenario: "Bwaise",
    })

    expect(action).toEqual({
      id: "22222222-2222-2222-2222-222222222222",
      title: "Check rainwater harvesting",
      description: "Before the dry season",
      priority: "High",
      status: "In progress",
      communityScenario: "Bwaise",
    })
    expect(client.createCalls).toHaveLength(1)
  })

  it("sends the data source as the parent, all five properties, and filter_properties", async () => {
    const client = makeFakeClient({ create: async () => makeNotionPage({}) })
    const adapter = createNotionAdapter({ config, client })

    await adapter.createAction({ title: "Buy filters" })

    const call = client.createCalls[0]
    expect(call).toBeDefined()
    expect(call.parent).toEqual({
      type: "data_source_id",
      data_source_id: config.dataSourceId,
    })
    expect(call.filter_properties).toEqual([...ACTION_PROPERTY_NAMES])
    expect(Object.keys(call.properties ?? {})).toEqual([...ACTION_PROPERTY_NAMES])
    expect(call.properties?.["Title"]).toEqual({
      type: "title",
      title: [{ type: "text", text: { content: "Buy filters" } }],
    })
  })

  it("rejects invalid input before contacting Notion", async () => {
    const client = makeFakeClient({ create: async () => makeNotionPage({}) })
    const adapter = createNotionAdapter({ config, client })

    await expect(adapter.createAction({ title: "   " })).rejects.toBeInstanceOf(
      NotionInvalidInputError
    )
    expect(client.createCalls).toHaveLength(0)
  })

  it("throws a request error when Notion returns the page without properties", async () => {
    const client = makeFakeClient({
      create: async () => ({ object: "page", id: "22222222-2222-2222-2222-222222222222" }),
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(adapter.createAction({ title: "Buy filters" })).rejects.toBeInstanceOf(
      NotionRequestError
    )
  })

  it("translates an invalid token into a permission error", async () => {
    const client = makeFakeClient({
      create: async () => {
        throw notionApiError({ code: APIErrorCode.Unauthorized, status: 401 })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(adapter.createAction({ title: "Buy filters" })).rejects.toBeInstanceOf(
      NotionPermissionError
    )
  })

  it("translates an access refusal into a permission error", async () => {
    const client = makeFakeClient({
      create: async () => {
        throw notionApiError({ code: APIErrorCode.RestrictedResource, status: 403 })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(adapter.createAction({ title: "Buy filters" })).rejects.toBeInstanceOf(
      NotionPermissionError
    )
  })

  it("translates a missing data source into a permission error that mentions the data source", async () => {
    const client = makeFakeClient({
      create: async () => {
        throw notionApiError({ code: APIErrorCode.ObjectNotFound, status: 404 })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    const promise = adapter.createAction({ title: "Buy filters" })
    await expect(promise).rejects.toBeInstanceOf(NotionPermissionError)
    await expect(promise).rejects.toThrow(/data source/i)
  })

  it("reads the wait time from a plain record on a rate limit error", async () => {
    const client = makeFakeClient({
      create: async () => {
        throw notionApiError({
          code: APIErrorCode.RateLimited,
          status: 429,
          headers: { "retry-after": "17" },
        })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    const promise = adapter.createAction({ title: "Buy filters" })
    await expect(promise).rejects.toBeInstanceOf(NotionRateLimitError)
    await expect(promise).rejects.toMatchObject({ retryAfterSeconds: 17 })
  })

  it("reads the wait time from a Headers object on a rate limit error", async () => {
    const client = makeFakeClient({
      create: async () => {
        throw notionApiError({
          code: APIErrorCode.RateLimited,
          status: 429,
          headers: new Headers({ "retry-after": "23" }),
        })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    const promise = adapter.createAction({ title: "Buy filters" })
    await expect(promise).rejects.toBeInstanceOf(NotionRateLimitError)
    await expect(promise).rejects.toMatchObject({ retryAfterSeconds: 23 })
  })

  it("never includes the token in an error message", async () => {
    const client = makeFakeClient({
      create: async () => {
        throw notionApiError({
          code: APIErrorCode.ValidationError,
          status: 400,
          message: "Failed to find property with name or id: Priority",
        })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    const promise = adapter.createAction({ title: "Buy filters" })
    await expect(promise).rejects.toBeInstanceOf(NotionRequestError)
    await expect(promise).rejects.toThrow(error => {
      expect((error as Error).message).not.toContain(config.notionToken)
    })
  })

  it("translates a validation error into a request error that points at the setup guide", async () => {
    const client = makeFakeClient({
      create: async () => {
        throw notionApiError({
          code: APIErrorCode.ValidationError,
          status: 400,
          message: "Failed to find property with name or id: Priority",
        })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    const promise = adapter.createAction({ title: "Buy filters" })
    await expect(promise).rejects.toBeInstanceOf(NotionRequestError)
    await expect(promise).rejects.toThrow(/README/)
  })

  it("translates a timeout into a network error", async () => {
    const client = makeFakeClient({
      create: async () => {
        throw new RequestTimeoutError()
      },
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(adapter.createAction({ title: "Buy filters" })).rejects.toBeInstanceOf(
      NotionNetworkError
    )
  })

  it("translates a connection failure into a network error and keeps the cause", async () => {
    const failure = new TypeError("fetch failed")
    const client = makeFakeClient({
      create: async () => {
        throw failure
      },
    })
    const adapter = createNotionAdapter({ config, client })

    const promise = adapter.createAction({ title: "Buy filters" })
    await expect(promise).rejects.toBeInstanceOf(NotionNetworkError)
    await expect(promise).rejects.toMatchObject({ cause: failure })
  })
})
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run server/notion/adapter-create.test.ts`
Expected: FAIL, because `./adapter` does not exist.

- [ ] **Step 4: Write the implementation**

`server/notion/adapter.ts`:

```ts
import {
  APIErrorCode,
  APIResponseError,
  Client,
  isHTTPResponseError,
  RequestTimeoutError,
  type ClientOptions,
  type CreatePageParameters,
  type CreatePageResponse,
  type GetPageParameters,
  type GetPageResponse,
  type QueryDataSourceParameters,
  type QueryDataSourceResponse,
} from "@notionhq/client"
import {
  NotionActionNotFoundError,
  NotionAdapterError,
  NotionInvalidInputError,
  NotionNetworkError,
  NotionPermissionError,
  NotionRateLimitError,
  NotionRequestError,
} from "./errors"
import {
  ACTION_PROPERTY_NAMES,
  fromPageObject,
  isFullPageObject,
  normalizeCreateActionInput,
  sameNotionId,
  toPageProperties,
} from "./mapping"
import type {
  ActionPage,
  CreatePreparednessActionInput,
  ListActionsOptions,
  NotionConfig,
  PreparednessAction,
} from "./types"

/** The part of the Notion client the adapter uses. Tests inject a fake. */
export interface NotionClientLike {
  pages: {
    create(parameters: CreatePageParameters): Promise<CreatePageResponse>
    retrieve(parameters: GetPageParameters): Promise<GetPageResponse>
  }
  dataSources: {
    query(parameters: QueryDataSourceParameters): Promise<QueryDataSourceResponse>
  }
}

/** The adapter: create and read preparedness actions in Notion. */
export interface NotionAdapter {
  createAction(input: CreatePreparednessActionInput): Promise<PreparednessAction>
  listActions(options?: ListActionsOptions): Promise<ActionPage>
  getAction(id: string): Promise<PreparednessAction>
}

export interface CreateNotionAdapterOptions {
  config: NotionConfig
  /** Inject a fake client in tests. Production builds the real client. */
  client?: NotionClientLike
  /** Extra options for the real Notion client, such as a timeout. */
  clientOptions?: ClientOptions
}

const DEFAULT_PAGE_SIZE = 100

export function createNotionAdapter(options: CreateNotionAdapterOptions): NotionAdapter {
  const client =
    options.client ??
    new Client({ auth: options.config.notionToken, ...options.clientOptions })
  const dataSourceId = options.config.dataSourceId

  return {
    async createAction(input: CreatePreparednessActionInput): Promise<PreparednessAction> {
      const normalized = normalizeCreateActionInput(input)
      const page = await callNotion(
        () =>
          client.pages.create({
            parent: { type: "data_source_id", data_source_id: dataSourceId },
            properties: toPageProperties(normalized),
            filter_properties: [...ACTION_PROPERTY_NAMES],
          }),
        "createAction"
      )
      if (!isFullPageObject(page)) {
        throw new NotionRequestError(
          "Notion created the action but returned it without its properties."
        )
      }
      return fromPageObject(page)
    },

    async listActions(listOptions: ListActionsOptions | undefined): Promise<ActionPage> {
      throw new Error("Not implemented yet")
    },

    async getAction(id: string): Promise<PreparednessAction> {
      throw new Error("Not implemented yet")
    },
  }
}

function normalizePageSize(pageSize: number | undefined): number {
  if (pageSize === undefined) return DEFAULT_PAGE_SIZE
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new NotionInvalidInputError(
      "The page size must be a whole number from 1 to 100.",
      { field: "pageSize" }
    )
  }
  return pageSize
}

function normalizeStartCursor(startCursor: string | undefined): string | null {
  if (startCursor === undefined) return null
  const trimmed = startCursor.trim()
  return trimmed === "" ? null : trimmed
}

function normalizePageId(id: string): string {
  const trimmed = id.trim()
  if (trimmed === "") {
    throw new NotionInvalidInputError("The action ID must not be blank.", { field: "id" })
  }
  return trimmed
}

type AdapterOperation = "createAction" | "listActions" | "getAction"

async function callNotion<T>(
  operation: () => Promise<T>,
  context: AdapterOperation
): Promise<T> {
  try {
    return await operation()
  } catch (error) {
    throw translateNotionError(error, context)
  }
}

function translateNotionError(
  error: unknown,
  context: AdapterOperation
): NotionAdapterError {
  if (RequestTimeoutError.isRequestTimeoutError(error)) {
    return new NotionNetworkError(
      "The request to Notion timed out. Check the connection and try again.",
      { cause: error }
    )
  }
  if (APIResponseError.isAPIResponseError(error)) {
    switch (error.code) {
      case APIErrorCode.Unauthorized:
        return new NotionPermissionError(
          "Notion rejected the integration token. Check that NOTION_TOKEN is a valid internal integration secret.",
          { cause: error }
        )
      case APIErrorCode.RestrictedResource:
        return new NotionPermissionError(
          "Notion refused access. Connect the integration to the Preparedness Actions data source and give it permission to read and update pages.",
          { cause: error }
        )
      case APIErrorCode.RateLimited:
        return new NotionRateLimitError(
          "Notion rate limited the request even after its automatic retries. Wait and try again.",
          { retryAfterSeconds: readRetryAfterSeconds(error.headers), cause: error }
        )
      case APIErrorCode.ObjectNotFound:
        if (context === "getAction") {
          return new NotionActionNotFoundError(
            "No preparedness action with that ID was found, or the integration cannot see it.",
            { cause: error }
          )
        }
        return new NotionPermissionError(
          "The data source was not found. Check NOTION_DATA_SOURCE_ID and connect the integration to the Preparedness Actions data source.",
          { cause: error }
        )
      default:
        return new NotionRequestError(
          `Notion returned an unexpected error: ${error.message}. If the data source's property names differ from the setup guide, align them; see server/notion/README.md.`,
          { cause: error }
        )
    }
  }
  if (isHTTPResponseError(error)) {
    return new NotionRequestError(
      `Notion returned an unexpected response (status ${error.status}).`,
      { cause: error }
    )
  }
  return new NotionNetworkError(
    "Could not reach the Notion API. Check the server's internet connection and try again.",
    { cause: error }
  )
}

function readRetryAfterSeconds(headers: unknown): number | undefined {
  let raw: string | null | undefined
  if (
    typeof headers === "object" &&
    headers !== null &&
    typeof (headers as Headers).get === "function"
  ) {
    raw = (headers as Headers).get("retry-after")
  } else if (typeof headers === "object" && headers !== null) {
    for (const [key, value] of Object.entries(headers as Record<string, unknown>)) {
      if (key.toLowerCase() === "retry-after" && typeof value === "string") {
        raw = value
        break
      }
    }
  }
  if (raw === undefined || raw === null) return undefined
  const seconds = Number.parseInt(raw, 10)
  return Number.isNaN(seconds) ? undefined : seconds
}
```

Note: `listActions` and `getAction` throw "Not implemented yet" in this task. Tasks 6 and 7 replace those two methods. The unused helpers (`normalizePageSize`, `normalizeStartCursor`, `normalizePageId`) are included now because Tasks 6 and 7 use them; `npm run typecheck` still passes because they are module-level functions.

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run server/notion/adapter-create.test.ts`
Expected: PASS, 13 tests.
Also run: `npm test` and `npm run typecheck`. Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add server/notion/adapter.ts server/notion/test-support.ts server/notion/adapter-create.test.ts
git commit -F - <<'EOF'
Add the Notion adapter with createAction and error translation

Changes:
- Add createNotionAdapter in server/notion/adapter.ts with createAction, which validates the input, creates the page in the configured data source, and returns the stored action.
- Translate every Notion failure into one typed error: invalid token or missing data source and refused access become permission errors, rate limits keep the wait time from the retry-after header in both header shapes, timeouts and connection failures become network errors, and unexpected Notion responses become request errors.
- Add the fake Notion client and page fixtures in server/notion/test-support.ts for the tests.

Verification:
- npx vitest run server/notion/adapter-create.test.ts: 13 tests passed.
- npm test: all tests passed.
- npm run typecheck: passed.
EOF
```

### Task 6: listActions

**Files:**
- Modify: `server/notion/adapter.ts` (replace the `listActions` stub)
- Test: `server/notion/adapter-list.test.ts`

**Interfaces:**
- Consumes: `createNotionAdapter`, test support and mapping from Tasks 4 and 5; `ActionPage` from Task 2.
- Produces: the finished `listActions` method on the same `NotionAdapter` interface. No signature changes.

- [ ] **Step 1: Write the failing test**

`server/notion/adapter-list.test.ts`:

```ts
import { describe, expect, it } from "vitest"
import {
  APIErrorCode,
  type QueryDataSourceResponse,
} from "@notionhq/client"
import { createNotionAdapter } from "./adapter"
import { NotionInvalidInputError, NotionPermissionError } from "./errors"
import { ACTION_PROPERTY_NAMES } from "./mapping"
import { makeFakeClient, makeNotionPage, notionApiError } from "./test-support"
import type { NotionConfig } from "./types"

const config: NotionConfig = {
  notionToken: "test-token",
  dataSourceId: "11111111-1111-1111-1111-111111111111",
}

const pageOrDataSourceList = (
  results: QueryDataSourceResponse["results"],
  next: { has_more: boolean; next_cursor: string | null }
): QueryDataSourceResponse => ({
  type: "page_or_data_source",
  page_or_data_source: {},
  object: "list",
  ...next,
  results,
})

describe("listActions", () => {
  it("returns the mapped actions and the cursor for the next page", async () => {
    const client = makeFakeClient({
      query: async () =>
        pageOrDataSourceList(
          [
            makeNotionPage({ title: "First", priority: "High" }),
            makeNotionPage({ id: "99999999-9999-9999-9999-999999999999", title: "Second" }),
          ],
          { has_more: true, next_cursor: "cursor-2" }
        ),
    })
    const adapter = createNotionAdapter({ config, client })

    const page = await adapter.listActions()

    expect(page.actions).toHaveLength(2)
    expect(page.actions[0]).toMatchObject({ title: "First", priority: "High" })
    expect(page.actions[1]).toMatchObject({ title: "Second" })
    expect(page.nextCursor).toBe("cursor-2")
  })

  it("reports null as the cursor on the last page", async () => {
    const client = makeFakeClient({
      query: async () => pageOrDataSourceList([], { has_more: false, next_cursor: null }),
    })
    const adapter = createNotionAdapter({ config, client })

    expect(await adapter.listActions()).toMatchObject({ actions: [], nextCursor: null })
  })

  it("sends the sort order, all five property names, the page size and the cursor", async () => {
    const client = makeFakeClient({
      query: async () => pageOrDataSourceList([], { has_more: false, next_cursor: null }),
    })
    const adapter = createNotionAdapter({ config, client })

    await adapter.listActions({ pageSize: 5, startCursor: "cursor-1" })

    expect(client.queryCalls).toHaveLength(1)
    expect(client.queryCalls[0]).toMatchObject({
      data_source_id: config.dataSourceId,
      page_size: 5,
      start_cursor: "cursor-1",
      sorts: [{ timestamp: "created_time", direction: "descending" }],
      result_type: "page",
      filter_properties: [...ACTION_PROPERTY_NAMES],
    })
  })

  it("defaults the page size to 100", async () => {
    const client = makeFakeClient({
      query: async () => pageOrDataSourceList([], { has_more: false, next_cursor: null }),
    })
    const adapter = createNotionAdapter({ config, client })

    await adapter.listActions()

    expect(client.queryCalls[0]).toMatchObject({ page_size: 100 })
  })

  it("skips results that are not full pages", async () => {
    const client = makeFakeClient({
      query: async () =>
        pageOrDataSourceList(
          [
            { object: "page", id: "55555555-5555-5555-5555-555555555555" },
            { object: "data_source", id: "66666666-6666-6666-6666-666666666666", properties: {} },
            makeNotionPage({ title: "Real action" }),
          ],
          { has_more: false, next_cursor: null }
        ),
    })
    const adapter = createNotionAdapter({ config, client })

    const page = await adapter.listActions()

    expect(page.actions).toHaveLength(1)
    expect(page.actions[0]?.title).toBe("Real action")
  })

  it("rejects a page size outside 1 to 100 before contacting Notion", async () => {
    const client = makeFakeClient({
      query: async () => pageOrDataSourceList([], { has_more: false, next_cursor: null }),
    })
    const adapter = createNotionAdapter({ config, client })

    for (const pageSize of [0, 101, 2.5]) {
      await expect(adapter.listActions({ pageSize })).rejects.toBeInstanceOf(
        NotionInvalidInputError
      )
    }
    expect(client.queryCalls).toHaveLength(0)
  })

  it("translates a missing data source into a permission error", async () => {
    const client = makeFakeClient({
      query: async () => {
        throw notionApiError({ code: APIErrorCode.ObjectNotFound, status: 404 })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(adapter.listActions()).rejects.toBeInstanceOf(NotionPermissionError)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run server/notion/adapter-list.test.ts`
Expected: FAIL, because `listActions` throws "Not implemented yet".

- [ ] **Step 3: Write the implementation (replace the stub in `server/notion/adapter.ts`)**

```ts
    async listActions(listOptions: ListActionsOptions | undefined): Promise<ActionPage> {
      const pageSize = normalizePageSize(listOptions?.pageSize)
      const startCursor = normalizeStartCursor(listOptions?.startCursor)
      const response = await callNotion(
        () =>
          client.dataSources.query({
            data_source_id: dataSourceId,
            page_size: pageSize,
            start_cursor: startCursor,
            sorts: [{ timestamp: "created_time", direction: "descending" }],
            filter_properties: [...ACTION_PROPERTY_NAMES],
            result_type: "page",
          }),
        "listActions"
      )
      const actions = response.results.filter(isFullPageObject).map(fromPageObject)
      return { actions, nextCursor: response.has_more ? response.next_cursor : null }
    },
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run server/notion/adapter-list.test.ts`
Expected: PASS, 7 tests.
Also run: `npm test` and `npm run typecheck`. Expected: exit 0.

- [ ] **Step 5: Commit**

```bash
git add server/notion/adapter.ts server/notion/adapter-list.test.ts
git commit -F - <<'EOF'
Add listActions to the Notion adapter

Changes:
- Add listActions, which queries the data source for the newest actions one page at a time, sends all five property names so Notion returns every field, skips results that are not full pages, and reports the next cursor or null on the last page.
- Reject a page size outside 1 to 100 before contacting Notion.

Verification:
- npx vitest run server/notion/adapter-list.test.ts: 7 tests passed.
- npm test: all tests passed.
- npm run typecheck: passed.
EOF
```

### Task 7: getAction

**Files:**
- Modify: `server/notion/adapter.ts` (replace the `getAction` stub)
- Test: `server/notion/adapter-get.test.ts`

**Interfaces:**
- Consumes: `createNotionAdapter`, test support and mapping from Tasks 4 and 5.
- Produces: the finished `getAction` method. The `NotionAdapter` interface is now complete and matches the spec.

- [ ] **Step 1: Write the failing test**

`server/notion/adapter-get.test.ts`:

```ts
import { describe, expect, it } from "vitest"
import { APIErrorCode, RequestTimeoutError } from "@notionhq/client"
import { createNotionAdapter } from "./adapter"
import {
  NotionActionNotFoundError,
  NotionInvalidInputError,
  NotionNetworkError,
} from "./errors"
import { ACTION_PROPERTY_NAMES } from "./mapping"
import { makeFakeClient, makeNotionPage, notionApiError } from "./test-support"
import type { NotionConfig } from "./types"

const config: NotionConfig = {
  notionToken: "test-token",
  dataSourceId: "11111111111111111111111111111111",
}

describe("getAction", () => {
  it("returns the mapped action and asks for all five properties", async () => {
    const client = makeFakeClient({
      retrieve: async () =>
        makeNotionPage({
          title: "Check rainwater harvesting",
          priority: "High",
          status: "In progress",
        }),
    })
    const adapter = createNotionAdapter({ config, client })

    const action = await adapter.getAction("22222222-2222-2222-2222-222222222222")

    expect(action).toMatchObject({
      id: "22222222-2222-2222-2222-222222222222",
      title: "Check rainwater harvesting",
      priority: "High",
      status: "In progress",
    })
    expect(client.retrieveCalls).toHaveLength(1)
    expect(client.retrieveCalls[0]).toMatchObject({
      page_id: "22222222-2222-2222-2222-222222222222",
      filter_properties: [...ACTION_PROPERTY_NAMES],
    })
  })

  it("matches the data source ID with or without dashes", async () => {
    const client = makeFakeClient({
      retrieve: async () => makeNotionPage({}),
    })
    const adapter = createNotionAdapter({ config, client })

    const action = await adapter.getAction("22222222-2222-2222-2222-222222222222")
    expect(action.id).toBe("22222222-2222-2222-2222-222222222222")
  })

  it("rejects a blank ID before contacting Notion", async () => {
    const client = makeFakeClient({ retrieve: async () => makeNotionPage({}) })
    const adapter = createNotionAdapter({ config, client })

    await expect(adapter.getAction("   ")).rejects.toBeInstanceOf(NotionInvalidInputError)
    expect(client.retrieveCalls).toHaveLength(0)
  })

  it("treats an unknown ID as not found", async () => {
    const client = makeFakeClient({
      retrieve: async () => {
        throw notionApiError({ code: APIErrorCode.ObjectNotFound, status: 404 })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(
      adapter.getAction("22222222-2222-2222-2222-222222222222")
    ).rejects.toBeInstanceOf(NotionActionNotFoundError)
  })

  it("treats a page from a different data source as not found", async () => {
    const client = makeFakeClient({
      retrieve: async () =>
        makeNotionPage({ dataSourceId: "99999999-9999-9999-9999-999999999999" }),
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(
      adapter.getAction("22222222-2222-2222-2222-222222222222")
    ).rejects.toBeInstanceOf(NotionActionNotFoundError)
  })

  it("treats a partial page as not found", async () => {
    const client = makeFakeClient({
      retrieve: async () => ({ object: "page", id: "22222222-2222-2222-2222-222222222222" }),
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(
      adapter.getAction("22222222-2222-2222-2222-222222222222")
    ).rejects.toBeInstanceOf(NotionActionNotFoundError)
  })

  it("translates a timeout into a network error", async () => {
    const client = makeFakeClient({
      retrieve: async () => {
        throw new RequestTimeoutError()
      },
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(
      adapter.getAction("22222222-2222-2222-2222-222222222222")
    ).rejects.toBeInstanceOf(NotionNetworkError)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run server/notion/adapter-get.test.ts`
Expected: FAIL, because `getAction` throws "Not implemented yet".

- [ ] **Step 3: Write the implementation (replace the stub in `server/notion/adapter.ts`)**

```ts
    async getAction(id: string): Promise<PreparednessAction> {
      const pageId = normalizePageId(id)
      const page = await callNotion(
        () =>
          client.pages.retrieve({
            page_id: pageId,
            filter_properties: [...ACTION_PROPERTY_NAMES],
          }),
        "getAction"
      )
      const parentDataSourceId =
        isFullPageObject(page) && page.parent.type === "data_source_id"
          ? page.parent.data_source_id
          : null
      if (parentDataSourceId === null || !sameNotionId(parentDataSourceId, dataSourceId)) {
        throw new NotionActionNotFoundError(
          `No preparedness action with ID ${pageId} was found in the data source.`
        )
      }
      return fromPageObject(page)
    },
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run server/notion/adapter-get.test.ts`
Expected: PASS, 7 tests.
Also run: `npm test` and `npm run typecheck`. Expected: exit 0.

- [ ] **Step 5: Commit**

```bash
git add server/notion/adapter.ts server/notion/adapter-get.test.ts
git commit -F - <<'EOF'
Add getAction to the Notion adapter

Changes:
- Add getAction, which reads one action by ID from the configured data source, asking for all five property names.
- A blank ID is invalid input; an unknown ID, a page the integration cannot see, and a page that belongs to a different data source are all reported as not found.

Verification:
- npx vitest run server/notion/adapter-get.test.ts: 7 tests passed.
- npm test: all tests passed.
- npm run typecheck: passed.
EOF
```

### Task 8: Public exports, environment example and setup guide

**Files:**
- Create: `server/notion/index.ts`
- Create: `server/notion/README.md`
- Create: `.env.example`

**Interfaces:**
- Consumes: everything from Tasks 1 to 7.
- Produces: the package entry point `server/notion/index.ts`, which re-exports the public types and functions; the setup documentation that the issue requires.

- [ ] **Step 1: Create the files**

`server/notion/index.ts`:

```ts
export * from "./types"
export * from "./errors"
export { loadNotionConfig } from "./config"
export { createNotionAdapter } from "./adapter"
export type {
  CreateNotionAdapterOptions,
  NotionAdapter,
  NotionClientLike,
} from "./adapter"
```

`.env.example`:

```
# Server-side Notion integration settings for AquaResilience.
# Copy this file to .env, fill in real values, and never commit .env.
# These values must only be used by server code. Never expose them to the frontend.
NOTION_TOKEN=
NOTION_DATA_SOURCE_ID=
```

`server/notion/README.md`:

```markdown
# Notion preparedness actions integration

Server-side integration that stores AquaResilience preparedness actions in
Notion. It creates actions and reads them back. It has no HTTP endpoints;
those belong to the action management API (issue 2).

Nothing in this module may be imported by frontend code: it reads the Notion
integration token from the server environment, and the token must never reach
a browser.

## Set up Notion

1. Create an internal integration at https://www.notion.so/my-integrations
   (any name, for example "AquaResilience preparedness"). Copy the internal
   integration secret it shows; that is `NOTION_TOKEN`.
2. Create a full-page database named "Preparedness Actions" with exactly
   these properties:

   | Property | Type | Options |
   |---|---|---|
   | Title | Title | |
   | Description | Text | |
   | Priority | Select | High, Medium, Low |
   | Status | Select | Not started, In progress, Done |
   | Community/Scenario | Text | |

   The property names must match exactly, including "Community/Scenario".
3. Open the database, click the ••• menu, choose Connections, and add the
   integration from step 1.
4. Get the data source ID: open the database's ••• menu and use
   "Manage data sources", then "Copy data source ID". The long code in the
   database link is the database ID, not the data source ID. You can also
   get it from the API: a retrieve-database call lists it under
   `data_sources[].id`. That value is `NOTION_DATA_SOURCE_ID`.
5. In the repository root, create a file named `.env` (git ignores it) with:

   ```
   NOTION_TOKEN=paste the integration secret
   NOTION_DATA_SOURCE_ID=paste the data source ID
   ```

Never commit `.env`. Never send these values to a browser.

## Use the adapter

```ts
import { createNotionAdapter, loadNotionConfig } from "./server/notion"

const config = loadNotionConfig(process.env)
const adapter = createNotionAdapter({ config })

const action = await adapter.createAction({
  title: "Check rainwater harvesting at the school",
})
const page = await adapter.listActions({ pageSize: 50 })
const same = await adapter.getAction(action.id)
```

## Errors

Every failure throws a subclass of `NotionAdapterError` with a stable `code`:

| Error | Code | Meaning |
|---|---|---|
| `NotionCredentialsError` | `notion_credentials_missing` | `NOTION_TOKEN` or `NOTION_DATA_SOURCE_ID` is missing |
| `NotionInvalidInputError` | `notion_invalid_input` | The action input or the options are invalid; `field` names the first bad field |
| `NotionPermissionError` | `notion_permission` | The token is invalid, or the integration is not connected to the data source |
| `NotionRateLimitError` | `notion_rate_limited` | Notion rate limited the request; `retryAfterSeconds` when known |
| `NotionNetworkError` | `notion_network` | The request timed out or the connection failed |
| `NotionActionNotFoundError` | `notion_action_not_found` | No action with that ID in the data source |
| `NotionRequestError` | `notion_request_failed` | Any other Notion error, including property names that differ from the table above |

## Run the tests

```
npm test
npm run typecheck
```

The unit tests need no token and no network.

## Run the live check against real Notion

```
npm run notion:verify
```

With `.env` filled in, this creates a real action, reads it back by ID, finds
it in the list, and archives it again so the data source stays clean. It
prints the evidence and never prints the token. It exits with a non-zero code
if any step fails.
```

- [ ] **Step 2: Verify**

Run: `npm test` and `npm run typecheck`.
Expected: exit 0, all tests pass (the new files add no tests).

- [ ] **Step 3: Commit**

```bash
git add server/notion/index.ts server/notion/README.md .env.example
git commit -F - <<'EOF'
Add public exports, environment example and Notion setup guide

Changes:
- Add server/notion/index.ts as the module entry point, re-exporting the public types, errors, loadNotionConfig and createNotionAdapter.
- Add .env.example with empty placeholders and a warning that the values are server-side only.
- Add server/notion/README.md with the Notion setup steps, the exact property names, the adapter usage, the error table, and how to run the tests and the live check.

Verification:
- npm test: all tests passed.
- npm run typecheck: passed.
EOF
```

### Task 9: The live verification script

**Files:**
- Create: `server/notion/scripts/verify-live.ts`

**Interfaces:**
- Consumes: `loadNotionConfig`, `createNotionAdapter` and `NotionAdapterError` from `../index` (Task 8); `Client` from `@notionhq/client`.
- Produces: the `npm run notion:verify` command from Task 1's package.json.

- [ ] **Step 1: Create the script**

`server/notion/scripts/verify-live.ts`:

```ts
import { Client } from "@notionhq/client"
import { createNotionAdapter, loadNotionConfig, NotionAdapterError } from "../index"

/**
 * Live check for the Notion integration. Creates a real preparedness action,
 * reads it back by ID, finds it in the list, and archives it again. Prints
 * the evidence and never prints the token. Exits with a non-zero code if any
 * step fails.
 */
async function main(): Promise<void> {
  try {
    process.loadEnvFile()
  } catch {
    // No .env file; the values may still be in the real environment.
  }

  const config = loadNotionConfig(process.env)
  const client = new Client({ auth: config.notionToken })
  const adapter = createNotionAdapter({ config, client })

  const title = `AQ-005 live check ${new Date().toISOString()}`
  console.log("LIVE CHECK: creating a preparedness action in Notion...")
  const created = await adapter.createAction({
    title,
    description:
      "Temporary action created by the live verification check. It is archived at the end.",
    priority: "High",
    status: "Not started",
    communityScenario: "Live check",
  })
  console.log(
    `LIVE CHECK: created action ${created.id} "${created.title}" priority=${created.priority} status=${created.status}`
  )

  const fetched = await adapter.getAction(created.id)
  const readBackMatches = fetched.id === created.id && fetched.title === title
  console.log(`LIVE CHECK: read the action back by ID: ${readBackMatches ? "match" : "MISMATCH"}`)

  const page = await adapter.listActions({ pageSize: 100 })
  const foundInList = page.actions.some(action => action.id === created.id)
  console.log(
    `LIVE CHECK: found the action in the list (${page.actions.length} actions on the first page): ${
      foundInList ? "yes" : "no"
    }`
  )

  await client.pages.update({ page_id: created.id, in_trash: true })
  console.log("LIVE CHECK: archived the temporary action.")

  if (!readBackMatches || !foundInList) {
    process.exitCode = 1
  }
}

main().catch(error => {
  if (error instanceof NotionAdapterError) {
    console.error(`LIVE CHECK FAILED: ${error.name} (${error.code}): ${error.message}`)
  } else {
    console.error(`LIVE CHECK FAILED: ${String(error)}`)
  }
  process.exitCode = 1
})
```

- [ ] **Step 2: Verify what can be verified without credentials**

Run: `npm run typecheck`.
Expected: exit 0.

Run: `npm run notion:verify` without `.env` present.
Expected: exits with code 1 and prints the credentials error naming both variables. This proves the failure path works and that the script never prints the token.

- [ ] **Step 3: Commit**

```bash
git add server/notion/scripts/verify-live.ts
git commit -F - <<'EOF'
Add the live verification script for the Notion integration

Changes:
- Add server/notion/scripts/verify-live.ts, run by npm run notion:verify. It creates a real preparedness action, reads it back by ID, finds it in the list, archives it again, and prints the evidence with the token hidden.
- It exits with a non-zero code when any step fails, including when credentials are missing.

Verification:
- npm run typecheck: passed.
- npm run notion:verify without credentials: exited 1 with the credentials error naming NOTION_TOKEN and NOTION_DATA_SOURCE_ID.
- The live run against real Notion happens after the issue owner provides .env, before the pull request is opened.
EOF
```

### Task 10: Whole-branch verification

**Files:**
- No new files. Verification only.

**Interfaces:**
- Consumes: the finished branch.
- Produces: evidence for the pull request.

- [ ] **Step 1: Run the full suite**

```bash
npm test
npm run typecheck
```

Expected: all tests pass (about 55 tests across 6 test files), typecheck exits 0.

- [ ] **Step 2: Run the live check if credentials are available**

If the issue owner has created `.env` with real values:

```bash
npm run notion:verify
```

Expected: every LIVE CHECK line reports success and the exit code is 0. Save the output with the token never shown; it is the test evidence for the pull request.

If `.env` is not available, skip this step and note in the pull request that the live check was not run, per the specification's risks section.

- [ ] **Step 3: Update the codebase graph**

```bash
git check-ignore -q graphify-out || echo "graphify-out/" >> .git/info/exclude
graphify update .
```

Expected: the graph update runs and `graphify-out/` stays out of git (excluded locally, not by a committed file).

- [ ] **Step 4: Report**

Report the test counts, the live check result (or the reason it was skipped), and the list of files added. The pull request, review request and issue comment happen after this plan, through the review and branch finishing skills, not as part of it.
