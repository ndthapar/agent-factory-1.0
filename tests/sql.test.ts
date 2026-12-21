import { describe, expect, it } from 'vitest';
import { assertAscii, assertUnionLimit, esc } from '../src/lib/sql';
import { LINE_ITEMS_GUARD } from './guards';

describe('sql guards', () => {
  it('rejects non-ASCII in a statement', () => {
    expect(() => assertAscii("SELECT 'café'")).toThrow(/non-ASCII/);
    expect(() => assertAscii("SELECT 'cafe'")).not.toThrow();
  });

  it('rejects more than 3 UNION ALL branches', () => {
    const four = 'SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5';
    expect(() => assertUnionLimit(four)).toThrow(/max 3/);
  });

  it('accepts the readout statement', () => {
    expect(() => assertUnionLimit(LINE_ITEMS_GUARD)).not.toThrow();
    expect(() => assertAscii(LINE_ITEMS_GUARD)).not.toThrow();
  });

  it('doubles single quotes', () => {
    expect(esc("O'Brien")).toBe("O''Brien");
  });
});
