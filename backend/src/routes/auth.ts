import { Router } from "express";
import { ok } from "../http/envelope";
import { AppError } from "../http/errors";
import type { AuthService } from "../services/authService";
import { firstIssueMessage, loginSchema } from "../validation/schemas";

export function authRouter(auth: AuthService): Router {
  const router = Router();
  router.post("/login", async (req, res) => {
    const parsed = loginSchema.safeParse(req.body ?? {});
    if (!parsed.success) throw new AppError(400, firstIssueMessage(parsed.error));
    const result = await auth.login(parsed.data.email, parsed.data.password);
    ok(res, result, "Signed in.");
  });
  return router;
}
