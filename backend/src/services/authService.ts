import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { AppError } from "../http/errors";
import type { UserRepository } from "../repositories/userRepository";

export const TOKEN_TTL_SECONDS = 8 * 60 * 60;
export const INVALID_LOGIN = "Invalid email or password.";
export const NOT_SIGNED_IN = "Please sign in.";

/** A valid bcrypt hash of a throwaway string, compared against when the email is unknown so both failures take similar time. */
const DUMMY_HASH = "$2b$10$hfQmVr6OqbBr7K8jYjxFXeU/QZa2HM6rjQZsWj8p8mpc4KJ/JrEbq";

export interface AuthUser {
  email: string;
  role: string;
}

export interface LoginResult {
  token: string;
  expiresAt: string;
  user: AuthUser;
}

export interface AuthServiceDeps {
  users: UserRepository;
  jwtSecret: string;
  clock: () => Date;
}

export function createAuthService(deps: AuthServiceDeps) {
  const nowSeconds = () => Math.floor(deps.clock().getTime() / 1000);

  return {
    async login(email: string, password: string): Promise<LoginResult> {
      const user = await deps.users.findByEmail(email);
      const matches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
      if (!user || !matches) throw new AppError(401, INVALID_LOGIN);

      const iat = nowSeconds();
      const exp = iat + TOKEN_TTL_SECONDS;
      const token = jwt.sign({ role: user.role, sub: user.email, iat, exp }, deps.jwtSecret, {
        algorithm: "HS256",
      });
      return {
        token,
        expiresAt: new Date(exp * 1000).toISOString(),
        user: { email: user.email, role: user.role },
      };
    },

    /** Returns the signed-in user, or throws a 401. Expiry is judged by the injected clock. */
    verify(token: string): AuthUser {
      try {
        const claims = jwt.verify(token, deps.jwtSecret, {
          algorithms: ["HS256"],
          clockTimestamp: nowSeconds(),
        });
        if (
          typeof claims === "string" ||
          typeof claims.exp !== "number" ||
          typeof claims.sub !== "string" ||
          typeof claims.role !== "string"
        ) {
          throw new Error("unexpected claims");
        }
        return { email: claims.sub, role: claims.role };
      } catch {
        throw new AppError(401, NOT_SIGNED_IN);
      }
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
