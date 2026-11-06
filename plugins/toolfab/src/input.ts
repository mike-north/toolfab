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
  tool_input?: JsonRecord;
}
/** Host tool input is record-shaped when present; unrelated fields remain untrusted. */
export function parseInput(text: string): HookInput {
  const record = parseRecord(text);
  return { tool_name: record['tool_name'], hook_event_name: record['hook_event_name'], cwd: record['cwd'], ...(isRecord(record['tool_input']) ? { tool_input: record['tool_input'] } : {}) };
}
/** Narrow a legacy registry entry without changing its stored representation. */
export interface Tool {
  path: string;
  name?: string;
  status?: string;
  covers?: unknown[];
  args?: string;
  purpose?: string;
  approvedSha256?: string;
}
/** Registry entries are usable only when their path and optional textual fields are meaningful. */
export function isTool(value: unknown): value is Tool {
  return isRecord(value) && typeof value['path'] === 'string' &&
    ['name','status','args','purpose','approvedSha256'].every(key => value[key] === undefined || typeof value[key] === 'string') &&
    (value['covers'] === undefined || isArray(value['covers']));
}
