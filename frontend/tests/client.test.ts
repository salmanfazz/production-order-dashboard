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
});
