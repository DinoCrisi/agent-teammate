/**
 * HermesPet ResponseSummary card types (P1).
 */

export interface ResponseSummaryPayload {
  readonly id: string;
  readonly threadId: string;
  readonly summary: string;
  readonly fullContent: string;
  readonly engineId: string;
  readonly createdAt: number;
}

export interface ResponseSummarySnapshot {
  readonly summary: ResponseSummaryPayload | null;
  readonly copied: boolean;
}

export const EMPTY_RESPONSE_SUMMARY: ResponseSummarySnapshot = {
  summary: null,
  copied: false,
};

/** Compress assistant reply for island card (HermesPet SummaryProcessor). */
export function compressResponseSummary(content: string, maxChars = 200): string {
  const flat = content.replace(/\s+/g, ' ').trim();
  if (flat.length === 0) return '';
  if (flat.length <= maxChars) return flat;
  return `${flat.slice(0, maxChars - 1)}…`;
}
