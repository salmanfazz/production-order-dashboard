import type { Router } from "vue-router";
import { bindApiClient } from "./api";
import { useAuthStore } from "./stores/auth";
import { useOrdersStore } from "./stores/orders";

/**
 * Connects the shared API client to the auth store: requests carry the token, and a 401 from any
 * call signs the user out and moves the router to /login. Call once after Pinia is installed.
 */
export function bindSession(router: Router): void {
  const auth = useAuthStore();
  bindApiClient({
    getToken: () => auth.token,
    onUnauthorized: () => {
      auth.logout();
      useOrdersStore().reset();
      void router.push("/login");
    },
  });
}
