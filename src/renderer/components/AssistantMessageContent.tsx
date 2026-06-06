/**
 * Renders assistant markdown with optional ```tasks``` cards.
 */

import { useMemo } from 'react';
import { splitMessageSegments } from '../lib/planned-task';
import type { PlannedTask } from '../lib/planned-task';
import { HermesChoiceCard } from './hermes/HermesChoiceCard';
import { TaskCardList } from './TaskCardList';

export interface AssistantMessageContentProps {
  readonly content: string;
  readonly defaultPlatform?: string;
  readonly onPinTask?: (task: PlannedTask) => void;
  readonly onDispatchTask?: (task: PlannedTask) => void;
  readonly onChoiceSelect?: (choice: string) => void;
}

export function AssistantMessageContent(props: AssistantMessageContentProps): JSX.Element {
  const { content, defaultPlatform, onPinTask, onDispatchTask, onChoiceSelect } = props;
  const segments = useMemo(() => splitMessageSegments(content), [content]);

  return (
    <div className="flex flex-col gap-2" data-testid="assistant-message-content">
      {segments.map((seg, i) => {
        if (seg.kind === 'text') {
          if (seg.content.trim().length === 0) return null;
          return (
            <p key={`t-${i}`} className="m-0 whitespace-pre-wrap break-words">
              {seg.content}
            </p>
          );
        }
        if (seg.kind === 'choices') {
          return (
            <HermesChoiceCard
              key={`choices-${i}`}
              choices={seg.choices ?? []}
              onSelect={onChoiceSelect}
            />
          );
        }
        return (
          <TaskCardList
            key={`tasks-${i}`}
            tasks={seg.tasks ?? []}
            defaultPlatform={defaultPlatform}
            onPinTask={onPinTask}
            onDispatchTask={onDispatchTask}
          />
        );
      })}
    </div>
  );
}
