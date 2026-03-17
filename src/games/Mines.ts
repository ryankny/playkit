import {
  GameState,
  MinesResult,
  MinesState,
} from '../types';
import { PlaykitLogger } from '../logger';
import { ProvablyFairRNG } from '../rng';
import { BaseGame } from './BaseGame';

export class Mines extends BaseGame {
  private _serverSeed: string = '';
  private _clientSeed: string = '';
  private _nonce: number = 0;

  constructor(logger: PlaykitLogger, houseEdge: number) {
    super(logger, houseEdge);
  }

  /**
   * Start a new mines game. Places mines randomly on the grid using provably fair RNG.
   * Default grid size is 5x5 (25 tiles).
   */
  startGame(
    playerId: string,
    bet: number,
    mineCount: number,
    gridSize: number = 25,
    clientSeed?: string,
  ): MinesState {
    if (!playerId) {
      throw new Error('Player ID is required');
    }
    if (bet <= 0) {
      throw new Error('Bet must be a positive number');
    }
    if (mineCount < 1) {
      throw new Error('Must have at least 1 mine');
    }
    if (mineCount >= gridSize) {
      throw new Error('Mine count must be less than grid size');
    }
    if (gridSize < 2) {
      throw new Error('Grid size must be at least 2');
    }

    this._serverSeed = this.rng.generateServerSeed();
    this._clientSeed = clientSeed || 'default';
    this._nonce = ProvablyFairRNG.generateNonce();

    const mines = this.placeMines(gridSize, mineCount, this._serverSeed, this._clientSeed, this._nonce);
    const mineArray = Array.from(mines).sort((a, b) => a - b);

    const sessionId = `mines_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;

    this.logger.debug('Mines game started', { playerId, bet, mineCount, gridSize });

    return {
      sessionId,
      playerId,
      bet,
      gridSize,
      mineCount,
      mines: mineArray,
      revealed: [],
      currentMultiplier: 1.0,
      gameState: GameState.IN_PROGRESS,
    };
  }

  /**
   * Reveal a tile at the given position.
   * If it's a mine, the game ends with a loss.
   * If it's safe, the multiplier increases.
   */
  reveal(state: MinesState, position: number): MinesState {
    if (state.gameState !== GameState.IN_PROGRESS) {
      throw new Error('Game is not in progress');
    }
    if (position < 0 || position >= state.gridSize) {
      throw new Error(`Position must be between 0 and ${state.gridSize - 1}`);
    }
    if (state.revealed.includes(position)) {
      throw new Error('Tile already revealed');
    }

    const s: MinesState = {
      ...state,
      mines: [...state.mines],
      revealed: [...state.revealed],
    };

    if (s.mines.includes(position)) {
      // Hit a mine - game over
      s.gameState = GameState.COMPLETED;
      s.currentMultiplier = 0;

      this.logger.info('Mines game: mine hit', {
        position,
        tilesRevealed: s.revealed.length,
      });

      return s;
    }

    // Safe tile
    s.revealed.push(position);
    s.currentMultiplier = this.calculateMultiplier(s.gridSize, s.mineCount, s.revealed.length);

    this.logger.debug('Mines tile revealed', {
      position,
      tilesRevealed: s.revealed.length,
      multiplier: s.currentMultiplier,
    });

    // Check if all safe tiles have been revealed
    const maxReveals = s.gridSize - s.mineCount;
    if (s.revealed.length >= maxReveals) {
      s.gameState = GameState.COMPLETED;
    }

    return s;
  }

  /**
   * Cash out at the current multiplier. Must have revealed at least one tile.
   */
  cashOut(state: MinesState): MinesResult {
    if (state.gameState !== GameState.IN_PROGRESS) {
      throw new Error('Game is not in progress');
    }
    if (state.revealed.length === 0) {
      throw new Error('Must reveal at least one tile before cashing out');
    }

    const payout = this.calculatePayout(state.bet, state.currentMultiplier);
    const fairData = this.rng.createFairData(this._serverSeed, this._clientSeed, this._nonce);

    this.logger.info('Mines cash out', {
      tilesRevealed: state.revealed.length,
      multiplier: state.currentMultiplier,
      payout,
    });

    return {
      gameType: 'mines',
      playerId: state.playerId,
      bet: state.bet,
      payout,
      multiplier: state.currentMultiplier,
      profit: payout - state.bet,
      provablyFair: fairData,
      timestamp: Date.now(),
      tilesRevealed: state.revealed.length,
      mineHit: false,
    };
  }

  /**
   * Place mines on the grid using provably fair RNG.
   * Uses Fisher-Yates shuffle on position indices and takes the first mineCount positions.
   */
  private placeMines(
    gridSize: number,
    mineCount: number,
    serverSeed: string,
    clientSeed: string,
    nonce: number,
  ): Set<number> {
    const positions: number[] = [];
    for (let i = 0; i < gridSize; i++) {
      positions.push(i);
    }

    // Fisher-Yates shuffle using provably fair RNG
    for (let i = positions.length - 1; i > 0; i--) {
      const float = this.rng.generateResult(serverSeed, clientSeed, nonce + i);
      const j = this.rng.floatToInt(float, 0, i);
      [positions[i], positions[j]] = [positions[j], positions[i]];
    }

    return new Set(positions.slice(0, mineCount));
  }

  /**
   * Calculate the multiplier based on probability.
   * The multiplier reflects the inverse probability of successfully revealing
   * the given number of tiles without hitting a mine, adjusted for house edge.
   *
   * P(success for k reveals) = product of ((safeTilesRemaining - i) / (totalTilesRemaining - i)) for i in 0..k-1
   * Multiplier = (1 / P(success)) * (1 - houseEdge)
   */
  private calculateMultiplier(gridSize: number, mineCount: number, tilesRevealed: number): number {
    let probability = 1.0;
    const totalTiles = gridSize;
    const safeTiles = totalTiles - mineCount;

    for (let i = 0; i < tilesRevealed; i++) {
      probability *= (safeTiles - i) / (totalTiles - i);
    }

    const rawMultiplier = 1 / probability;
    const adjustedMultiplier = rawMultiplier * (1 - this.houseEdge);
    return Math.floor(adjustedMultiplier * 100) / 100;
  }

  /**
   * Get the grid state for display purposes.
   * Shows revealed safe tiles and hides unrevealed tiles.
   * If revealed is true, shows all mine positions (for game-over display).
   */
  getGrid(
    state: MinesState,
    revealed: boolean = false,
  ): Array<'hidden' | 'safe' | 'mine'> {
    const grid: Array<'hidden' | 'safe' | 'mine'> = new Array(state.gridSize).fill('hidden');

    // Mark revealed safe tiles
    for (const pos of state.revealed) {
      grid[pos] = 'safe';
    }

    // If fully revealed (game over), show mines
    if (revealed) {
      for (const pos of state.mines) {
        grid[pos] = 'mine';
      }
    }

    return grid;
  }
}
