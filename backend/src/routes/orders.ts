import { Router, type ErrorRequestHandler } from "express";
import { todayUtc } from "../domain/dates";
import { ok } from "../http/envelope";
import { AppError } from "../http/errors";
import { parseOrderId } from "../http/orderId";
import type { OrderService } from "../services/orderService";
import { createOrderSchema, firstIssueMessage, listQuerySchema, updateStatusSchema } from "../validation/schemas";

/** The signed-in user's email, which is the actor recorded in history. */
function actorOf(user: { email: string } | undefined): string {
  if (!user) throw new AppError(401, "Please sign in.");
  return user.email;
}

/** `:id` in the API is `ORD-1001`; anything else is the same 404 as an unknown order. */
function idParam(raw: string | undefined): number {
  const id = parseOrderId(raw ?? "");
  if (id === null) throw new AppError(404, "Order not found.");
  return id;
}

/**
 * Express 5 throws a URIError ("Failed to decode param") before a handler runs when `:id` holds a
 * malformed percent-escape such as `%E0%A4%A`. That is just another id that is not `ORD-n`, so it is a 404.
 * Scoped to this router and to that one error; every other error goes on to the generic handler.
 */
const malformedIdAs404: ErrorRequestHandler = (err, _req, _res, next) => {
  if (err instanceof URIError && err.message.startsWith("Failed to decode param")) {
    next(new AppError(404, "Order not found."));
    return;
  }
  next(err);
};

export function ordersRouter(service: OrderService, clock: () => Date): Router {
  const router = Router();

  router.get("/", async (req, res) => {
    const parsed = listQuerySchema.safeParse(req.query);
    if (!parsed.success) throw new AppError(400, firstIssueMessage(parsed.error));
    const result = await service.list(parsed.data, todayUtc(clock()));
    ok(res, result, "Orders loaded.");
  });

  router.post("/", async (req, res) => {
    const actor = actorOf(req.user);
    const today = todayUtc(clock());
    const parsed = createOrderSchema(today).safeParse(req.body ?? {});
    if (!parsed.success) throw new AppError(400, firstIssueMessage(parsed.error));
    const created = await service.create(parsed.data, actor, today);
    ok(res, created, "Order created.", 201);
  });

  router.patch("/:id", async (req, res) => {
    const actor = actorOf(req.user);
    const id = idParam(req.params.id);
    // The body is checked first, so a value outside the three statuses never reaches the transition rules.
    const parsed = updateStatusSchema.safeParse(req.body ?? {});
    if (!parsed.success) throw new AppError(400, firstIssueMessage(parsed.error));
    const updated = await service.changeStatus(id, parsed.data.status, actor, todayUtc(clock()));
    ok(res, updated, "Status updated.");
  });

  router.get("/:id/history", async (req, res) => {
    const result = await service.history(idParam(req.params.id));
    ok(res, result, "History loaded.");
  });

  router.use(malformedIdAs404);
  return router;
}
