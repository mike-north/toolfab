/** Narrow untrusted values at IO boundaries without assigning JSON an unchecked type.
 * @internal
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
/** Array elements remain unknown until their consumer establishes their meaning.
 * @internal
 */
export function isArray(value: unknown): value is unknown[] { return Array.isArray(value); }
/** Internal algorithm and fixture invariants must fail explicitly rather than assert away absence.
 * @internal
 */
export function required<T>(value: T): NonNullable<T> {
  if (value === undefined || value === null) throw new Error('Expected a defined value');
  return value;
}
/** Unknown thrown values remain printable without pretending every exception is an Error.
 * @internal
 */
export function errorMessage(value: unknown): string { return value instanceof Error ? value.message : String(value); }
