import { describe, expect, it } from "vitest";
import { screenState } from "../src/lib/screenState";
import type { ScreenInput } from "../src/lib/screenState";

const base: ScreenInput = { error: false, itemCount: 0, total: 0, loading: false, countAll: 0, filtered: false };

const table: Array<[string, Partial<ScreenInput>, Partial<ReturnType<typeof screenState>>]> = [
  ["first load in flight: skeleton", { loading: true }, { panel: "loading", toolbar: true, pagination: false }],
  ["error with nothing to show: error panel", { error: true }, { panel: "error", toolbar: true, pagination: false }],
  ["error beats loading while Try again is running", { error: true, loading: true }, { panel: "error" }],
  ["error beats an empty database", { error: true, countAll: 0 }, { panel: "error" }],
  ["empty database: empty panel and no toolbar", {}, { panel: "empty", toolbar: false, pagination: false }],
  ["empty database while loading: skeleton, toolbar kept", { loading: true }, { panel: "loading", toolbar: true }],
  ["filter active, nothing found", { countAll: 6, filtered: true }, { panel: "noMatch", toolbar: true, pagination: false }],
  ["filter active, nothing found, database empty: still no match, toolbar kept", { filtered: true }, { panel: "noMatch", toolbar: true }],
  ["no filter, orders exist, nothing listed: no match", { countAll: 6 }, { panel: "noMatch" }],
  ["filter changed, refetching with nothing shown: skeleton", { countAll: 6, filtered: true, loading: true }, { panel: "loading" }],
  ["items exist: table with pagination", { itemCount: 6, total: 6, countAll: 6 }, { panel: "table", inlineError: false, pagination: true, toolbar: true }],
  ["refetch with items: keep the table", { itemCount: 6, total: 6, countAll: 6, loading: true }, { panel: "table", pagination: true }],
  ["failed refresh with items: table plus inline error", { itemCount: 6, total: 6, countAll: 6, error: true }, { panel: "table", inlineError: true, pagination: true }],
  ["items empty but total > 0 (race): loading, no 'Showing 0 to 0'", { total: 20, countAll: 20 }, { panel: "loading", pagination: false }],
  ["items empty, total > 0, filter active: loading", { total: 3, countAll: 20, filtered: true }, { panel: "loading" }],
];

describe("screenState", () => {
  it.each(table)("%s", (_name, input, expected) => {
    expect(screenState({ ...base, ...input })).toMatchObject(expected);
  });

  it("is a pure function of its input", () => {
    const input = { ...base, itemCount: 2, total: 2, countAll: 2 };
    expect(screenState(input)).toEqual(screenState({ ...input }));
  });
});
