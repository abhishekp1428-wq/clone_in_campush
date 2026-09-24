import { createRoot } from "react-dom/client";
import { App } from "@/app/App";
import { photoStore } from "@/services";
import "@/index.css";

const container = document.getElementById("root");
if (!container) throw new Error("index.html is missing the #root element.");

createRoot(container).render(<App />);

// Once the app is up, drop uploaded photos that no saved profile or draft uses
// any more (removed, or replaced before saving).
const prunePhotos = () => photoStore.prune();
if (typeof window.requestIdleCallback === "function") {
  window.requestIdleCallback(prunePhotos, { timeout: 5000 });
} else {
  window.setTimeout(prunePhotos, 2000);
}
