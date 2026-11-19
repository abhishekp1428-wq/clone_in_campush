import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";
import PAGES from "./src/config/pages.json" with { type: "json" };

const SITE = "https://campuscrush.cc";

/**
 * The face detector inside AWS's liveness package, for the get-ready camera
 * that runs before AWS's check (src/components/signup/liveness/faceDetector.ts).
 * The package's `exports` don't offer it, so this points at the file. Using
 * this copy rather than installing another means one detector in the bundle,
 * the one Amazon's own check uses. vitest.config.ts carries the same alias,
 * and faceDetector.test.ts fails if an upgrade moves the file.
 */
export const AMPLIFY_FACE_DETECTION = fileURLToPath(
  new URL(
    "./node_modules/@aws-amplify/ui-react-liveness/dist/esm/packages/react-liveness/node_modules/@tensorflow-models/face-detection/dist/face-detection.esm.mjs",
    import.meta.url,
  ),
);

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/**
 * After the build, writes one real HTML file per public page.
 *
 * The app draws every page in the browser, so the single file Vite emits
 * carries the landing page's title whatever address was asked for, and no text
 * at all until JavaScript runs. That is fine for a student, who has a browser,
 * and wrong for everything else that reads a page: a search engine that doesn't
 * run scripts, a link preview in a chat app, and the people at Razorpay
 * checking that the refund policy and contact details are published.
 *
 * Each page in src/config/pages.json gets its own file, with its own title,
 * description, canonical address and preview tags, plus a `noscript` summary.
 * The app itself is untouched: the same scripts load, React draws over the
 * summary, and src/lib/pageMeta.ts keeps the tags right as pages change without
 * a reload.
 *
 * This lives in the config rather than a script of its own because the server
 * deploys from a sparse clone that leaves `frontend/scripts/` out: a build step
 * there would have gone missing at the next deploy.
 */
function prerenderPublicPages(): Plugin {
  return {
    name: "campus-crush-prerender",
    apply: "build",
    async closeBundle() {
      const dist = fileURLToPath(new URL("./dist", import.meta.url));
      const template = await readFile(join(dist, "index.html"), "utf8");
      const root = '<div id="root"></div>';
      if (!template.includes(root)) {
        throw new Error("index.html has no empty #root to write the summary into");
      }

      const setMeta = (html: string, attribute: string, name: string, value: string) => {
        const pattern = new RegExp(`(<meta\\s+${attribute}="${name}"\\s+content=")[^"]*(")`, "i");
        if (!pattern.test(html)) {
          throw new Error(`index.html has no ${attribute}="${name}" meta tag to replace`);
        }
        return html.replace(pattern, `$1${escapeHtml(value)}$2`);
      };

      for (const page of PAGES) {
        const url = `${SITE}${page.path}`;
        let html = template.replace(
          /<title>[^<]*<\/title>/i,
          `<title>${escapeHtml(page.title)}</title>`,
        );
        html = setMeta(html, "name", "description", page.description);
        html = setMeta(html, "property", "og:title", page.title);
        html = setMeta(html, "property", "og:description", page.description);
        html = setMeta(html, "property", "og:url", url);
        // Each of these is a page in its own right, so each points at itself.
        html = html.replace("</head>", `  <link rel="canonical" href="${url}" />\n  </head>`);
        // Read by anything that doesn't run the app, replaced the moment it does.
        html = html.replace(
          root,
          `<div id="root"><noscript><h1>${escapeHtml(page.title)}</h1>` +
            `<p>${escapeHtml(page.summary)}</p>` +
            "<p>Campus Crush needs JavaScript. Turn it on, or open " +
            `<a href="${SITE}">campuscrush.cc</a> in another browser.</p></noscript></div>`,
        );

        const file =
          page.path === "/" ? join(dist, "index.html") : join(dist, page.path, "index.html");
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, html, "utf8");
      }
      this.info(`prerendered ${PAGES.length} public pages`);
    },
  };
}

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
    plugins: [react(), prerenderPublicPages()],
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
        "amplify-face-detection": AMPLIFY_FACE_DETECTION,
      },
    },
    server: { proxy },
    preview: { proxy },
    build: {
      rolldownOptions: {
        output: {
          // Long-lived vendor chunks stay cached across app releases.
          //
          // There is deliberately NO group for AWS's Face Liveness component and
          // its face-detection runtime (@aws-amplify, @aws-sdk, @smithy,
          // @tensorflow…). One existed, and it broke the sign-up camera check
          // for everyone: the group moved those packages into a `liveness`
          // chunk, but their own CommonJS dependencies — `long`, which
          // TensorFlow calls at module scope — did not match its test and
          // stayed behind in the lazy chunk that imports it. The two chunks
          // then imported each other, so `long`'s wrapper was still
          // uninitialized while the liveness chunk was evaluating, and the
          // import died with "u is not a function" before the camera ever
          // opened. The group bought nothing anyway: with it gone the first
          // page load is the same four chunks and the same 191,774 bytes,
          // because the lazy `import()` in CameraStep already keeps all of it
          // off the landing page. Measure before adding it back.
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
