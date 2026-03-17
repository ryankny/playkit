import { DataAdapter, LeaderboardEntry } from '../types';
import { PlaykitLogger } from '../logger';

/**
 * LeaderboardManager tracks player statistics and provides sorted leaderboard views.
 */
export class LeaderboardManager {
  private adapter: DataAdapter;
  private logger: PlaykitLogger;

  constructor(adapter: DataAdapter, logger?: PlaykitLogger) {
    this.adapter = adapter;
    this.logger = logger ?? new PlaykitLogger(false);
  }

  /**
   * Record the result of a game for a player, updating their aggregate stats.
   */
  async recordGame(
    playerId: string,
    wagered: number,
    won: number,
    isWin: boolean,
  ): Promise<void> {
    this.validatePlayerId(playerId);
    this.validateNonNegative(wagered, 'wagered');
    this.validateNonNegative(won, 'won');

    const existing = await this.getOrCreateEntry(playerId);

    const profit = this.round(won - wagered);

    const updated: LeaderboardEntry = {
      playerId,
      totalWagered: this.round(existing.totalWagered + wagered),
      totalWon: this.round(existing.totalWon + won),
      totalProfit: this.round(existing.totalProfit + profit),
      gamesPlayed: existing.gamesPlayed + 1,
      wins: isWin ? existing.wins + 1 : existing.wins,
      losses: isWin ? existing.losses : existing.losses + 1,
      biggestWin: won > existing.biggestWin ? this.round(won) : existing.biggestWin,
    };

    await this.adapter.updateLeaderboardEntry(updated);

    this.logger.debug('Game recorded', { playerId, wagered, won, isWin });
  }

  /**
   * Get the leaderboard sorted by a given field with pagination.
   */
  async getLeaderboard(
    sortBy: keyof LeaderboardEntry = 'totalProfit',
    limit: number = 10,
    offset: number = 0,
  ): Promise<LeaderboardEntry[]> {
    if (limit < 0 || !Number.isFinite(limit)) {
      throw new Error('Limit must be a non-negative finite number');
    }
    if (offset < 0 || !Number.isFinite(offset)) {
      throw new Error('Offset must be a non-negative finite number');
    }

    // Fetch a large enough set from the adapter, then sort and paginate
    const entries = await this.adapter.getLeaderboard(limit + offset + 100);

    const sorted = [...entries].sort((a, b) => {
      const aVal = a[sortBy];
      const bVal = b[sortBy];

      // Numeric fields sort descending, string fields sort ascending
      if (typeof aVal === 'number' && typeof bVal === 'number') {
        return bVal - aVal;
      }
      if (typeof aVal === 'string' && typeof bVal === 'string') {
        return aVal.localeCompare(bVal);
      }
      return 0;
    });

    return sorted.slice(offset, offset + limit);
  }

  /**
   * Get stats for a specific player.
   */
  async getPlayerStats(playerId: string): Promise<LeaderboardEntry | null> {
    this.validatePlayerId(playerId);

    const entries = await this.adapter.getLeaderboard();
    const entry = entries.find((e) => e.playerId === playerId);
    return entry ?? null;
  }

  /**
   * Get top winners sorted by total profit (descending).
   */
  async getTopWinners(limit: number = 10): Promise<LeaderboardEntry[]> {
    return this.getLeaderboard('totalProfit', limit, 0);
  }

  /**
   * Get top wagerers sorted by total wagered (descending).
   */
  async getTopWagerers(limit: number = 10): Promise<LeaderboardEntry[]> {
    return this.getLeaderboard('totalWagered', limit, 0);
  }

  /**
   * Get the most active players sorted by games played (descending).
   */
  async getMostActive(limit: number = 10): Promise<LeaderboardEntry[]> {
    return this.getLeaderboard('gamesPlayed', limit, 0);
  }

  /**
   * Reset a specific player's stats.
   */
  async resetPlayer(playerId: string): Promise<void> {
    this.validatePlayerId(playerId);

    const blank: LeaderboardEntry = {
      playerId,
      totalWagered: 0,
      totalWon: 0,
      totalProfit: 0,
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      biggestWin: 0,
    };

    await this.adapter.updateLeaderboardEntry(blank);

    this.logger.info('Player stats reset', { playerId });
  }

  /**
   * Reset all leaderboard entries.
   */
  async resetAll(): Promise<void> {
    const entries = await this.adapter.getLeaderboard();

    for (const entry of entries) {
      const blank: LeaderboardEntry = {
        playerId: entry.playerId,
        totalWagered: 0,
        totalWon: 0,
        totalProfit: 0,
        gamesPlayed: 0,
        wins: 0,
        losses: 0,
        biggestWin: 0,
      };
      await this.adapter.updateLeaderboardEntry(blank);
    }

    this.logger.info('All leaderboard stats reset');
  }

  /**
   * Get or create a default leaderboard entry for a player.
   */
  private async getOrCreateEntry(playerId: string): Promise<LeaderboardEntry> {
    const entries = await this.adapter.getLeaderboard();
    const existing = entries.find((e) => e.playerId === playerId);

    if (existing) {
      return existing;
    }

    return {
      playerId,
      totalWagered: 0,
      totalWon: 0,
      totalProfit: 0,
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      biggestWin: 0,
    };
  }

  /**
   * Validate that a player ID is a non-empty string.
   */
  private validatePlayerId(playerId: string): void {
    if (!playerId || typeof playerId !== 'string' || playerId.trim().length === 0) {
      throw new Error('Invalid player ID: must be a non-empty string');
    }
  }

  /**
   * Validate that a value is a non-negative finite number.
   */
  private validateNonNegative(value: number, label: string): void {
    if (typeof value !== 'number' || Number.isNaN(value)) {
      throw new Error(`Invalid ${label}: must be a valid number`);
    }
    if (!Number.isFinite(value)) {
      throw new Error(`Invalid ${label}: Infinity is not allowed`);
    }
    if (value < 0) {
      throw new Error(`Invalid ${label}: must be non-negative`);
    }
  }

  /**
   * Round a value to 2 decimal places.
   */
  private round(value: number): number {
    return Math.round(value * 100) / 100;
  }
}
