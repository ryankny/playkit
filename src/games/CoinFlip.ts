import {
  CoinFlipChoice,
  CoinFlipResult,
} from '../types';
import { PlaykitLogger } from '../logger';
import { ProvablyFairRNG } from '../rng';
import { BaseGame } from './BaseGame';

export class CoinFlip extends BaseGame {
  constructor(logger: PlaykitLogger, houseEdge: number) {
    super(logger, houseEdge);
  }

  /**
   * Flip a coin. Player chooses heads or tails and bets on the outcome.
   *
   * Default multiplier is 1.98 (2x minus typical house edge).
   * A custom multiplier allows weighted flips: e.g., 3x payout at ~33% win chance.
   * The win probability is calculated as 1/multiplier to maintain the house edge.
   */
  flip(
    playerId: string,
    bet: number,
    choice: CoinFlipChoice,
    multiplier?: number,
    clientSeed?: string,
  ): CoinFlipResult {
    if (!playerId) {
      throw new Error('Player ID is required');
    }
    if (bet <= 0) {
      throw new Error('Bet must be a positive number');
    }
    if (choice !== 'heads' && choice !== 'tails') {
      throw new Error('Choice must be "heads" or "tails"');
    }

    const effectiveMultiplier = multiplier ?? (2 * (1 - this.houseEdge));
    if (effectiveMultiplier <= 1) {
      throw new Error('Multiplier must be greater than 1');
    }

    const serverSeed = this.rng.generateServerSeed();
    const seed = clientSeed || 'default';
    const nonce = ProvablyFairRNG.generateNonce();

    const outcome = this.getOutcome(serverSeed, seed, nonce);

    // For custom multipliers, determine win based on probability
    let won: boolean;
    if (multiplier !== undefined) {
      // Win probability = 1/multiplier (ensures fair payout ratio)
      const winProbability = 1 / multiplier;
      const float = this.rng.generateResult(serverSeed, seed, nonce + 1);
      won = float < winProbability;
    } else {
      // Standard 50/50 flip
      won = choice === outcome;
    }

    const payout = won ? this.calculatePayout(bet, effectiveMultiplier) : 0;
    const resultMultiplier = won ? Math.floor(effectiveMultiplier * 100) / 100 : 0;

    this.logger.info('Coin flip result', {
      playerId,
      choice,
      outcome,
      won,
      payout,
    });

    return {
      gameType: 'coinflip',
      playerId,
      bet,
      payout,
      multiplier: resultMultiplier,
      profit: payout - bet,
      provablyFair: this.rng.createFairData(serverSeed, seed, nonce),
      timestamp: Date.now(),
      choice,
      outcome,
    };
  }

  /**
   * Determine the coin flip outcome using provably fair RNG.
   */
  private getOutcome(
    serverSeed: string,
    clientSeed: string,
    nonce: number,
  ): CoinFlipChoice {
    const float = this.rng.generateResult(serverSeed, clientSeed, nonce);
    return float < 0.5 ? 'heads' : 'tails';
  }
}
