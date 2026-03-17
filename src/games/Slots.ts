import { SlotsResult, SlotsConfig, SlotsSymbol } from '../types';
import { PlaykitLogger } from '../logger';
import { ProvablyFairRNG } from '../rng';
import { BaseGame } from './BaseGame';

const DEFAULT_SYMBOLS: SlotsSymbol[] = [
  { name: 'cherry', emoji: '🍒', weight: 30, multiplier: 2 },
  { name: 'lemon', emoji: '🍋', weight: 25, multiplier: 3 },
  { name: 'orange', emoji: '🍊', weight: 20, multiplier: 5 },
  { name: 'grape', emoji: '🍇', weight: 12, multiplier: 10 },
  { name: 'bell', emoji: '🔔', weight: 8, multiplier: 20 },
  { name: 'diamond', emoji: '💎', weight: 4, multiplier: 50 },
  { name: 'seven', emoji: '7️⃣', weight: 1, multiplier: 100 },
];

const DEFAULT_CONFIG: SlotsConfig = {
  reels: 3,
  symbols: DEFAULT_SYMBOLS,
};

export class Slots extends BaseGame {
  private config: SlotsConfig;
  private totalWeight: number;

  constructor(logger: PlaykitLogger, houseEdge: number, config?: Partial<SlotsConfig>) {
    super(logger, houseEdge);
    this.config = { ...DEFAULT_CONFIG, ...config };
    if (this.config.symbols.length === 0) {
      throw new Error('Slots must have at least one symbol');
    }
    if (this.config.reels < 2 || this.config.reels > 5) {
      throw new Error('Slots must have between 2 and 5 reels');
    }
    this.totalWeight = this.config.symbols.reduce((sum, s) => sum + s.weight, 0);
  }

  /**
   * Spin the slot machine. Returns the reel results and payout.
   *
   * Winning condition: all reels show the same symbol.
   * Payout = bet * symbol multiplier * (1 - houseEdge).
   *
   * Two-of-a-kind (on 3+ reels) pays a smaller consolation: symbol multiplier * 0.2.
   */
  spin(playerId: string, bet: number, clientSeed?: string): SlotsResult {
    if (!playerId) {
      throw new Error('Player ID is required');
    }
    if (bet <= 0) {
      throw new Error('Bet must be a positive number');
    }

    const serverSeed = this.rng.generateServerSeed();
    const seed = clientSeed || 'default';
    const nonce = ProvablyFairRNG.generateNonce();

    // Spin each reel
    const reelResults: SlotsSymbol[] = [];
    for (let i = 0; i < this.config.reels; i++) {
      const float = this.rng.generateResult(serverSeed, seed, nonce + i);
      const symbol = this.pickSymbol(float);
      reelResults.push(symbol);
    }

    // Check for wins
    const allSame = reelResults.every(s => s.name === reelResults[0].name);

    let multiplier = 0;
    let payout = 0;

    if (allSame) {
      // Jackpot: all reels match
      multiplier = reelResults[0].multiplier * (1 - this.houseEdge);
      payout = this.calculatePayout(bet, multiplier);
    } else if (this.config.reels >= 3) {
      // Check for two-of-a-kind consolation
      const counts = new Map<string, { count: number; symbol: SlotsSymbol }>();
      for (const s of reelResults) {
        const entry = counts.get(s.name);
        if (entry) {
          entry.count++;
        } else {
          counts.set(s.name, { count: 1, symbol: s });
        }
      }
      for (const [, entry] of counts) {
        if (entry.count >= 2) {
          multiplier = entry.symbol.multiplier * 0.2 * (1 - this.houseEdge);
          payout = this.calculatePayout(bet, multiplier);
          break;
        }
      }
    }

    multiplier = Math.floor(multiplier * 100) / 100;

    this.logger.info('Slots spin result', {
      playerId,
      reels: reelResults.map(s => s.name),
      allSame,
      payout,
    });

    return {
      gameType: 'slots',
      playerId,
      bet,
      payout,
      multiplier,
      profit: payout - bet,
      provablyFair: this.rng.createFairData(serverSeed, seed, nonce),
      timestamp: Date.now(),
      reels: reelResults,
      jackpot: allSame,
    };
  }

  /**
   * Pick a symbol based on weighted random selection.
   */
  private pickSymbol(float: number): SlotsSymbol {
    let threshold = float * this.totalWeight;
    for (const symbol of this.config.symbols) {
      threshold -= symbol.weight;
      if (threshold <= 0) {
        return symbol;
      }
    }
    return this.config.symbols[this.config.symbols.length - 1];
  }

  /**
   * Get the configured symbols (useful for displaying paytable).
   */
  getSymbols(): SlotsSymbol[] {
    return [...this.config.symbols];
  }

  /**
   * Get the number of reels.
   */
  getReelCount(): number {
    return this.config.reels;
  }
}
