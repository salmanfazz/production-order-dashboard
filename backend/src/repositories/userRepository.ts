import type { Pool } from "pg";

export interface UserRecord {
  email: string;
  passwordHash: string;
  role: string;
}

export type UserRepository = ReturnType<typeof createUserRepository>;

export function createUserRepository(pool: Pool) {
  return {
    async findByEmail(email: string): Promise<UserRecord | null> {
      const { rows } = await pool.query<UserRecord>(
        `SELECT email, password_hash AS "passwordHash", role FROM users WHERE lower(email) = lower($1)`,
        [email],
      );
      return rows[0] ?? null;
    },
  };
}
