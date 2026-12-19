import { createPinia, setActivePinia } from "pinia";
import { createMemoryHistory } from "vue-router";
import { beforeEach, describe, expect, it } from "vitest";
import { createAppRouter } from "../src/router";
import { EXPIRES_KEY, TOKEN_KEY, USER_KEY, useAuthStore } from "../src/stores/auth";

beforeEach(() => {
  sessionStorage.clear();
  setActivePinia(createPinia());
});

describe("router guard", () => {
  it("redirects a signed-out user from / to /login", async () => {
    const router = createAppRouter(createMemoryHistory());
    await router.push("/");
    expect(router.currentRoute.value.path).toBe("/login");
  });

  it("lets a signed-out user open /login", async () => {
    const router = createAppRouter(createMemoryHistory());
    await router.push("/login");
    expect(router.currentRoute.value.path).toBe("/login");
  });

  it("redirects a signed-in user from /login to /", async () => {
    sessionStorage.setItem(TOKEN_KEY, "tok");
    sessionStorage.setItem(EXPIRES_KEY, new Date(Date.now() + 3600_000).toISOString());
    sessionStorage.setItem(USER_KEY, JSON.stringify({ email: "manager@example.com", role: "manager" }));
    expect(useAuthStore().isAuthenticated).toBe(true);
    const router = createAppRouter(createMemoryHistory());
    await router.push("/login");
    expect(router.currentRoute.value.path).toBe("/");
  });

  it("sends an unknown path to the login screen when signed out", async () => {
    const router = createAppRouter(createMemoryHistory());
    await router.push("/nowhere");
    expect(router.currentRoute.value.path).toBe("/login");
  });
});
