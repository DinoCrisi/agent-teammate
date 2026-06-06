/**
 * Desktop pin card types — HermesPet PinCard port.
 */

export interface PinCard {
  readonly id: string;
  readonly title: string;
  readonly content: string;
  readonly modeLabel: string;
  readonly pinnedAt: number;
  readonly sourceMessageId?: string;
}

export interface PinStoreSnapshot {
  readonly pins: readonly PinCard[];
  readonly maxPins: number;
}

export type PinAddResult = 'added' | 'duplicate' | 'full';

export const PIN_MAX_COUNT = 12;
