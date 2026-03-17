import {
  DataAdapter,
  Transaction,
  LeaderboardEntry,
  SessionData,
} from '../types';

/**
 * MemoryAdapter is an in-memory implementation of the DataAdapter interface.
 * Suitable for development, testing, and single-process deployments.
 * All data is lost when the process exits.
 */
export class MemoryAdapter implements DataAdapter {
  private balances: Map<string, number> = new Map();
  private transactions: Map<string, Transaction[]> = new Map();
  private leaderboard: Map<string, LeaderboardEntry> = new Map();
  private sessions: Map<string, SessionData> = new Map();

  /**
   * Initialize the adapter. No setup is needed for in-memory storage.
   */
  async initialize(): Promise<void> {
    // No initialization required for in-memory storage
  }

  // ─── Balance ────────────────────────────────────────────────────────────────

  /**
   * Get the balance for a player. Returns 0 if the player has no balance record.
   */
  async getBalance(playerId: string): Promise<number> {
    return this.balances.get(playerId) ?? 0;
  }

  /**
   * Set the balance for a player.
   */
  async setBalance(playerId: string, balance: number): Promise<void> {
    this.balances.set(playerId, balance);
  }

  // ─── Transactions ───────────────────────────────────────────────────────────

  /**
   * Add a transaction record.
   */
  async addTransaction(transaction: Transaction): Promise<void> {
    const existing = this.transactions.get(transaction.playerId) ?? [];
    existing.push({ ...transaction });
    this.transactions.set(transaction.playerId, existing);
  }

  /**
   * Get transactions for a player with optional limit.
   * Returns transactions sorted by timestamp descending (newest first).
   */
  async getTransactions(
    playerId: string,
    limit: number = 50,
  ): Promise<Transaction[]> {
    const playerTx = this.transactions.get(playerId) ?? [];

    // Sort newest first
    const sorted = [...playerTx].sort((a, b) => b.timestamp - a.timestamp);

    if (limit > 0) {
      return sorted.slice(0, limit);
    }

    return sorted;
  }

  // ─── Leaderboard ────────────────────────────────────────────────────────────

  /**
   * Get leaderboard entries with optional limit.
   * Returns entries sorted by totalProfit descending.
   */
  async getLeaderboard(limit: number = 100): Promise<LeaderboardEntry[]> {
    const entries = Array.from(this.leaderboard.values());

    // Sort by total profit descending by default
    entries.sort((a, b) => b.totalProfit - a.totalProfit);

    if (limit > 0) {
      return entries.slice(0, limit);
    }

    return entries;
  }

  /**
   * Update (or create) a leaderboard entry for a player.
   */
  async updateLeaderboardEntry(entry: LeaderboardEntry): Promise<void> {
    this.leaderboard.set(entry.playerId, { ...entry });
  }

  // ─── Sessions ───────────────────────────────────────────────────────────────

  /**
   * Get a session by ID. Returns null if not found.
   */
  async getSession<T = unknown>(
    sessionId: string,
  ): Promise<SessionData<T> | null> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return null;
    }
    return { ...session } as SessionData<T>;
  }

  /**
   * Store or update a session.
   */
  async setSession<T = unknown>(session: SessionData<T>): Promise<void> {
    this.sessions.set(session.sessionId, { ...session } as SessionData);
  }

  /**
   * Delete a session by ID.
   */
  async deleteSession(sessionId: string): Promise<void> {
    this.sessions.delete(sessionId);
  }

  // ─── Utility ────────────────────────────────────────────────────────────────

  /**
   * Clear all data from the adapter. Useful for testing.
   */
  clear(): void {
    this.balances.clear();
    this.transactions.clear();
    this.leaderboard.clear();
    this.sessions.clear();
  }
}
