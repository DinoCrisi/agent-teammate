/**
 * Cards docked below the island pill (permission / response summary / question).
 */

import type { PermissionUiSnapshot } from '../../../shared/permission-types';
import type { ResponseSummarySnapshot } from '../../../shared/response-summary-types';
import { HermesPermissionCard } from './HermesPermissionCard';
import { HermesQuestionCard } from './HermesQuestionCard';
import { HermesResponseSummaryCard } from './HermesResponseSummaryCard';

export interface HermesIslandCardDockProps {
  readonly ui: PermissionUiSnapshot;
  readonly responseSummary: ResponseSummarySnapshot;
}

export function HermesIslandCardDock({
  ui,
  responseSummary,
}: HermesIslandCardDockProps): JSX.Element | null {
  if (ui.permission !== null) {
    return (
      <div className="hermes-island-card-dock hermes-island-no-drag" data-testid="hermes-island-card-dock">
        <HermesPermissionCard request={ui.permission} />
      </div>
    );
  }
  if (responseSummary.summary !== null) {
    return (
      <div className="hermes-island-card-dock hermes-island-no-drag" data-testid="hermes-island-card-dock">
        <HermesResponseSummaryCard
          summary={responseSummary.summary}
          copied={responseSummary.copied}
        />
      </div>
    );
  }
  if (ui.question !== null) {
    return (
      <div className="hermes-island-card-dock hermes-island-no-drag" data-testid="hermes-island-card-dock">
        <HermesQuestionCard request={ui.question} />
      </div>
    );
  }
  return null;
}
