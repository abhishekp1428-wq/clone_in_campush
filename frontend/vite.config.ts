import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  // In development the API is reached through this proxy, so the browser talks
  // to one origin and the session cookie stays first-party (same as production,
  // where the CDN routes /v1 to the API).
  const apiTarget = env.DEV_API_TARGET || "http://localhost:8000";
  const proxy = {
    "/v1": { target: apiTarget, changeOrigin: false },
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
                name: "vendor",
                test: /node_modules[\\/]/,
                priority: 10,
              },
            ],
          },
        },
      },
    },
  };
});
