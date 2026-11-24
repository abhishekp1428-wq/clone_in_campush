import { createRoot } from "react-dom/client";
import { App } from "@/app/App";
import "@/lib/installPrompt";
import { followReducedMotion } from "@/lib/reducedMotion";
import "@/index.css";

const container = document.getElementById("root");
if (!container) throw new Error("index.html is missing the #root element.");

// index.html found this browser older than the build supports, and is already
// saying so. Mounting anyway would half-work at best.
const tooOld = (window as { __campusCrushTooOld?: boolean }).__campusCrushTooOld === true;
if (!tooOld) {
  // Before anything animates: Android's "Remove animations" counts as reduced motion.
  followReducedMotion();
  createRoot(container).render(<App />);
}
