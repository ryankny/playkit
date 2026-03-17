import { HiLoResult, HiLoChoice } from '../types';
import { PlaykitLogger } from '../logger';
import { ProvablyFairRNG } from '../rng';
import { BaseGame } from './BaseGame';

export class HiLo extends BaseGame {
  constructor(logger: PlaykitLogger, houseEdge: number) {
    super(logger, houseEdge);
  }

  /**
   * Roll dice and bet whether the total is higher or lower than a target.
   *
   * - "high": win if roll > target (default target: 50, range 1-100)
   * - "low": win if roll < target
   * - "exact": win if roll === target (high payout)
   *
   * The target and range are configurable. Payout is calculated from
   * the probability of winning: multiplier = (range / winningOutcomes) * (1 - houseEdge).
   */
  roll(
    playerId: string,
    bet: number,
    choice: HiLoChoice,
    target?: number,
    range?: number,
    clientSeed?: string,
  ): HiLoResult {
    if (!playerId) {
      throw new Error('Player ID is required');
    }
    if (bet <= 0) {
      throw new Error('Bet must be a positive number');
    }
    if (choice !== 'high' && choice !== 'low' && choice !== 'exact') {
      throw new Error('Choice must be "high", "low", or "exact"');
    }

    const effectiveRange = range ?? 100;
    const effectiveTarget = target ?? Math.floor(effectiveRange / 2);

    if (effectiveRange < 2) {
      throw new Error('Range must be at least 2');
    }
    if (effectiveTarget < 1 || effectiveTarget > effectiveRange) {
      throw new Error(`Target must be between 1 and ${effectiveRange}`);
    }

    const serverSeed = this.rng.generateServerSeed();
    const seed = clientSeed || 'default';
    const nonce = ProvablyFairRNG.generateNonce();

    const float = this.rng.generateResult(serverSeed, seed, nonce);
    const rollValue = this.rng.floatToInt(float, 1, effectiveRange);

    // Determine win and calculate fair multiplier based on probability
    let won = false;
    let winningOutcomes: number;

    switch (choice) {
      case 'high':
        won = rollValue > effectiveTarget;
        winningOutcomes = effectiveRange - effectiveTarget;
        break;
      case 'low':
        won = rollValue < effectiveTarget;
        winningOutcomes = effectiveTarget - 1;
        break;
      case 'exact':
        won = rollValue === effectiveTarget;
        winningOutcomes = 1;
        break;
    }

    if (winningOutcomes <= 0) {
      throw new Error('Invalid target: no possible winning outcomes');
    }

    const fairMultiplier = (effectiveRange / winningOutcomes) * (1 - this.houseEdge);
    const multiplier = won ? Math.floor(fairMultiplier * 100) / 100 : 0;
    const payout = won ? this.calculatePayout(bet, fairMultiplier) : 0;

    this.logger.info('HiLo roll result', {
      playerId,
      choice,
      target: effectiveTarget,
      roll: rollValue,
      won,
      payout,
    });

    return {
      gameType: 'hilo',
      playerId,
      bet,
      payout,
      multiplier,
      profit: payout - bet,
      provablyFair: this.rng.createFairData(serverSeed, seed, nonce),
      timestamp: Date.now(),
      choice,
      target: effectiveTarget,
      roll: rollValue,
      range: effectiveRange,
    };
  }

  /**
   * Calculate the multiplier for a given choice and target without placing a bet.
   * Useful for displaying odds in the UI before a player commits.
   */
  getMultiplier(choice: HiLoChoice, target: number, range: number = 100): number {
    let winningOutcomes: number;
    switch (choice) {
      case 'high':
        winningOutcomes = range - target;
        break;
      case 'low':
        winningOutcomes = target - 1;
        break;
      case 'exact':
        winningOutcomes = 1;
        break;
      default:
        throw new Error('Choice must be "high", "low", or "exact"');
    }
    if (winningOutcomes <= 0) return 0;
    return Math.floor((range / winningOutcomes) * (1 - this.houseEdge) * 100) / 100;
  }
}
