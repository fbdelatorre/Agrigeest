// Accept either decimal separator without silently deleting characters (2.4
// must never become 24). Grouping separators and malformed input need review.
export function decimalInput(value: string): number {
  const text = value.trim();
  if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?$/i.test(text)) return NaN;
  const number = Number(text.replace(',', '.'));
  return Number.isFinite(number) ? number : NaN;
}

function parts(value: number) {
  if (!Number.isFinite(value)) return null;
  const [coefficient, exponent = '0'] = Math.abs(value).toString().split('e');
  let scale = (coefficient.split('.')[1]?.length ?? 0) - Number(exponent);
  let integer = BigInt(coefficient.replace('.', '')) * (value < 0 ? -1n : 1n);
  if (scale < 0) { integer *= 10n ** BigInt(-scale); scale = 0; }
  return {integer, scale};
}
function decimalValue(integer: bigint, scale: number) {
  const digits = (integer < 0 ? -integer : integer).toString().padStart(scale + 1, '0');
  return Number((integer < 0 ? '-' : '') + (scale ? digits.slice(0, -scale) + '.' + digits.slice(-scale) : digits));
}
// Work in base ten before serializing quantities to PostgreSQL numeric. This
// avoids false shortages and microscopic balances from binary float arithmetic.
export function decimalMultiply(first: number, second: number): number {
  const a = parts(first), b = parts(second);
  return a && b ? decimalValue(a.integer * b.integer, a.scale + b.scale) : NaN;
}
export function decimalAdd(first: number, second: number): number {
  const a = parts(first), b = parts(second);
  if (!a || !b) return NaN;
  const scale = Math.max(a.scale, b.scale);
  return decimalValue(a.integer * 10n ** BigInt(scale - a.scale) + b.integer * 10n ** BigInt(scale - b.scale), scale);
}
// Only a rate inferred for the form is rounded; the stored quantity is retained.
export function inferredRate(quantity: number, size: number): number {
  const value = quantity / size;
  return Number.isFinite(value) ? Number(value.toPrecision(15)) : NaN;
}
