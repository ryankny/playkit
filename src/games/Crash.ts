import {
  CrashPlayer,
  CrashResult,
  CrashState,
} from '../types';
import { PlaykitLogger } from '../logger';
import { ProvablyFairRNG } from '../rng';
import { BaseGame } from './BaseGame';

export class Crash extends BaseGame {
  private _serverSeed: string = '';
  private _clientSeed: string = '';
  private _nonce: number = 0;

  constructor(logger: PlaykitLogger, houseEdge: number) {
    super(logger, houseEdge);
  }

  /**
   * Start a new crash round. Generates the crash point using provably fair RNG.
   */
  startRound(gameId: string, clientSeed?: string): CrashState {
    if (!gameId) {
      throw new Error('Game ID is required');
    }

    this._serverSeed = this.rng.generateServerSeed();
    this._clientSeed = clientSeed || 'default';
    this._nonce = ProvablyFairRNG.generateNonce();

    const float = this.rng.generateResult(this._serverSeed, this._clientSeed, this._nonce);
    const crashPoint = this.rng.generateCrashPoint(float, this.houseEdge);

    this.logger.debug('Crash round started', { gameId, crashPoint });

    return {
      gameId,
      multiplier: 1.0,
      crashed: false,
      crashPoint,
      players: new Map<string, CrashPlayer>(),
    };
  }

  /**
   * Place a bet in the current round. Players can join before the round crashes.
   */
  placeBet(state: CrashState, playerId: string, bet: number): CrashState {
    if (!playerId) {
      throw new Error('Player ID is required');
    }
    if (bet <= 0) {
      throw new Error('Bet must be a positive number');
    }
    if (state.crashed) {
      throw new Error('Cannot place bet after crash');
    }
    if (state.players.has(playerId)) {
      throw new Error('Player has already placed a bet in this round');
    }

    const newPlayers = new Map(state.players);
    newPlayers.set(playerId, {
      bet,
      cashedOut: false,
      cashoutMultiplier: 0,
    });

    this.logger.debug('Crash bet placed', { playerId, bet });

    return {
      ...state,
      players: newPlayers,
    };
  }

  /**
   * Cash out a player at the current multiplier. Only valid if the round has not crashed.
   */
  cashOut(state: CrashState, playerId: string, currentMultiplier: number): CrashState {
    if (!playerId) {
      throw new Error('Player ID is required');
    }
    if (state.crashed) {
      throw new Error('Cannot cash out after crash');
    }

    const player = state.players.get(playerId);
    if (!player) {
      throw new Error('Player is not in this round');
    }
    if (player.cashedOut) {
      throw new Error('Player has already cashed out');
    }
    if (currentMultiplier >= state.crashPoint) {
      throw new Error('Cannot cash out at or above crash point');
    }

    const newPlayers = new Map(state.players);
    newPlayers.set(playerId, {
      ...player,
      cashedOut: true,
      cashoutMultiplier: currentMultiplier,
    });

    this.logger.info('Crash cash out', { playerId, multiplier: currentMultiplier });

    return {
      ...state,
      multiplier: currentMultiplier,
      players: newPlayers,
    };
  }

  /**
   * Finalize the round as crashed. Anyone who didn't cash out loses their bet.
   * Returns a CrashResult for each player.
   */
  crash(state: CrashState): CrashResult[] {
    if (state.crashed) {
      throw new Error('Round has already crashed');
    }
    if (state.players.size === 0) {
      throw new Error('No players in this round');
    }

    const fairData = this.rng.createFairData(this._serverSeed, this._clientSeed, this._nonce);
    const results: CrashResult[] = [];

    state.players.forEach((player, playerId) => {
      if (player.cashedOut) {
        const payout = this.calculatePayout(player.bet, player.cashoutMultiplier);
        results.push({
          gameType: 'crash',
          playerId,
          bet: player.bet,
          payout,
          multiplier: player.cashoutMultiplier,
          profit: payout - player.bet,
          provablyFair: fairData,
          timestamp: Date.now(),
          crashPoint: state.crashPoint,
          cashoutMultiplier: player.cashoutMultiplier,
        });
      } else {
        results.push({
          gameType: 'crash',
          playerId,
          bet: player.bet,
          payout: 0,
          multiplier: 0,
          profit: -player.bet,
          provablyFair: fairData,
          timestamp: Date.now(),
          crashPoint: state.crashPoint,
          cashoutMultiplier: 0,
        });
      }
    });

    this.logger.info('Crash round ended', {
      crashPoint: state.crashPoint,
      playerCount: state.players.size,
    });

    return results;
  }

  /**
   * Calculate the multiplier at a given elapsed time in milliseconds.
   * Uses exponential growth curve: e^(0.00006 * elapsedMs).
   */
  getMultiplierAtTime(elapsedMs: number): number {
    if (elapsedMs < 0) {
      throw new Error('Elapsed time must be non-negative');
    }
    const multiplier = Math.pow(Math.E, 0.00006 * elapsedMs);
    return Math.floor(multiplier * 100) / 100;
  }

  /**
   * Check if the current multiplier has reached or exceeded the crash point.
   */
  hasCrashed(state: CrashState, currentMultiplier: number): boolean {
    return currentMultiplier >= state.crashPoint;
  }
}
