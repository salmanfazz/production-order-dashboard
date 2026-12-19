const MAX_INT4 = 2_147_483_647;

/**
 * Parses the API form of an order id, `ORD-<digits>`, into the database key.
 * Only the exact canonical form is accepted: case-sensitive, ASCII digits, no sign,
 * no leading zero, and a value that fits a Postgres integer. Anything else returns null.
 */
export function parseOrderId(raw: string): number | null {
  const match = /^ORD-([1-9][0-9]{0,9})$/.exec(raw);
  if (!match?.[1]) return null;
  const n = Number(match[1]);
  return n <= MAX_INT4 ? n : null;
}

export function formatOrderId(id: number): string {
  return `ORD-${id}`;
}
