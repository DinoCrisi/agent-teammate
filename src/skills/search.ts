/**
 * TF–IDF vector search over Skill Index entries.
 *
 * Lightweight semantic-ish retrieval without external embedding APIs —
 * tokenizes name + description + id, builds sparse vectors, ranks by
 * cosine similarity.
 *
 * Validates: design.md `findMatchingSkills`
 */

import type { SkillId, SkillIndexEntry } from '../shared/types';

export interface SkillSearchResult {
  readonly entry: SkillIndexEntry;
  readonly score: number;
}

function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

function termFrequency(tokens: readonly string[]): Map<string, number> {
  const tf = new Map<string, number>();
  for (const token of tokens) {
    tf.set(token, (tf.get(token) ?? 0) + 1);
  }
  return tf;
}

function tfIdfVector(
  tf: Map<string, number>,
  idf: Map<string, number>,
): Map<string, number> {
  const vec = new Map<string, number>();
  for (const [term, count] of tf) {
    const weight = count * (idf.get(term) ?? 0);
    if (weight > 0) vec.set(term, weight);
  }
  return vec;
}

function cosineSimilarity(
  a: Map<string, number>,
  b: Map<string, number>,
): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [term, weightA] of a) {
    normA += weightA * weightA;
    const weightB = b.get(term);
    if (weightB !== undefined) dot += weightA * weightB;
  }
  for (const weightB of b.values()) normB += weightB * weightB;
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function buildIdf(entries: readonly SkillIndexEntry[]): Map<string, number> {
  const df = new Map<string, number>();
  for (const entry of entries) {
    const tokens = tokenize(`${entry.name} ${entry.description} ${entry.id}`);
    for (const term of new Set(tokens)) {
      df.set(term, (df.get(term) ?? 0) + 1);
    }
  }
  const n = entries.length || 1;
  const idf = new Map<string, number>();
  for (const [term, docFreq] of df) {
    idf.set(term, Math.log((n + 1) / (docFreq + 1)) + 1);
  }
  return idf;
}

function entryDocument(entry: SkillIndexEntry): string {
  return `${entry.name} ${entry.description} ${entry.id}`;
}

/**
 * Rank skills by cosine similarity between the query and each index entry.
 * Empty query returns all entries in catalog order with score 1.
 */
export function findMatchingSkills(
  query: string,
  entries: readonly SkillIndexEntry[],
  limit = 10,
): SkillSearchResult[] {
  if (entries.length === 0) return [];
  const trimmed = query.trim();
  if (trimmed.length === 0) {
    return entries.slice(0, limit).map((entry) => ({ entry, score: 1 }));
  }

  const idf = buildIdf(entries);
  const queryVec = tfIdfVector(termFrequency(tokenize(trimmed)), idf);

  const ranked = entries.map((entry) => {
    const docVec = tfIdfVector(
      termFrequency(tokenize(entryDocument(entry))),
      idf,
    );
    return { entry, score: cosineSimilarity(queryVec, docVec) };
  });

  ranked.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name));
  return ranked.filter((r) => r.score > 0).slice(0, limit);
}

/** Convenience: return only skill ids above a minimum score threshold. */
export function findMatchingSkillIds(
  query: string,
  entries: readonly SkillIndexEntry[],
  options?: { limit?: number; minScore?: number },
): SkillId[] {
  const limit = options?.limit ?? 10;
  const minScore = options?.minScore ?? 0.01;
  return findMatchingSkills(query, entries, limit)
    .filter((r) => r.score >= minScore)
    .map((r) => r.entry.id);
}
