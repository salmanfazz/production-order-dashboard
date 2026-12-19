import type { Status } from "./types";

const TRANSITIONS: Record<Status, readonly Status[]> = {
  Pending: ["In Progress"],
  "In Progress": ["Pending", "Completed"],
  Completed: ["In Progress"],
};

export function canTransition(from: Status, to: Status): boolean {
  return TRANSITIONS[from].includes(to);
}
