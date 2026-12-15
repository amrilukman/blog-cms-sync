import React from "react"
import ReactDOM from "react-dom/client"
import { App } from "../src/App"
import "./preview.css"

const root = document.getElementById("root")
if (!root) throw new Error("Preview root element not found")

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <div className="preview-frame">
      <div className="preview-note">Local UI preview · mock Framer data</div>
      <App />
    </div>
  </React.StrictMode>,
)
