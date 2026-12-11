import { fileURLToPath, pathToFileURL } from "node:url"
import { Client } from "@notionhq/client"
import { createNotionAdapter, loadNotionConfig, NotionAdapterError } from "../index.js"
import type {
  CreateActionRequest,
  PersistedPreparednessAction,
} from "../types.js"

/**
 * True when the stored action holds exactly the values that were submitted.
 * The ID is left out because Notion assigns it.
 *
 * Every returned record is compared against the submitted values, not against
 * another returned record: a value that is dropped on the way in is then
 * missing from every read alike, and comparing reads with each other would
 * not notice.
 */
export function matchesSubmitted(
  submitted: CreateActionRequest,
  stored: PersistedPreparednessAction
): boolean {
  return (
    stored.title === submitted.title &&
    stored.description === submitted.description &&
    stored.priority === submitted.priority &&
    stored.status === submitted.status &&
    stored.community === submitted.community &&
    stored.scenario === submitted.scenario
  )
}

/**
 * Live check for the Notion integration. Creates a real preparedness action,
 * reads it back by ID, finds it in the list, and archives it again. Prints
 * the evidence and never prints the token. Exits with a non-zero code if any
 * step fails.
 */
async function main(): Promise<void> {
  try {
    // The foundation keeps server-side configuration in server/.env.
    process.loadEnvFile(fileURLToPath(new URL("../../.env", import.meta.url)))
  } catch {
    // No .env file; the values may still be in the real environment.
  }

  const config = loadNotionConfig(process.env)
  const client = new Client({ auth: config.notionToken })
  const adapter = createNotionAdapter({ config, client })

  const title = `AQ-005 live check ${new Date().toISOString()}`
  console.log("LIVE CHECK: creating a preparedness action in Notion...")
  // Keep the submitted values: every returned record is compared against
  // them, so a value that Notion drops on the way in is caught.
  const submitted: CreateActionRequest = {
    title,
    description:
      "Temporary action created by the live verification check. It is archived at the end.",
    priority: "High",
    status: "Not started",
    community: "Live check",
    scenario: "Verification",
  }
  const created = await adapter.createAction(submitted)
  console.log(
    `LIVE CHECK: created action ${created.id} "${created.title}" priority=${created.priority} status=${created.status}`
  )

  let ok = true
  const report = (
    step: string,
    stored: PersistedPreparednessAction | undefined,
    detail: string
  ): boolean => {
    const matches = stored !== undefined && matchesSubmitted(submitted, stored)
    console.log(`LIVE CHECK: ${step}, every submitted value persisted: ${matches ? "yes" : "no"}`)
    if (!matches) {
      console.error(
        `LIVE CHECK FAILED: submitted ${JSON.stringify(submitted)} but ${detail} ${JSON.stringify(stored)}`
      )
    }
    return matches
  }

  try {
    if (!report("the create response", created, "the create response held")) {
      ok = false
    }

    const fetched = await adapter.getAction(created.id)
    if (!report("read the action back by ID", fetched, "reading by ID held")) {
      ok = false
    }

    const page = await adapter.listActions({ pageSize: 100 })
    const listed = page.actions.find(action => action.id === created.id)
    const foundInList = listed !== undefined
    console.log(
      `LIVE CHECK: found the action in the list (${page.actions.length} actions on the first page): ${
        foundInList ? "yes" : "no"
      }`
    )
    if (!foundInList || !report("the listed action", listed, "the list held")) {
      ok = false
    }
  } finally {
    // Archive the temporary action even when a later step fails, so failed
    // runs never leave "AQ-005 live check" actions behind.
    await client.pages.update({ page_id: created.id, in_trash: true })
    console.log("LIVE CHECK: archived the temporary action.")
  }

  if (!ok) {
    process.exitCode = 1
  }
}

const isRunAsMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href

if (isRunAsMain) {
  main().catch(error => {
    if (error instanceof NotionAdapterError) {
      console.error(`LIVE CHECK FAILED: ${error.name} (${error.code}): ${error.message}`)
    } else {
      console.error(`LIVE CHECK FAILED: ${String(error)}`)
    }
    process.exitCode = 1
  })
}
