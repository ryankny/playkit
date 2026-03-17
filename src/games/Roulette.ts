import {
  RouletteBet,
  RouletteBetType,
  RouletteNumber,
  RouletteResult,
} from '../types';
import { PlaykitLogger } from '../logger';
import { ProvablyFairRNG } from '../rng';
import { BaseGame } from './BaseGame';

const RED_NUMBERS = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];

const BET_PAYOUTS: Record<RouletteBetType, number> = {
  straight: 35,
  split: 17,
  street: 11,
  corner: 8,
  line: 5,
  column: 2,
  dozen: 2,
  red: 1,
  black: 1,
  odd: 1,
  even: 1,
  high: 1,
  low: 1,
};

const EXPECTED_NUMBERS_COUNT: Partial<Record<RouletteBetType, number>> = {
  straight: 1,
  split: 2,
  street: 3,
  corner: 4,
  line: 6,
};

function getColor(n: number): 'red' | 'black' | 'green' {
  if (n === 0) return 'green';
  return RED_NUMBERS.includes(n) ? 'red' : 'black';
}

export class Roulette extends BaseGame {
  /**
   * European single-zero wheel: numbers 0-36 with correct colors.
   */
  readonly WHEEL_NUMBERS: RouletteNumber[];

  constructor(logger: PlaykitLogger, houseEdge: number) {
    super(logger, houseEdge);
    this.WHEEL_NUMBERS = [];
    for (let i = 0; i <= 36; i++) {
      this.WHEEL_NUMBERS.push({ number: i, color: getColor(i) });
    }
  }

  /**
   * Spin the roulette wheel with the given bets.
   */
  spin(playerId: string, bets: RouletteBet[], clientSeed?: string): RouletteResult {
    if (!playerId) {
      throw new Error('Player ID is required');
    }
    if (!bets || bets.length === 0) {
      throw new Error('At least one bet is required');
    }

    for (const bet of bets) {
      this.validateRouletteBet(bet);
    }

    const totalBet = bets.reduce((sum, b) => sum + b.amount, 0);
    if (totalBet <= 0) {
      throw new Error('Total bet must be a positive number');
    }

    const serverSeed = this.rng.generateServerSeed();
    const seed = clientSeed || 'default';
    const nonce = ProvablyFairRNG.generateNonce();

    const winningNumber = this.getWinningNumber(serverSeed, seed, nonce);

    this.logger.debug('Roulette spin', { winningNumber: winningNumber.number, color: winningNumber.color });

    let totalPayout = 0;
    for (const bet of bets) {
      const { won, payout } = this.evaluateBet(bet, winningNumber);
      if (won) {
        totalPayout += payout;
      }
    }

    const multiplier = totalBet > 0 ? Math.floor((totalPayout / totalBet) * 100) / 100 : 0;

    this.logger.info('Roulette result', {
      winningNumber: winningNumber.number,
      color: winningNumber.color,
      totalBet,
      totalPayout,
    });

    return {
      gameType: 'roulette',
      playerId,
      bet: totalBet,
      payout: totalPayout,
      multiplier,
      profit: totalPayout - totalBet,
      provablyFair: this.rng.createFairData(serverSeed, seed, nonce),
      timestamp: Date.now(),
      winningNumber,
      bets,
    };
  }

  private getWinningNumber(
    serverSeed: string,
    clientSeed: string,
    nonce: number,
  ): RouletteNumber {
    const float = this.rng.generateResult(serverSeed, clientSeed, nonce);
    const number = this.rng.floatToInt(float, 0, 36);
    return this.WHEEL_NUMBERS[number];
  }

  private evaluateBet(
    bet: RouletteBet,
    winningNumber: RouletteNumber,
  ): { won: boolean; payout: number } {
    const numbers = this.getNumbersForBetType(bet);
    const won = numbers.includes(winningNumber.number);

    if (!won) {
      return { won: false, payout: 0 };
    }

    const payout = bet.amount + bet.amount * BET_PAYOUTS[bet.type];
    return { won: true, payout };
  }

  private getNumbersForBetType(bet: RouletteBet): number[] {
    switch (bet.type) {
      case 'straight':
      case 'split':
      case 'street':
      case 'corner':
      case 'line':
        return bet.numbers;

      case 'column': {
        const col = bet.numbers[0];
        const nums: number[] = [];
        for (let i = col; i <= 36; i += 3) {
          nums.push(i);
        }
        return nums;
      }

      case 'dozen': {
        const doz = bet.numbers[0];
        const start = (doz - 1) * 12 + 1;
        const nums: number[] = [];
        for (let i = start; i < start + 12; i++) {
          nums.push(i);
        }
        return nums;
      }

      case 'red':
        return RED_NUMBERS;

      case 'black':
        return Array.from({ length: 36 }, (_, i) => i + 1).filter(
          (n) => !RED_NUMBERS.includes(n),
        );

      case 'odd':
        return Array.from({ length: 18 }, (_, i) => i * 2 + 1);

      case 'even':
        return Array.from({ length: 18 }, (_, i) => (i + 1) * 2);

      case 'high':
        return Array.from({ length: 18 }, (_, i) => i + 19);

      case 'low':
        return Array.from({ length: 18 }, (_, i) => i + 1);

      default:
        throw new Error(`Unknown bet type: ${bet.type}`);
    }
  }

  private validateRouletteBet(bet: RouletteBet): void {
    if (bet.amount <= 0) {
      throw new Error('Bet amount must be positive');
    }

    if (!(bet.type in BET_PAYOUTS)) {
      throw new Error(`Invalid bet type: ${bet.type}`);
    }

    const needsNumbers: RouletteBetType[] = [
      'straight', 'split', 'street', 'corner', 'line', 'column', 'dozen',
    ];

    if (needsNumbers.includes(bet.type)) {
      if (!bet.numbers || bet.numbers.length === 0) {
        throw new Error(`Bet type "${bet.type}" requires numbers`);
      }
    }

    if (bet.type in EXPECTED_NUMBERS_COUNT) {
      const expected = EXPECTED_NUMBERS_COUNT[bet.type as keyof typeof EXPECTED_NUMBERS_COUNT]!;
      if (!bet.numbers || bet.numbers.length !== expected) {
        throw new Error(
          `Bet type "${bet.type}" requires exactly ${expected} number(s)`,
        );
      }
    }

    if (bet.numbers) {
      for (const num of bet.numbers) {
        if (num < 0 || num > 36 || !Number.isInteger(num)) {
          throw new Error(
            `Invalid number: ${num}. Must be an integer between 0 and 36`,
          );
        }
      }
    }

    if (bet.type === 'column') {
      const col = bet.numbers[0];
      if (col < 1 || col > 3) {
        throw new Error('Column must be 1, 2, or 3');
      }
    }

    if (bet.type === 'dozen') {
      const doz = bet.numbers[0];
      if (doz < 1 || doz > 3) {
        throw new Error('Dozen must be 1, 2, or 3');
      }
    }
  }
}
