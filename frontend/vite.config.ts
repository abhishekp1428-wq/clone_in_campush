import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  // In development the API is reached through this proxy, so the browser talks
  // to one origin and the session cookie stays first-party (same as production,
  // where the CDN routes /v1 to the API).
  const apiTarget = env.DEV_API_TARGET || "http://127.0.0.1:8000";
  const proxy = {
    // `ws`: the realtime connection (/v1/realtime) is a WebSocket upgrade.
    "/v1": { target: apiTarget, changeOrigin: false, ws: true },
    "/health": { target: apiTarget, changeOrigin: false },
  };

  return {
    plugins: [react()],
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },
    server: { proxy },
    preview: { proxy },
    build: {
      rolldownOptions: {
        output: {
          // Long-lived vendor chunks stay cached across app releases.
          codeSplitting: {
            groups: [
              {
                // AWS's Face Liveness component and its face-detection runtime:
                // only the sign-up camera step loads them (see CameraStep).
                name: "liveness",
                test: /node_modules[\\/](@aws-amplify|aws-amplify|@aws-sdk|@aws-crypto|@smithy|@tensorflow|@mediapipe)[\\/]/,
                priority: 30,
                // Don't pull helpers they share with the app (tslib, uuid…) in here:
                // that would make every page depend on this chunk.
                includeDependenciesRecursively: false,
              },
              {
                name: "react",
                test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom|@remix-run)[\\/]/,
                priority: 20,
              },
              {
                // Libraries only the app uses (toasts, confetti), kept out of
                // what the landing page downloads.
                name: "app-vendor",
                test: /node_modules[\\/](@radix-ui|canvas-confetti)[\\/]/,
                priority: 15,
              },
              {
                // Libraries the first page load needs. Libraries reached only
                // through lazy imports stay with the lazy chunk that uses them.
                name: "vendor",
                test: /node_modules[\\/]/,
                tags: ["$initial"],
                priority: 10,
              },
            ],
          },
        },
      },
    },
  };
});
