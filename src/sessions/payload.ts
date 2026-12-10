// Called with parsed JSON only. Sorting object keys keeps array order and
// JSON scalar types intact for structural duplicate comparisons.
export function canonicalPayload(event: unknown): string {
  return JSON.stringify(event, (_key, value: unknown) => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return value;
    if ((JSON as JSON & { isRawJSON(input: unknown): boolean }).isRawJSON(value)) return value;
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
  });
}
