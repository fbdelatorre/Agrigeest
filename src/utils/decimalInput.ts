// Accept either decimal separator without silently deleting characters (2.4
// must never become 24). Grouping separators and malformed input need review.
export function decimalInput(value: string): number {
  const text = value.trim();
  if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(text)) return NaN;
  const number = Number(text.replace(',', '.'));
  return Number.isFinite(number) ? number : NaN;
}
