import crypto from 'crypto';
import {
  DataAdapter,
  CurrencyBalance,
  Transaction,
  TransactionType,
} from '../types';
import { PlaykitLogger } from '../logger';

/**
 * CurrencyManager handles virtual currency operations with full
 * transaction logging, validation, and floating-point safety.
 */
export class CurrencyManager {
  private adapter: DataAdapter;
  private logger: PlaykitLogger;

  constructor(adapter: DataAdapter, logger?: PlaykitLogger) {
    this.adapter = adapter;
    this.logger = logger ?? new PlaykitLogger(false);
  }

  /**
   * Get the current balance for a player.
   */
  async getBalance(playerId: string): Promise<number> {
    this.validatePlayerId(playerId);
    return await this.adapter.getBalance(playerId);
  }

  /**
   * Deposit funds into a player's account.
   */
  async deposit(
    playerId: string,
    amount: number,
    description?: string,
  ): Promise<CurrencyBalance> {
    this.validatePlayerId(playerId);
    this.validateAmount(amount);

    const currentBalance = await this.adapter.getBalance(playerId);
    const newBalance = this.roundCurrency(currentBalance + amount);

    await this.adapter.setBalance(playerId, newBalance);

    const tx = this.createTransaction(
      playerId,
      amount,
      'deposit',
      description ?? 'Deposit',
    );
    await this.adapter.addTransaction(tx);

    this.logger.debug('Deposit completed', { playerId, amount, newBalance });

    return {
      playerId,
      balance: newBalance,
      lastUpdated: Date.now(),
    };
  }

  /**
   * Withdraw funds from a player's account.
   * Throws if the player has insufficient balance.
   */
  async withdraw(
    playerId: string,
    amount: number,
    description?: string,
  ): Promise<CurrencyBalance> {
    this.validatePlayerId(playerId);
    this.validateAmount(amount);

    const currentBalance = await this.adapter.getBalance(playerId);

    if (currentBalance < amount) {
      throw new Error(
        `Insufficient balance: player ${playerId} has ${currentBalance} but tried to withdraw ${amount}`,
      );
    }

    const newBalance = this.roundCurrency(currentBalance - amount);

    await this.adapter.setBalance(playerId, newBalance);

    const tx = this.createTransaction(
      playerId,
      -amount,
      'withdraw',
      description ?? 'Withdrawal',
    );
    await this.adapter.addTransaction(tx);

    this.logger.debug('Withdrawal completed', { playerId, amount, newBalance });

    return {
      playerId,
      balance: newBalance,
      lastUpdated: Date.now(),
    };
  }

  /**
   * Transfer funds between two players.
   */
  async transfer(
    fromId: string,
    toId: string,
    amount: number,
    description?: string,
  ): Promise<{ from: CurrencyBalance; to: CurrencyBalance }> {
    this.validatePlayerId(fromId);
    this.validatePlayerId(toId);
    this.validateAmount(amount);

    if (fromId === toId) {
      throw new Error('Cannot transfer to the same player');
    }

    const fromBalance = await this.adapter.getBalance(fromId);

    if (fromBalance < amount) {
      throw new Error(
        `Insufficient balance: player ${fromId} has ${fromBalance} but tried to transfer ${amount}`,
      );
    }

    const toBalance = await this.adapter.getBalance(toId);

    const newFromBalance = this.roundCurrency(fromBalance - amount);
    const newToBalance = this.roundCurrency(toBalance + amount);

    await this.adapter.setBalance(fromId, newFromBalance);
    await this.adapter.setBalance(toId, newToBalance);

    const txOut = this.createTransaction(
      fromId,
      -amount,
      'transfer',
      description ?? `Transfer to ${toId}`,
    );
    const txIn = this.createTransaction(
      toId,
      amount,
      'transfer',
      description ?? `Transfer from ${fromId}`,
    );

    await this.adapter.addTransaction(txOut);
    await this.adapter.addTransaction(txIn);

    this.logger.debug('Transfer completed', { fromId, toId, amount });

    return {
      from: {
        playerId: fromId,
        balance: newFromBalance,
        lastUpdated: Date.now(),
      },
      to: {
        playerId: toId,
        balance: newToBalance,
        lastUpdated: Date.now(),
      },
    };
  }

  /**
   * Place a bet: deduct the amount and create a bet transaction.
   */
  async bet(
    playerId: string,
    amount: number,
    gameId?: string,
  ): Promise<Transaction> {
    this.validatePlayerId(playerId);
    this.validateAmount(amount);

    const currentBalance = await this.adapter.getBalance(playerId);

    if (currentBalance < amount) {
      throw new Error(
        `Insufficient balance for bet: player ${playerId} has ${currentBalance} but tried to bet ${amount}`,
      );
    }

    const newBalance = this.roundCurrency(currentBalance - amount);
    await this.adapter.setBalance(playerId, newBalance);

    const tx = this.createTransaction(
      playerId,
      -amount,
      'bet',
      `Bet placed${gameId ? ` on ${gameId}` : ''}`,
      gameId,
    );
    await this.adapter.addTransaction(tx);

    this.logger.debug('Bet placed', { playerId, amount, gameId, newBalance });

    return tx;
  }

  /**
   * Record a win: add winnings and create a win transaction.
   */
  async win(
    playerId: string,
    amount: number,
    gameId?: string,
  ): Promise<Transaction> {
    this.validatePlayerId(playerId);
    this.validateAmount(amount);

    const currentBalance = await this.adapter.getBalance(playerId);
    const newBalance = this.roundCurrency(currentBalance + amount);

    await this.adapter.setBalance(playerId, newBalance);

    const tx = this.createTransaction(
      playerId,
      amount,
      'win',
      `Winnings${gameId ? ` from ${gameId}` : ''}`,
      gameId,
    );
    await this.adapter.addTransaction(tx);

    this.logger.debug('Win recorded', { playerId, amount, gameId, newBalance });

    return tx;
  }

  /**
   * Retrieve transaction history for a player with optional pagination.
   */
  async getTransactionHistory(
    playerId: string,
    limit: number = 50,
    offset: number = 0,
  ): Promise<Transaction[]> {
    this.validatePlayerId(playerId);

    if (limit < 0 || !Number.isFinite(limit)) {
      throw new Error('Limit must be a non-negative finite number');
    }
    if (offset < 0 || !Number.isFinite(offset)) {
      throw new Error('Offset must be a non-negative finite number');
    }

    const transactions = await this.adapter.getTransactions(playerId, limit + offset);

    // Sort newest first, then apply offset and limit
    const sorted = [...transactions].sort((a, b) => b.timestamp - a.timestamp);
    return sorted.slice(offset, offset + limit);
  }

  /**
   * Create a transaction record.
   */
  private createTransaction(
    playerId: string,
    amount: number,
    type: TransactionType,
    description: string,
    gameId?: string,
  ): Transaction {
    return {
      id: crypto.randomUUID(),
      playerId,
      amount: this.roundCurrency(amount),
      type,
      description,
      timestamp: Date.now(),
      ...(gameId !== undefined ? { gameId } : {}),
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
   * Validate that an amount is a positive, finite number (no NaN or Infinity).
   */
  private validateAmount(amount: number): void {
    if (typeof amount !== 'number' || Number.isNaN(amount)) {
      throw new Error(`Invalid amount: ${amount} is not a valid number`);
    }
    if (!Number.isFinite(amount)) {
      throw new Error(`Invalid amount: Infinity is not allowed`);
    }
    if (amount <= 0) {
      throw new Error(`Invalid amount: ${amount} must be a positive number`);
    }
  }

  /**
   * Round a currency value to 2 decimal places to avoid floating-point drift.
   */
  private roundCurrency(value: number): number {
    return Math.round(value * 100) / 100;
  }
}
