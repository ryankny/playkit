import crypto from 'crypto';
import { SessionData, DataAdapter } from '../types';
import { PlaykitLogger } from '../logger';

/**
 * SessionManager handles stateful game sessions (blackjack, mines, etc.).
 * Sessions are stored in-memory with optional DataAdapter persistence.
 */
export class SessionManager {
  private sessions: Map<string, SessionData> = new Map();
  private timeouts: Map<string, NodeJS.Timeout> = new Map();
  private defaultTimeout: number;
  private logger: PlaykitLogger;
  private adapter?: DataAdapter;

  constructor(
    defaultTimeout: number = 300_000,
    logger?: PlaykitLogger,
    adapter?: DataAdapter,
  ) {
    this.defaultTimeout = defaultTimeout;
    this.logger = logger ?? new PlaykitLogger(false);
    this.adapter = adapter;
  }

  /**
   * Create a new session for a player and game type.
   */
  async createSession<T = unknown>(
    playerId: string,
    gameType: string,
    state: T,
  ): Promise<SessionData<T>> {
    const sessionId = this.generateSessionId();
    const now = Date.now();

    const session: SessionData<T> = {
      sessionId,
      playerId,
      gameType,
      state,
      createdAt: now,
      expiresAt: now + this.defaultTimeout,
    };

    this.sessions.set(sessionId, session as SessionData);
    this.startExpiryTimer(sessionId, this.defaultTimeout);

    if (this.adapter) {
      try {
        await this.adapter.setSession(session);
      } catch (err) {
        this.logger.error('Failed to persist session to adapter', { sessionId, err });
      }
    }

    this.logger.debug('Session created', { sessionId, playerId, gameType });
    return session;
  }

  /**
   * Retrieve a session by ID, returning null if expired or not found.
   */
  async getSession<T = unknown>(sessionId: string): Promise<SessionData<T> | null> {
    let session = this.sessions.get(sessionId) ?? null;

    if (!session && this.adapter) {
      try {
        session = await this.adapter.getSession(sessionId);
        if (session) {
          this.sessions.set(sessionId, session);
        }
      } catch (err) {
        this.logger.error('Failed to retrieve session from adapter', { sessionId, err });
      }
    }

    if (!session) {
      return null;
    }

    if (Date.now() > session.expiresAt) {
      this.logger.debug('Session expired on access', { sessionId });
      this.cleanup(sessionId);

      if (this.adapter) {
        try {
          await this.adapter.deleteSession(sessionId);
        } catch (err) {
          this.logger.error('Failed to delete expired session from adapter', { sessionId, err });
        }
      }

      return null;
    }

    return session as SessionData<T>;
  }

  /**
   * Find an active session for a specific player and game type.
   */
  async getPlayerSession<T = unknown>(
    playerId: string,
    gameType: string,
  ): Promise<SessionData<T> | null> {
    const now = Date.now();

    for (const [id, session] of this.sessions.entries()) {
      if (session.playerId === playerId && session.gameType === gameType) {
        if (now > session.expiresAt) {
          this.cleanup(id);

          if (this.adapter) {
            try {
              await this.adapter.deleteSession(id);
            } catch (err) {
              this.logger.error('Failed to delete expired session from adapter', { sessionId: id, err });
            }
          }

          continue;
        }
        return session as SessionData<T>;
      }
    }

    return null;
  }

  /**
   * Update the state of an existing session and refresh its expiry.
   */
  async updateSession<T = unknown>(
    sessionId: string,
    state: T,
  ): Promise<SessionData<T>> {
    const session = await this.getSession<T>(sessionId);
    if (!session) {
      throw new Error(`Session not found or expired: ${sessionId}`);
    }

    session.state = state;
    session.expiresAt = Date.now() + this.defaultTimeout;

    this.sessions.set(sessionId, session as SessionData);

    // Refresh expiry timer
    this.startExpiryTimer(sessionId, this.defaultTimeout);

    if (this.adapter) {
      try {
        await this.adapter.setSession(session);
      } catch (err) {
        this.logger.error('Failed to persist updated session', { sessionId, err });
      }
    }

    this.logger.debug('Session updated', { sessionId });
    return session;
  }

  /**
   * End a session and clean up resources.
   */
  async endSession(sessionId: string): Promise<void> {
    this.cleanup(sessionId);

    if (this.adapter) {
      try {
        await this.adapter.deleteSession(sessionId);
      } catch (err) {
        this.logger.error('Failed to delete session from adapter', { sessionId, err });
      }
    }

    this.logger.debug('Session ended', { sessionId });
  }

  /**
   * Remove all expired sessions from memory and adapter.
   */
  async cleanupExpired(): Promise<void> {
    const now = Date.now();
    const expired: string[] = [];

    for (const [id, session] of this.sessions.entries()) {
      if (now > session.expiresAt) {
        expired.push(id);
      }
    }

    for (const id of expired) {
      this.cleanup(id);

      if (this.adapter) {
        try {
          await this.adapter.deleteSession(id);
        } catch (err) {
          this.logger.error('Failed to delete expired session from adapter', { sessionId: id, err });
        }
      }
    }

    if (expired.length > 0) {
      this.logger.info(`Cleaned up ${expired.length} expired session(s)`);
    }
  }

  /**
   * Return all currently active (non-expired) sessions.
   */
  getActiveSessions(): SessionData[] {
    const now = Date.now();
    const active: SessionData[] = [];

    for (const session of this.sessions.values()) {
      if (now <= session.expiresAt) {
        active.push(session);
      }
    }

    return active;
  }

  /**
   * Start (or restart) the expiry timer for a session.
   */
  private startExpiryTimer(sessionId: string, timeout: number): void {
    // Clear any existing timer first
    const existing = this.timeouts.get(sessionId);
    if (existing) {
      clearTimeout(existing);
    }

    const safeTimeout = Math.max(0, Math.min(timeout, 2_147_483_647));
    const timer = setTimeout(async () => {
      const session = this.sessions.get(sessionId);
      if (session) {
        this.logger.debug('Session expired by timer', { sessionId });
        this.cleanup(sessionId);

        if (this.adapter) {
          try {
            await this.adapter.deleteSession(sessionId);
          } catch (err) {
            this.logger.error('Failed to delete expired session from adapter', { sessionId, err });
          }
        }
      }
    }, safeTimeout);

    // Ensure the timer doesn't prevent Node.js from exiting
    if (timer.unref) {
      timer.unref();
    }

    this.timeouts.set(sessionId, timer);
  }

  /**
   * Generate a unique session ID using crypto.randomUUID().
   */
  private generateSessionId(): string {
    return crypto.randomUUID();
  }

  /**
   * Clean up a session from in-memory maps and clear its timer.
   */
  private cleanup(sessionId: string): void {
    const timer = this.timeouts.get(sessionId);
    if (timer) {
      clearTimeout(timer);
      this.timeouts.delete(sessionId);
    }
    this.sessions.delete(sessionId);
  }

  /**
   * Destroy all sessions and clear all timers. Used for shutdown.
   */
  destroy(): void {
    for (const timer of this.timeouts.values()) {
      clearTimeout(timer);
    }
    this.timeouts.clear();
    this.sessions.clear();
    this.logger.debug('SessionManager destroyed');
  }
}
