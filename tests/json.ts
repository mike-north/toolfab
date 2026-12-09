/** Test fixture readers establish runtime JSON shape so assertions never depend on unchecked casts. */
import assert from 'node:assert/strict';
import { _isRecord, _isArray } from '../packages/toolfab/src/lib/validation.js';
/** Read an object while preserving every unknown field for explicit test assertions. */
export function record(text: string): Record<string, unknown> {
 const value: unknown = JSON.parse(text); assert.ok(_isRecord(value)); return value;
}
/** Registry fixtures contain a numeric schema version and record-shaped tools. */
export function registry(text: string): { version: number; tools: Record<string, unknown>[] } {
 const value = record(text); const tools = value['tools'];
 assert.ok(typeof value['version'] === 'number' && _isArray(tools) && tools.every(_isRecord));
 return { ...value, version: value['version'], tools };
}
/** Settings fixtures preserve unrelated settings and validate the permission list used in assertions. */
export function settings(text: string): { permissions?: { allow?: string[] }; [key: string]: unknown } {
 const value=record(text); const permissions=value['permissions'];
 if (permissions === undefined) return value;
 assert.ok(_isRecord(permissions)); const allow=permissions['allow'];
 if (allow === undefined) return {...value, permissions};
 assert.ok(_isArray(allow) && allow.every((item): item is string => typeof item === 'string'));
 return {...value, permissions: {...permissions, allow}};
}
