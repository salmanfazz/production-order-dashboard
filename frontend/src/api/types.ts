// Mirrors backend/src/domain/types.ts and backend/src/http/orderDto.ts.

export type Status = "Pending" | "In Progress" | "Completed";

export type Level = "High" | "Medium" | "Low";

export interface OrderDto {
  id: string;
  product: string;
  quantity: number;
  status: Status;
  dueDate: string;
  priorityScore: number | null;
  priorityLevel: Level | null;
  overdue: boolean;
  daysUntilDue: number;
  priorityBreakdown: { dueDate: number; quantity: number } | null;
  priorityReason: string | null;
}

/** One history entry as GET /api/orders/:id/history returns it (`orderId` is shown as ORD-n). */
export interface OrderEvent {
  id: number;
  orderId: string;
  type: "CREATED" | "STATUS_CHANGED";
  from: Status | null;
  to: Status;
  actor: string;
  at: string;
}

export type Counts = {
  all: number;
  Pending: number;
  "In Progress": number;
  Completed: number;
};

export interface ListResponse {
  items: OrderDto[];
  page: number;
  pageSize: number;
  total: number;
  counts: Counts;
}

export interface HistoryResponse {
  events: OrderEvent[];
  total: number;
}

export interface AuthUser {
  email: string;
  role: string;
}

export interface LoginResponse {
  token: string;
  expiresAt: string;
  user: AuthUser;
}

/** The envelope every API response uses. `data` is null on failure. */
export interface Envelope<T> {
  guid: string;
  code: number;
  info: string;
  data: T | null;
}
