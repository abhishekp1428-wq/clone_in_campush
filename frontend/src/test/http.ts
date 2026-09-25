// Test-only helpers for stubbing the API at the fetch boundary.
import { vi } from "vitest";

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function problemResponse(
  status: number,
  code: string,
  extra: Record<string, unknown> = {},
): Response {
  return new Response(
    JSON.stringify({
      type: `urn:campus-crush:problem:${code}`,
      title: `title for ${code}`,
      status,
      code,
      requestId: "req-test",
      ...extra,
    }),
    { status, headers: { "Content-Type": "application/problem+json" } },
  );
}

type Route = (init: RequestInit) => Response | Promise<Response>;

/**
 * Stubs fetch with one handler per "METHOD /path". Unrouted calls fail the
 * test loudly instead of hanging. Returns the mock to inspect calls.
 */
export function stubApi(routes: Record<string, Route>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const key = `${init.method ?? "GET"} ${new URL(url, "http://localhost").pathname}`;
    const route = routes[key];
    if (!route) throw new Error(`Unexpected API call: ${key}`);
    return route(init);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** The JSON body a stubbed call was made with. */
export function sentBody(init: RequestInit | undefined): unknown {
  return typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
}
