const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function plural(n: number, unit: string): string {
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

/** "Wed 16 Dec" for a `YYYY-MM-DD` date (with the year when asked). Anything else is returned as given. */
export function formatDate(dueDate: string, withYear = false): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dueDate);
  if (!match) return dueDate;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return dueDate;
  }
  const text = `${WEEKDAYS[date.getUTCDay()]} ${day} ${MONTHS[month - 1]}`;
  return withYear ? `${text} ${year}` : text;
}

/** The table's due-date text: the date, plus "(N days late)" for an overdue order. Uses the API's day count. */
export function formatDue(dueDate: string, daysUntilDue: number, overdue: boolean): string {
  const text = formatDate(dueDate);
  return overdue ? `${text} (${plural(Math.abs(daysUntilDue), "day")} late)` : text;
}

/** "due today", "due tomorrow", "due in 6 days" or "overdue by 2 days", from the API's day count. */
export function dueWord(daysUntilDue: number): string {
  if (daysUntilDue < 0) return `overdue by ${plural(-daysUntilDue, "day")}`;
  if (daysUntilDue === 0) return "due today";
  if (daysUntilDue === 1) return "due tomorrow";
  return `due in ${daysUntilDue} days`;
}

/** Today's date as `YYYY-MM-DD` in UTC, the day the server uses to judge due dates. */
export function utcToday(): string {
  return new Date().toISOString().slice(0, 10);
}

/** True for a real calendar date written as `YYYY-MM-DD` (so not 2026-02-30). */
export function isRealDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** The years the due-date range pickers accept. Typing a year passes through 0002, 0020 and 0202 on the way to 2026. */
export const PICKER_MIN_YEAR = 1900;
export const PICKER_MAX_YEAR = 2200;

/** True for a real `YYYY-MM-DD` date whose year is one a person would pick, so a half-typed year never counts. */
export function isPlausibleDate(value: string): boolean {
  if (!isRealDate(value)) return false;
  const year = Number(value.slice(0, 4));
  return year >= PICKER_MIN_YEAR && year <= PICKER_MAX_YEAR;
}

/** Whole days from one `YYYY-MM-DD` date to another (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** "Mon 14 Dec, 07:55" in the viewer's local time, for a history entry. Anything unparseable is returned as given. */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${WEEKDAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}, ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
