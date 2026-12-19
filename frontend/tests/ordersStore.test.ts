import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api/client";
import type { ApiClient, QueryParams } from "../src/api/client";
import type { Counts, ListResponse, OrderDto, OrderEvent, Status } from "../src/api/types";
import { RANGE_MESSAGE, setOrdersApi, useOrdersStore } from "../src/stores/orders";

function order(id: string, status: Status = "Pending", extra: Partial<OrderDto> = {}): OrderDto {
  return {
    id,
    product: `Product ${id}`,
    quantity: 100,
    status,
    dueDate: "2026-12-20",
    priorityScore: status === "Completed" ? null : 50,
    priorityLevel: status === "Completed" ? null : "Medium",
    overdue: false,
    daysUntilDue: 3,
    priorityBreakdown: null,
    priorityReason: null,
    ...extra,
  };
}

const COUNTS: Counts = { all: 3, Pending: 2, "In Progress": 1, Completed: 0 };

function list(items: OrderDto[], counts: Counts = COUNTS, total = items.length): ListResponse {
  return { items, page: 1, pageSize: 20, total, counts };
}

interface Fake {
  get: ReturnType<typeof vi.fn>;
  post: ReturnType<typeof vi.fn>;
  patch: ReturnType<typeof vi.fn>;
}

function fakeClient(): Fake {
  return { get: vi.fn(), post: vi.fn(), patch: vi.fn() };
}

/** Answers list calls by whether they are the top-3 call (`pageSize=3`) or the main list. */
function answerLists(client: Fake, main: OrderDto[], top: OrderDto[] = main.slice(0, 3)) {
  client.get.mockImplementation(async (path: string, params?: QueryParams) => {
    if (path === "/api/orders") return params?.pageSize === 3 ? list(top) : list(main);
    throw new Error(`unexpected GET ${path}`);
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let client: Fake;

beforeEach(() => {
  vi.useFakeTimers();
  setActivePinia(createPinia());
  client = fakeClient();
  setOrdersApi(client as unknown as ApiClient);
});

afterEach(() => {
  setOrdersApi(null);
  vi.useRealTimers();
});

describe("defaults", () => {
  it("starts on priority sort, filter All, page 1 of 20", () => {
    const s = useOrdersStore();
    expect(s.query).toEqual({ page: 1, pageSize: 20, filter: "All", q: "", sort: "priority", reverse: false, dueFrom: "", dueTo: "" });
    expect(s.items).toEqual([]);
    expect(s.notice).toBeNull();
    expect(s.error).toBeNull();
    expect(s.selectedId).toBeNull();
  });
});

describe("fetch", () => {
  it("sends sort and page, and no status or q for the default view", async () => {
    answerLists(client, [order("ORD-1001")]);
    const s = useOrdersStore();
    await s.fetch();
    expect(client.get).toHaveBeenCalledWith("/api/orders", { page: 1, pageSize: 20, sort: "priority" });
    expect(s.items).toHaveLength(1);
    expect(s.total).toBe(1);
    expect(s.counts).toEqual(COUNTS);
    expect(s.loading).toBe(false);
  });

  it("maps the filter to status, trims q and sends dir=reverse only when reversed", async () => {
    answerLists(client, []);
    const s = useOrdersStore();
    s.query.filter = "In Progress";
    s.query.q = "  valve ";
    s.query.sort = "due";
    s.query.reverse = true;
    s.query.page = 2;
    await s.fetch();
    expect(client.get).toHaveBeenCalledWith("/api/orders", {
      page: 2,
      pageSize: 20,
      sort: "due",
      status: "In Progress",
      q: "valve",
      dir: "reverse",
    });
  });

  it("does not send q when it is only spaces", async () => {
    answerLists(client, []);
    const s = useOrdersStore();
    s.query.q = "   ";
    await s.fetch();
    expect(client.get.mock.calls[0]?.[1]).not.toHaveProperty("q");
  });

  it("a failed fetch sets error and clears loading", async () => {
    client.get.mockRejectedValue(new ApiError(404, "Nothing here."));
    const s = useOrdersStore();
    const run = s.fetch();
    expect(s.loading).toBe(true);
    await run;
    expect(s.error).toBe("Nothing here.");
    expect(s.loading).toBe(false);
  });

  it("page 1 empty while the total says rows exist is a load error, not an endless loading state", async () => {
    client.get.mockImplementation(async () => list([], COUNTS, 12));
    const s = useOrdersStore();
    await s.fetch();
    expect(s.loading).toBe(false);
    expect(s.error).toBe("The server returned an incomplete list.");
    expect(s.items).toEqual([]);
    expect(s.total).toBe(0);
    answerLists(client, [order("ORD-1001")]);
    await s.fetch();
    expect(s.error).toBeNull();
    expect(s.items).toHaveLength(1);
  });

  it("clearFilters resets filter, search and page, and fetches exactly once", async () => {
    answerLists(client, [order("ORD-1001")]);
    const s = useOrdersStore();
    s.query.filter = "Pending";
    s.query.q = "zzz";
    s.query.page = 3;
    s.query.sort = "due";
    await s.clearFilters();
    expect(s.query).toMatchObject({ filter: "All", q: "", page: 1, sort: "due" });
    expect(client.get).toHaveBeenCalledTimes(1);
    expect(client.get.mock.calls[0]?.[1]).not.toHaveProperty("q");
    expect(client.get.mock.calls[0]?.[1]).not.toHaveProperty("status");
  });

  it("clearFilters refetches once even when nothing was active", async () => {
    answerLists(client, [order("ORD-1001")]);
    const s = useOrdersStore();
    await s.clearFilters();
    expect(client.get).toHaveBeenCalledTimes(1);
  });

  it("says the server is waking up when the FIRST load fails with no answer or a 5xx", async () => {
    const s = useOrdersStore();
    client.get.mockRejectedValueOnce(new ApiError(0, "Could not reach the server."));
    await s.fetch();
    expect(s.error).toBe("The server is waking up or unreachable.");
    client.get.mockRejectedValueOnce(new ApiError(503, "Unavailable."));
    await s.fetch();
    expect(s.error).toBe("The server is waking up or unreachable.");
  });

  it("uses the server's own message once a load has succeeded, until reset", async () => {
    answerLists(client, [order("ORD-1001")]);
    const s = useOrdersStore();
    await s.fetch();
    client.get.mockRejectedValueOnce(new ApiError(500, "Something went wrong."));
    await s.fetch();
    expect(s.error).toBe("Something went wrong.");
    s.reset();
    client.get.mockRejectedValueOnce(new ApiError(500, "Something went wrong."));
    await s.fetch();
    expect(s.error).toBe("The server is waking up or unreachable.");
  });

  it("clears an earlier error on the next successful fetch", async () => {
    client.get.mockRejectedValueOnce(new ApiError(0, "Could not reach the server."));
    const s = useOrdersStore();
    await s.fetch();
    expect(s.error).not.toBeNull();
    answerLists(client, [order("ORD-1001")]);
    await s.fetch();
    expect(s.error).toBeNull();
  });

  it("a slow older response never overwrites a newer one", async () => {
    const slow = deferred<ListResponse>();
    const fast = deferred<ListResponse>();
    client.get.mockReturnValueOnce(slow.promise).mockReturnValueOnce(fast.promise);
    const s = useOrdersStore();
    const first = s.fetch();
    const second = s.fetch();
    fast.resolve(list([order("ORD-1002")]));
    await second;
    expect(s.items.map((o) => o.id)).toEqual(["ORD-1002"]);
    slow.resolve(list([order("ORD-1001")]));
    await first;
    expect(s.items.map((o) => o.id)).toEqual(["ORD-1002"]);
    expect(s.loading).toBe(false);
  });

  it("a slow older failure does not set an error over a newer success", async () => {
    const slow = deferred<ListResponse>();
    const fast = deferred<ListResponse>();
    client.get.mockReturnValueOnce(slow.promise).mockReturnValueOnce(fast.promise);
    const s = useOrdersStore();
    const first = s.fetch();
    const second = s.fetch();
    fast.resolve(list([order("ORD-1002")]));
    await second;
    slow.reject(new ApiError(500, "boom"));
    await first;
    expect(s.error).toBeNull();
  });
});

describe("fetch when the page no longer exists", () => {
  it("steps back to the last page that exists and keeps loading true meanwhile", async () => {
    const second = deferred<ListResponse>();
    client.get.mockResolvedValueOnce(list([], COUNTS, 5)).mockReturnValueOnce(second.promise);
    const s = useOrdersStore();
    s.query.page = 2;
    const run = s.fetch();
    await vi.waitFor(() => expect(client.get).toHaveBeenCalledTimes(2));
    expect(s.loading).toBe(true);
    expect(s.query.page).toBe(1);
    second.resolve(list([order("ORD-1001")], COUNTS, 5));
    await run;
    expect(client.get).toHaveBeenLastCalledWith("/api/orders", { page: 1, pageSize: 20, sort: "priority" });
    expect(s.items.map((o) => o.id)).toEqual(["ORD-1001"]);
    expect(s.total).toBe(5);
    expect(s.loading).toBe(false);
  });

  it("goes to the last existing page, not always page 1", async () => {
    client.get
      .mockResolvedValueOnce(list([], COUNTS, 45))
      .mockResolvedValueOnce(list([order("ORD-1041")], COUNTS, 45));
    const s = useOrdersStore();
    s.query.page = 5;
    await s.fetch();
    expect(s.query.page).toBe(3);
    expect(s.items).toHaveLength(1);
  });

  it("does not loop on a genuinely empty result", async () => {
    client.get.mockResolvedValue(list([], { ...COUNTS, all: 0 }, 0));
    const s = useOrdersStore();
    s.query.page = 2;
    await s.fetch();
    expect(client.get).toHaveBeenCalledTimes(1);
    expect(s.query.page).toBe(2);
    expect(s.items).toEqual([]);
    expect(s.loading).toBe(false);
  });
});

describe("fetchTop", () => {
  it("asks for the three highest open priorities", async () => {
    answerLists(client, [], [order("ORD-1001"), order("ORD-1002")]);
    const s = useOrdersStore();
    await s.fetchTop();
    expect(client.get).toHaveBeenCalledWith("/api/orders", { status: "open", sort: "priority", pageSize: 3 });
    expect(s.top.map((o) => o.id)).toEqual(["ORD-1001", "ORD-1002"]);
  });

  it("keeps the earlier panel when the call fails", async () => {
    answerLists(client, [], [order("ORD-1001")]);
    const s = useOrdersStore();
    await s.fetchTop();
    client.get.mockRejectedValue(new ApiError(500, "boom"));
    await s.fetchTop();
    expect(s.top.map((o) => o.id)).toEqual(["ORD-1001"]);
  });
});

describe("due-date range", () => {
  it("sends dueFrom and dueTo with the other filters and goes back to page 1", async () => {
    answerLists(client, []);
    const s = useOrdersStore();
    await s.setFilter("Pending");
    await s.setSearch("hinge");
    await s.setSort("due");
    s.query.page = 3;
    client.get.mockClear();
    await s.setDueRange("2026-12-10", "2026-12-20");
    expect(s.query.page).toBe(1);
    expect(client.get).toHaveBeenCalledTimes(1);
    expect(client.get).toHaveBeenCalledWith("/api/orders", {
      page: 1,
      pageSize: 20,
      sort: "due",
      status: "Pending",
      q: "hinge",
      dueFrom: "2026-12-10",
      dueTo: "2026-12-20",
    });
    expect(s.rangeActive).toBe(true);
    expect(s.rangeError).toBeNull();
  });

  it("accepts one end alone and the same day for both ends", async () => {
    answerLists(client, []);
    const s = useOrdersStore();
    await s.setDueRange("2026-12-10", "");
    expect(client.get).toHaveBeenLastCalledWith("/api/orders", { page: 1, pageSize: 20, sort: "priority", dueFrom: "2026-12-10" });
    await s.setDueRange("", "2026-12-20");
    expect(client.get).toHaveBeenLastCalledWith("/api/orders", { page: 1, pageSize: 20, sort: "priority", dueTo: "2026-12-20" });
    await s.setDueRange("2026-12-15", "2026-12-15");
    expect(s.rangeError).toBeNull();
  });

  it("keeps the list and shows a message when From is after To, without asking the server", async () => {
    answerLists(client, [order("ORD-1001")]);
    const s = useOrdersStore();
    await s.fetch();
    client.get.mockClear();
    await s.setDueRange("2026-12-20", "2026-12-10");
    expect(client.get).not.toHaveBeenCalled();
    expect(s.rangeError).toBe(RANGE_MESSAGE);
    expect(s.items.map((o) => o.id)).toEqual(["ORD-1001"]);
    expect(s.error).toBeNull();
    expect(s.query).toMatchObject({ dueFrom: "2026-12-20", dueTo: "2026-12-10" });
    expect(s.rangeActive).toBe(false);
  });

  it("does not send the invalid range when something else changes, and fetches once the range is fixed", async () => {
    answerLists(client, []);
    const s = useOrdersStore();
    await s.setDueRange("2026-12-10", "2026-12-20");
    await s.setDueRange("2026-12-25", "2026-12-20");
    client.get.mockClear();
    await s.setFilter("Pending");
    expect(client.get).toHaveBeenCalledWith("/api/orders", {
      page: 1,
      pageSize: 20,
      sort: "priority",
      status: "Pending",
      dueFrom: "2026-12-10",
      dueTo: "2026-12-20",
    });
    client.get.mockClear();
    await s.setDueRange("2026-12-15", "2026-12-20");
    expect(s.rangeError).toBeNull();
    expect(client.get).toHaveBeenCalledTimes(1);
    expect(client.get).toHaveBeenCalledWith("/api/orders", expect.objectContaining({ dueFrom: "2026-12-15", dueTo: "2026-12-20" }));
  });

  it("does not refetch when the valid range has not changed", async () => {
    answerLists(client, []);
    const s = useOrdersStore();
    await s.setDueRange("2026-12-10", "2026-12-20");
    client.get.mockClear();
    await s.setDueRange("2026-12-10", "2026-12-20");
    expect(client.get).not.toHaveBeenCalled();
  });

  it("treats a value that is not a real date as not set", async () => {
    answerLists(client, []);
    const s = useOrdersStore();
    await s.setDueRange("2026-02-30", "garbage");
    expect(s.query).toMatchObject({ dueFrom: "", dueTo: "" });
    expect(s.rangeActive).toBe(false);
  });

  it("clearDueRange empties both ends, clears the message and refetches once", async () => {
    answerLists(client, []);
    const s = useOrdersStore();
    await s.setDueRange("2026-12-10", "2026-12-20");
    await s.setDueRange("2026-12-25", "2026-12-20");
    client.get.mockClear();
    await s.clearDueRange();
    expect(s.query).toMatchObject({ dueFrom: "", dueTo: "" });
    expect(s.rangeError).toBeNull();
    expect(s.rangeActive).toBe(false);
    expect(client.get).toHaveBeenCalledTimes(1);
    expect(client.get).toHaveBeenCalledWith("/api/orders", { page: 1, pageSize: 20, sort: "priority" });
  });

  it("clearFilters and reset also clear the range", async () => {
    answerLists(client, []);
    const s = useOrdersStore();
    await s.setDueRange("2026-12-10", "2026-12-20");
    client.get.mockClear();
    await s.clearFilters();
    expect(client.get).toHaveBeenCalledTimes(1);
    expect(client.get).toHaveBeenCalledWith("/api/orders", { page: 1, pageSize: 20, sort: "priority" });
    expect(s.rangeActive).toBe(false);
    await s.setDueRange("2026-12-10", "2026-12-20");
    s.reset();
    expect(s.query).toMatchObject({ dueFrom: "", dueTo: "" });
    expect(s.rangeActive).toBe(false);
  });
});

describe("resetView", () => {
  it("goes back to the default view with one fetch and no leftover reveal", async () => {
    answerLists(client, []);
    const s = useOrdersStore();
    await s.setFilter("Pending");
    await s.setSearch("hinge");
    await s.setDueRange("2026-12-10", "2026-12-20");
    await s.setSort("quantity");
    await s.setSort("quantity");
    s.query.page = 3;
    client.get.mockClear();
    await s.resetView();
    expect(s.query).toEqual({ page: 1, pageSize: 20, filter: "All", q: "", sort: "priority", reverse: false, dueFrom: "", dueTo: "" });
    expect(s.rangeActive).toBe(false);
    expect(client.get).toHaveBeenCalledTimes(1);
    expect(client.get).toHaveBeenCalledWith("/api/orders", { page: 1, pageSize: 20, sort: "priority" });
  });
});

describe("query setters", () => {
  it("setSort on the active key flips reverse; a new key sets it false", async () => {
    answerLists(client, []);
    const s = useOrdersStore();
    await s.setSort("priority");
    expect(s.query.sort).toBe("priority");
    expect(s.query.reverse).toBe(true);
    await s.setSort("priority");
    expect(s.query.reverse).toBe(false);
    await s.setSort("priority");
    await s.setSort("due");
    expect(s.query.sort).toBe("due");
    expect(s.query.reverse).toBe(false);
  });

  it("setSort, setFilter and setSearch reset the page to 1 and refetch", async () => {
    answerLists(client, []);
    const s = useOrdersStore();
    for (const act of [() => s.setSort("due"), () => s.setFilter("Pending"), () => s.setSearch("hinge")]) {
      s.query.page = 3;
      client.get.mockClear();
      await act();
      expect(s.query.page).toBe(1);
      expect(client.get).toHaveBeenCalledTimes(1);
    }
    expect(s.query.filter).toBe("Pending");
    expect(s.query.q).toBe("hinge");
  });

  it("setPage sets the page and refetches", async () => {
    answerLists(client, []);
    const s = useOrdersStore();
    await s.setPage(2);
    expect(s.query.page).toBe(2);
    expect(client.get).toHaveBeenCalledWith("/api/orders", { page: 2, pageSize: 20, sort: "priority" });
  });

  it("clears the highlighted new order when the view changes", async () => {
    answerLists(client, []);
    const s = useOrdersStore();
    s.revealId = "ORD-1007";
    await s.setPage(2);
    expect(s.revealId).toBeNull();
  });
});

describe("changeStatus", () => {
  async function loaded(items: OrderDto[]) {
    answerLists(client, items);
    const s = useOrdersStore();
    await s.fetch();
    await s.fetchTop();
    client.get.mockClear();
    return s;
  }

  it("updates the row at once, then reports success with undo", async () => {
    const s = await loaded([order("ORD-1002", "Pending"), order("ORD-1003", "Pending")]);
    const patch = deferred<OrderDto>();
    client.patch.mockReturnValue(patch.promise);

    const run = s.changeStatus("ORD-1002", "In Progress");
    expect(s.items.find((o) => o.id === "ORD-1002")?.status).toBe("In Progress");
    expect(s.top.find((o) => o.id === "ORD-1002")?.status).toBe("In Progress");
    expect(client.patch).toHaveBeenCalledWith("/api/orders/ORD-1002", { status: "In Progress" });

    patch.resolve(order("ORD-1002", "In Progress"));
    await run;
    expect(s.notice).toMatchObject({ kind: "ok", text: "ORD-1002 is now In Progress." });
    expect(typeof s.notice?.undo).toBe("function");
    expect(s.notice?.retry).toBeUndefined();
  });

  it("refreshes the list and the top panel after a success", async () => {
    const s = await loaded([order("ORD-1002", "Pending")]);
    client.patch.mockResolvedValue(order("ORD-1002", "In Progress"));
    await s.changeStatus("ORD-1002", "In Progress");
    const calls = client.get.mock.calls.map((c) => c[1]);
    expect(calls).toContainEqual({ page: 1, pageSize: 20, sort: "priority" });
    expect(calls).toContainEqual({ status: "open", sort: "priority", pageSize: 3 });
  });

  it("the ok notice clears itself after 8000 ms", async () => {
    const s = await loaded([order("ORD-1002", "Pending")]);
    client.patch.mockResolvedValue(order("ORD-1002", "In Progress"));
    await s.changeStatus("ORD-1002", "In Progress");
    vi.advanceTimersByTime(7999);
    expect(s.notice).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(s.notice).toBeNull();
  });

  it("a newer notice cancels the old timer", async () => {
    const s = await loaded([order("ORD-1002", "Pending"), order("ORD-1003", "Pending")]);
    client.patch.mockResolvedValue(order("ORD-1002", "In Progress"));
    await s.changeStatus("ORD-1002", "In Progress");
    vi.advanceTimersByTime(5000);
    await s.changeStatus("ORD-1003", "In Progress");
    vi.advanceTimersByTime(5000);
    expect(s.notice?.text).toBe("ORD-1003 is now In Progress.");
    vi.advanceTimersByTime(3000);
    expect(s.notice).toBeNull();
  });

  it("undo sends the previous status and says it is back", async () => {
    const s = await loaded([order("ORD-1002", "Pending")]);
    client.patch.mockResolvedValue(order("ORD-1002", "In Progress"));
    answerLists(client, [order("ORD-1002", "In Progress")]); // what the server now holds
    await s.changeStatus("ORD-1002", "In Progress");
    client.patch.mockClear();
    client.patch.mockResolvedValue(order("ORD-1002", "Pending"));
    await s.notice?.undo?.();
    expect(client.patch).toHaveBeenCalledWith("/api/orders/ORD-1002", { status: "Pending" });
    expect(s.notice).toMatchObject({ kind: "ok", text: "ORD-1002 is back to Pending." });
    expect(s.notice?.undo).toBeUndefined();
  });

  it("on ApiError the row returns to its old status and an error notice with retry stays up", async () => {
    const s = await loaded([order("ORD-1002", "Pending")]);
    client.patch.mockRejectedValue(new ApiError(500, "The server did not respond."));
    await s.changeStatus("ORD-1002", "In Progress");
    expect(s.items[0]?.status).toBe("Pending");
    expect(s.top[0]?.status).toBe("Pending");
    expect(s.notice).toMatchObject({
      kind: "error",
      text: "Could not change ORD-1002 to In Progress. The server did not respond. It is still Pending.",
    });
    expect(typeof s.notice?.retry).toBe("function");
    expect(s.notice?.undo).toBeUndefined();
    vi.advanceTimersByTime(60_000);
    expect(s.notice?.kind).toBe("error");
  });

  it("a server message ends in one full stop, and no response reads 'The server did not respond.'", async () => {
    const s = await loaded([order("ORD-1002", "Pending")]);
    client.patch.mockRejectedValueOnce(new ApiError(500, "Something went wrong"));
    await s.changeStatus("ORD-1002", "In Progress");
    expect(s.notice?.text).toBe("Could not change ORD-1002 to In Progress. Something went wrong. It is still Pending.");
    client.patch.mockRejectedValueOnce(new ApiError(0, "Could not reach the server."));
    await s.changeStatus("ORD-1002", "In Progress");
    expect(s.notice?.text).toBe("Could not change ORD-1002 to In Progress. The server did not respond. It is still Pending.");
  });

  it("retry runs the same change again", async () => {
    const s = await loaded([order("ORD-1002", "Pending")]);
    client.patch.mockRejectedValueOnce(new ApiError(0, "Could not reach the server."));
    await s.changeStatus("ORD-1002", "In Progress");
    client.patch.mockResolvedValue(order("ORD-1002", "In Progress"));
    await s.notice?.retry?.();
    expect(client.patch).toHaveBeenLastCalledWith("/api/orders/ORD-1002", { status: "In Progress" });
    expect(s.notice).toMatchObject({ kind: "ok", text: "ORD-1002 is now In Progress." });
  });

  it("a 409 refreshes the list so the real status shows", async () => {
    const s = await loaded([order("ORD-1002", "Pending")]);
    client.patch.mockRejectedValue(new ApiError(409, "ORD-1002 is already In Progress."));
    answerLists(client, [order("ORD-1002", "In Progress")]);
    await s.changeStatus("ORD-1002", "Completed");
    expect(s.notice?.kind).toBe("error");
    expect(s.notice?.text).toBe("Could not change ORD-1002 to Completed. ORD-1002 is already In Progress.");
    expect(s.items[0]?.status).toBe("In Progress");
    expect(client.get).toHaveBeenCalled();
  });

  it("ignores a second change for the same order while one is in flight", async () => {
    const s = await loaded([order("ORD-1002", "Pending")]);
    const patch = deferred<OrderDto>();
    client.patch.mockReturnValue(patch.promise);
    const first = s.changeStatus("ORD-1002", "In Progress");
    await s.changeStatus("ORD-1002", "In Progress");
    expect(client.patch).toHaveBeenCalledTimes(1);
    patch.resolve(order("ORD-1002", "In Progress"));
    await first;
    // Free again afterwards.
    client.patch.mockResolvedValue(order("ORD-1002", "Completed"));
    await s.changeStatus("ORD-1002", "Completed");
    expect(client.patch).toHaveBeenCalledTimes(2);
  });

  it("a refresh that lands during the call does not undo the optimistic row", async () => {
    const s = await loaded([order("ORD-1002", "Pending")]);
    const patch = deferred<OrderDto>();
    client.patch.mockReturnValue(patch.promise);
    const run = s.changeStatus("ORD-1002", "In Progress");
    answerLists(client, [order("ORD-1002", "Pending")]);
    await s.fetch();
    expect(s.items[0]?.status).toBe("In Progress");
    patch.resolve(order("ORD-1002", "In Progress"));
    await run;
  });

  it("undo still works after the refresh dropped the row from every list", async () => {
    const s = await loaded([order("ORD-1002", "Pending")]);
    s.query.filter = "Pending";
    client.patch.mockResolvedValue(order("ORD-1002", "In Progress"));
    answerLists(client, [], []); // the row no longer matches the filter
    await s.changeStatus("ORD-1002", "In Progress");
    expect(s.items).toEqual([]);
    expect(s.top).toEqual([]);

    client.patch.mockClear();
    client.patch.mockResolvedValue(order("ORD-1002", "Pending"));
    await s.notice?.undo?.();
    expect(client.patch).toHaveBeenCalledWith("/api/orders/ORD-1002", { status: "Pending" });
    expect(s.notice).toMatchObject({ kind: "ok", text: "ORD-1002 is back to Pending." });
  });

  it("completing an order offers no undo, so nothing can move it back out of Completed", async () => {
    const s = await loaded([order("ORD-1002", "In Progress")]);
    client.patch.mockResolvedValue(order("ORD-1002", "Completed"));
    await s.changeStatus("ORD-1002", "Completed");
    expect(s.notice).toMatchObject({ kind: "ok", text: "ORD-1002 is now Completed." });
    expect(s.notice?.undo).toBeUndefined();
    expect(client.patch).toHaveBeenCalledTimes(1);
  });

  it("Set to pending offers an undo that goes back to In Progress", async () => {
    const s = await loaded([order("ORD-1002", "In Progress")]);
    client.patch.mockResolvedValue(order("ORD-1002", "Pending"));
    answerLists(client, [order("ORD-1002", "Pending")]);
    await s.changeStatus("ORD-1002", "Pending");
    expect(typeof s.notice?.undo).toBe("function");
    client.patch.mockClear();
    client.patch.mockResolvedValue(order("ORD-1002", "In Progress"));
    await s.notice?.undo?.();
    expect(client.patch).toHaveBeenCalledWith("/api/orders/ORD-1002", { status: "In Progress" });
    expect(s.notice).toMatchObject({ text: "ORD-1002 is back to In Progress." });
    expect(s.notice?.undo).toBeUndefined();
  });

  it("retry still works after a 409 refresh dropped the row", async () => {
    const s = await loaded([order("ORD-1002", "Pending")]);
    client.patch.mockRejectedValueOnce(new ApiError(409, "ORD-1002 cannot move to Completed."));
    answerLists(client, [], []);
    await s.changeStatus("ORD-1002", "Completed");
    expect(s.items).toEqual([]);

    client.patch.mockClear();
    client.patch.mockResolvedValue(order("ORD-1002", "Completed"));
    await s.notice?.retry?.();
    expect(client.patch).toHaveBeenCalledWith("/api/orders/ORD-1002", { status: "Completed" });
    expect(s.notice).toMatchObject({ kind: "ok", text: "ORD-1002 is now Completed." });
    expect(s.notice?.undo).toBeUndefined();
  });

  it("does nothing for an unknown order or an unchanged status", async () => {
    const s = await loaded([order("ORD-1002", "Pending")]);
    await s.changeStatus("ORD-9999", "In Progress");
    await s.changeStatus("ORD-1002", "Pending");
    expect(client.patch).not.toHaveBeenCalled();
  });
});

describe("changeStatus keeps the counts and the open history current", () => {
  const events: OrderEvent[] = [
    { id: 1, orderId: "ORD-1002", type: "CREATED", from: null, to: "Pending", actor: "m@x.co", at: "2026-12-10T08:40:00Z" },
  ];
  const afterEvents: OrderEvent[] = [
    { id: 2, orderId: "ORD-1002", type: "STATUS_CHANGED", from: "Pending", to: "In Progress", actor: "m@x.co", at: "2026-12-19T09:00:00Z" },
    ...events,
  ];

  /** Lists as usual; the history call answers from `history`, which a test can swap. */
  async function loaded(history: { current: OrderEvent[] }) {
    client.get.mockImplementation(async (path: string, params?: QueryParams) => {
      if (path === "/api/orders") return params?.pageSize === 3 ? list([order("ORD-1002")]) : list([order("ORD-1002"), order("ORD-1003")]);
      if (path.endsWith("/history")) return { events: history.current, total: history.current.length };
      throw new Error(`unexpected GET ${path}`);
    });
    const s = useOrdersStore();
    await s.fetch();
    await s.fetchTop();
    return s;
  }

  it("moves the counts the moment a change starts, and shows the server's counts after the refresh", async () => {
    const s = await loaded({ current: [] });
    const patch = deferred<OrderDto>();
    client.patch.mockReturnValue(patch.promise);

    const run = s.changeStatus("ORD-1002", "In Progress");
    expect(s.counts).toEqual({ all: 3, Pending: 1, "In Progress": 2, Completed: 0 });

    patch.resolve(order("ORD-1002", "In Progress"));
    await run;
    expect(s.counts).toEqual(COUNTS); // the refreshed list carries the real counts
  });

  it("puts the counts back when the change fails", async () => {
    const s = await loaded({ current: [] });
    client.patch.mockRejectedValue(new ApiError(500, "Something went wrong on the server."));
    await s.changeStatus("ORD-1002", "In Progress");
    expect(s.counts).toEqual(COUNTS);
  });

  it("never lets a count go below zero", async () => {
    const s = await loaded({ current: [] });
    s.counts = { all: 1, Pending: 0, "In Progress": 0, Completed: 0 };
    client.patch.mockReturnValue(deferred<OrderDto>().promise);
    void s.changeStatus("ORD-1002", "In Progress");
    expect(s.counts.Pending).toBe(0);
  });

  it("reloads the open order's history after its status changes", async () => {
    const history = { current: events };
    const s = await loaded(history);
    await s.select("ORD-1002");
    expect(s.history).toEqual(events);
    client.patch.mockResolvedValue(order("ORD-1002", "In Progress"));
    history.current = afterEvents;

    await s.changeStatus("ORD-1002", "In Progress");

    expect(s.history).toEqual(afterEvents);
    expect(client.get.mock.calls.filter((c) => c[0] === "/api/orders/ORD-1002/history")).toHaveLength(2);
  });

  it("keeps the old history on screen while the new one loads, with no empty or loading flash", async () => {
    const history = { current: events };
    const s = await loaded(history);
    await s.select("ORD-1002");
    const slow = deferred<{ events: OrderEvent[]; total: number }>();
    client.get.mockImplementation(async (path: string, params?: QueryParams) => {
      if (path.endsWith("/history")) return slow.promise;
      return params?.pageSize === 3 ? list([order("ORD-1002")]) : list([order("ORD-1002")]);
    });
    client.patch.mockResolvedValue(order("ORD-1002", "In Progress"));

    const run = s.changeStatus("ORD-1002", "In Progress");
    await vi.advanceTimersByTimeAsync(0);
    expect(s.history).toEqual(events);
    expect(s.historyLoading).toBe(false);

    slow.resolve({ events: afterEvents, total: 2 });
    await run;
    expect(s.history).toEqual(afterEvents);
  });

  it("does not reload the history of an order that is not open", async () => {
    const s = await loaded({ current: events });
    await s.select("ORD-1003");
    client.get.mockClear();
    client.patch.mockResolvedValue(order("ORD-1002", "In Progress"));
    await s.changeStatus("ORD-1002", "In Progress");
    expect(client.get.mock.calls.some((c) => String(c[0]).includes("ORD-1002/history"))).toBe(false);
  });

  it("drops a history reload that answers after the panel moved to another order", async () => {
    const s = await loaded({ current: events });
    await s.select("ORD-1002");
    const slow = deferred<{ events: OrderEvent[]; total: number }>();
    client.get.mockImplementation(async (path: string, params?: QueryParams) => {
      if (path === "/api/orders/ORD-1002/history") return slow.promise;
      if (path === "/api/orders/ORD-1003/history") return { events: [], total: 0 };
      return params?.pageSize === 3 ? list([order("ORD-1002")]) : list([order("ORD-1002"), order("ORD-1003")]);
    });
    client.patch.mockResolvedValue(order("ORD-1002", "In Progress"));
    const run = s.changeStatus("ORD-1002", "In Progress");
    await vi.advanceTimersByTimeAsync(0);
    await s.select("ORD-1003");
    slow.resolve({ events: afterEvents, total: 2 });
    await run;
    expect(s.selectedId).toBe("ORD-1003");
    expect(s.history).toEqual([]);
  });

  it("reloads the open history after a 409 as well, since the real state changed", async () => {
    const history = { current: events };
    const s = await loaded(history);
    await s.select("ORD-1002");
    history.current = afterEvents;
    client.patch.mockRejectedValue(new ApiError(409, "That status change is not allowed."));
    await s.changeStatus("ORD-1002", "In Progress");
    expect(s.history).toEqual(afterEvents);
  });
});

describe("createOrder", () => {
  const input = { product: "Gasket", quantity: 40, dueDate: "2026-12-30" };

  /** The list the server would send once the new order exists (or not). */
  function serverShows(rows: OrderDto[], counts: Counts = { ...COUNTS, all: 4, Pending: 3 }) {
    client.get.mockImplementation(async (path: string, params?: QueryParams) => {
      if (path === "/api/orders") return params?.pageSize === 3 ? list(rows.slice(0, 3)) : list(rows, counts, rows.length);
      throw new Error(`unexpected GET ${path}`);
    });
  }

  const created = () => order("ORD-1007", "Pending", { product: "Gasket", dueDate: "2026-12-30" });

  it("posts, keeps the current sort, filters and search, goes to page 1, reveals the new order and refreshes", async () => {
    serverShows([created(), order("ORD-1002")]);
    client.post.mockResolvedValue(created());
    const s = useOrdersStore();
    s.query.filter = "Pending";
    s.query.q = "gas";
    s.query.sort = "due";
    s.query.reverse = true;
    s.query.page = 4;

    await s.createOrder(input);

    expect(client.post).toHaveBeenCalledWith("/api/orders", input);
    expect(s.query).toMatchObject({ filter: "Pending", q: "gas", sort: "due", reverse: true, page: 1 });
    expect(s.revealId).toBe("ORD-1007");
    expect(s.notice).toMatchObject({ kind: "ok", text: "ORD-1007 was created." });
    expect(client.get).toHaveBeenCalledWith("/api/orders", {
      page: 1,
      pageSize: 20,
      sort: "due",
      dir: "reverse",
      status: "Pending",
      q: "gas",
    });
    expect(client.get).toHaveBeenCalledWith("/api/orders", { status: "open", sort: "priority", pageSize: 3 });
    vi.advanceTimersByTime(8000);
    expect(s.notice).toBeNull();
  });

  it("keeps the default Priority sort and a due-date range that still includes the new order", async () => {
    serverShows([created()]);
    client.post.mockResolvedValue(created());
    const s = useOrdersStore();
    await s.setDueRange("2026-12-25", "2026-12-31");
    client.get.mockClear();
    serverShows([created()]);

    await s.createOrder(input);

    expect(s.query).toMatchObject({ sort: "priority", reverse: false, dueFrom: "2026-12-25", dueTo: "2026-12-31" });
    expect(s.appliedRange).toEqual({ from: "2026-12-25", to: "2026-12-31" });
    expect(s.revealId).toBe("ORD-1007");
  });

  it("says the status filter hides the new order, and reveals nothing", async () => {
    serverShows([order("ORD-1005", "Completed")]);
    client.post.mockResolvedValue(created());
    const s = useOrdersStore();
    s.query.filter = "Completed";

    await s.createOrder(input);

    expect(s.revealId).toBeNull();
    expect(s.notice).toMatchObject({
      kind: "ok",
      text: 'ORD-1007 was created, but the current filters hide it. Use "Reset filters and sort" to see it.',
    });
  });

  it("says the search text hides the new order", async () => {
    serverShows([order("ORD-1003", "Pending", { product: "Aluminium hinge" })]);
    client.post.mockResolvedValue(created());
    const s = useOrdersStore();
    s.query.q = "hinge";

    await s.createOrder(input);

    expect(s.revealId).toBeNull();
    expect(s.notice?.text).toContain("the current filters hide it");
  });

  it("matches the search text against the order ID as well as the product", async () => {
    serverShows([created()]);
    client.post.mockResolvedValue(created());
    const s = useOrdersStore();
    s.query.q = "ord-1007";

    await s.createOrder(input);

    expect(s.revealId).toBe("ORD-1007");
    expect(s.notice?.text).toBe("ORD-1007 was created.");
  });

  it("says the due-date range hides the new order", async () => {
    serverShows([order("ORD-1002", "Pending", { dueDate: "2026-12-05" })]);
    client.post.mockResolvedValue(created());
    const s = useOrdersStore();
    await s.setDueRange("2026-12-01", "2026-12-10");

    await s.createOrder(input);

    expect(s.revealId).toBeNull();
    expect(s.notice?.text).toContain("the current filters hide it");
  });

  it("says when the new order matches the filters but is not on page 1 with the current sort", async () => {
    serverShows([order("ORD-1002"), order("ORD-1003")]);
    client.post.mockResolvedValue(created());
    const s = useOrdersStore();

    await s.createOrder(input);

    expect(s.revealId).toBeNull();
    expect(s.notice).toMatchObject({
      kind: "ok",
      text: "ORD-1007 was created. With the current sort it is on a later page.",
    });
  });

  it("does not guess about visibility when the refreshed list fails to load", async () => {
    client.post.mockResolvedValue(created());
    client.get.mockRejectedValue(new ApiError(500, "Something went wrong on the server."));
    const s = useOrdersStore();

    await s.createOrder(input);

    expect(s.notice).toMatchObject({ kind: "ok", text: "ORD-1007 was created." });
  });

  it("moves the counts at once, before the list comes back", async () => {
    const list1 = deferred<ListResponse>();
    client.post.mockResolvedValue(created());
    client.get.mockImplementation(async (path: string, params?: QueryParams) =>
      params?.pageSize === 3 ? list([]) : list1.promise,
    );
    const s = useOrdersStore();
    s.counts = { all: 3, Pending: 2, "In Progress": 1, Completed: 0 };

    const run = s.createOrder(input);
    await vi.advanceTimersByTimeAsync(0);
    expect(s.counts).toEqual({ all: 4, Pending: 3, "In Progress": 1, Completed: 0 });

    list1.resolve(list([created()], { all: 4, Pending: 3, "In Progress": 1, Completed: 0 }));
    await run;
  });

  it("rethrows the ApiError and sets no notice or query change on failure", async () => {
    const err = new ApiError(400, "Quantity must be a whole number.");
    client.post.mockRejectedValue(err);
    const s = useOrdersStore();
    s.query.filter = "Pending";
    await expect(s.createOrder(input)).rejects.toBe(err);
    expect(s.notice).toBeNull();
    expect(s.revealId).toBeNull();
    expect(s.query.filter).toBe("Pending");
    expect(client.get).not.toHaveBeenCalled();
  });
});

describe("selection and history", () => {
  const events: OrderEvent[] = [
    { id: 2, orderId: "ORD-1001", type: "STATUS_CHANGED", from: "Pending", to: "In Progress", actor: "m@x.co", at: "2026-12-14T07:55:00Z" },
    { id: 1, orderId: "ORD-1001", type: "CREATED", from: null, to: "Pending", actor: "m@x.co", at: "2026-12-10T08:40:00Z" },
  ];

  it("select loads the history; closeSelection clears both", async () => {
    client.get.mockResolvedValue({ events, total: 2 });
    const s = useOrdersStore();
    await s.select("ORD-1001");
    expect(client.get).toHaveBeenCalledWith("/api/orders/ORD-1001/history");
    expect(s.selectedId).toBe("ORD-1001");
    expect(s.history).toEqual(events);
    s.closeSelection();
    expect(s.selectedId).toBeNull();
    expect(s.history).toEqual([]);
  });

  it("clears the previous history first and ignores a stale response", async () => {
    const slow = deferred<{ events: OrderEvent[]; total: number }>();
    client.get.mockReturnValueOnce(slow.promise).mockResolvedValueOnce({ events: [], total: 0 });
    const s = useOrdersStore();
    s.history = events;
    const first = s.select("ORD-1001");
    expect(s.history).toEqual([]);
    await s.select("ORD-1002");
    slow.resolve({ events, total: 2 });
    await first;
    expect(s.selectedId).toBe("ORD-1002");
    expect(s.history).toEqual([]);
  });

  it("a response that arrives after closeSelection is dropped", async () => {
    const slow = deferred<{ events: OrderEvent[]; total: number }>();
    client.get.mockReturnValue(slow.promise);
    const s = useOrdersStore();
    const run = s.select("ORD-1001");
    s.closeSelection();
    slow.resolve({ events, total: 2 });
    await run;
    expect(s.history).toEqual([]);
  });

  it("a failed history load leaves an empty feed and a message", async () => {
    client.get.mockRejectedValue(new ApiError(404, "Order not found."));
    const s = useOrdersStore();
    await s.select("ORD-1001");
    expect(s.history).toEqual([]);
    expect(s.historyError).toBe("Order not found.");
  });
});

describe("dismissNotice", () => {
  it("clears the notice and its timer", async () => {
    answerLists(client, [order("ORD-1002", "Pending")]);
    client.patch.mockResolvedValue(order("ORD-1002", "In Progress"));
    const s = useOrdersStore();
    await s.fetch();
    await s.changeStatus("ORD-1002", "In Progress");
    s.dismissNotice();
    expect(s.notice).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("reset", () => {
  it("returns every part of the store to its starting state and stops the notice timer", async () => {
    answerLists(client, [order("ORD-1002", "Pending")]);
    client.patch.mockResolvedValue(order("ORD-1002", "In Progress"));
    const s = useOrdersStore();
    await s.fetch();
    await s.fetchTop();
    await s.select("ORD-1002");
    await s.changeStatus("ORD-1002", "In Progress");
    s.query.filter = "Pending";
    s.query.q = "x";
    s.query.page = 3;
    s.revealId = "ORD-1002";
    s.error = "boom";
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    s.reset();

    expect(s.query).toEqual({ page: 1, pageSize: 20, filter: "All", q: "", sort: "priority", reverse: false, dueFrom: "", dueTo: "" });
    expect(s.items).toEqual([]);
    expect(s.top).toEqual([]);
    expect(s.total).toBe(0);
    expect(s.counts).toEqual({ all: 0, Pending: 0, "In Progress": 0, Completed: 0 });
    expect(s.selectedId).toBeNull();
    expect(s.history).toEqual([]);
    expect(s.historyError).toBeNull();
    expect(s.notice).toBeNull();
    expect(s.revealId).toBeNull();
    expect(s.error).toBeNull();
    expect(s.loading).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("drops responses that were still in flight when it ran", async () => {
    const list1 = deferred<ListResponse>();
    const top1 = deferred<ListResponse>();
    client.get.mockImplementation((_path: string, params?: QueryParams) => (params?.pageSize === 3 ? top1.promise : list1.promise));
    const s = useOrdersStore();
    const fetching = s.fetch();
    const fetchingTop = s.fetchTop();
    s.reset();
    list1.resolve(list([order("ORD-1001")]));
    top1.resolve(list([order("ORD-1001")]));
    await fetching;
    await fetchingTop;
    expect(s.items).toEqual([]);
    expect(s.top).toEqual([]);
    expect(s.loading).toBe(false);
  });

  it("forgets in-flight status changes, so a failure after reset sets no notice", async () => {
    answerLists(client, [order("ORD-1002", "Pending")]);
    const s = useOrdersStore();
    await s.fetch();
    const patch = deferred<OrderDto>();
    client.patch.mockReturnValue(patch.promise);
    const change = s.changeStatus("ORD-1002", "In Progress");
    s.reset();
    patch.reject(new ApiError(500, "Something went wrong."));
    await change;
    expect(s.notice).toBeNull();
    expect(s.items).toEqual([]);
  });
});
