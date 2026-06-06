import { describe, expect, it } from 'vitest';
import { compressResponseSummary } from './response-summary-types';

describe('compressResponseSummary', () => {
  it('collapses whitespace', () => {
    expect(compressResponseSummary('hello\n\nworld')).toBe('hello world');
  });

  it('truncates beyond max chars', () => {
    const long = 'a'.repeat(250);
    const out = compressResponseSummary(long, 200);
    expect(out.length).toBe(200);
    expect(out.endsWith('…')).toBe(true);
  });

  it('returns empty for blank input', () => {
    expect(compressResponseSummary('   \n  ')).toBe('');
  });
});
