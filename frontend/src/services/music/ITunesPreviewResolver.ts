import { getPlayback } from "./SongSearch";

type Preview = { previewUrl: string; durationMs: number };
const urls = new Map<string, Preview>();
const inFlight = new Map<string, Promise<Preview | null>>();
const retries = new Map<string, number>();

export function resolvePreview(duoId: string, itemId: string): Promise<Preview | null> {
  const cached = urls.get(itemId);
  if (cached) return Promise.resolve(cached);
  const pending = inFlight.get(itemId);
  if (pending) return pending;
  const request = getPlayback(duoId).then((result) => {
    if (result.itemId !== itemId) return null;
    const preview = { previewUrl: result.previewUrl, durationMs: result.durationMs };
    urls.set(itemId, preview);
    return preview;
  }).finally(() => inFlight.delete(itemId));
  inFlight.set(itemId, request);
  return request;
}

export function retryPreview(duoId: string, itemId: string): Promise<Preview | null> {
  const count = retries.get(itemId) ?? 0;
  if (count >= 2) return Promise.resolve(null);
  retries.set(itemId, count + 1);
  urls.delete(itemId);
  return resolvePreview(duoId, itemId);
}

export function clearPreviewResolverCache(): void {
  urls.clear(); inFlight.clear(); retries.clear();
}
