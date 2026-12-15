import { fileURLToPath } from "node:url"
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"

const projectRoot = fileURLToPath(new URL(".", import.meta.url))

export default defineConfig({
  root: `${projectRoot}preview`,
  publicDir: `${projectRoot}public`,
  plugins: [react()],
  resolve: {
    alias: [
      {
        find: "@framer/plugin/framer.css",
        replacement: `${projectRoot}node_modules/@framer/plugin/styles/framer.css`,
      },
      {
        find: /^@framer\/plugin$/,
        replacement: `${projectRoot}src/preview-framer.ts`,
      },
    ],
  },
  server: {
    strictPort: true,
  },
})
