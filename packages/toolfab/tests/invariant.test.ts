/** Checked access must preserve present values and fail loudly for broken invariants. */
import { describe, expect, it } from 'vitest';
import { _required } from '../src/lib/validation.js';

describe('required', () => {
  it.each([0, false, '', 'value'])('preserves %s', value => {
    expect(_required(value)).toBe(value);
  });
  it.each([undefined, null])('rejects missing values (%s)', value => {
    expect(() => _required(value)).toThrow('Expected a defined value');
  });
});
