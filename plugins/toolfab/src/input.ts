/** Host payloads and registry JSON are untrusted; only record shape is established here. */
export type JsonRecord = Record<string, unknown>;
/** Preserve unknown fields for inherited hooks; individual consumers narrow the fields they use. */
export function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
/** Parse a record without assigning unchecked JSON to a semantic interface. */
export function parseRecord(text: string): JsonRecord {
  const value: unknown = JSON.parse(text);
  if (!isRecord(value)) throw new Error('Expected a JSON object');
  return value;
}
/** Runtime array guard avoids the built-in guard's unchecked element type. */
export function isArray(value: unknown): value is unknown[] { return Array.isArray(value); }
/** Host envelope fields remain unknown until a hook checks their individual meaning. */
export interface HookInput {
  tool_name?: unknown;
  hook_event_name?: unknown;
  cwd?: unknown;
  /** Codex supplies a turn identifier on its Bash hook payload. */
  turn_id?: unknown;
  tool_input?: JsonRecord;
}
/** Host tool input is record-shaped when present; unrelated fields remain untrusted. */
export function parseInput(text: string): HookInput {
  const record = parseRecord(text);
  return { tool_name: record['tool_name'], hook_event_name: record['hook_event_name'], cwd: record['cwd'], turn_id: record['turn_id'], ...(isRecord(record['tool_input']) ? { tool_input: record['tool_input'] } : {}) };
}
/** A registered executable path survives independently of optional, untrusted registry metadata. */
export interface Tool {
  path: string;
  name?: unknown;
  status?: unknown;
  /** The live name recorded at approval and its corresponding execution grant. */
  approvedName?: unknown;
  permissionRule?: unknown;
  /** Registry declarations are validated separately from the tool's path and pin. */
  replaces?: unknown;
  args?: unknown;
  purpose?: unknown;
  approvedSha256?: unknown;
}
/** Establish only the identity needed by invocation/pin guards; consumers narrow unrelated fields when used. */
export function isTool(value: unknown): value is Tool {
  return isRecord(value) && typeof value['path'] === 'string';
}
/** Preserve inherited display coercion without treating display metadata as executable identity or approval. */
export function metadataText(value: unknown): string {
  return String(value);
}
