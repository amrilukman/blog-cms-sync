import {
  framer,
  isComponentInstanceNode,
  isImageAsset,
  type CanvasNode,
  type Collection,
  type Field,
} from "@framer/plugin"
import { useEffect, useMemo, useState } from "react"
import logoUrl from "./assets/logo.png"
import "./App.css"

framer.showUI({ position: "top right", width: 360, height: 560 })

type MappingKey = "title" | "summary" | "slug" | "thumbnail"
type Mappings = Record<MappingKey, string>
type SyncMessage = { kind: "success" | "error"; text: string }

const lastCollectionSyncAtKey = "blogCmsSync:lastCollectionSyncAt:v1"
const legacyItemSyncAtKey = "blogCmsSync:lastSeenUpdatedAt:v1"

const initialMappings: Mappings = {
  title: "",
  summary: "",
  slug: "__itemSlug",
  thumbnail: "",
}

function displayValue(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") return String(value)
  if (isImageAsset(value)) return value.url
  if (value && typeof value === "object" && "url" in value && typeof value.url === "string") {
    return value.url
  }
  return ""
}

export function App() {
  const [collections, setCollections] = useState<Collection[]>([])
  const [collectionId, setCollectionId] = useState("")
  const [fields, setFields] = useState<Field[]>([])
  const [mappings, setMappings] = useState<Mappings>(initialMappings)
  const [selection, setSelection] = useState<CanvasNode[]>([])
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [message, setMessage] = useState<SyncMessage | null>(null)

  const collection = useMemo(
    () => collections.find((item) => item.id === collectionId) ?? null,
    [collections, collectionId],
  )
  const target = selection.length === 1 && isComponentInstanceNode(selection[0])
    ? selection[0]
    : null
  const targetReady = target?.componentName === "BlogPagination"

  useEffect(() => {
    let active = true
    const unsubscribe = framer.subscribeToSelection(setSelection)
    framer.getCollections()
      .then((result) => {
        if (!active) return
        setCollections(result)
        setCollectionId(result[0]?.id ?? "")
      })
      .catch((error: unknown) => {
        if (active) setMessage({ kind: "error", text: errorMessage(error, "Could not load CMS collections.") })
      })
      .finally(() => active && setLoading(false))
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    let active = true
    setFields([])
    setMappings(initialMappings)
    if (!collection) return
    collection.getFields()
      .then((result) => active && setFields(result.filter((field) => field.type !== "divider" && field.type !== "unsupported")))
      .catch((error: unknown) => active && setMessage({ kind: "error", text: errorMessage(error, "Could not load collection fields.") }))
    return () => { active = false }
  }, [collection])

  const updateMapping = (key: MappingKey, value: string) => {
    setMappings((current) => ({ ...current, [key]: value }))
    setMessage(null)
  }

  const handleSync = async () => {
    if (!collection) {
      setMessage({ kind: "error", text: "Choose a CMS collection first." })
      return
    }
    if (!target || !targetReady) {
      setMessage({ kind: "error", text: "Select one BlogPagination Code Component layer on the canvas." })
      return
    }
    if (!mappings.title || !mappings.summary || !mappings.slug || !mappings.thumbnail) {
      setMessage({ kind: "error", text: "Map title, summary, slug, and thumbnail before syncing." })
      return
    }

    setSyncing(true)
    setMessage(null)
    try {
      // Refresh the fields at sync time so fields added while the plugin is open are detected.
      const currentFields = await collection.getFields()
      setFields(currentFields.filter((field) => field.type !== "divider" && field.type !== "unsupported"))
      const items = await collection.getItems()
      const posts = items
        .filter((item) => !item.draft)
        .map((item) => {
          const valueFor = (key: MappingKey) => mappings[key] === "__itemSlug"
            ? item.slug
            : item.fieldData[mappings[key]]?.value
          return {
            title: displayValue(valueFor("title")),
            summary: displayValue(valueFor("summary")),
            slug: displayValue(valueFor("slug")),
            thumbnail: displayValue(valueFor("thumbnail")),
          }
        })
      const postsJson = JSON.stringify(posts)
      const updated = await target.setAttributes({ controls: { postsJson } })
      if (!updated) throw new Error("Framer could not update the selected component.")

      const dateModifiedField = currentFields.find(
        (field) => field.name.trim().toLowerCase() === "date modified" && field.type === "date",
      )
      const sameNameWrongType = currentFields.some(
        (field) => field.name.trim().toLowerCase() === "date modified" && field.type !== "date",
      )
      if (!dateModifiedField) {
        const reason = sameNameWrongType
          ? 'The "Date Modified" field exists, but it is not a Date field.'
          : `Could not find a Date field named "Date Modified" in “${collection.name}”. Check the selected collection and field name.`
        setMessage({
          kind: "error",
          text: `Synced ${posts.length} published post${posts.length === 1 ? "" : "s"} to BlogPagination. Date Modified was not synced: ${reason}`,
        })
        return
      }

      let dateUpdated = 0
      let dateCurrent = 0
      const dateErrors: string[] = []
      const lastCollectionSyncAt = await collection.getPluginData(lastCollectionSyncAtKey)
      for (const item of items) {
        try {
          if (!item.updatedAt) {
            throw new Error(`“${item.slug}” has no updatedAt timestamp.`)
          }

          const legacyItemSyncAt = await item.getPluginData(legacyItemSyncAtKey)
          if (sameTimestamp(legacyItemSyncAt, item.updatedAt)) {
            dateCurrent += 1
            continue
          }

          const dateModifiedValue = item.fieldData[dateModifiedField.id]?.value
          if (sameTimestamp(dateModifiedValue, item.updatedAt)) {
            dateCurrent += 1
            continue
          }
          if (lastCollectionSyncAt && isAtOrBefore(item.updatedAt, lastCollectionSyncAt)) {
            dateCurrent += 1
            continue
          }

          const updatedItem = await item.setAttributes({
            fieldData: {
              [dateModifiedField.id]: { type: "date", value: item.updatedAt },
            },
          })
          if (!updatedItem) throw new Error("Framer could not find the CMS item after updating it.")
          dateUpdated += 1
        } catch (error) {
          dateErrors.push(`${item.slug}: ${errorMessage(error, "Date Modified update failed.")}`)
        }
      }

      // The collection-level watermark avoids interpreting this plugin's own item
      // updates as new edits on the next sync.
      if (dateErrors.length === 0) {
        try {
          const refreshedItems = await collection.getItems()
          const timestamps = refreshedItems
            .map((item) => item.updatedAt ? Date.parse(item.updatedAt) : Number.NaN)
            .filter(Number.isFinite)
          const latestTimestamp = timestamps.length ? Math.max(...timestamps) : null
          if (latestTimestamp !== null) {
            await collection.setPluginData(lastCollectionSyncAtKey, new Date(latestTimestamp).toISOString())
          }
        } catch (error) {
          dateErrors.push(`Could not save the collection sync timestamp: ${errorMessage(error, "Refresh failed.")}`)
        }
      }

      const summary = `BlogPagination JSON synced: ${posts.length} published post${posts.length === 1 ? "" : "s"}. Date Modified changed for ${dateUpdated} CMS item${dateUpdated === 1 ? "" : "s"}; ${dateCurrent} already current${items.length ? ` (${items.length} items checked, including drafts)` : ""}.`
      setMessage(dateErrors.length
        ? { kind: "error", text: `${summary} ${dateErrors.length} item${dateErrors.length === 1 ? "" : "s"} had an error: ${dateErrors.slice(0, 2).join(" ")}${dateErrors.length > 2 ? ` And ${dateErrors.length - 2} more.` : ""}` }
        : { kind: "success", text: summary })
    } catch (error) {
      setMessage({ kind: "error", text: errorMessage(error, "Sync failed. Check your selection and try again.") })
    } finally {
      setSyncing(false)
    }
  }

  return (
    <main>
      <div className="panel-content">
        <header>
          <h1>Blog CMS Sync</h1>
          <p>Copy CMS posts into a Blog custom component list as plain JSON</p>
        </header>

        <label>
          CMS collection
          <select value={collectionId} onChange={(event) => { setCollectionId(event.target.value); setMessage(null) }} disabled={loading || collections.length === 0}>
            {loading && <option value="">Loading collections…</option>}
            {!loading && collections.length === 0 && <option value="">No collections found</option>}
            {collections.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>

        <section aria-labelledby="mapping-heading">
          <h2 id="mapping-heading">Field mapping</h2>
          {(["title", "summary", "slug", "thumbnail"] as MappingKey[]).map((key) => (
            <label key={key}>
              {key[0].toUpperCase() + key.slice(1)}
              <select value={mappings[key]} onChange={(event) => updateMapping(key, event.target.value)} disabled={!collection}>
                <option value="">Choose a field…</option>
                {key === "slug" && <option value="__itemSlug">Framer item slug</option>}
                {fields.map((field) => <option key={field.id} value={field.id}>{field.name} ({field.type})</option>)}
              </select>
            </label>
          ))}
        </section>

        <section className="target" aria-labelledby="target-heading">
          <h2 id="target-heading">Target layer</h2>
          {targetReady
            ? <p className="target-ready">Selected: {target?.name || "BlogPagination"}</p>
            : <p>Select one BlogPagination layer on the canvas. Current selection: {selection.length === 0 ? "none" : `${selection.length} layer${selection.length === 1 ? "" : "s"}`}</p>}
        </section>

        <button className="framer-button-primary" onClick={handleSync} disabled={syncing || loading || !collection}>
          {syncing ? "Syncing…" : "Sync posts"}
        </button>
        {message && <p className={`message ${message.kind}`} role="status">{message.text}</p>}
      </div>

      <footer className="brand-watermark" aria-label="Blog CMS Sync">
        <img src={logoUrl} alt="" />
        <span>Blog CMS Sync</span>
      </footer>
    </main>
  )
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

function sameTimestamp(left: unknown, right: string): boolean {
  if (typeof left === "number") return Number.isFinite(left) && left === Date.parse(right)
  if (typeof left !== "string") return false
  const leftTime = Date.parse(left)
  const rightTime = Date.parse(right)
  return Number.isFinite(leftTime) && leftTime === rightTime
}

function isAtOrBefore(value: string, watermark: string): boolean {
  const valueTime = Date.parse(value)
  const watermarkTime = Date.parse(watermark)
  return Number.isFinite(valueTime) && Number.isFinite(watermarkTime) && valueTime <= watermarkTime
}
