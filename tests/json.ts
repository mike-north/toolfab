/** Test fixture readers establish runtime JSON shape so assertions never depend on unchecked casts. */
import assert from 'node:assert/strict';
import { isRecord, isArray } from '../packages/toolfab/src/lib/validation.js';
/** Read an object while preserving every unknown field for explicit test assertions. */
export function record(text: string): Record<string, unknown> {
 const value: unknown = JSON.parse(text); assert.ok(isRecord(value)); return value;
}
/** Registry fixtures contain a numeric schema version and record-shaped tools. */
export function registry(text: string): { version: number; tools: Record<string, unknown>[] } {
 const value = record(text); const tools = value['tools'];
 assert.ok(typeof value['version'] === 'number' && isArray(tools) && tools.every(isRecord));
 return { ...value, version: value['version'], tools };
}
/** Settings fixtures preserve unrelated settings and validate the permission list used in assertions. */
export function settings(text: string): { permissions?: { allow?: string[] }; [key: string]: unknown } {
 const value=record(text); const permissions=value['permissions'];
 if (permissions === undefined) return value;
 assert.ok(isRecord(permissions)); const allow=permissions['allow'];
 if (allow === undefined) return {...value, permissions};
 assert.ok(isArray(allow) && allow.every((item): item is string => typeof item === 'string'));
 return {...value, permissions: {...permissions, allow}};
}
