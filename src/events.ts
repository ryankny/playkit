import { EventEmitter } from 'events';
import type { GameResult } from './types';

// ─── Event Payload Types ────────────────────────────────────────────────────

export interface GameStartEvent {
  gameType: string;
  playerId: string;
  bet: number;
  timestamp: number;
}

export interface GameEndEvent {
  result: GameResult;
}

export interface BigWinEvent {
  result: GameResult;
  threshold: number;
}

export interface BalanceChangeEvent {
  playerId: string;
  oldBalance: number;
  newBalance: number;
  change: number;
  reason: string;
}

// ─── Event Map ──────────────────────────────────────────────────────────────

export interface PlaykitEventMap {
  gameStart: [GameStartEvent];
  gameEnd: [GameEndEvent];
  win: [GameResult];
  loss: [GameResult];
  bigWin: [BigWinEvent];
  balanceChange: [BalanceChangeEvent];
}

// ─── Typed Event Emitter ────────────────────────────────────────────────────

export class PlaykitEvents {
  private emitter = new EventEmitter();
  private _bigWinThreshold: number;

  constructor(bigWinThreshold: number = 10) {
    this._bigWinThreshold = bigWinThreshold;
  }

  /**
   * Set the multiplier threshold for "bigWin" events.
   * Any win with a multiplier >= this value triggers the bigWin event.
   */
  set bigWinThreshold(value: number) {
    this._bigWinThreshold = value;
  }

  get bigWinThreshold(): number {
    return this._bigWinThreshold;
  }

  /**
   * Listen for a Playkit event.
   *
   * ```ts
   * kit.events.on('win', (result) => {
   *   console.log(`${result.playerId} won ${result.payout}!`);
   * });
   * ```
   */
  on<K extends keyof PlaykitEventMap>(
    event: K,
    listener: (...args: PlaykitEventMap[K]) => void,
  ): this {
    this.emitter.on(event, listener as (...args: unknown[]) => void);
    return this;
  }

  /**
   * Listen for a Playkit event once.
   */
  once<K extends keyof PlaykitEventMap>(
    event: K,
    listener: (...args: PlaykitEventMap[K]) => void,
  ): this {
    this.emitter.once(event, listener as (...args: unknown[]) => void);
    return this;
  }

  /**
   * Remove a listener.
   */
  off<K extends keyof PlaykitEventMap>(
    event: K,
    listener: (...args: PlaykitEventMap[K]) => void,
  ): this {
    this.emitter.off(event, listener as (...args: unknown[]) => void);
    return this;
  }

  /**
   * Remove all listeners for an event, or all events if none specified.
   */
  removeAllListeners(event?: keyof PlaykitEventMap): this {
    this.emitter.removeAllListeners(event);
    return this;
  }

  // ─── Internal emit helpers (called by Playkit) ─────────────────────

  /** @internal */
  emitGameStart(gameType: string, playerId: string, bet: number): void {
    this.emitter.emit('gameStart', {
      gameType,
      playerId,
      bet,
      timestamp: Date.now(),
    });
  }

  /** @internal */
  emitGameEnd(result: GameResult): void {
    this.emitter.emit('gameEnd', { result });

    if (result.payout > 0) {
      this.emitter.emit('win', result);
      if (result.multiplier >= this._bigWinThreshold) {
        this.emitter.emit('bigWin', {
          result,
          threshold: this._bigWinThreshold,
        });
      }
    } else {
      this.emitter.emit('loss', result);
    }
  }

  /** @internal */
  emitBalanceChange(
    playerId: string,
    oldBalance: number,
    newBalance: number,
    reason: string,
  ): void {
    this.emitter.emit('balanceChange', {
      playerId,
      oldBalance,
      newBalance,
      change: newBalance - oldBalance,
      reason,
    });
  }
}
