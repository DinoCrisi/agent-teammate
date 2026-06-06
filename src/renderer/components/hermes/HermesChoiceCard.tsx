/**
 * Numbered choice list — HermesPet MarkdownRenderer choices block port.
 */

export interface HermesChoiceCardProps {
  readonly choices: readonly string[];
  readonly onSelect?: (choice: string) => void;
}

export function HermesChoiceCard({ choices, onSelect }: HermesChoiceCardProps): JSX.Element {
  return (
    <div className="hermes-choice-card rounded-xl border border-white/50 bg-white/40 p-2" data-testid="hermes-choice-card">
      <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        请选择
      </p>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {choices.map((choice, index) => (
          <li key={`${index}-${choice}`}>
            <button
              type="button"
              className="w-full rounded-lg border border-white/40 bg-white/50 px-2.5 py-1.5 text-left text-[12px] hover:bg-violet-100/60"
              onClick={() => onSelect?.(choice)}
            >
              <span className="mr-1.5 font-mono text-[10px] text-muted-foreground">{index + 1}.</span>
              {choice}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
