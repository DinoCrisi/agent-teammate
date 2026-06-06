/**
 * AI reply summary when chat is closed — HermesPet ResponseSummaryCardView port.
 */

import { Check, Copy, X } from 'lucide-react';
import type { ResponseSummaryPayload } from '../../../shared/response-summary-types';
import {
  copyResponseSummary,
  dismissResponseSummaryCard,
  openFullResponse,
  setResponseSummaryHover,
} from '../../lib/response-summary-bridge';

export interface HermesResponseSummaryCardProps {
  readonly summary: ResponseSummaryPayload;
  readonly copied: boolean;
}

export function HermesResponseSummaryCard({
  summary,
  copied,
}: HermesResponseSummaryCardProps): JSX.Element {
  const engineLabel = summary.engineId.replace(/^@/, '');

  return (
    <div
      className="hermes-island-card hermes-response-summary-card"
      data-testid="hermes-response-summary-card"
      onMouseEnter={() => setResponseSummaryHover(true)}
      onMouseLeave={() => setResponseSummaryHover(false)}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
          <span className="truncate text-[11px] font-medium text-emerald-700">
            {engineLabel} 回复摘要
          </span>
        </div>
        <button
          type="button"
          className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-black/5"
          aria-label="关闭"
          onClick={() => void dismissResponseSummaryCard()}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <p className="mb-3 line-clamp-6 text-[13px] leading-relaxed text-foreground/90">
        {summary.summary}
      </p>

      <div className="flex gap-2">
        <button
          type="button"
          className="hermes-permission-btn hermes-permission-btn-allow flex items-center justify-center gap-1"
          onClick={() => void copyResponseSummary()}
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? '已复制' : '复制全文'}
        </button>
        <button
          type="button"
          className="hermes-permission-btn hermes-permission-btn-always"
          onClick={() => openFullResponse()}
        >
          查看完整
        </button>
      </div>
    </div>
  );
}
