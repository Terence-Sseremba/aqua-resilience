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
