import { describe, test, expect } from 'vitest';
import fc from 'fast-check';
import { parse, print } from './message';
import { arbSwarmMessage } from './arbitraries';

describe('collaboration message protocol — round-trip', () => {
  // **Feature: agent-swarm-framework, Property 20: Collaboration message round-trip**
  // Validates: Requirements 7.1, 7.2, 7.3, 7.4
  test('parse(print(m)) === m, and print contains the five required fields', () => {
    fc.assert(
      fc.property(arbSwarmMessage, (m) => {
        const wire = print(m);

        // 7.1 — every required field appears in the printed string.
        expect(wire).toContain('"sender"');
        expect(wire).toContain('"receiver"');
        expect(wire).toContain('"session_id"');
        expect(wire).toContain('"kind"');
        expect(wire).toContain('"payload"');

        // 7.2 / 7.4 — parsing is the inverse of printing.
        const result = parse(wire);
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value).toEqual(m);
        }
      }),
      { numRuns: 500 },
    );
  });
});

describe('collaboration message protocol — invalid input handling', () => {
  // **Feature: agent-swarm-framework, Property 21: Invalid message strings yield positioned errors**
  // Validates: Requirements 7.5
  test('non-grammar inputs return a ParseError with 0 <= position <= input.length', () => {
    // Sample broadly: random strings (mostly invalid JSON), mutated valid wires,
    // and specifically-crafted invalid grammars (missing fields, wrong shapes).
    const arbInvalidString = fc.oneof(
      // 1. Arbitrary garbage — almost certainly not even valid JSON.
      fc.string(),
      fc.fullUnicodeString(),
      // 2. Valid JSON that is not a top-level object.
      fc.constantFrom('null', 'true', 'false', '0', '"hello"', '[]', '[1,2,3]'),
      // 3. Top-level object missing required fields.
      fc.constantFrom(
        '{}',
        '{"sender":"@a"}',
        '{"sender":"@a","receiver":"@b","session_id":"00000000-0000-0000-0000-000000000000","kind":"mention","payload":null}',
      ),
      // 4. Top-level object with bad field values.
      fc.constantFrom(
        '{"sender":"no-at","receiver":"@b","session_id":"00000000-0000-0000-0000-000000000000","kind":"mention","payload":null,"timestamp":0}',
        '{"sender":"@a","receiver":"@b","session_id":"not-a-uuid","kind":"mention","payload":null,"timestamp":0}',
        '{"sender":"@a","receiver":"@b","session_id":"00000000-0000-0000-0000-000000000000","kind":"unknown_kind","payload":null,"timestamp":0}',
        '{"sender":"@a","receiver":"@b","session_id":"00000000-0000-0000-0000-000000000000","kind":"mention","payload":null,"timestamp":1.5}',
        '{"sender":"@a","receiver":"@b","session_id":"00000000-0000-0000-0000-000000000000","kind":"mention","payload":null,"timestamp":0,"extra":1}',
      ),
    );

    fc.assert(
      fc.property(arbInvalidString, (s) => {
        // Skip strings that happen to be valid messages (extremely unlikely
        // for the random branch, but cheap to guard).
        const result = parse(s);
        if (result.ok) return; // not a counterexample for this property

        // 7.5 — the parser must not throw and must return a positioned error.
        expect(result.error.kind).toBe('parse_error');
        expect(Number.isInteger(result.error.position)).toBe(true);
        expect(result.error.position).toBeGreaterThanOrEqual(0);
        expect(result.error.position).toBeLessThanOrEqual(s.length);
      }),
      { numRuns: 200 },
    );
  });
});
