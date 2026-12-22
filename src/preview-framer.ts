const previewNode = {
  componentName: "BlogPagination",
  name: "BlogPagination",
  setAttributes: async () => previewNode,
}

const fields = [
  { id: "title", name: "Title", type: "string" },
  { id: "summary", name: "Summary", type: "string" },
  { id: "thumbnail", name: "Thumbnail", type: "image" },
  { id: "date-modified", name: "Date Modified", type: "date" },
]

const pluginData = new Map<string, string>()
const samplePost = {
  id: "post-1",
  slug: "household-administration",
  draft: false,
  updatedAt: "2026-12-14T10:30:00.000Z",
  fieldData: {
    title: { type: "string", value: "Private Household Administration" },
    summary: { type: "string", value: "A sample post for the local plugin UI preview." },
    thumbnail: { type: "image", value: { url: "https://placehold.co/640x360" } },
  },
  getPluginData: async (key: string) => pluginData.get(key) ?? null,
  setPluginData: async (key: string, value: string | null) => {
    if (value === null) pluginData.delete(key)
    else pluginData.set(key, value)
  },
  setAttributes: async ({ fieldData }: { fieldData?: Record<string, { type: string; value: string }> }) => {
    if (fieldData) Object.assign(samplePost.fieldData, fieldData)
    samplePost.updatedAt = "2026-12-14T10:30:01.000Z"
    return samplePost
  },
}

const collection = {
  id: "preview-blog",
  name: "Blog (preview)",
  getFields: async () => fields,
  getItems: async () => [samplePost],
}

export const framer = {
  showUI: () => undefined,
  getCollections: async () => [collection],
  subscribeToSelection: (callback: (nodes: unknown[]) => void) => {
    queueMicrotask(() => callback([previewNode]))
    return () => undefined
  },
}

export const isComponentInstanceNode = (node: unknown): boolean => node === previewNode
export const isImageAsset = (value: unknown): value is { url: string } =>
  Boolean(value && typeof value === "object" && "url" in value && typeof value.url === "string")
