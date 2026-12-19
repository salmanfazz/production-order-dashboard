import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { api } from "../api";
import type { AuthUser, LoginResponse } from "../api/types";

export const TOKEN_KEY = "pod.token";
export const EXPIRES_KEY = "pod.expiresAt";
export const USER_KEY = "pod.user";

interface Session {
  token: string;
  expiresAt: string;
  user: AuthUser;
}

function readStorage(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable (private mode); the session then lives in memory only.
  }
}

function parseUser(raw: string | null): AuthUser | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (
      typeof value === "object" &&
      value !== null &&
      typeof (value as AuthUser).email === "string" &&
      typeof (value as AuthUser).role === "string"
    ) {
      return { email: (value as AuthUser).email, role: (value as AuthUser).role };
    }
  } catch {
    // fall through
  }
  return null;
}

function clearStorage(): void {
  writeStorage(TOKEN_KEY, null);
  writeStorage(EXPIRES_KEY, null);
  writeStorage(USER_KEY, null);
}

/** A stored session, or null when it is missing, incomplete or expired (and then cleared). */
function restoreSession(): Session | null {
  const token = readStorage(TOKEN_KEY);
  const expiresAt = readStorage(EXPIRES_KEY);
  const user = parseUser(readStorage(USER_KEY));
  if (!token || !expiresAt || !user) {
    if (token || expiresAt) clearStorage();
    return null;
  }
  const expiry = Date.parse(expiresAt);
  if (Number.isNaN(expiry) || expiry <= Date.now()) {
    clearStorage();
    return null;
  }
  return { token, expiresAt, user };
}

export const useAuthStore = defineStore("auth", () => {
  const restored = restoreSession();
  const token = ref<string | null>(restored?.token ?? null);
  const expiresAt = ref<string | null>(restored?.expiresAt ?? null);
  const user = ref<AuthUser | null>(restored?.user ?? null);

  const isAuthenticated = computed(() => token.value !== null);

  async function login(email: string, password: string): Promise<void> {
    const result = await api.post<LoginResponse>("/api/auth/login", { email, password });
    token.value = result.token;
    expiresAt.value = result.expiresAt;
    user.value = result.user;
    writeStorage(TOKEN_KEY, result.token);
    writeStorage(EXPIRES_KEY, result.expiresAt);
    writeStorage(USER_KEY, JSON.stringify(result.user));
  }

  function logout(): void {
    token.value = null;
    expiresAt.value = null;
    user.value = null;
    clearStorage();
  }

  return { token, expiresAt, user, isAuthenticated, login, logout };
});
