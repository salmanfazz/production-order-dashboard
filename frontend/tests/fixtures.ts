import { vi } from "vitest";
import type { ApiClient, QueryParams } from "../src/api/client";
import type { Counts, ListResponse, OrderDto, Status } from "../src/api/types";

export function order(id: string, status: Status = "Pending", extra: Partial<OrderDto> = {}): OrderDto {
  const done = status === "Completed";
  return {
    id,
    product: `Product ${id}`,
    quantity: 1200,
    status,
    dueDate: "2026-12-20",
    priorityScore: done ? null : 72,
    priorityLevel: done ? null : "High",
    overdue: false,
    daysUntilDue: 3,
    priorityBreakdown: done ? null : { dueDate: 47, quantity: 25 },
    priorityReason: done ? null : "Due in 3 days, 1,200 units.",
    ...extra,
  };
}

export const COUNTS: Counts = { all: 6, Pending: 3, "In Progress": 2, Completed: 1 };

export function list(items: OrderDto[], total = items.length, counts: Counts = COUNTS): ListResponse {
  return { items, page: 1, pageSize: 20, total, counts };
}

export interface FakeClient {
  get: ReturnType<typeof vi.fn>;
  post: ReturnType<typeof vi.fn>;
  patch: ReturnType<typeof vi.fn>;
}

/** A fake API client that serves `main` for the list and `top` for the top-3 call (pageSize 3). */
export function fakeClient(main: OrderDto[], top: OrderDto[] = main.slice(0, 3), total = main.length): FakeClient {
  const client: FakeClient = { get: vi.fn(), post: vi.fn(), patch: vi.fn() };
  client.get.mockImplementation(async (path: string, params?: QueryParams) => {
    if (path === "/api/orders") return params?.pageSize === 3 ? list(top) : list(main, total);
    if (path.endsWith("/history")) return { events: [], total: 0 };
    throw new Error(`unexpected GET ${path}`);
  });
  client.patch.mockResolvedValue({});
  return client;
}

export function asApi(client: FakeClient): ApiClient {
  return client as unknown as ApiClient;
}

/** Like fakeClient, but a PATCH changes the status in `rows`, so later list calls show it (as the server would). */
export function statefulClient(rows: OrderDto[]): FakeClient {
  const client = fakeClient(rows);
  client.patch.mockImplementation(async (path: string, body: { status: Status }) => {
    const row = rows.find((o) => path.endsWith(`/${o.id}`));
    if (row) row.status = body.status;
    return row;
  });
  return client;
}
