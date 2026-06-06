import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import type { SessionId } from './types';

/**
 * Skeleton smoke test — verifies that the test stack (Vitest +
 * fast-check) is wired up. Real property tests start in task 3.
 */
describe('test stack smoke', () => {
  it('runs a fast-check property', () => {
    fc.assert(
      fc.property(fc.string(), (s) => {
        const id: SessionId = s;
        return id === s;
      }),
      { numRuns: 25 }
    );
    expect(true).toBe(true);
  });
});
