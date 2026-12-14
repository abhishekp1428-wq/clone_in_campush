import { readStoredString, STORAGE_KEYS, writeStoredString } from "@/services/storage";

export type ThemePreference = "plum" | "dark" | "light" | "system";
export type ThemeName = Exclude<ThemePreference, "system">;

const isThemePreference = (value: string | undefined): value is ThemePreference =>
  value === "plum" || value === "dark" || value === "light" || value === "system";

export function readThemePreference(): ThemePreference {
  const saved = readStoredString(STORAGE_KEYS.theme);
  return isThemePreference(saved) ? saved : "plum";
}

export function saveThemePreference(theme: ThemePreference): void {
  writeStoredString(STORAGE_KEYS.theme, theme);
}

function applyResolvedTheme(theme: ThemeName): void {
  document.documentElement.dataset.theme = theme;
  const colors: Record<ThemeName, string> = {
    plum: "#21071C",
    dark: "#101012",
    light: "#FFF8F1",
  };
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute("content", colors[theme]);
}

/** Applies a preference and follows later device changes when it is `system`. */
export function applyThemePreference(theme: ThemePreference): () => void {
  if (theme !== "system") {
    applyResolvedTheme(theme);
    return () => undefined;
  }
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const apply = () => applyResolvedTheme(media.matches ? "dark" : "light");
  apply();
  media.addEventListener("change", apply);
  return () => media.removeEventListener("change", apply);
}
