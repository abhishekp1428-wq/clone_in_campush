import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, problemResponse, sentBody, stubApi } from "@/test/http";
import { HttpDuoService, toAfterDark } from "./HttpDuoService";

const DUO = "0b7c2d1e-9f8a-4c6b-8d5e-3a2b1c0d9e8f";

describe("HttpDuoService: After dark", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads both switches as the viewer sees them", () => {
    expect(toAfterDark({ mine: false, theirs: true })).toEqual({ mine: false, theirs: true });
  });

  it("saves the viewer's own switch and answers with both", async () => {
    const fetchMock = stubApi({
      [`PUT /v1/duos/${DUO}/after-dark`]: () => jsonResponse(200, { mine: true, theirs: true }),
    });
    expect(await new HttpDuoService().setAfterDark(DUO, true)).toEqual({ mine: true, theirs: true });
    expect(sentBody(fetchMock.mock.calls[0]?.[1])).toEqual({ on: true });
  });

  it("passes the server's refusal on", async () => {
    stubApi({
      [`PUT /v1/duos/${DUO}/after-dark`]: () => problemResponse(410, "duo_ended"),
    });
    await expect(new HttpDuoService().setAfterDark(DUO, true)).rejects.toMatchObject({ status: 410 });
  });
});
