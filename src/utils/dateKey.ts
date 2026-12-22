/** Calendar days belong to the device's local timezone, including daylight-saving changes. */
export function localDateKey(date = new Date()): string {
  if (!Number.isFinite(date.getTime())) throw new Error("Invalid date.");
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function dateFromKey(key: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) throw new Error("Use a date in YYYY-MM-DD format.");
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(year, month - 1, day, 12);
  if (year < 1900 || year > 2200 || localDateKey(date) !== key) throw new Error("Enter a valid calendar date.");
  return date;
}

export function shiftDateKey(key: string, days: number): string {
  const date = dateFromKey(key);
  date.setDate(date.getDate() + days);
  return localDateKey(date);
}
