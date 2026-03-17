import { GameResult, ProvablyFairData } from '../types';
import { PlaykitLogger } from '../logger';
import { ProvablyFairRNG } from '../rng';

export abstract class BaseGame {
  protected logger: PlaykitLogger;
  protected houseEdge: number;
  protected rng: ProvablyFairRNG;

  constructor(logger: PlaykitLogger, houseEdge: number) {
    this.logger = logger;
    this.houseEdge = houseEdge;
    this.rng = new ProvablyFairRNG();
  }

  protected calculatePayout(bet: number, multiplier: number): number {
    return Math.floor(bet * multiplier * 100) / 100;
  }

  protected createGameResult(params: {
    gameType: string;
    playerId: string;
    bet: number;
    payout: number;
    multiplier: number;
    provablyFair?: ProvablyFairData | null;
  }): GameResult {
    return {
      gameType: params.gameType,
      playerId: params.playerId,
      bet: params.bet,
      payout: params.payout,
      multiplier: params.multiplier,
      profit: params.payout - params.bet,
      provablyFair: params.provablyFair ?? null,
      timestamp: Date.now(),
    };
  }
}
