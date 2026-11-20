// @ts-check
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import pluginReact from "eslint-plugin-react";
import pluginReactHooks from "eslint-plugin-react-hooks";
import pluginReactRefresh from "eslint-plugin-react-refresh";
import pluginUnusedImports from "eslint-plugin-unused-imports";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig([
  // android/ is the native project: its only JavaScript is what Gradle copies in
  // from Capacitor. native-shell/ is written by scripts/android.mjs.
  globalIgnores(["dist", "node_modules", "android", "native-shell"]),
  {
    files: ["src/**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      pluginReact.configs.flat.recommended,
      pluginReact.configs.flat["jsx-runtime"],
      // Version 7 keeps its flat-config presets under `configs.flat`.
      pluginReactHooks.configs.flat["recommended-latest"],
      pluginReactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    settings: {
      react: { version: "detect" },
    },
    plugins: {
      "unused-imports": pluginUnusedImports,
    },
    rules: {
      // Props are typed by TypeScript.
      "react/prop-types": "off",
      // Apostrophes and quotes in copy render fine; still catch stray > and }.
      "react/no-unescaped-entities": ["error", { forbid: [">", "}"] }],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-explicit-any": "error",
      // Version 7 of react-hooks adds checks written for the React Compiler,
      // which this app doesn't use. These five flag long-standing, working
      // patterns (state set in an effect, a ref read while rendering, a DOM
      // node held in state, Date.now() in render, hand-written memoization)
      // across dozens of screens; rewriting them is its own piece of work, not
      // a side effect of a version bump. Every other v7 check stays on.
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/refs": "off",
      "react-hooks/immutability": "off",
      "react-hooks/purity": "off",
      "react-hooks/preserve-manual-memoization": "off",
      // unused-imports reports (and auto-fixes) what no-unused-vars would.
      "@typescript-eslint/no-unused-vars": "off",
      "unused-imports/no-unused-imports": "error",
      "unused-imports/no-unused-vars": [
        "error",
        {
          vars: "all",
          varsIgnorePattern: "^_",
          args: "after-used",
          argsIgnorePattern: "^_",
        },
      ],
    },
  },
  {
    files: ["*.config.{js,ts}"],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: {
      globals: globals.node,
    },
  },
]);
