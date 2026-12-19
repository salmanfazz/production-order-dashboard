import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { api as sharedApi } from "../api";
import { ApiError } from "../api/client";
import type { ApiClient, QueryParams } from "../api/client";
import { isRealDate } from "../lib/dates";
import type { Counts, HistoryResponse, ListResponse, OrderDto, OrderEvent, Status } from "../api/types";

export type { SortKey } from "../lib/sorting";
import type { SortKey } from "../lib/sorting";
export type StatusFilter = "All" | Status;

export interface OrdersQuery {
  page: number;
  pageSize: number;
  filter: StatusFilter;
  q: string;
  sort: SortKey;
  reverse: boolean;
  /** The due-date range the pickers show (YYYY-MM-DD, or "" for not set). Applied to the list only while it is valid. */
  dueFrom: string;
  dueTo: string;
}

export interface Notice {
  kind: "ok" | "error";
  text: string;
  undo?: () => void | Promise<void>;
  retry?: () => void | Promise<void>;
}

export interface NewOrderInput {
  product: string;
  quantity: number;
  dueDate: string;
}

const PAGE_SIZE = 20;
const TOP_COUNT = 3;
const NOTICE_MS = 8000;
const EMPTY_COUNTS: Counts = { all: 0, Pending: 0, "In Progress": 0, Completed: 0 };

// The client is read through this hook so tests can swap in a fake.
let override: ApiClient | null = null;

/** Replaces the API client the orders store uses (tests only). Pass null to go back to the shared one. */
export function setOrdersApi(client: ApiClient | null): void {
  override = client;
}

function client(): ApiClient {
  return override ?? sharedApi;
}

function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}

/** Shown when the very first load fails because the server did not answer or crashed (a paused or cold-starting host). */
export const WAKING_MESSAGE = "The server is waking up or unreachable.";

const INCOMPLETE_MESSAGE = "The server returned an incomplete list.";

/** Shown under the date pickers when the From date is after the To date. */
export const RANGE_MESSAGE = "The From date must be on or before the To date. The list still shows the last valid range.";

/** A picker value the server would accept: a real YYYY-MM-DD date, otherwise "not set". */
function cleanDate(value: string): string {
  return isRealDate(value) ? value : "";
}

/** A product name for comparing: no spaces around it, runs of spaces collapsed, capitals ignored. */
function sameNameKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/** The reason part of a failed status change, as one sentence with a single full stop. */
function reasonOf(error: unknown): string {
  const raw = error instanceof ApiError && error.code === 0 ? "The server did not respond." : messageOf(error);
  return `${raw.trim().replace(/\.+$/, "")}.`;
}

export const useOrdersStore = defineStore("orders", () => {
  const query = ref<OrdersQuery>({
    page: 1,
    pageSize: PAGE_SIZE,
    filter: "All",
    q: "",
    sort: "priority",
    reverse: false,
    dueFrom: "",
    dueTo: "",
  });
  // The range the list was last loaded with. It only changes to a valid range, so an invalid one never reaches the server.
  const applied = ref({ from: "", to: "" });
  const rangeError = ref<string | null>(null);
  const items = ref<OrderDto[]>([]);
  const total = ref(0);
  const counts = ref<Counts>({ ...EMPTY_COUNTS });
  const top = ref<OrderDto[]>([]);
  const loading = ref(false);
  const error = ref<string | null>(null);
  const selectedId = ref<string | null>(null);
  const history = ref<OrderEvent[]>([]);
  const historyError = ref<string | null>(null);
  const historyLoading = ref(false);
  const notice = ref<Notice | null>(null);
  const revealId = ref<string | null>(null);
  /** True while a valid due-date range is narrowing the list. */
  const rangeActive = computed(() => applied.value.from !== "" || applied.value.to !== "");

  // Newest-request-wins counters: a slower, older response is ignored.
  let listSeq = 0;
  let topSeq = 0;
  let historySeq = 0;
  // Orders with a status change in flight, and the status each one is heading to.
  const pending = new Map<string, Status>();
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  // Bumped by reset(): work that started before it must not touch the store afterwards.
  let generation = 0;
  // True once a list load has succeeded; the "waking up" wording is only for a first load that fails.
  let loadedOnce = false;

  function withPending(rows: OrderDto[]): OrderDto[] {
    if (pending.size === 0) return rows;
    return rows.map((o) => {
      const to = pending.get(o.id);
      return to ? { ...o, status: to } : o;
    });
  }

  function setRowStatus(id: string, status: Status): void {
    const apply = (rows: OrderDto[]) => rows.map((o) => (o.id === id ? { ...o, status } : o));
    items.value = apply(items.value);
    top.value = apply(top.value);
  }

  /** Moves one order between two status counts at once, so the filter chips and the header agree with the row. */
  function shiftCounts(from: Status, to: Status): void {
    const next = { ...counts.value };
    next[from] = Math.max(0, next[from] - 1);
    next[to] += 1;
    counts.value = next;
  }

  /** True when the order would be in the list under the current status filter, search text and due-date range. */
  function matchesView(o: OrderDto): boolean {
    const { filter, q } = query.value;
    if (filter !== "All" && o.status !== filter) return false;
    const text = q.trim().toLowerCase();
    if (text !== "" && !o.id.toLowerCase().includes(text) && !o.product.toLowerCase().includes(text)) return false;
    const { from, to } = applied.value;
    if (from && o.dueDate < from) return false;
    if (to && o.dueDate > to) return false;
    return true;
  }

  function setNotice(next: Notice | null): void {
    clearTimeout(noticeTimer);
    noticeTimer = undefined;
    notice.value = next;
    if (next?.kind === "ok") {
      noticeTimer = setTimeout(() => {
        notice.value = null;
        noticeTimer = undefined;
      }, NOTICE_MS);
    }
  }

  function dismissNotice(): void {
    setNotice(null);
  }

  function listParams(): QueryParams {
    const { page, pageSize, filter, q, sort, reverse } = query.value;
    const params: QueryParams = { page, pageSize, sort };
    if (filter !== "All") params.status = filter;
    const text = q.trim();
    if (text) params.q = text;
    if (reverse) params.dir = "reverse";
    if (applied.value.from) params.dueFrom = applied.value.from;
    if (applied.value.to) params.dueTo = applied.value.to;
    return params;
  }

  async function fetch(): Promise<void> {
    const seq = ++listSeq;
    loading.value = true;
    try {
      for (;;) {
        const res = await client().get<ListResponse>("/api/orders", listParams());
        if (seq !== listSeq) return;
        const page = query.value.page;
        if (res.items.length === 0 && res.total > 0 && page === 1) {
          // The server says rows exist but sent none for page 1. Show the error panel (with Try again) rather than loading forever.
          error.value = INCOMPLETE_MESSAGE;
          return;
        }
        total.value = res.total;
        counts.value = res.counts;
        if (res.items.length === 0 && res.total > 0 && page > 1) {
          // The page no longer exists (the total shrank): step back to the last one that does.
          query.value.page = Math.min(page - 1, Math.max(1, Math.ceil(res.total / query.value.pageSize)));
          continue;
        }
        items.value = withPending(res.items);
        error.value = null;
        loadedOnce = true;
        return;
      }
    } catch (e) {
      if (seq !== listSeq) return;
      const unreachable = e instanceof ApiError && (e.code === 0 || e.code >= 500);
      error.value = !loadedOnce && unreachable ? WAKING_MESSAGE : messageOf(e);
    } finally {
      if (seq === listSeq) loading.value = false;
    }
  }

  async function fetchTop(): Promise<void> {
    const seq = ++topSeq;
    try {
      const res = await client().get<ListResponse>("/api/orders", { status: "open", sort: "priority", pageSize: TOP_COUNT });
      if (seq !== topSeq) return;
      top.value = withPending(res.items);
    } catch {
      // The priority cards keep their last contents; the main list reports load errors.
    }
  }

  function refresh(): Promise<unknown> {
    return Promise.all([fetch(), fetchTop()]);
  }

  async function setFilter(filter: StatusFilter): Promise<void> {
    query.value.filter = filter;
    query.value.page = 1;
    revealId.value = null;
    await fetch();
  }

  async function setSearch(q: string): Promise<void> {
    query.value.q = q;
    query.value.page = 1;
    revealId.value = null;
    await fetch();
  }

  /**
   * Sets the due-date range from the two pickers. A From date after the To date is not sent: the message is
   * set, the pickers keep what was typed and the list stays as it was, so nothing breaks. Fixing either date refetches.
   */
  async function setDueRange(from: string, to: string): Promise<void> {
    const f = cleanDate(from);
    const t = cleanDate(to);
    query.value.dueFrom = f;
    query.value.dueTo = t;
    if (f && t && f > t) {
      rangeError.value = RANGE_MESSAGE;
      return;
    }
    rangeError.value = null;
    if (f === applied.value.from && t === applied.value.to) return;
    applied.value = { from: f, to: t };
    query.value.page = 1;
    revealId.value = null;
    await fetch();
  }

  async function clearDueRange(): Promise<void> {
    await setDueRange("", "");
  }

  function resetDueRange(): void {
    query.value.dueFrom = "";
    query.value.dueTo = "";
    applied.value = { from: "", to: "" };
    rangeError.value = null;
  }

  /** Back to All, no search and no date range, on page 1, with a single refetch. Always refetches, even if nothing was active. */
  async function clearFilters(): Promise<void> {
    query.value.filter = "All";
    query.value.q = "";
    resetDueRange();
    query.value.page = 1;
    revealId.value = null;
    await fetch();
  }

  /** The default view: All statuses, no search, no date range, priority sort (highest first), page 1. One refetch. */
  async function resetView(): Promise<void> {
    query.value.filter = "All";
    query.value.q = "";
    query.value.sort = "priority";
    query.value.reverse = false;
    resetDueRange();
    query.value.page = 1;
    revealId.value = null;
    await fetch();
  }

  async function setSort(key: SortKey): Promise<void> {
    if (query.value.sort === key) {
      query.value.reverse = !query.value.reverse;
    } else {
      query.value.sort = key;
      query.value.reverse = false;
    }
    query.value.page = 1;
    revealId.value = null;
    await fetch();
  }

  async function setPage(page: number): Promise<void> {
    query.value.page = page;
    revealId.value = null;
    await fetch();
  }

  /** A change the user starts from a loaded row. Does nothing for an unknown order or an unchanged status. */
  async function changeStatus(id: string, to: Status): Promise<void> {
    const row = items.value.find((o) => o.id === id) ?? top.value.find((o) => o.id === id);
    if (!row || row.status === to) return;
    await applyChange(id, to, row.status, false);
  }

  /**
   * Sends one status change. `previous` is the status to go back to if it fails. Undo and retry call
   * this directly, so they work even when the row has since left the loaded lists.
   * Completed is final: a Complete is never offered an Undo, since the only way back would leave Completed.
   */
  async function applyChange(id: string, to: Status, previous: Status, isUndo: boolean): Promise<void> {
    if (pending.has(id)) return;
    const startedIn = generation;
    pending.set(id, to);
    setRowStatus(id, to);
    shiftCounts(previous, to);
    try {
      await client().patch<OrderDto>(`/api/orders/${encodeURIComponent(id)}`, { status: to });
    } catch (e) {
      if (startedIn !== generation) return;
      pending.delete(id);
      setRowStatus(id, previous);
      shiftCounts(to, previous);
      setNotice({
        kind: "error",
        // After a 409 the list is refreshed to the real status, so the note about the old one is left out.
        text: `Could not change ${id} to ${to}. ${reasonOf(e)}${
          e instanceof ApiError && e.code === 409 ? "" : ` It is still ${previous}.`
        }`,
        retry: () => applyChange(id, to, previous, isUndo),
      });
      if (e instanceof ApiError && e.code === 409) await Promise.all([refresh(), reloadHistory(id)]);
      return;
    }
    if (startedIn !== generation) return;
    pending.delete(id);
    setNotice({
      kind: "ok",
      text: isUndo ? `${id} is back to ${to}.` : `${id} is now ${to}.`,
      undo: isUndo || to === "Completed" ? undefined : () => applyChange(id, previous, to, true),
    });
    await Promise.all([refresh(), reloadHistory(id)]);
  }

  /**
   * Creates an order. A failure is rethrown for the dialog to show; it sets no global notice.
   * The view (sort, status filter, search and due-date range) stays as the user left it; only the page goes back to 1.
   * The new row is highlighted when the refreshed list shows it, and the notice says why when it does not.
   */
  async function createOrder(input: NewOrderInput): Promise<void> {
    const startedIn = generation;
    const created = await client().post<OrderDto>("/api/orders", input);
    if (startedIn !== generation) return;
    const next = { ...counts.value, all: counts.value.all + 1 };
    next[created.status] += 1;
    counts.value = next;
    query.value.page = 1;
    revealId.value = created.id;
    setNotice({ kind: "ok", text: `${created.id} was created.` });
    await refresh();
    if (startedIn !== generation || error.value !== null) return;
    if (items.value.some((o) => o.id === created.id)) return;
    revealId.value = null;
    setNotice({
      kind: "ok",
      text: matchesView(created)
        ? `${created.id} was created. With the current sort it is on a later page.`
        : `${created.id} was created, but the current filters hide it. Use "Reset filters and sort" to see it.`,
    });
  }

  /**
   * Existing orders whose product name is the same as `name` (capitals and extra spaces ignored), for the New order
   * warning. It asks the server's search, so it sees every order, not just the loaded page; the server returns up to 100
   * orders that contain the text, so an exact match is only missed when more than 100 other orders contain it too.
   */
  async function findSameProduct(name: string): Promise<OrderDto[]> {
    // Runs of spaces are collapsed in the search text too, so "Brass  fitting" still finds "Brass fitting".
    const text = name.trim().replace(/\s+/g, " ");
    const res = await client().get<ListResponse>("/api/orders", { q: text, pageSize: 100, sort: "product" });
    const wanted = sameNameKey(text);
    return res.items.filter((o) => sameNameKey(o.product) === wanted);
  }

  async function select(id: string): Promise<void> {
    const seq = ++historySeq;
    selectedId.value = id;
    history.value = [];
    historyError.value = null;
    historyLoading.value = true;
    try {
      const res = await client().get<HistoryResponse>(`/api/orders/${encodeURIComponent(id)}/history`);
      if (seq !== historySeq) return;
      history.value = res.events;
    } catch (e) {
      if (seq !== historySeq) return;
      historyError.value = messageOf(e);
    } finally {
      if (seq === historySeq) historyLoading.value = false;
    }
  }

  /**
   * Re-reads the open order's history after its status changed, without clearing the panel first, so it never
   * flashes empty. A reload for an order that is no longer open, or that a newer load has overtaken, is dropped.
   */
  async function reloadHistory(id: string): Promise<void> {
    if (selectedId.value !== id) return;
    const seq = ++historySeq;
    try {
      const res = await client().get<HistoryResponse>(`/api/orders/${encodeURIComponent(id)}/history`);
      if (seq !== historySeq) return;
      history.value = res.events;
      historyError.value = null;
    } catch (e) {
      if (seq !== historySeq) return;
      historyError.value = messageOf(e);
    }
  }

  function closeSelection(): void {
    historySeq++;
    selectedId.value = null;
    history.value = [];
    historyError.value = null;
    historyLoading.value = false;
  }

  /** Back to the starting state, for sign-out and an expired session, so the next login sees nothing of this one. */
  function reset(): void {
    generation++;
    listSeq++;
    topSeq++;
    historySeq++;
    clearTimeout(noticeTimer);
    noticeTimer = undefined;
    pending.clear();
    loadedOnce = false;
    query.value = { page: 1, pageSize: PAGE_SIZE, filter: "All", q: "", sort: "priority", reverse: false, dueFrom: "", dueTo: "" };
    applied.value = { from: "", to: "" };
    rangeError.value = null;
    items.value = [];
    total.value = 0;
    counts.value = { ...EMPTY_COUNTS };
    top.value = [];
    loading.value = false;
    error.value = null;
    selectedId.value = null;
    history.value = [];
    historyError.value = null;
    historyLoading.value = false;
    notice.value = null;
    revealId.value = null;
  }

  return {
    query,
    items,
    total,
    counts,
    top,
    loading,
    error,
    selectedId,
    history,
    historyError,
    historyLoading,
    notice,
    revealId,
    rangeError,
    rangeActive,
    appliedRange: applied,
    fetch,
    fetchTop,
    setFilter,
    setSearch,
    setDueRange,
    clearDueRange,
    clearFilters,
    resetView,
    setSort,
    setPage,
    changeStatus,
    createOrder,
    findSameProduct,
    select,
    closeSelection,
    dismissNotice,
    reset,
  };
});
