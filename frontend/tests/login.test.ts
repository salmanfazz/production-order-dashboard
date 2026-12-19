import { mount, flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { createMemoryHistory } from "vue-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppRouter } from "../src/router";
import { bindSession } from "../src/session";
import { TOKEN_KEY } from "../src/stores/auth";
import LoginView from "../src/views/LoginView.vue";
import { envelope, stubFetch } from "./helpers";

beforeEach(() => {
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function mountLogin() {
  const pinia = createPinia();
  setActivePinia(pinia);
  const router = createAppRouter(createMemoryHistory());
  bindSession(router);
  await router.push("/login");
  const wrapper = mount(LoginView, { global: { plugins: [pinia, router] } });
  return { wrapper, router };
}

describe("LoginView", () => {
  it("has labelled email and password fields and a submit button", async () => {
    const { wrapper } = await mountLogin();
    expect(wrapper.get("label[for=login-email]").text()).toBe("Email");
    expect(wrapper.get("label[for=login-password]").text()).toBe("Password");
    expect(wrapper.get("button[type=submit]").text()).toBe("Sign in");
  });

  it("shows an inline alert on invalid credentials", async () => {
    stubFetch({ status: 401, body: envelope(401, "Invalid email or password.") });
    const { wrapper } = await mountLogin();
    await wrapper.get("#login-email").setValue("manager@example.com");
    await wrapper.get("#login-password").setValue("wrong");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    const alert = wrapper.get("[role=alert]");
    expect(alert.text()).toBe("Invalid email or password.");
    expect(sessionStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it("shows the network message when the server cannot be reached", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const { wrapper } = await mountLogin();
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(wrapper.get("[role=alert]").text()).toBe("Could not reach the server.");
  });

  it("signs in and moves to the dashboard", async () => {
    stubFetch({
      status: 200,
      body: envelope(200, "Signed in.", {
        token: "tok-1",
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        user: { email: "manager@example.com", role: "manager" },
      }),
    });
    const { wrapper, router } = await mountLogin();
    await wrapper.get("#login-email").setValue("manager@example.com");
    await wrapper.get("#login-password").setValue("demo-password-123");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/");
    expect(sessionStorage.getItem(TOKEN_KEY)).toBe("tok-1");
  });
});
