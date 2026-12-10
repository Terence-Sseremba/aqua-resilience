import { fileURLToPath, pathToFileURL } from "node:url"
import { Client } from "@notionhq/client"
import { createNotionAdapter, loadNotionConfig, NotionAdapterError } from "../index.js"
import type { PersistedPreparednessAction } from "../types.js"

/**
 * True when every field of the action survived the round trip through
 * Notion. The title alone is not enough: Notion always returns it, so a
 * response stripped to the title would otherwise look like a match.
 */
export function sameAction(
  left: PersistedPreparednessAction,
  right: PersistedPreparednessAction
): boolean {
  return (
    left.id === right.id &&
    left.title === right.title &&
    left.description === right.description &&
    left.priority === right.priority &&
    left.status === right.status &&
    left.community === right.community &&
    left.scenario === right.scenario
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
  const created = await adapter.createAction({
    title,
    description:
      "Temporary action created by the live verification check. It is archived at the end.",
    priority: "High",
    status: "Not started",
    community: "Live check",
    scenario: "Verification",
  })
  console.log(
    `LIVE CHECK: created action ${created.id} "${created.title}" priority=${created.priority} status=${created.status}`
  )

  let ok = true
  try {
    const fetched = await adapter.getAction(created.id)
    const readBackMatches = sameAction(created, fetched)
    console.log(
      `LIVE CHECK: read the action back by ID, all fields matching: ${
        readBackMatches ? "match" : "MISMATCH"
      }`
    )
    if (!readBackMatches) {
      console.error(
        `LIVE CHECK FAILED: fetched ${JSON.stringify(fetched)} but created ${JSON.stringify(created)}`
      )
      ok = false
    }

    const page = await adapter.listActions({ pageSize: 100 })
    const listed = page.actions.find(action => action.id === created.id)
    const listedMatches = listed !== undefined && sameAction(created, listed)
    console.log(
      `LIVE CHECK: found the action in the list (${page.actions.length} actions on the first page), all fields matching: ${
        listedMatches ? "yes" : "no"
      }`
    )
    if (!listedMatches) {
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
