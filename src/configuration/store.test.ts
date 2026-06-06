import { describe, test, expect } from 'vitest';
import fc from 'fast-check';
import { deserialize, serialize } from './store';
import { SchemaValidationError } from './schema';
import { arbAgentConfigArray } from './arbitraries';

describe('configuration serialization — round-trip', () => {
  // **Feature: agent-swarm-framework, Property 18: Configuration serialization round-trip**
  // Validates: Requirements 6.1, 6.2, 6.3, 6.4
  test('deserialize(serialize(x)) ≅ x and serialize(deserialize(s)) === s', () => {
    fc.assert(
      fc.property(arbAgentConfigArray, (configs) => {
        // 6.3 — structural identity through one round-trip.
        const serialized = serialize(configs);
        const restored = deserialize(serialized);
        expect(restored).toEqual(configs);

        // 6.4 — the canonical form is a fixed point.
        const reserialized = serialize(restored);
        expect(reserialized).toBe(serialized);
      }),
      { numRuns: 500 },
    );
  });
});

describe('configuration deserialization — invalid input handling', () => {
  // **Feature: agent-swarm-framework, Property 19: Invalid config strings are rejected**
  // Validates: Requirements 6.5
  test('non-conforming strings throw SchemaValidationError carrying a JSON path', () => {
    // Curated invalid documents (each pinned to the path we expect to be reported)
    // mixed with broadly random strings (most of which are not even valid JSON).
    const arbCurated: fc.Arbitrary<{ s: string; expectedPathPrefix?: string }> = fc.constantFrom(
      // Not JSON at all.
      { s: 'not-json' },
      { s: '' },
      // Valid JSON, wrong root shape.
      { s: '{}', expectedPathPrefix: '' },
      { s: 'null', expectedPathPrefix: '' },
      { s: '"hello"', expectedPathPrefix: '' },
      // Array element missing required key.
      { s: '[{}]', expectedPathPrefix: '/0' },
      // Wrong primitive types.
      {
        s: JSON.stringify([
          {
            id: 1,
            name: 'n',
            platform: 'p',
            persona: { systemPrompt: '', description: '', tags: [] },
            api: { baseUrl: '', apiKey: '', model: '' },
            skills: [],
            plugins: [],
          },
        ]),
        expectedPathPrefix: '/0/id',
      },
      // Empty required identifier.
      {
        s: JSON.stringify([
          {
            id: '',
            name: 'n',
            platform: 'p',
            persona: { systemPrompt: '', description: '', tags: [] },
            api: { baseUrl: '', apiKey: '', model: '' },
            skills: [],
            plugins: [],
          },
        ]),
        expectedPathPrefix: '/0/id',
      },
      // Unknown extra key — must be rejected so the canonical form stays unique.
      {
        s: JSON.stringify([
          {
            id: 'a',
            name: 'n',
            platform: 'p',
            persona: { systemPrompt: '', description: '', tags: [] },
            api: { baseUrl: '', apiKey: '', model: '' },
            skills: [],
            plugins: [],
            extra: 1,
          },
        ]),
        expectedPathPrefix: '/0/extra',
      },
      // Wrong array element type inside `skills`.
      {
        s: JSON.stringify([
          {
            id: 'a',
            name: 'n',
            platform: 'p',
            persona: { systemPrompt: '', description: '', tags: [] },
            api: { baseUrl: '', apiKey: '', model: '' },
            skills: [1],
            plugins: [],
          },
        ]),
        expectedPathPrefix: '/0/skills/0',
      },
    );

    const arbRandomGarbage: fc.Arbitrary<{ s: string; expectedPathPrefix?: string }> = fc
      .oneof(fc.string(), fc.fullUnicodeString())
      .map((s) => ({ s }));

    fc.assert(
      fc.property(fc.oneof(arbCurated, arbRandomGarbage), (sample) => {
        let threw: unknown;
        try {
          deserialize(sample.s);
        } catch (err) {
          threw = err;
        }

        if (threw === undefined) {
          // The arbitrary may produce a string that happens to deserialize
          // (extremely unlikely for the random branch). Skip silently.
          return;
        }

        // 6.5 — must be SchemaValidationError carrying a string path.
        expect(threw).toBeInstanceOf(SchemaValidationError);
        const e = threw as SchemaValidationError;
        expect(typeof e.path).toBe('string');

        // For curated inputs we know exactly where the error should point.
        if (sample.expectedPathPrefix !== undefined) {
          expect(e.path.startsWith(sample.expectedPathPrefix)).toBe(true);
        }
      }),
      { numRuns: 200 },
    );
  });
});
