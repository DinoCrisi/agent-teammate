/**
 * Squads — agent groups (Multica `squads`).
 */

import { Users } from 'lucide-react';
import type { AgentName } from '../../shared/types';
import { Badge } from '../components/ui/badge';
import { Card } from '../components/ui/card';

export interface SquadsViewProps {
  readonly agents: readonly AgentName[];
}

export function SquadsView(props: SquadsViewProps): JSX.Element {
  const workers = props.agents.filter((a) => a !== '@coordinator');
  const coordinator = props.agents.includes('@coordinator') ? ['@coordinator'] : [];

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4" data-testid="squads-view">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Squads</h2>
        <p className="text-sm text-muted-foreground">
          协调者与工作者分组；完整 Squad CRUD 将在后续迭代对齐 Multica。
        </p>
      </div>

      <div className="grid gap-3" data-testid="squads-list">
        <SquadCard tag="coordinator" names={coordinator} />
        <SquadCard tag="workers" names={workers} />
      </div>
    </div>
  );
}

function SquadCard(props: { readonly tag: string; readonly names: readonly AgentName[] }): JSX.Element {
  return (
    <Card className="p-4" data-testid={`squad-${props.tag}`}>
      <div className="mb-2 flex items-center gap-2">
        <Users className="h-4 w-4 text-muted-foreground" />
        <span className="font-medium capitalize">{props.tag}</span>
        <Badge variant="secondary" className="text-[10px]">
          {props.names.length} agents
        </Badge>
      </div>
      {props.names.length === 0 ? (
        <p className="text-xs text-muted-foreground">暂无成员</p>
      ) : (
        <ul className="flex flex-wrap gap-2 text-xs text-muted-foreground">
          {props.names.map((n) => (
            <li key={n} className="rounded-full border px-2 py-0.5">
              {n}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
