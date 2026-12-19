import type { Status } from "./types";

// Completed is final: nothing leaves it.
const TRANSITIONS: Record<Status, readonly Status[]> = {
  Pending: ["In Progress"],
  "In Progress": ["Pending", "Completed"],
  Completed: [],
};

export function canTransition(from: Status, to: Status): boolean {
  return TRANSITIONS[from].includes(to);
}
