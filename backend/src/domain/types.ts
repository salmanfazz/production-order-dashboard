export const STATUSES = ["Pending", "In Progress", "Completed"] as const;
export type Status = (typeof STATUSES)[number];

export type Level = "High" | "Medium" | "Low";

export interface Order {
  id: number;
  product: string;
  quantity: number;
  status: Status;
  dueDate: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface OrderEvent {
  id: number;
  orderId: number;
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
