import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, createClient } from "../src/api/client";
import { envelope, stubFetch } from "./helpers";

afterEach(() => {
  vi.unstubAllGlobals();
});

function make(token: string | null = null) {
  const onUnauthorized = vi.fn();
  const client = createClient({ baseUrl: "http://api.test", getToken: () => token, onUnauthorized });
  return { client, onUnauthorized };
}

describe("api client", () => {
  it("resolves a 200 envelope to its data", async () => {
    stubFetch({ status: 200, body: envelope(200, "Orders loaded.", { items: [], total: 0 }) });
    const { client } = make();
    await expect(client.get("/api/orders")).resolves.toEqual({ items: [], total: 0 });
  });

  it("throws ApiError with the code and info text on a 409", async () => {
    stubFetch({ status: 409, body: envelope(409, "Cannot move from Pending to Completed.") });
    const { client } = make();
    const err = await client.patch("/api/orders/ORD-1001", { status: "Completed" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe(409);
    expect((err as ApiError).message).toBe("Cannot move from Pending to Completed.");
  });

  it("calls onUnauthorized once and throws on a 401", async () => {
    stubFetch({ status: 401, body: envelope(401, "Please sign in.") });
    const { client, onUnauthorized } = make("t");
    const err = await client.get("/api/orders").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe(401);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("throws ApiError(0) when the network fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const { client } = make();
    const err = await client.get("/api/orders").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe(0);
    expect((err as ApiError).message).toBe("Could not reach the server.");
  });

  it("throws ApiError with the status when the body cannot be parsed", async () => {
    stubFetch({ status: 502, text: "<html>Bad gateway</html>" });
    const { client } = make();
    const err = await client.get("/api/orders").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe(502);
    expect((err as ApiError).message).toBe("Unexpected response from the server.");
  });

  it("treats an unparseable 200 body as an unexpected response", async () => {
    stubFetch({ status: 200, text: "not json" });
    const { client } = make();
    await expect(client.get("/api/orders")).rejects.toMatchObject({
      code: 200,
      message: "Unexpected response from the server.",
    });
  });

  it("sends the token as a Bearer Authorization header", async () => {
    const fetchMock = stubFetch({ status: 200, body: envelope(200, "ok", {}) });
    const { client } = make("abc.def");
    await client.get("/api/orders");
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer abc.def");
  });

  it("sends no Authorization header when there is no token", async () => {
    const fetchMock = stubFetch({ status: 200, body: envelope(200, "ok", {}) });
    const { client } = make(null);
    await client.get("/api/orders");
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("skips undefined query params and encodes the rest", async () => {
    const fetchMock = stubFetch({ status: 200, body: envelope(200, "ok", {}) });
    const { client } = make();
    await client.get("/api/orders", { q: "a b&c=d", status: undefined, page: 2 });
    expect(fetchMock.mock.calls[0]?.[0]).toBe("http://api.test/api/orders?q=a%20b%26c%3Dd&page=2");
  });

  it("adds no query string when every param is undefined", async () => {
    const fetchMock = stubFetch({ status: 200, body: envelope(200, "ok", {}) });
    const { client } = make();
    await client.get("/api/orders", { status: undefined });
    expect(fetchMock.mock.calls[0]?.[0]).toBe("http://api.test/api/orders");
  });

  it("sends Content-Type and a JSON body only when there is a body", async () => {
    const fetchMock = stubFetch(
      { status: 201, body: envelope(201, "Order created.", { id: "ORD-1001" }) },
      { status: 200, body: envelope(200, "ok", {}) },
    );
    const { client } = make();
    await client.post("/api/orders", { product: "Hinge" });
    await client.get("/api/orders");
    const post = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const get = fetchMock.mock.calls[1]?.[1] as RequestInit;
    expect(post.method).toBe("POST");
    expect(post.body).toBe(JSON.stringify({ product: "Hinge" }));
    expect((post.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
    expect(get.body).toBeUndefined();
    expect((get.headers as Record<string, string>)["Content-Type"]).toBeUndefined();
  });

  describe("request id", () => {
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    const headersOf = (fetchMock: ReturnType<typeof stubFetch>, call: number) =>
      (fetchMock.mock.calls[call]?.[1] as RequestInit).headers as Record<string, string>;

    it("sends a fresh X-Request-Id on GET, POST and PATCH", async () => {
      const fetchMock = stubFetch(
        { status: 200, body: envelope(200, "ok", {}) },
        { status: 201, body: envelope(201, "made", {}) },
        { status: 200, body: envelope(200, "ok", {}) },
      );
      const { client } = make();
      await client.get("/api/orders");
      await client.post("/api/orders", { product: "Hinge" });
      await client.patch("/api/orders/ORD-1001", { status: "In Progress" });
      const ids = [0, 1, 2].map((i) => headersOf(fetchMock, i)["X-Request-Id"]);
      for (const id of ids) expect(id).toMatch(UUID);
      expect(new Set(ids).size).toBe(3);
    });

    it("sends the header with the token and without one (sign-in)", async () => {
      const fetchMock = stubFetch(
        { status: 200, body: envelope(200, "ok", {}) },
        { status: 200, body: envelope(200, "ok", {}) },
      );
      await make(null).client.post("/api/auth/login", { email: "a@b.c", password: "x" });
      await make("abc.def").client.get("/api/orders");
      expect(headersOf(fetchMock, 0)["X-Request-Id"]).toMatch(UUID);
      expect(headersOf(fetchMock, 1)["X-Request-Id"]).toMatch(UUID);
    });

    it("keeps the request body plain: no id in the body or the URL", async () => {
      const fetchMock = stubFetch({ status: 201, body: envelope(201, "made", {}) });
      await make().client.post("/api/orders", { product: "Hinge" });
      const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
      expect(init.body).toBe(JSON.stringify({ product: "Hinge" }));
      expect(fetchMock.mock.calls[0]?.[0]).toBe("http://api.test/api/orders");
    });

    it("puts the envelope guid on the ApiError", async () => {
      const guid = "3f2b8c1e-5d4a-4e7b-9a60-1c2d3e4f5a6b";
      stubFetch({ status: 409, body: { ...envelope(409, "Already In Progress."), guid } });
      const err = await make().client.patch("/api/orders/ORD-1", { status: "In Progress" }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).guid).toBe(guid);
      expect((err as ApiError).message).toBe("Already In Progress.");
    });

    it("keeps the guid on a 401 and still signs out", async () => {
      const guid = "3f2b8c1e-5d4a-4e7b-9a60-1c2d3e4f5a6b";
      stubFetch({ status: 401, body: { ...envelope(401, "Please sign in."), guid } });
      const { client, onUnauthorized } = make("t");
      const err = await client.get("/api/orders").catch((e: unknown) => e);
      expect((err as ApiError).guid).toBe(guid);
      expect(onUnauthorized).toHaveBeenCalledTimes(1);
    });

    it("falls back to the X-Request-Id response header when the body is not an envelope", async () => {
      const guid = "3f2b8c1e-5d4a-4e7b-9a60-1c2d3e4f5a6b";
      stubFetch({ status: 502, text: "<html>Bad gateway</html>", headers: { "X-Request-Id": guid } });
      const err = await make().client.get("/api/orders").catch((e: unknown) => e);
      expect((err as ApiError).guid).toBe(guid);
      expect((err as ApiError).message).toBe("Unexpected response from the server.");
    });

    it("falls back to the id it sent when the response carries none", async () => {
      const fetchMock = stubFetch({ status: 502, text: "<html>Bad gateway</html>" });
      const err = await make().client.get("/api/orders").catch((e: unknown) => e);
      expect((err as ApiError).guid).toBe(headersOf(fetchMock, 0)["X-Request-Id"]);
    });

    it("quotes the id it sent when the network fails", async () => {
      const fetchMock = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
      vi.stubGlobal("fetch", fetchMock);
      const err = await make().client.get("/api/orders").catch((e: unknown) => e);
      expect((err as ApiError).code).toBe(0);
      expect((err as ApiError).guid).toBe(headersOf(fetchMock, 0)["X-Request-Id"]);
    });

    it("does not trust an envelope whose code disagrees with the HTTP status", async () => {
      stubFetch({ status: 500, body: envelope(200, "All fine.", {}) });
      const err = await make().client.get("/api/orders").catch((e: unknown) => e);
      expect((err as ApiError).code).toBe(500);
      expect((err as ApiError).message).toBe("Unexpected response from the server.");
    });

    it.each([
      ["no guid", { code: 200, info: "ok", data: {} }],
      ["an empty guid", { guid: "", code: 200, info: "ok", data: {} }],
      ["a very long guid", { guid: "x".repeat(129), code: 200, info: "ok", data: {} }],
      ["a non-string guid", { guid: 7, code: 200, info: "ok", data: {} }],
      ["a non-numeric code", { guid: "g", code: "200", info: "ok", data: {} }],
      ["a non-string info", { guid: "g", code: 200, info: null, data: {} }],
    ])("treats a body with %s as an unexpected response", async (_name, body) => {
      stubFetch({ status: 200, body });
      await expect(make().client.get("/api/orders")).rejects.toMatchObject({
        code: 200,
        message: "Unexpected response from the server.",
      });
    });
  });
});
