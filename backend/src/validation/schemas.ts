import { z } from "zod";
import { isRealDate } from "../domain/dates";
import { STATUSES } from "../domain/types";

const MSG = {
  product: "Enter a product name.",
  productLength: "Use 80 characters or fewer.",
  quantity: "Enter a whole number greater than zero.",
  quantityMax: "The maximum quantity is 1,000,000.",
  dueDate: "Pick a due date.",
  dueDatePast: "The due date is in the past. Pick today or later.",
  status: "Pick a valid status.",
  listStatus: "Use Pending, In Progress, Completed or open.",
  sort: "Use priority, due, id, product, quantity, status or newest.",
  dir: "Use default or reverse.",
  page: "Use a whole number of 1 or more.",
  pageSize: "Use a whole number from 1 to 100.",
  q: "Use 100 characters or fewer.",
  rangeDate: "Use a real date written as YYYY-MM-DD.",
  dueRange: "The From date must be on or before the To date.",
  email: "Enter a valid email address.",
  password: "Enter your password.",
} as const;

/** The sort keys the list accepts. `priority` is scored in memory; the others are SQL ORDER BY clauses. */
export const LIST_SORTS = ["priority", "due", "id", "product", "quantity", "status", "newest"] as const;

const MAX_PRODUCT = 80;
const MAX_QUANTITY = 1_000_000;
const MAX_PAGE_SIZE = 100;
const MAX_QUERY = 100;

/** Create-order body. A factory because the due-date rule depends on today (UTC, YYYY-MM-DD). */
export function createOrderSchema(today: string) {
  return z.object({
    product: z
      .string({ error: MSG.product })
      .trim()
      .min(1, { error: MSG.product })
      .max(MAX_PRODUCT, { error: MSG.productLength }),
    // The maximum is checked before "whole number": a huge value is not a safe integer either, and the first
    // message is the one the person sees, so it should be the one that says what the limit is.
    quantity: z
      .number({ error: MSG.quantity })
      .max(MAX_QUANTITY, { error: MSG.quantityMax })
      .min(1, { error: MSG.quantity })
      .int({ error: MSG.quantity }),
    dueDate: z
      .string({ error: MSG.dueDate })
      .refine(isRealDate, { error: MSG.dueDate, abort: true })
      .refine((d) => d >= today, { error: MSG.dueDatePast }),
  });
}

export const statusSchema = z.enum(STATUSES, { error: MSG.status });

export const updateStatusSchema = z.object({ status: statusSchema });

const emptyToUndefined = (v: string): string | undefined => (v === "" ? undefined : v);

/** An optional YYYY-MM-DD query value; an empty string means "not set". */
const optionalDate = z
  .string({ error: MSG.rangeDate })
  .trim()
  .transform(emptyToUndefined)
  .refine((v) => v === undefined || isRealDate(v), { error: MSG.rangeDate })
  .optional();

/** List query. Query strings are strings, so numbers are coerced. */
export const listQuerySchema = z
  .object({
    page: z.coerce.number({ error: MSG.page }).int({ error: MSG.page }).min(1, { error: MSG.page }).default(1),
    pageSize: z.coerce
      .number({ error: MSG.pageSize })
      .int({ error: MSG.pageSize })
      .min(1, { error: MSG.pageSize })
      .max(MAX_PAGE_SIZE, { error: MSG.pageSize })
      .default(20),
    status: z.enum([...STATUSES, "open"], { error: MSG.listStatus }).optional(),
    q: z
      .string({ error: MSG.q })
      .trim()
      .max(MAX_QUERY, { error: MSG.q })
      .transform(emptyToUndefined)
      .optional(),
    sort: z.enum(LIST_SORTS, { error: MSG.sort }).default("priority"),
    dir: z.enum(["default", "reverse"], { error: MSG.dir }).default("default"),
    dueFrom: optionalDate,
    dueTo: optionalDate,
  })
  .refine((v) => !v.dueFrom || !v.dueTo || v.dueFrom <= v.dueTo, { error: MSG.dueRange, path: ["dueFrom"] });

export const loginSchema = z.object({
  email: z.string({ error: MSG.email }).trim().pipe(z.email({ error: MSG.email })),
  password: z.string({ error: MSG.password }).min(1, { error: MSG.password }),
});

export type CreateOrderInput = z.infer<ReturnType<typeof createOrderSchema>>;
export type UpdateStatusInput = z.infer<typeof updateStatusSchema>;
export type ListQuery = z.infer<typeof listQuerySchema>;
export type LoginInput = z.infer<typeof loginSchema>;

/** Message of the first issue, for a single-line 400 `info`. */
export function firstIssueMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? "The request is not valid.";
}

/** Field path (dot-joined) to message; the first issue for a path wins. */
export function issueMessages(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".");
    if (!Object.hasOwn(out, key)) out[key] = issue.message;
  }
  return out;
}
