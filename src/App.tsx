import {
  framer,
  isComponentInstanceNode,
  isImageAsset,
  type CanvasNode,
  type Collection,
  type Field,
} from "@framer/plugin"
import { useEffect, useMemo, useState } from "react"
import "./App.css"

framer.showUI({ position: "top right", width: 360, height: 560 })

type MappingKey = "title" | "summary" | "slug" | "thumbnail"
type Mappings = Record<MappingKey, string>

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
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null)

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
      setMessage({ kind: "success", text: `Synced ${posts.length} published post${posts.length === 1 ? "" : "s"} to BlogPagination.` })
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
        <img src="/logo.png" alt="" />
        <span>Blog CMS Sync</span>
      </footer>
    </main>
  )
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}
