/**
 * Permission decision card — HermesPet PermissionCardView port.
 */

import { AlertTriangle } from 'lucide-react';
import type { PermissionRequest } from '../../../shared/permission-types';
import { decidePermission } from '../../lib/permission-bridge';

export interface HermesPermissionCardProps {
  readonly request: PermissionRequest;
}

export function HermesPermissionCard({ request }: HermesPermissionCardProps): JSX.Element {
  const toolLabel = request.toolName.replace(/_/g, ' ');

  return (
    <div className="hermes-island-card hermes-permission-card" data-testid="hermes-permission-card">
      <div className="mb-2 flex items-center gap-1.5">
        <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />
        <span className="text-[11px] font-medium text-orange-600">Permission Request</span>
      </div>

      <div className="mb-3 flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-orange-500" />
        <div className="min-w-0">
          <p className="text-[15px] font-bold leading-tight text-foreground">{toolLabel}</p>
          {request.primaryArg.length > 0 && (
            <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground">
              {request.primaryArg}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          className="hermes-permission-btn hermes-permission-btn-allow"
          onClick={() => void decidePermission(request.id, 'once')}
          data-testid="permission-allow"
        >
          允许
        </button>
        <button
          type="button"
          className="hermes-permission-btn hermes-permission-btn-always"
          onClick={() => void decidePermission(request.id, 'always')}
          data-testid="permission-always"
        >
          始终允许
        </button>
        <button
          type="button"
          className="hermes-permission-btn hermes-permission-btn-deny"
          onClick={() => void decidePermission(request.id, 'reject')}
          data-testid="permission-deny"
        >
          拒绝
        </button>
      </div>
    </div>
  );
}
