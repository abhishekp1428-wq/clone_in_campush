/// <reference types="vite/client" />

interface ImportMetaEnv {
  /**
   * Origin of the Campus Crush API, e.g. "https://api.example.com". Empty (the
   * default) means the same origin as the app: the dev server proxies /v1 to
   * the local API, and production routes /v1 through the CDN.
   */
  readonly VITE_API_ORIGIN?: string;
  /** Published App Store or TestFlight URL, set only after distribution is verified. */
  readonly VITE_IOS_DISTRIBUTION_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
