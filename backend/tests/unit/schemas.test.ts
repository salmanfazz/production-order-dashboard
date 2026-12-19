import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  createOrderSchema,
  firstIssueMessage,
  issueMessages,
  listQuerySchema,
  loginSchema,
  updateStatusSchema,
} from "../../src/validation/schemas";

const TODAY = "2026-12-17";
const create = createOrderSchema(TODAY);
const valid = { product: "Widget", quantity: 10, dueDate: "2026-12-20" };

function failure(schema: z.ZodType, input: unknown): z.ZodError {
  const r = schema.safeParse(input);
  if (r.success) throw new Error("expected failure");
  return r.error;
}

describe("createOrderSchema", () => {
  it("accepts a valid body and trims the product", () => {
    const r = create.safeParse({ ...valid, product: "  Widget  " });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toEqual(valid);
  });

  it("rejects an empty, blank or missing product", () => {
    for (const product of ["", "   ", undefined, 5]) {
      const e = failure(create, { ...valid, product });
      expect(firstIssueMessage(e)).toBe("Enter a product name.");
      expect(issueMessages(e)).toEqual({ product: "Enter a product name." });
    }
  });

  it("limits the product to 80 characters", () => {
    expect(create.safeParse({ ...valid, product: "a".repeat(80) }).success).toBe(true);
    const e = failure(create, { ...valid, product: "a".repeat(81) });
    expect(firstIssueMessage(e)).toBe("Use 80 characters or fewer.");
  });

  it("rejects quantities that are not whole numbers of at least 1", () => {
    for (const quantity of [0, -1, 5.5, "5", null, undefined, Number.NaN]) {
      const e = failure(create, { ...valid, quantity });
      expect(issueMessages(e)).toEqual({ quantity: "Enter a whole number greater than zero." });
    }
    expect(create.safeParse({ ...valid, quantity: 1 }).success).toBe(true);
    expect(create.safeParse({ ...valid, quantity: 1_000_000 }).success).toBe(true);
  });

  it("says the maximum is 1,000,000 for a quantity above it, however large", () => {
    for (const quantity of [1_000_001, 2_000_000, 1e15, 1e30, Number.MAX_VALUE]) {
      const e = failure(create, { ...valid, quantity });
      expect(firstIssueMessage(e)).toBe("The maximum quantity is 1,000,000.");
      expect(issueMessages(e)).toEqual({ quantity: "The maximum quantity is 1,000,000." });
    }
  });

  it("rejects dates that are missing, malformed or not real, with one message", () => {
    for (const dueDate of ["2026-02-30", "20/12/2026", "", undefined, 20261220]) {
      const e = failure(create, { ...valid, dueDate });
      expect(e.issues).toHaveLength(1);
      expect(issueMessages(e)).toEqual({ dueDate: "Pick a due date." });
    }
  });

  it("rejects a due date before today and accepts today", () => {
    const e = failure(create, { ...valid, dueDate: "2026-12-16" });
    expect(issueMessages(e)).toEqual({
      dueDate: "The due date is in the past. Pick today or later.",
    });
    expect(create.safeParse({ ...valid, dueDate: TODAY }).success).toBe(true);
  });

  it("rejects a body that is not an object", () => {
    expect(create.safeParse(null).success).toBe(false);
    expect(create.safeParse("x").success).toBe(false);
  });
});

describe("updateStatusSchema", () => {
  it("accepts the three statuses", () => {
    for (const status of ["Pending", "In Progress", "Completed"]) {
      expect(updateStatusSchema.safeParse({ status }).success).toBe(true);
    }
  });

  it("rejects unknown and non-string values", () => {
    for (const status of ["Done", "constructor", "__proto__", "toString", "pending", 1, null, undefined, ["Pending"]]) {
      expect(updateStatusSchema.safeParse({ status }).success).toBe(false);
    }
    expect(firstIssueMessage(failure(updateStatusSchema, { status: "Done" }))).toBe(
      "Pick a valid status.",
    );
  });
});

describe("listQuerySchema", () => {
  it("applies defaults", () => {
    expect(listQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 20,
      sort: "priority",
      dir: "default",
    });
  });

  it("coerces numeric strings", () => {
    const r = listQuerySchema.parse({ page: "2", pageSize: "50" });
    expect(r.page).toBe(2);
    expect(r.pageSize).toBe(50);
  });

  it("rejects out-of-range or non-integer paging", () => {
    for (const q of [
      { pageSize: "0" },
      { pageSize: "101" },
      { page: "0" },
      { page: "1.5" },
      { page: "abc" },
      { page: "" },
      { page: ["1", "2"] },
    ]) {
      expect(listQuerySchema.safeParse(q).success).toBe(false);
    }
    expect(listQuerySchema.safeParse({ pageSize: "100" }).success).toBe(true);
    expect(listQuerySchema.safeParse({ pageSize: "1" }).success).toBe(true);
  });

  it("accepts the four status filters, exact case only", () => {
    for (const status of ["Pending", "In Progress", "Completed", "open"]) {
      expect(listQuerySchema.parse({ status }).status).toBe(status);
    }
    for (const status of ["Open", "OPEN", "pending", "all", ""]) {
      expect(listQuerySchema.safeParse({ status }).success).toBe(false);
    }
  });

  it("validates sort and dir", () => {
    for (const sort of ["priority", "due", "id", "product", "quantity", "status", "newest"]) {
      expect(listQuerySchema.parse({ sort }).sort).toBe(sort);
    }
    expect(listQuerySchema.safeParse({ sort: "name" }).success).toBe(false);
    expect(listQuerySchema.parse({ dir: "reverse" }).dir).toBe("reverse");
    expect(listQuerySchema.safeParse({ dir: "asc" }).success).toBe(false);
  });

  it("trims q, drops an empty q and caps it at 100 characters", () => {
    expect(listQuerySchema.parse({ q: "  widget " }).q).toBe("widget");
    expect(listQuerySchema.parse({ q: "   " }).q).toBeUndefined();
    expect(listQuerySchema.parse({ q: "" }).q).toBeUndefined();
    expect("q" in listQuerySchema.parse({})).toBe(false);
    expect(listQuerySchema.safeParse({ q: "a".repeat(100) }).success).toBe(true);
    expect(listQuerySchema.safeParse({ q: "a".repeat(101) }).success).toBe(false);
  });
});

describe("loginSchema", () => {
  it("accepts a valid login", () => {
    expect(loginSchema.safeParse({ email: "manager@example.com", password: "x" }).success).toBe(true);
  });

  it("rejects a missing password and an invalid email", () => {
    expect(loginSchema.safeParse({ email: "manager@example.com" }).success).toBe(false);
    expect(loginSchema.safeParse({ email: "manager@example.com", password: "" }).success).toBe(false);
    expect(loginSchema.safeParse({ email: "not-an-email", password: "x" }).success).toBe(false);
    expect(loginSchema.safeParse({ password: "x" }).success).toBe(false);
  });
});

describe("error helpers", () => {
  it("firstIssueMessage returns the first issue message", () => {
    const e = failure(create, { product: "", quantity: 0, dueDate: TODAY });
    expect(firstIssueMessage(e)).toBe("Enter a product name.");
  });

  it("issueMessages maps each field path to its first message", () => {
    const e = failure(create, { product: "", quantity: 0, dueDate: "2026-12-01" });
    expect(issueMessages(e)).toEqual({
      product: "Enter a product name.",
      quantity: "Enter a whole number greater than zero.",
      dueDate: "The due date is in the past. Pick today or later.",
    });
  });
});
