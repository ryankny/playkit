// Playkit - TypeScript types and interfaces for the gambling game engine library

// ─── Configuration ───────────────────────────────────────────────────────────

export interface PlaykitConfig {
  houseEdge: number;
  defaultCurrency: string;
  debug: boolean;
  provablyFair: boolean;
  sessionTimeout: number;
}

// ─── Provably Fair ───────────────────────────────────────────────────────────

export interface ProvablyFairData {
  serverSeed: string;
  clientSeed: string;
  nonce: number;
  hash: string;
}

// ─── Core Game Types ─────────────────────────────────────────────────────────

export enum GameState {
  WAITING = 'WAITING',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export interface GameResult {
  gameType: string;
  playerId: string;
  bet: number;
  payout: number;
  multiplier: number;
  profit: number;
  provablyFair: ProvablyFairData | null;
  timestamp: number;
}

// ─── Blackjack ───────────────────────────────────────────────────────────────

export interface Card {
  suit: 'hearts' | 'diamonds' | 'clubs' | 'spades';
  rank: string;
  value: number;
}

export interface BlackjackHand {
  cards: Card[];
  value: number;
  soft: boolean;
  bust: boolean;
  blackjack: boolean;
}

export interface BlackjackState {
  sessionId: string;
  playerId: string;
  bet: number;
  playerHands: BlackjackHand[];
  dealerHand: BlackjackHand;
  currentHandIndex: number;
  gameState: GameState;
  canSplit: boolean;
  canDouble: boolean;
  canInsurance: boolean;
  insuranceBet: number;
}

export interface BlackjackResult extends GameResult {
  hands: {
    playerHands: BlackjackHand[];
    dealerHand: BlackjackHand;
  };
}

// ─── Roulette ────────────────────────────────────────────────────────────────

export interface RouletteNumber {
  number: number;
  color: 'red' | 'black' | 'green';
}

export type RouletteBetType =
  | 'straight'
  | 'split'
  | 'street'
  | 'corner'
  | 'line'
  | 'column'
  | 'dozen'
  | 'red'
  | 'black'
  | 'odd'
  | 'even'
  | 'high'
  | 'low';

export interface RouletteBet {
  type: RouletteBetType;
  numbers: number[];
  amount: number;
}

export interface RouletteResult extends GameResult {
  winningNumber: RouletteNumber;
  bets: RouletteBet[];
}

// ─── Crash ───────────────────────────────────────────────────────────────────

export interface CrashPlayer {
  bet: number;
  cashedOut: boolean;
  cashoutMultiplier: number;
}

export interface CrashState {
  gameId: string;
  multiplier: number;
  crashed: boolean;
  crashPoint: number;
  players: Map<string, CrashPlayer>;
}

export interface CrashResult extends GameResult {
  crashPoint: number;
  cashoutMultiplier: number;
}

// ─── Mines ───────────────────────────────────────────────────────────────────

export interface MinesState {
  sessionId: string;
  playerId: string;
  bet: number;
  gridSize: number;
  mineCount: number;
  mines: number[];
  revealed: number[];
  currentMultiplier: number;
  gameState: GameState;
}

export interface MinesResult extends GameResult {
  tilesRevealed: number;
  mineHit: boolean;
}

// ─── Coin Flip ───────────────────────────────────────────────────────────────

export type CoinFlipChoice = 'heads' | 'tails';

export interface CoinFlipResult extends GameResult {
  choice: CoinFlipChoice;
  outcome: CoinFlipChoice;
}

// ─── Duels ───────────────────────────────────────────────────────────────────

export interface DuelParticipant {
  id: string;
  bet: number;
}

export interface DuelState {
  duelId: string;
  challenger: DuelParticipant;
  opponent: DuelParticipant | null;
  gameState: GameState;
  gameType: string;
}

export interface DuelResult {
  duelId: string;
  winnerId: string;
  loserId: string;
  winnerPayout: number;
  gameResult: GameResult;
}

// ─── Currency & Economy ──────────────────────────────────────────────────────

export interface CurrencyBalance {
  playerId: string;
  balance: number;
  lastUpdated: number;
}

export type TransactionType = 'bet' | 'win' | 'deposit' | 'withdraw' | 'transfer';

export interface Transaction {
  id: string;
  playerId: string;
  amount: number;
  type: TransactionType;
  description: string;
  timestamp: number;
  gameId?: string;
}

// ─── Leaderboard ─────────────────────────────────────────────────────────────

export interface LeaderboardEntry {
  playerId: string;
  totalWagered: number;
  totalWon: number;
  totalProfit: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  biggestWin: number;
}

// ─── Data Adapter ────────────────────────────────────────────────────────────

export interface DataAdapter {
  initialize(): Promise<void>;
  getBalance(playerId: string): Promise<number>;
  setBalance(playerId: string, balance: number): Promise<void>;
  addTransaction(transaction: Transaction): Promise<void>;
  getTransactions(playerId: string, limit?: number): Promise<Transaction[]>;
  getLeaderboard(limit?: number): Promise<LeaderboardEntry[]>;
  updateLeaderboardEntry(entry: LeaderboardEntry): Promise<void>;
  getSession<T = unknown>(sessionId: string): Promise<SessionData<T> | null>;
  setSession<T = unknown>(session: SessionData<T>): Promise<void>;
  deleteSession(sessionId: string): Promise<void>;
}

// ─── Schema ──────────────────────────────────────────────────────────────────

export interface SchemaColumn {
  name: string;
  type: string;
  nullable: boolean;
  primaryKey: boolean;
  defaultValue?: unknown;
}

export interface SchemaDefinition {
  tableName: string;
  columns: SchemaColumn[];
}

// ─── Discord UI ──────────────────────────────────────────────────────────────

export interface EmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

export interface EmbedData {
  title: string;
  description: string;
  color: number;
  fields: EmbedField[];
  footer?: string;
  thumbnail?: string;
  timestamp?: number;
}

export type ButtonStyle = 'primary' | 'secondary' | 'success' | 'danger';

export interface ButtonData {
  customId: string;
  label: string;
  style: ButtonStyle;
  disabled: boolean;
  emoji?: string;
}

export interface InteractiveMessage {
  embeds: EmbedData[];
  buttons: ButtonData[];
  ephemeral: boolean;
}

// ─── Slots ──────────────────────────────────────────────────────────────────

export interface SlotsSymbol {
  name: string;
  emoji: string;
  weight: number;
  multiplier: number;
}

export interface SlotsConfig {
  reels: number;
  symbols: SlotsSymbol[];
}

export interface SlotsResult extends GameResult {
  reels: SlotsSymbol[];
  jackpot: boolean;
}

// ─── HiLo ───────────────────────────────────────────────────────────────────

export type HiLoChoice = 'high' | 'low' | 'exact';

export interface HiLoResult extends GameResult {
  choice: HiLoChoice;
  target: number;
  roll: number;
  range: number;
}

// ─── Session ─────────────────────────────────────────────────────────────────

export interface SessionData<T = unknown> {
  sessionId: string;
  playerId: string;
  gameType: string;
  state: T;
  createdAt: number;
  expiresAt: number;
}
