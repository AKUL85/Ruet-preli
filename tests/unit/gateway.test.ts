import { describe, expect, it, vi } from "vitest";
import { handleRequest } from "../../src/router/gateway";
import { sample } from "../fixtures/events";

describe("HTTP decoding", () => {
  it.each(["", "{", "null", "[]", "true", "123", '"str"', "{}{}"])(
    "rejects malformed or non-object body %j before routing", async (body) => {
      const getByName = vi.fn();
      const response = await handleRequest(new Request("https://night.test/decide", { method: "POST", body }),
        { SESSIONS: { getByName } });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "MALFORMED_JSON" });
      expect(getByName).not.toHaveBeenCalled();
    },
  );

  it("rejects unknown type before routing", async () => {
    const getByName = vi.fn();
    const response = await handleRequest(new Request("https://night.test/decide", {
      method: "POST", body: JSON.stringify({ ...sample("LOGIN"), type: "TYPO" }),
    }), { SESSIONS: { getByName } });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "UNKNOWN_TYPE" });
    expect(getByName).not.toHaveBeenCalled();
  });

  it("keeps an infrastructure exception and stack out of the HTTP body", async () => {
    const response = await handleRequest(new Request("https://night.test/decide", {
      method: "POST", body: JSON.stringify(sample("LOGIN")),
    }), { SESSIONS: { getByName() { throw new Error("internal stack detail"); } } });
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "INTERNAL_ERROR" });
  });
});

it("bounds stalled RPCs from HTTP ingress independently of the session gap clock", async () => {
  vi.useFakeTimers();
  try {
    const start = Date.now();
    const called = Promise.withResolvers<number>();
    const response = handleRequest(new Request("https://night.test/decide", {
      method: "POST", body: JSON.stringify(sample("LOGIN")),
    }), { SESSIONS: { getByName: () => ({
      decide(_event, _payload, replyBy) {
        called.resolve(replyBy);
        return new Promise<Response>(() => {});
      },
    }) } });
    const replyBy = await called.promise;
    expect(replyBy).toBeGreaterThan(start + 1500);
    expect(replyBy).toBeLessThan(start + 8000);
    await vi.advanceTimersByTimeAsync(7999);
    expect((await response).status).toBe(504);
    expect(await (await response).json()).toEqual({ error: "GATEWAY_TIMEOUT" });
  } finally { vi.useRealTimers(); }
});
