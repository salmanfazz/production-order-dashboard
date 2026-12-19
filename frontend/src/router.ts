import { createRouter, createWebHistory, type Router, type RouterHistory } from "vue-router";
import { useAuthStore } from "./stores/auth";
import DashboardView from "./views/DashboardView.vue";
import LoginView from "./views/LoginView.vue";

export function createAppRouter(history: RouterHistory = createWebHistory()): Router {
  const router = createRouter({
    history,
    routes: [
      { path: "/login", name: "login", component: LoginView, meta: { public: true } },
      { path: "/", name: "dashboard", component: DashboardView },
      { path: "/:pathMatch(.*)*", redirect: "/" },
    ],
  });

  router.beforeEach((to) => {
    const auth = useAuthStore();
    if (to.meta.public) return auth.isAuthenticated ? { path: "/" } : true;
    return auth.isAuthenticated ? true : { path: "/login" };
  });

  return router;
}
