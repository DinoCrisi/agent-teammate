import { HERMES_QUICK_ACTIONS } from './hermes-pet-constants';
import { HermesPetGhost } from '../HermesPetGhost';

export interface HermesPetHeroProps {
  readonly onQuickAction: (prompt: string) => void;
}

export function HermesPetHero({ onQuickAction }: HermesPetHeroProps): JSX.Element {
  return (
    <div className="flex flex-col items-center pt-6 text-center">
      <div className="hermes-pet-hero-glow mb-3 grid h-20 w-20 place-items-center rounded-full">
        <HermesPetGhost size={44} />
      </div>
      <h2 className="text-base font-semibold tracking-tight text-foreground">在线 AI</h2>
      <p className="mt-1 max-w-[16rem] text-[11px] leading-relaxed text-muted-foreground">
        直连本地 CLI 与协调者 · 随时提问，零打断
      </p>
      <div className="mt-5 grid w-full grid-cols-2 gap-2">
        {HERMES_QUICK_ACTIONS.map(({ icon: Icon, label, prompt }) => (
          <button
            key={label}
            type="button"
            className="hermes-pet-action"
            onClick={() => onQuickAction(prompt)}
          >
            <Icon className="h-4 w-4 text-muted-foreground" strokeWidth={1.75} />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
