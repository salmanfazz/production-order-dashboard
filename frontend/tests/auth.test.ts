import { createPinia, setActivePinia } from "pinia";
import { createMemoryHistory } from "vue-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api";
import { createAppRouter } from "../src/router";
import { bindSession } from "../src/session";
import { useOrdersStore } from "../src/stores/orders";
import { EXPIRES_KEY, TOKEN_KEY, USER_KEY, useAuthStore } from "../src/stores/auth";
import { envelope, stubFetch } from "./helpers";

const USER = { email: "manager@example.com", role: "manager" };
const FUTURE = new Date(Date.now() + 8 * 3600 * 1000).toISOString();
const PAST = new Date(Date.now() - 1000).toISOString();

function loginReply(expiresAt = FUTURE) {
  return { status: 200, body: envelope(200, "Signed in.", { token: "tok-1", expiresAt, user: USER }) };
}

beforeEach(() => {
  sessionStorage.clear();
  setActivePinia(createPinia());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("auth store", () => {
  it("login keeps the token in memory and in sessionStorage", async () => {
    const fetchMock = stubFetch(loginReply());
    const auth = useAuthStore();
    await auth.login("manager@example.com", "demo-password-123");

    expect(auth.token).toBe("tok-1");
    expect(auth.user).toEqual(USER);
    expect(auth.isAuthenticated).toBe(true);
    expect(sessionStorage.getItem(TOKEN_KEY)).toBe("tok-1");
    expect(sessionStorage.getItem(EXPIRES_KEY)).toBe(FUTURE);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/auth\/login$/);
    expect(init.body).toBe(JSON.stringify({ email: "manager@example.com", password: "demo-password-123" }));
  });

  it("a failed login leaves the store signed out and storage empty", async () => {
    stubFetch({ status: 401, body: envelope(401, "Invalid email or password.") });
    const auth = useAuthStore();
    await expect(auth.login("a@b.co", "wrong")).rejects.toMatchObject({ code: 401 });
    expect(auth.isAuthenticated).toBe(false);
    expect(sessionStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it("logout clears memory and sessionStorage", async () => {
    stubFetch(loginReply());
    const auth = useAuthStore();
    await auth.login("manager@example.com", "demo-password-123");
    auth.logout();

    expect(auth.token).toBeNull();
    expect(auth.user).toBeNull();
    expect(auth.isAuthenticated).toBe(false);
    expect(sessionStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(sessionStorage.getItem(EXPIRES_KEY)).toBeNull();
    expect(sessionStorage.getItem(USER_KEY)).toBeNull();
  });

  it("restores a stored session that has not expired", () => {
    sessionStorage.setItem(TOKEN_KEY, "tok-stored");
    sessionStorage.setItem(EXPIRES_KEY, FUTURE);
    sessionStorage.setItem(USER_KEY, JSON.stringify(USER));
    const auth = useAuthStore();
    expect(auth.token).toBe("tok-stored");
    expect(auth.user).toEqual(USER);
    expect(auth.isAuthenticated).toBe(true);
  });

  it("ignores and clears an expired stored session", () => {
    sessionStorage.setItem(TOKEN_KEY, "tok-old");
    sessionStorage.setItem(EXPIRES_KEY, PAST);
    sessionStorage.setItem(USER_KEY, JSON.stringify(USER));
    const auth = useAuthStore();
    expect(auth.isAuthenticated).toBe(false);
    expect(sessionStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it("a 401 from a later call logs out and moves the router to /login", async () => {
    stubFetch(loginReply(), { status: 401, body: envelope(401, "Please sign in.") });
    const router = createAppRouter(createMemoryHistory());
    bindSession(router);
    const auth = useAuthStore();
    await auth.login("manager@example.com", "demo-password-123");
    await router.push("/");
    expect(router.currentRoute.value.path).toBe("/");

    await expect(api.get("/api/orders")).rejects.toMatchObject({ code: 401 });
    await router.isReady();
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/login"));
    expect(auth.isAuthenticated).toBe(false);
    expect(sessionStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it("a 401 also clears the orders store so the next login starts clean", async () => {
    stubFetch(loginReply(), { status: 401, body: envelope(401, "Please sign in.") });
    const router = createAppRouter(createMemoryHistory());
    bindSession(router);
    await useAuthStore().login("manager@example.com", "demo-password-123");
    const orders = useOrdersStore();
    orders.total = 5;
    orders.selectedId = "ORD-1001";

    await expect(api.get("/api/orders")).rejects.toMatchObject({ code: 401 });
    expect(orders.total).toBe(0);
    expect(orders.selectedId).toBeNull();
  });

  it("sends the stored token with later calls", async () => {
    const fetchMock = stubFetch(loginReply(), { status: 200, body: envelope(200, "ok", {}) });
    bindSession(createAppRouter(createMemoryHistory()));
    const auth = useAuthStore();
    await auth.login("manager@example.com", "demo-password-123");
    await api.get("/api/orders");
    const init = fetchMock.mock.calls[1]?.[1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok-1");
  });
});
