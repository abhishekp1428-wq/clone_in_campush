// Real photos for the browser tests, drawn by the browser itself (a canvas
// encoded as JPEG), so no image files need to live in the repository.
import { expect, type Page } from "@playwright/test";

export interface PhotoPayload {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

/** A 900×1200 JPEG in a colour picked by `hue`, as a file the picker can take. */
export async function photoFile(page: Page, hue: number, name = `photo-${hue}.jpg`): Promise<PhotoPayload> {
  const dataUrl = await page.evaluate((h) => {
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 1200;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no 2d canvas");
    const gradient = context.createLinearGradient(0, 0, 900, 1200);
    gradient.addColorStop(0, `hsl(${h} 70% 70%)`);
    gradient.addColorStop(1, `hsl(${(h + 60) % 360} 60% 40%)`);
    context.fillStyle = gradient;
    context.fillRect(0, 0, 900, 1200);
    return canvas.toDataURL("image/jpeg", 0.9);
  }, hue);
  return {
    name,
    mimeType: "image/jpeg",
    buffer: Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"),
  };
}

/** A file that says it's a JPEG but isn't an image at all. */
export function notAPhoto(): PhotoPayload {
  return { name: "notes.jpg", mimeType: "image/jpeg", buffer: Buffer.from("just some text, honest") };
}

/** Picks files in the photo grid (the hidden input behind "Upload"). */
export async function pickPhotos(page: Page, files: PhotoPayload[]): Promise<void> {
  await page.getByTestId("photo-input").setInputFiles(files);
}

/** The grid's photos, in order, as the ids in their storage URLs. */
export async function gridPhotoIds(page: Page): Promise<string[]> {
  const sources = await page.getByRole("img", { name: /^Photo \d+$/ }).evaluateAll((images) =>
    images.map((image) => (image as HTMLImageElement).src),
  );
  return sources.map(photoIdOf);
}

/** The asset id in a signed photo URL (…/media/<id>/large.jpg?X-Amz-…). */
export function photoIdOf(url: string): string {
  const match = /\/media\/([0-9a-f-]{36})\/(large|small)\.jpg\?/.exec(url);
  if (!match?.[1]) throw new Error(`not a processed photo URL: ${url}`);
  return match[1];
}

/** Waits until the grid shows `count` processed photos. */
export async function expectGridPhotos(page: Page, count: number): Promise<void> {
  await expect(page.getByRole("img", { name: /^Photo \d+$/ })).toHaveCount(count, { timeout: 30_000 });
  await expect(page.getByRole("status", { name: "Adding photo" })).toHaveCount(0);
}

/**
 * Gives the signed-in student `count` processed profile photos through the API,
 * exactly as the app uploads them (authorise, POST to the store, complete, wait,
 * then set the profile's photos). For specs about something else.
 */
export async function giveProfilePhotos(page: Page, count: number): Promise<string[]> {
  return page.evaluate(async (wanted) => {
    interface Asset {
      id: string;
      status: string;
    }
    interface Authorisation {
      asset: Asset;
      upload: { url: string; fields: Record<string, string> };
    }
    const json = { "Content-Type": "application/json" };
    const ids: string[] = [];
    for (let i = 0; i < wanted; i++) {
      const canvas = document.createElement("canvas");
      canvas.width = 600;
      canvas.height = 800;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("no 2d canvas");
      context.fillStyle = `hsl(${(i * 97) % 360} 60% 60%)`;
      context.fillRect(0, 0, 600, 800);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.9),
      );
      if (!blob) throw new Error("canvas gave no JPEG");
      const authorised = (await (
        await fetch("/v1/media/uploads", {
          method: "POST",
          credentials: "include",
          headers: json,
          body: JSON.stringify({ contentType: "image/jpeg", bytes: blob.size }),
        })
      ).json()) as Authorisation;
      const form = new FormData();
      for (const [name, value] of Object.entries(authorised.upload.fields)) form.append(name, value);
      form.append("file", blob);
      const stored = await fetch(authorised.upload.url, { method: "POST", body: form });
      if (!stored.ok) throw new Error(`store refused the upload: ${stored.status}`);
      const id = authorised.asset.id;
      await fetch(`/v1/media/${id}/complete`, { method: "POST", credentials: "include" });
      for (let poll = 0; ; poll++) {
        const state = (await (await fetch(`/v1/media/${id}`, { credentials: "include" })).json()) as Asset;
        if (state.status === "ready") break;
        if (state.status !== "processing" || poll > 60) throw new Error(`photo ${state.status}`);
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      ids.push(id);
    }
    const saved = await fetch("/v1/profile/me/photos", {
      method: "PUT",
      credentials: "include",
      headers: json,
      body: JSON.stringify({ assetIds: ids }),
    });
    if (!saved.ok) throw new Error(`setting the photos failed: ${saved.status}`);
    return ids;
  }, count);
}
