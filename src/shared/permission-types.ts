/**
 * HermesPet permission / question card types (v1.3 P0).
 */

export type PermissionDecision = 'once' | 'always' | 'reject';

export type PermissionHookSource = 'claude' | 'codex' | 'opencode' | 'unknown';

export interface PermissionRequest {
  readonly id: string;
  readonly sessionId: string;
  readonly toolName: string;
  readonly primaryArg: string;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly source: PermissionHookSource;
}

export interface QuestionOption {
  readonly label: string;
  readonly description?: string;
}

export interface QuestionInfo {
  readonly question: string;
  readonly options: readonly QuestionOption[];
  readonly multiple?: boolean;
}

export interface QuestionRequest {
  readonly id: string;
  readonly sessionId: string;
  readonly questions: readonly QuestionInfo[];
  readonly source?: PermissionHookSource;
}

export type IslandCardKind = 'permission' | 'question';

export interface PermissionUiSnapshot {
  readonly permission: PermissionRequest | null;
  readonly question: QuestionRequest | null;
  readonly permissionUiEnabled: boolean;
}

export const EMPTY_PERMISSION_UI: PermissionUiSnapshot = {
  permission: null,
  question: null,
  permissionUiEnabled: false,
};

export type ConnectionStatus = 'connected' | 'disconnected' | 'unknown';

export interface ConnectionSnapshot {
  readonly status: ConnectionStatus;
  readonly message: string;
  readonly cliId: string | null;
  readonly checkedAt: number;
}

export const EMPTY_CONNECTION: ConnectionSnapshot = {
  status: 'unknown',
  message: '',
  cliId: null,
  checkedAt: 0,
};
