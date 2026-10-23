import { afterEach, describe, expect, it, vi } from "vitest";
import { photo } from "@/test/fixtures";
import { jsonResponse, problemResponse, sentBody, stubApi } from "@/test/http";
import { HttpMediaService } from "./HttpMediaService";
import { PhotoUploadError } from "./MediaService";

const ASSET = "0192f5c0-0000-7000-8000-0000000000c1";
const STORE = "https://store.test/campus-crush-media";

const blob = () => new Blob([new Uint8Array(1234)], { type: "image/jpeg" });

const authorised = {
  asset: { id: ASSET, status: "pending_upload", failureCode: null, retryable: false, photo: null },
  upload: {
    url: STORE,
    fields: { key: `uploads/user/${ASSET}/original`, "Content-Type": "image/jpeg", policy: "p" },
    expiresAt: "2026-09-25T12:10:00Z",
  },
};

const state = (status: string, extra: Record<string, unknown> = {}) => ({
  id: ASSET,
  status,
  failureCode: null,
  retryable: status === "failed",
  photo: null,
  ...extra,
});

async function failureOf(promise: Promise<unknown>): Promise<PhotoUploadError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof PhotoUploadError) return error;
    throw error;
  }
  throw new Error("expected the upload to fail");
}

describe("HttpMediaService", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uploads straight to the store, then waits for the processed photo", async () => {
    const ready = photo(ASSET);
    let polls = 0;
    const fetchMock = stubApi({
      "POST /v1/media/uploads": () => jsonResponse(201, authorised),
      "POST /campus-crush-media": () => new Response(null, { status: 204 }),
      [`POST /v1/media/${ASSET}/complete`]: () => jsonResponse(200, state("processing")),
      [`GET /v1/media/${ASSET}`]: () =>
        jsonResponse(200, polls++ === 0 ? state("processing") : state("ready", { photo: ready })),
    });

    await expect(new HttpMediaService().upload(blob())).resolves.toEqual(ready);

    const calls = fetchMock.mock.calls;
    expect(sentBody(calls[0]?.[1])).toEqual({ contentType: "image/jpeg", bytes: 1234 });
    const [storeUrl, storeInit] = calls[1] ?? [];
    expect(storeUrl).toBe(STORE);
    // No cookies to the store; the signed fields first and the file last.
    expect(storeInit?.credentials).toBe("omit");
    const form = storeInit?.body;
    expect(form).toBeInstanceOf(FormData);
    if (!(form instanceof FormData)) return;
    expect([...form.keys()]).toEqual(["key", "Content-Type", "policy", "file"]);
    expect(polls).toBe(2);
  });

  it("says when a photo is for a Campus post", async () => {
    const ready = photo(ASSET);
    const fetchMock = stubApi({
      "POST /v1/media/uploads": () => jsonResponse(201, authorised),
      "POST /campus-crush-media": () => new Response(null, { status: 204 }),
      [`POST /v1/media/${ASSET}/complete`]: () =>
        jsonResponse(200, state("ready", { photo: ready })),
    });

    await expect(
      new HttpMediaService().upload(blob(), undefined, "campus_post"),
    ).resolves.toEqual(ready);
    expect(sentBody(fetchMock.mock.calls[0]?.[1])).toEqual({
      contentType: "image/jpeg",
      bytes: 1234,
      purpose: "campus_post",
    });
  });

  it("reports a photo the server refused, with its reason", async () => {
    stubApi({
      "POST /v1/media/uploads": () => jsonResponse(201, authorised),
      "POST /campus-crush-media": () => new Response(null, { status: 204 }),
      [`POST /v1/media/${ASSET}/complete`]: () => jsonResponse(200, state("processing")),
      [`GET /v1/media/${ASSET}`]: () =>
        jsonResponse(200, state("rejected", { failureCode: "not_allowed" })),
    });
    const failure = await failureOf(new HttpMediaService().upload(blob()));
    expect([failure.reason, failure.code]).toEqual(["rejected", "not_allowed"]);
  });

  it("hands back a failed photo so it can be retried", async () => {
    stubApi({
      "POST /v1/media/uploads": () => jsonResponse(201, authorised),
      "POST /campus-crush-media": () => new Response(null, { status: 204 }),
      [`POST /v1/media/${ASSET}/complete`]: () =>
        jsonResponse(200, state("failed", { failureCode: "processing_failed" })),
    });
    const failure = await failureOf(new HttpMediaService().upload(blob()));
    expect([failure.reason, failure.assetId]).toEqual(["failed", ASSET]);

    const ready = photo(ASSET);
    stubApi({
      [`POST /v1/media/${ASSET}/retry`]: () => jsonResponse(200, state("processing")),
      [`GET /v1/media/${ASSET}`]: () => jsonResponse(200, state("ready", { photo: ready })),
    });
    await expect(new HttpMediaService().retry(ASSET)).resolves.toEqual(ready);
  });

  it("asks for the photo again when its original is gone", async () => {
    stubApi({
      [`POST /v1/media/${ASSET}/retry`]: () => problemResponse(409, "upload_again"),
    });
    const failure = await failureOf(new HttpMediaService().retry(ASSET));
    expect([failure.reason, failure.code]).toEqual(["rejected", "upload_again"]);
  });

  it("cleans up when the file never reaches the store", async () => {
    const discarded = vi.fn(() => new Response(null, { status: 204 }));
    stubApi({
      "POST /v1/media/uploads": () => jsonResponse(201, authorised),
      "POST /campus-crush-media": () => new Response("<Error/>", { status: 403 }),
      [`DELETE /v1/media/${ASSET}`]: discarded,
    });
    const failure = await failureOf(new HttpMediaService().upload(blob()));
    expect([failure.reason, failure.code]).toEqual(["upload", "store_403"]);
    await vi.waitFor(() => expect(discarded).toHaveBeenCalledOnce());
  });

  it("maps the daily limit and the size limit", async () => {
    stubApi({
      "POST /v1/media/uploads": () => problemResponse(429, "rate_limited", { retryAfter: 60 }),
    });
    expect((await failureOf(new HttpMediaService().upload(blob()))).reason).toBe("limit");

    stubApi({ "POST /v1/media/uploads": () => problemResponse(422, "photo_too_large") });
    const tooBig = await failureOf(new HttpMediaService().upload(blob()));
    expect([tooBig.reason, tooBig.code]).toEqual(["rejected", "too_large"]);
  });

  it("reads and saves the profile's photos in order", async () => {
    const photos = [photo("a"), photo("b")];
    const fetchMock = stubApi({
      "GET /v1/profile/me/photos": () => jsonResponse(200, { photos, minimum: 2, maximum: 6 }),
      "PUT /v1/profile/me/photos": () =>
        jsonResponse(200, { photos: [photos[1], photos[0]], minimum: 2, maximum: 6 }),
    });
    const service = new HttpMediaService();
    await expect(service.getProfilePhotos()).resolves.toEqual(photos);
    await expect(service.setProfilePhotos(["b", "a"])).resolves.toEqual([photos[1], photos[0]]);
    expect(sentBody(fetchMock.mock.calls[1]?.[1])).toEqual({ assetIds: ["b", "a"] });
  });
});
