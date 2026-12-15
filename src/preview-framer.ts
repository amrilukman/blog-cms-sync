const previewNode = {
  componentName: "BlogPagination",
  name: "BlogPagination",
  setAttributes: async () => previewNode,
}

const fields = [
  { id: "title", name: "Title", type: "string" },
  { id: "summary", name: "Summary", type: "string" },
  { id: "thumbnail", name: "Thumbnail", type: "image" },
]

const samplePosts = [
  {
    id: "post-1",
    slug: "household-administration",
    draft: false,
    fieldData: {
      title: { type: "string", value: "Private Household Administration" },
      summary: { type: "string", value: "A sample post for the local plugin UI preview." },
      thumbnail: { type: "image", value: { url: "https://placehold.co/640x360" } },
    },
  },
]

const collection = {
  id: "preview-blog",
  name: "Blog (preview)",
  getFields: async () => fields,
  getItems: async () => samplePosts,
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
