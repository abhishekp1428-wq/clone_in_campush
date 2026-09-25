// PROTOTYPE ONLY: uploaded photos live in this browser's localStorage. A real
// build uploads them to object storage and keeps URLs in the profile instead.
import { isRecord } from "@/lib/parse";
import {
  readStoredJson,
  STORAGE_KEYS,
  tryWriteStoredJson,
  userScopedKeys,
} from "@/services/storage";
import type { PhotoStore } from "./PhotoStore";

const REFERENCE_PREFIX = "local-photo:";

function newId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** Adds every photo id referenced anywhere inside `value` to `into`. */
function collectPhotoIds(value: unknown, into: Set<string>): void {
  if (typeof value === "string") {
    if (value.startsWith(REFERENCE_PREFIX)) into.add(value.slice(REFERENCE_PREFIX.length));
  } else if (Array.isArray(value)) {
    for (const item of value) collectPhotoIds(item, into);
  } else if (isRecord(value)) {
    for (const item of Object.values(value)) collectPhotoIds(item, into);
  }
}

export class LocalPhotoStore implements PhotoStore {
  private photos: Map<string, string> | null = null;
  /** Saved by this page: never pruned, even before a profile refers to them. */
  private readonly savedHere = new Set<string>();

  private all(): Map<string, string> {
    if (!this.photos) {
      const stored = readStoredJson(STORAGE_KEYS.photos);
      const entries = isRecord(stored) ? Object.entries(stored) : [];
      this.photos = new Map(
        entries.filter(
          (entry): entry is [string, string] =>
            typeof entry[1] === "string" && entry[1].startsWith("data:image/"),
        ),
      );
    }
    return this.photos;
  }

  private persist(): boolean {
    return tryWriteStoredJson(STORAGE_KEYS.photos, Object.fromEntries(this.all()));
  }

  save(dataUrl: string): string | null {
    const photos = this.all();
    const id = newId();
    photos.set(id, dataUrl);
    if (!this.persist()) {
      photos.delete(id);
      return null;
    }
    this.savedHere.add(id);
    return REFERENCE_PREFIX + id;
  }

  resolve(src: string): string | undefined {
    if (!src.startsWith(REFERENCE_PREFIX)) return src;
    return this.all().get(src.slice(REFERENCE_PREFIX.length));
  }

  prune(): void {
    const photos = this.all();
    if (photos.size === 0) return;
    const inUse = new Set<string>(this.savedHere);
    collectPhotoIds(readStoredJson(STORAGE_KEYS.confessions), inUse);
    // Every student who used this browser keeps their own photos.
    for (const key of [
      ...userScopedKeys(STORAGE_KEYS.appState),
      ...userScopedKeys(STORAGE_KEYS.onboardingDraft),
    ]) {
      collectPhotoIds(readStoredJson(key), inUse);
    }
    let removed = false;
    for (const id of [...photos.keys()]) {
      if (!inUse.has(id)) {
        photos.delete(id);
        removed = true;
      }
    }
    if (removed) this.persist();
  }
}
