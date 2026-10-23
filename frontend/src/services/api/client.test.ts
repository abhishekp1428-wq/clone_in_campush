import { afterEach, describe, expect, it, vi } from "vitest";
import { api, onUnauthorized } from "./client";
import { ApiError, describeError } from "./errors";

function jsonResponse(status: number, body: unknown, contentType = "application/json") {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": contentType } });
}

function problem(status: number, code: string, extra: Record<string, unknown> = {}) {
  return jsonResponse(
    status,
    { type: `urn:campus-crush:problem:${code}`, title: `title for ${code}`, status, code, requestId: "req-1", ...extra },
    "application/problem+json",
  );
}

describe("api client", () => {
  afterEach(() => vi.useRealTimers());

  it("sends JSON with cookies and a request id, and parses the response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await api.post<{ ok: boolean }>("/v1/things", { a: 1 }, { idempotencyKey: "k-1" });

    expect(result).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/v1/things");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
    expect(init.body).toBe('{"a":1}');
    const headers = init.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers["Idempotency-Key"]).toBe("k-1");
    expect(headers["X-Request-ID"]).toMatch(/^[a-f0-9]{32}$/);
  });

  it("turns problem responses into ApiError with the stable code and fields", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(problem(422, "validation_failed", { fields: { email: "Invalid" } })));
    const error = await api.post("/v1/x", {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    const apiError = error as ApiError;
    expect(apiError.status).toBe(422);
    expect(apiError.code).toBe("validation_failed");
    expect(apiError.fields).toEqual({ email: "Invalid" });
    expect(apiError.requestId).toBe("req-1");
    expect(apiError.isRetryable).toBe(false);
  });

  it("notifies unauthorized listeners on 401", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(problem(401, "unauthenticated")));
    const listener = vi.fn();
    const stop = onUnauthorized(listener);
    await api.get("/v1/me", { retries: 0 }).catch(() => undefined);
    stop();
    expect(listener).toHaveBeenCalledTimes(1);
    expect((listener.mock.calls[0]?.[0] as ApiError).isUnauthenticated).toBe(true);
  });

  it("reports network failures as retryable network errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const error = (await api.post("/v1/x").catch((e: unknown) => e)) as ApiError;
    expect(error.kind).toBe("network");
    expect(error.code).toBe("network_error");
    expect(error.isRetryable).toBe(true);
    expect(describeError(error)).toMatch(/offline/);
  });

  it("retries GET after a server error, but never a POST without an idempotency key", async () => {
    vi.useFakeTimers();
    const getMock = vi
      .fn()
      .mockResolvedValueOnce(problem(503, "service_unavailable"))
      .mockResolvedValueOnce(jsonResponse(200, { fine: true }));
    vi.stubGlobal("fetch", getMock);
    const pending = api.get<{ fine: boolean }>("/v1/thing");
    await vi.runAllTimersAsync();
    await expect(pending).resolves.toEqual({ fine: true });
    expect(getMock).toHaveBeenCalledTimes(2);

    const postMock = vi.fn().mockResolvedValue(problem(503, "service_unavailable"));
    vi.stubGlobal("fetch", postMock);
    await expect(api.post("/v1/thing", {}, { retries: 3 })).rejects.toBeInstanceOf(ApiError);
    expect(postMock).toHaveBeenCalledTimes(1);
  });

  it("times out slow requests", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
          }),
      ),
    );
    const pending = api.post("/v1/slow", {}, { timeoutMs: 1000 }).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1001);
    const error = (await pending) as ApiError;
    expect(error.kind).toBe("timeout");
  });

  it("reports caller cancellation as aborted", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
          }),
      ),
    );
    const controller = new AbortController();
    const pending = api.get("/v1/x", { signal: controller.signal }).catch((e: unknown) => e);
    controller.abort();
    expect(((await pending) as ApiError).kind).toBe("aborted");
  });

  it("never exposes a raw server body when it isn't a problem document", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>Traceback…</html>", { status: 502 })));
    const error = (await api.post("/v1/x").catch((e: unknown) => e)) as ApiError;
    expect(error.code).toBe("api_unreachable");
    expect(error.message).not.toContain("Traceback");
  });

  it("says the server can't be reached when the API never answered", async () => {
    // What the dev server's proxy sends when nothing listens on :8000, and what
    // a load balancer sends while the API is down: a 5xx that is not ours.
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("Internal Server Error", { status: 500 })));
    const error = (await api.post("/v1/auth/email/start").catch((e: unknown) => e)) as ApiError;
    expect(error.code).toBe("api_unreachable");
    expect(describeError(error)).toMatch(/can't be reached/);
    expect(describeError(error)).not.toMatch(/on our side/);
  });

  it("keeps 'on our side' for a real error the API reported itself", async () => {
    const problem = { type: "about:blank", title: "Internal error.", status: 500, code: "internal_error" };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(problem), {
          status: 500,
          headers: { "Content-Type": "application/problem+json" },
        }),
      ),
    );
    const error = (await api.post("/v1/x").catch((e: unknown) => e)) as ApiError;
    expect(error.code).toBe("internal_error");
    expect(describeError(error)).toMatch(/on our side/);
  });
});
