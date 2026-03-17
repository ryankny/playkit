import {
  DuelResult,
  DuelState,
  GameState,
} from '../types';
import { PlaykitLogger } from '../logger';
import { ProvablyFairRNG } from '../rng';
import { BaseGame } from './BaseGame';

export class Duel extends BaseGame {
  constructor(logger: PlaykitLogger, houseEdge: number) {
    super(logger, houseEdge);
  }

  /**
   * Create a new duel challenge. The challenger sets the bet and game type.
   */
  createDuel(
    challengerId: string,
    bet: number,
    gameType: string = 'coinflip',
  ): DuelState {
    if (!challengerId) {
      throw new Error('Challenger ID is required');
    }
    if (bet <= 0) {
      throw new Error('Bet must be a positive number');
    }

    const duelId = `duel_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;

    this.logger.info('Duel created', { duelId, challengerId, bet, gameType });

    return {
      duelId,
      challenger: { id: challengerId, bet },
      opponent: null,
      gameState: GameState.WAITING,
      gameType,
    };
  }

  /**
   * Accept a duel. The opponent joins with a matching bet.
   */
  acceptDuel(state: DuelState, opponentId: string): DuelState {
    if (!opponentId) {
      throw new Error('Opponent ID is required');
    }
    if (state.gameState !== GameState.WAITING) {
      throw new Error('Duel is not in waiting state');
    }
    if (state.challenger.id === opponentId) {
      throw new Error('Cannot accept your own duel');
    }
    if (state.opponent !== null) {
      throw new Error('Duel already has an opponent');
    }

    this.logger.info('Duel accepted', {
      duelId: state.duelId,
      challengerId: state.challenger.id,
      opponentId,
    });

    return {
      ...state,
      opponent: { id: opponentId, bet: state.challenger.bet },
      gameState: GameState.IN_PROGRESS,
    };
  }

  /**
   * Resolve the duel by determining a winner using provably fair RNG.
   * The winner receives both bets minus the house edge.
   */
  resolveDuel(state: DuelState, clientSeed?: string): DuelResult {
    if (state.gameState !== GameState.IN_PROGRESS) {
      throw new Error('Duel must be in progress to resolve');
    }
    if (!state.opponent) {
      throw new Error('Duel must have an opponent to resolve');
    }

    const serverSeed = this.rng.generateServerSeed();
    const seed = clientSeed || 'default';
    const nonce = ProvablyFairRNG.generateNonce();

    const winnerId = this.determineWinner(state, serverSeed, seed, nonce);
    const loserId = winnerId === state.challenger.id
      ? state.opponent.id
      : state.challenger.id;

    const totalPool = state.challenger.bet + state.opponent.bet;
    const winnerPayout = this.calculatePayout(totalPool, 1 - this.houseEdge);

    const fairData = this.rng.createFairData(serverSeed, seed, nonce);

    this.logger.info('Duel resolved', {
      duelId: state.duelId,
      winnerId,
      loserId,
      winnerPayout,
    });

    return {
      duelId: state.duelId,
      winnerId,
      loserId,
      winnerPayout,
      gameResult: {
        gameType: 'duel',
        playerId: winnerId,
        bet: state.challenger.bet,
        payout: winnerPayout,
        multiplier: Math.floor((winnerPayout / state.challenger.bet) * 100) / 100,
        profit: winnerPayout - state.challenger.bet,
        provablyFair: fairData,
        timestamp: Date.now(),
      },
    };
  }

  /**
   * Cancel a duel. Only the challenger can cancel, and only if no opponent has joined.
   */
  cancelDuel(state: DuelState, requesterId: string): DuelState {
    if (!requesterId) {
      throw new Error('Requester ID is required');
    }
    if (state.gameState === GameState.COMPLETED || state.gameState === GameState.CANCELLED) {
      throw new Error('Duel is already finished');
    }
    if (requesterId !== state.challenger.id) {
      throw new Error('Only the challenger can cancel the duel');
    }
    if (state.opponent !== null) {
      throw new Error('Cannot cancel a duel after an opponent has joined');
    }

    this.logger.info('Duel cancelled', {
      duelId: state.duelId,
      requesterId,
    });

    return {
      ...state,
      gameState: GameState.CANCELLED,
    };
  }

  /**
   * Determine the winner using provably fair RNG.
   */
  private determineWinner(
    state: DuelState,
    serverSeed: string,
    clientSeed: string,
    nonce: number,
  ): string {
    const float = this.rng.generateResult(serverSeed, clientSeed, nonce);
    const result = this.rng.floatToInt(float, 0, 1);
    return result === 0 ? state.challenger.id : state.opponent!.id;
  }
}
