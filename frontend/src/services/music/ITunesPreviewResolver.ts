import { getPlayback } from "./SongSearch";

const urls = new Map<string, string>();
const inFlight = new Map<string, Promise<string | null>>();
const retries = new Map<string, number>();

export function resolvePreview(duoId: string, itemId: string): Promise<string | null> {
  const cached = urls.get(itemId);
  if (cached) return Promise.resolve(cached);
  const pending = inFlight.get(itemId);
  if (pending) return pending;
  const request = getPlayback(duoId).then((result) => {
    if (result.itemId !== itemId) return null;
    urls.set(itemId, result.previewUrl);
    return result.previewUrl;
  }).finally(() => inFlight.delete(itemId));
  inFlight.set(itemId, request);
  return request;
}

export function retryPreview(duoId: string, itemId: string): Promise<string | null> {
  const count = retries.get(itemId) ?? 0;
  if (count >= 2) return Promise.resolve(null);
  retries.set(itemId, count + 1);
  urls.delete(itemId);
  return resolvePreview(duoId, itemId);
}

export function clearPreviewResolverCache(): void {
  urls.clear(); inFlight.clear(); retries.clear();
}
