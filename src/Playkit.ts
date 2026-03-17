import {
  PlaykitConfig,
  DataAdapter,
  BlackjackState,
  BlackjackResult,
  RouletteBet,
  RouletteResult,
  CrashState,
  CrashResult,
  MinesState,
  MinesResult,
  CoinFlipChoice,
  CoinFlipResult,
  SlotsResult,
  SlotsConfig,
  HiLoResult,
  HiLoChoice,
  DuelState,
  DuelResult,
  CurrencyBalance,
  Transaction,
  LeaderboardEntry,
  InteractiveMessage,
  SessionData,
  GameState,
} from './types';
import { PlaykitLogger } from './logger';
import { ProvablyFairRNG } from './rng';
import { Blackjack } from './games/Blackjack';
import { Roulette } from './games/Roulette';
import { Crash } from './games/Crash';
import { Mines } from './games/Mines';
import { CoinFlip } from './games/CoinFlip';
import { Duel } from './games/Duel';
import { Slots } from './games/Slots';
import { HiLo } from './games/HiLo';
import { SessionManager } from './session/SessionManager';
import { CurrencyManager } from './currency/CurrencyManager';
import { LeaderboardManager } from './leaderboard/LeaderboardManager';
import { MemoryAdapter } from './adapters/MemoryAdapter';
import { SchemaGenerator } from './adapters/SchemaGenerator';
import { PlaykitEvents } from './events';

const DEFAULT_CONFIG: PlaykitConfig = {
  houseEdge: 0.02,
  defaultCurrency: 'coins',
  debug: false,
  provablyFair: true,
  sessionTimeout: 300000,
};

export class Playkit {
  public readonly config: PlaykitConfig;
  public readonly logger: PlaykitLogger;
  public readonly rng: ProvablyFairRNG;

  // Game engines
  public readonly blackjack: Blackjack;
  public readonly roulette: Roulette;
  public readonly crash: Crash;
  public readonly mines: Mines;
  public readonly coinFlip: CoinFlip;
  public readonly duel: Duel;
  public readonly slots: Slots;
  public readonly hilo: HiLo;

  // Managers
  public readonly sessions: SessionManager;
  public readonly currency: CurrencyManager;
  public readonly leaderboard: LeaderboardManager;

  // Events
  public readonly events: PlaykitEvents;

  // Data adapter
  public readonly adapter: DataAdapter;

  // Discord integration (lazy loaded)
  private _embedBuilder: any = null;
  private _componentBuilder: any = null;
  private _interactionHandler: any = null;
  private _discordClient: any = null;

  constructor(config: Partial<PlaykitConfig> = {}, adapter?: DataAdapter) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.logger = new PlaykitLogger(this.config.debug);
    this.rng = new ProvablyFairRNG();

    // Use provided adapter or default to in-memory
    this.adapter = adapter || new MemoryAdapter();

    // Initialize event emitter
    this.events = new PlaykitEvents();

    // Initialize game engines
    this.blackjack = new Blackjack(this.logger, this.config.houseEdge);
    this.roulette = new Roulette(this.logger, this.config.houseEdge);
    this.crash = new Crash(this.logger, this.config.houseEdge);
    this.mines = new Mines(this.logger, this.config.houseEdge);
    this.coinFlip = new CoinFlip(this.logger, this.config.houseEdge);
    this.duel = new Duel(this.logger, this.config.houseEdge);
    this.slots = new Slots(this.logger, this.config.houseEdge);
    this.hilo = new HiLo(this.logger, this.config.houseEdge);

    // Initialize managers
    this.sessions = new SessionManager(this.config.sessionTimeout, this.logger);
    this.currency = new CurrencyManager(this.adapter, this.logger);
    this.leaderboard = new LeaderboardManager(this.adapter, this.logger);

    this.logger.info('Playkit initialized', {
      houseEdge: this.config.houseEdge,
      provablyFair: this.config.provablyFair,
      adapter: adapter ? 'custom' : 'memory',
    });
  }

  /**
   * Initialize the data adapter (create tables, etc.)
   */
  async initialize(): Promise<void> {
    await this.adapter.initialize();
    this.logger.info('Data adapter initialized');
  }

  /**
   * Attach a Discord.js client for interactive embeds
   */
  setDiscordClient(client: any): void {
    this._discordClient = client;
    this.logger.info('Discord client attached');
  }

  // ─── Blackjack Shortcuts ───────────────────────────────────────────

  async startBlackjack(playerId: string, bet: number, clientSeed?: string): Promise<BlackjackState> {
    await this.currency.bet(playerId, bet, 'blackjack');
    this.events.emitGameStart('blackjack', playerId, bet);
    const state = this.blackjack.startGame(playerId, bet, clientSeed);
    this.sessions.createSession(playerId, 'blackjack', state);
    this.logger.debug('Blackjack started', { playerId, bet });

    // Check for immediate blackjack
    if (state.gameState === GameState.COMPLETED) {
      await this._resolveBlackjack(state);
    }

    return state;
  }

  async hitBlackjack(sessionId: string): Promise<BlackjackState> {
    const session = await this.sessions.getSession(sessionId);
    if (!session) throw new Error('No active blackjack session found');

    const state = this.blackjack.hit(session.state as BlackjackState);
    await this.sessions.updateSession(sessionId, state);

    if (state.gameState === GameState.COMPLETED) {
      await this._resolveBlackjack(state);
      await this.sessions.endSession(sessionId);
    }

    return state;
  }

  async standBlackjack(sessionId: string): Promise<BlackjackState> {
    const session = await this.sessions.getSession(sessionId);
    if (!session) throw new Error('No active blackjack session found');

    const state = this.blackjack.stand(session.state as BlackjackState);
    await this.sessions.updateSession(sessionId, state);

    if (state.gameState === GameState.COMPLETED) {
      await this._resolveBlackjack(state);
      await this.sessions.endSession(sessionId);
    }

    return state;
  }

  async doubleBlackjack(sessionId: string): Promise<BlackjackState> {
    const session = await this.sessions.getSession(sessionId);
    if (!session) throw new Error('No active blackjack session found');

    const bjState = session.state as BlackjackState;
    // Deduct additional bet for double
    await this.currency.bet(bjState.playerId, bjState.bet, 'blackjack-double');

    const state = this.blackjack.double(bjState);
    await this.sessions.updateSession(sessionId, state);

    if (state.gameState === GameState.COMPLETED) {
      await this._resolveBlackjack(state);
      await this.sessions.endSession(sessionId);
    }

    return state;
  }

  async splitBlackjack(sessionId: string): Promise<BlackjackState> {
    const session = await this.sessions.getSession(sessionId);
    if (!session) throw new Error('No active blackjack session found');

    const bjState = session.state as BlackjackState;
    await this.currency.bet(bjState.playerId, bjState.bet, 'blackjack-split');

    const state = this.blackjack.split(bjState);
    await this.sessions.updateSession(sessionId, state);

    return state;
  }

  private async _resolveBlackjack(state: BlackjackState): Promise<void> {
    const result = (state as any).result as BlackjackResult | undefined;
    if (result && result.payout > 0) {
      await this.currency.win(state.playerId, result.payout, 'blackjack');
    }
    const totalBet = result?.bet ?? state.bet;
    const totalWon = result?.payout ?? 0;
    await this.leaderboard.recordGame(state.playerId, totalBet, totalWon, totalWon > totalBet);
    if (result) {
      this.events.emitGameEnd(result);
    }
  }

  private _minesStateToResult(state: MinesState, mineHit: boolean): MinesResult {
    const payout = mineHit ? 0 : Math.floor(state.bet * state.currentMultiplier * 100) / 100;
    return {
      gameType: 'mines',
      playerId: state.playerId,
      bet: state.bet,
      payout,
      multiplier: mineHit ? 0 : state.currentMultiplier,
      profit: payout - state.bet,
      provablyFair: null,
      timestamp: Date.now(),
      tilesRevealed: state.revealed.length,
      mineHit,
    };
  }

  // ─── Roulette Shortcuts ────────────────────────────────────────────

  async playRoulette(playerId: string, bets: RouletteBet[], clientSeed?: string): Promise<RouletteResult> {
    const totalBet = bets.reduce((sum, b) => sum + b.amount, 0);
    await this.currency.bet(playerId, totalBet, 'roulette');
    this.events.emitGameStart('roulette', playerId, totalBet);

    const result = this.roulette.spin(playerId, bets, clientSeed);

    if (result.payout > 0) {
      await this.currency.win(playerId, result.payout, 'roulette');
    }

    await this.leaderboard.recordGame(playerId, totalBet, result.payout, result.payout > 0);
    this.events.emitGameEnd(result);
    return result;
  }

  // ─── Crash Shortcuts ──────────────────────────────────────────────

  startCrash(gameId: string, clientSeed?: string): CrashState {
    const state = this.crash.startRound(gameId, clientSeed);
    this.logger.debug('Crash round started', { gameId: state.gameId });
    return state;
  }

  async joinCrash(state: CrashState, playerId: string, bet: number): Promise<CrashState> {
    await this.currency.bet(playerId, bet, 'crash');
    return this.crash.placeBet(state, playerId, bet);
  }

  async cashOutCrash(state: CrashState, playerId: string, currentMultiplier: number): Promise<CrashState> {
    const updated = this.crash.cashOut(state, playerId, currentMultiplier);
    const player = updated.players.get(playerId);
    if (player && player.cashedOut) {
      const payout = player.bet * player.cashoutMultiplier;
      await this.currency.win(playerId, payout, 'crash');
    }
    return updated;
  }

  async resolveCrash(state: CrashState): Promise<CrashResult[]> {
    const results = this.crash.crash(state);
    for (const result of results) {
      await this.leaderboard.recordGame(
        result.playerId,
        result.bet,
        result.payout,
        result.payout > 0
      );
      this.events.emitGameEnd(result);
    }
    return results;
  }

  // ─── Mines Shortcuts ──────────────────────────────────────────────

  async startMines(playerId: string, bet: number, mineCount: number, gridSize?: number): Promise<MinesState> {
    await this.currency.bet(playerId, bet, 'mines');
    this.events.emitGameStart('mines', playerId, bet);
    const state = this.mines.startGame(playerId, bet, mineCount, gridSize);
    await this.sessions.createSession(playerId, 'mines', state);
    return state;
  }

  async revealMine(sessionId: string, position: number): Promise<MinesState | MinesResult> {
    const session = await this.sessions.getSession(sessionId);
    if (!session) throw new Error('No active mines session found');

    const result = this.mines.reveal(session.state as MinesState, position);

    // If result is a MinesResult (mine hit), the game is over
    if ('mineHit' in result) {
      await this.leaderboard.recordGame(result.playerId, result.bet, 0, false);
      this.events.emitGameEnd(this._minesStateToResult(result, true));
      await this.sessions.endSession(sessionId);
      return result;
    }

    await this.sessions.updateSession(sessionId, result);
    return result;
  }

  async cashOutMines(sessionId: string): Promise<MinesResult> {
    const session = await this.sessions.getSession(sessionId);
    if (!session) throw new Error('No active mines session found');

    const result = this.mines.cashOut(session.state as MinesState);

    if (result.payout > 0) {
      await this.currency.win(result.playerId, result.payout, 'mines');
    }

    await this.leaderboard.recordGame(result.playerId, result.bet, result.payout, result.payout > result.bet);
    this.events.emitGameEnd(result);
    await this.sessions.endSession(sessionId);
    return result;
  }

  // ─── Coin Flip Shortcuts ──────────────────────────────────────────

  async playCoinFlip(playerId: string, bet: number, choice: CoinFlipChoice): Promise<CoinFlipResult> {
    await this.currency.bet(playerId, bet, 'coinflip');
    this.events.emitGameStart('coinflip', playerId, bet);

    const result = this.coinFlip.flip(playerId, bet, choice);

    if (result.payout > 0) {
      await this.currency.win(playerId, result.payout, 'coinflip');
    }

    await this.leaderboard.recordGame(playerId, bet, result.payout, result.payout > 0);
    this.events.emitGameEnd(result);
    return result;
  }

  // ─── Slots Shortcuts ──────────────────────────────────────────

  async playSlots(playerId: string, bet: number, clientSeed?: string): Promise<SlotsResult> {
    await this.currency.bet(playerId, bet, 'slots');
    this.events.emitGameStart('slots', playerId, bet);

    const result = this.slots.spin(playerId, bet, clientSeed);

    if (result.payout > 0) {
      await this.currency.win(playerId, result.payout, 'slots');
    }

    await this.leaderboard.recordGame(playerId, bet, result.payout, result.payout > 0);
    this.events.emitGameEnd(result);
    return result;
  }

  // ─── HiLo Shortcuts ─────────────────────────────────────────

  async playHiLo(
    playerId: string,
    bet: number,
    choice: HiLoChoice,
    target?: number,
    range?: number,
    clientSeed?: string,
  ): Promise<HiLoResult> {
    await this.currency.bet(playerId, bet, 'hilo');
    this.events.emitGameStart('hilo', playerId, bet);

    const result = this.hilo.roll(playerId, bet, choice, target, range, clientSeed);

    if (result.payout > 0) {
      await this.currency.win(playerId, result.payout, 'hilo');
    }

    await this.leaderboard.recordGame(playerId, bet, result.payout, result.payout > 0);
    this.events.emitGameEnd(result);
    return result;
  }

  // ─── Duel Shortcuts ───────────────────────────────────────────────

  async createDuel(challengerId: string, bet: number, gameType?: string): Promise<DuelState> {
    await this.currency.bet(challengerId, bet, 'duel');
    return this.duel.createDuel(challengerId, bet, gameType);
  }

  async acceptDuel(state: DuelState, opponentId: string): Promise<DuelState> {
    if (!state.challenger) throw new Error('Invalid duel state');
    await this.currency.bet(opponentId, state.challenger.bet, 'duel');
    return this.duel.acceptDuel(state, opponentId);
  }

  async resolveDuel(state: DuelState, clientSeed?: string): Promise<DuelResult> {
    const result = this.duel.resolveDuel(state, clientSeed);

    await this.currency.win(result.winnerId, result.winnerPayout, 'duel');

    await this.leaderboard.recordGame(result.winnerId, result.gameResult.bet, result.winnerPayout, true);
    await this.leaderboard.recordGame(result.loserId, result.gameResult.bet, 0, false);
    this.events.emitGameEnd(result.gameResult);

    return result;
  }

  async cancelDuel(state: DuelState, requesterId: string): Promise<DuelState> {
    const cancelled = this.duel.cancelDuel(state, requesterId);
    // Refund challenger
    if (state.challenger) {
      await this.currency.deposit(state.challenger.id, state.challenger.bet, 'Duel cancelled - refund');
    }
    return cancelled;
  }

  // ─── Discord Embed Helpers ────────────────────────────────────────

  get embeds(): any {
    if (!this._embedBuilder) {
      try {
        const { PlaykitEmbedBuilder } = require('./discord/EmbedBuilder');
        this._embedBuilder = new PlaykitEmbedBuilder();
      } catch {
        this.logger.warn('Discord embed builder not available');
        return null;
      }
    }
    return this._embedBuilder;
  }

  get components(): any {
    if (!this._componentBuilder) {
      try {
        const { PlaykitComponentBuilder } = require('./discord/ComponentBuilder');
        this._componentBuilder = new PlaykitComponentBuilder();
      } catch {
        this.logger.warn('Discord component builder not available');
        return null;
      }
    }
    return this._componentBuilder;
  }

  get interactions(): any {
    if (!this._interactionHandler) {
      try {
        const { PlaykitInteractionHandler } = require('./discord/InteractionHandler');
        this._interactionHandler = new PlaykitInteractionHandler(this._discordClient, this.logger);
      } catch {
        this.logger.warn('Discord interaction handler not available');
        return null;
      }
    }
    return this._interactionHandler;
  }

  // ─── Utilities ────────────────────────────────────────────────────

  /**
   * Get database schema SQL for a specific database type
   */
  static generateSchema(database: 'postgresql' | 'sqlite' | 'mysql'): string {
    switch (database) {
      case 'postgresql':
        return SchemaGenerator.generatePostgreSQL();
      case 'sqlite':
        return SchemaGenerator.generateSQLite();
      case 'mysql':
        return SchemaGenerator.generateMySQL();
      default:
        throw new Error(`Unsupported database: ${database}`);
    }
  }

  /**
   * Get raw schema definitions for custom adapters
   */
  static getSchemaDefinitions() {
    return SchemaGenerator.getSchemas();
  }

  /**
   * Toggle debug logging at runtime
   */
  setDebug(enabled: boolean): void {
    this.config.debug = enabled;
    this.logger.setEnabled(enabled);
    this.logger.info(`Debug logging ${enabled ? 'enabled' : 'disabled'}`);
  }

  /**
   * Clean up resources
   */
  dispose(): void {
    this.sessions.cleanupExpired();
    if (this._interactionHandler) {
      this._interactionHandler.dispose();
    }
    this.logger.info('Playkit disposed');
  }
}
