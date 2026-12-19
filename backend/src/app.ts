import express, { type Express } from "express";
import type { Pool } from "pg";
import {
  corsAllowList,
  defaultLog,
  errorHandler,
  notFoundHandler,
  requestId,
  requestLogger,
  requireAuth,
  type LogFn,
} from "./http/middleware";
import type { PriorityScorer } from "./domain/priority";
import { createEventRepository } from "./repositories/eventRepository";
import { createOrderRepository } from "./repositories/orderRepository";
import { createUserRepository } from "./repositories/userRepository";
import { authRouter } from "./routes/auth";
import { healthRouter } from "./routes/health";
import { ordersRouter } from "./routes/orders";
import { createAuthService } from "./services/authService";
import { createOrderService } from "./services/orderService";

export interface Deps {
  pool: Pool;
  clock: () => Date;
  jwtSecret: string;
  frontendOrigin: string;
  scorer: PriorityScorer;
}

export interface AppOptions {
  /** Extra routes mounted after the real ones and before the not-found handler. Used by tests. */
  extraRoutes?: (app: Express) => void;
  log?: LogFn;
}

export function createApp(deps: Deps, options: AppOptions = {}): Express {
  const log = options.log ?? defaultLog;
  const app = express();
  app.disable("x-powered-by");

  app.use(requestId);
  // CORS and the logger come before the body parser so that body errors
  // (malformed or oversized JSON) still carry CORS headers and a log line.
  app.use(corsAllowList(deps.frontendOrigin));
  app.use(requestLogger(log));
  app.use(express.json());

  const auth = createAuthService({
    users: createUserRepository(deps.pool),
    jwtSecret: deps.jwtSecret,
    clock: deps.clock,
  });

  app.use("/api", healthRouter(deps.pool));
  app.use("/api/auth", authRouter(auth));
  const orderService = createOrderService({
    pool: deps.pool,
    orders: createOrderRepository(deps.pool),
    events: createEventRepository(deps.pool),
    scorer: deps.scorer,
  });

  // Every orders route sits behind requireAuth.
  app.use("/api/orders", requireAuth(auth.verify));
  app.use("/api/orders", ordersRouter(orderService, deps.clock));
  options.extraRoutes?.(app);

  app.use(notFoundHandler);
  app.use(errorHandler(log));
  return app;
}
