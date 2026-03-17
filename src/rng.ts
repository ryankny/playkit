// Playkit - Provably fair RNG system using Node.js crypto

import { createHmac, randomBytes, createHash } from 'crypto';
import type { ProvablyFairData } from './types';

export class ProvablyFairRNG {
  /**
   * Generate a cryptographically secure server seed.
   */
  generateServerSeed(): string {
    return randomBytes(32).toString('hex');
  }

  /**
   * Hash a server seed with SHA-256. This hash is shared with the player
   * BEFORE the game starts so they can later verify fairness.
   */
  hashServerSeed(seed: string): string {
    return createHash('sha256').update(seed).digest('hex');
  }

  /**
   * Generate a deterministic result from the seed pair and nonce.
   * Uses HMAC-SHA256, takes the first 8 hex characters, parses as an integer,
   * and converts to a float in the range [0, 1).
   */
  generateResult(serverSeed: string, clientSeed: string, nonce: number): number {
    const hmac = createHmac('sha256', serverSeed);
    hmac.update(`${clientSeed}:${nonce}`);
    const hex = hmac.digest('hex');
    const intValue = parseInt(hex.substring(0, 8), 16);
    return intValue / 0x100000000; // 2^32
  }

  /**
   * Verify that a game result was fair by recomputing the server seed hash
   * and comparing against the expected hash that was shared before the game.
   */
  verifyResult(
    serverSeed: string,
    clientSeed: string,
    nonce: number,
    expectedHash: string,
  ): boolean {
    const serverSeedHash = this.hashServerSeed(serverSeed);
    if (serverSeedHash !== expectedHash) {
      return false;
    }
    // The hash matches, confirming the server seed is authentic.
    // Callers can use generateResult() with these parameters to recompute the outcome.
    return true;
  }

  /**
   * Convert a float in [0, 1) to an integer in the inclusive range [min, max].
   */
  floatToInt(float: number, min: number, max: number): number {
    return Math.floor(float * (max - min + 1)) + min;
  }

  /**
   * Convert a float to a crash-game multiplier.
   * If the float falls below the house edge, the crash point is 1.0 (instant crash).
   * Otherwise, compute a crash point from the inverse distribution.
   */
  generateCrashPoint(float: number, houseEdge: number): number {
    if (float < houseEdge) {
      return 1.0;
    }
    return Math.floor((1 / (1 - float)) * 100) / 100;
  }

  /**
   * Build the full provably fair data object for a game round.
   */
  createFairData(serverSeed: string, clientSeed: string, nonce: number): ProvablyFairData {
    return {
      serverSeed,
      clientSeed,
      nonce,
      hash: this.hashServerSeed(serverSeed),
    };
  }

  /**
   * Generate a random nonce using cryptographically secure randomness.
   */
  static generateNonce(): number {
    const bytes = randomBytes(4);
    return bytes.readUInt32BE(0);
  }
}
