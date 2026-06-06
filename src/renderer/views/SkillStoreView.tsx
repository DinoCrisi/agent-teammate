/**
 * Skill Store — browse catalog + TF-IDF vector search.
 *
 * Validates: R9 Skill Store UI + vector retrieval
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, Search } from 'lucide-react';
import { findMatchingSkills, type SkillSearchResult } from '../../skills/search';
import type { SkillId } from '../../shared/types';
import {
  getStoredSkill,
  loadSkillCatalog,
  toSkillIndexEntries,
  type StoredSkill,
} from '../lib/skill-store';
import { Badge } from '../components/ui/badge';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { cn } from '../lib/utils';

export function SkillStoreView(): JSX.Element {
  const [catalog, setCatalog] = useState<readonly StoredSkill[]>(() =>
    loadSkillCatalog(),
  );
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<SkillId | null>(
    catalog[0]?.id ?? null,
  );

  useEffect(() => {
    setCatalog(loadSkillCatalog());
  }, []);

  const index = useMemo(() => toSkillIndexEntries(catalog), [catalog]);

  const results: SkillSearchResult[] = useMemo(
    () => findMatchingSkills(query, index, 20),
    [query, index],
  );

  const selected = selectedId !== null ? getStoredSkill(catalog, selectedId) : undefined;

  const handleSelect = useCallback((id: SkillId): void => {
    setSelectedId(id);
  }, []);

  return (
    <div className="flex h-full min-h-0 gap-4 p-4" data-testid="skills-view">
      <div className="flex w-[320px] shrink-0 flex-col gap-3">
        <div className="flex items-center gap-2 text-sm font-medium">
          <BookOpen className="h-4 w-4 text-muted-foreground" />
          <span>Skill Store</span>
          <Badge variant="secondary" className="ml-auto text-[10px]">
            {catalog.length} skills
          </Badge>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="向量检索：描述你要做的事…"
            className="pl-8"
          />
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-1">
          {results.length === 0 ? (
            <p className="px-1 text-xs text-muted-foreground">没有匹配的技能。</p>
          ) : (
            results.map(({ entry, score }) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => handleSelect(entry.id)}
                className={cn(
                  'rounded-md border px-3 py-2 text-left transition-colors',
                  selectedId === entry.id
                    ? 'border-primary/40 bg-accent'
                    : 'border-transparent hover:bg-accent/60',
                )}
              >
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-medium">{entry.name}</span>
                  {query.trim().length > 0 && (
                    <Badge variant="info" className="ml-auto shrink-0 text-[10px]">
                      {(score * 100).toFixed(0)}%
                    </Badge>
                  )}
                </div>
                <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">
                  {entry.description}
                </p>
              </button>
            ))
          )}
        </div>
      </div>

      <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {selected === undefined ? (
          <div className="grid flex-1 place-items-center text-sm text-muted-foreground">
            选择左侧技能查看 SKILL.md 正文
          </div>
        ) : (
          <>
            <div className="border-b px-4 py-3">
              <h2 className="text-base font-semibold">{selected.name}</h2>
              <p className="mt-1 text-xs text-muted-foreground">{selected.description}</p>
              <p className="mt-2 font-mono text-[10px] text-muted-foreground">
                {selected.id}/SKILL.md
              </p>
            </div>
            <pre className="flex-1 overflow-auto whitespace-pre-wrap p-4 font-mono text-xs leading-relaxed text-foreground/90">
              {selected.body}
            </pre>
          </>
        )}
      </Card>
    </div>
  );
}
