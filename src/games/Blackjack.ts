import {
  Card,
  BlackjackHand,
  BlackjackState,
  BlackjackResult,
  GameState,
  ProvablyFairData,
} from '../types';
import { PlaykitLogger } from '../logger';
import { ProvablyFairRNG } from '../rng';
import { BaseGame } from './BaseGame';

const SUITS: Card['suit'][] = ['hearts', 'diamonds', 'clubs', 'spades'];
const RANKS: string[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function cardValue(rank: string): number {
  if (rank === 'A') return 11;
  if (['K', 'Q', 'J'].includes(rank)) return 10;
  return parseInt(rank, 10);
}

export class Blackjack extends BaseGame {
  constructor(logger: PlaykitLogger, houseEdge: number) {
    super(logger, houseEdge);
  }

  /**
   * Create a standard 52-card deck.
   */
  createDeck(): Card[] {
    const deck: Card[] = [];
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        deck.push({ suit, rank, value: cardValue(rank) });
      }
    }
    return deck;
  }

  /**
   * Shuffle deck using Fisher-Yates with provably fair RNG.
   */
  shuffleDeck(
    deck: Card[],
    serverSeed: string,
    clientSeed: string,
    nonce: number,
  ): Card[] {
    const shuffled = [...deck];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const float = this.rng.generateResult(serverSeed, clientSeed, nonce + i);
      const j = this.rng.floatToInt(float, 0, i);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }

  /**
   * Calculate hand value with proper ace handling.
   * Returns {value, soft} where soft indicates at least one ace counted as 11.
   */
  calculateHandValue(cards: Card[]): { value: number; soft: boolean } {
    let total = 0;
    let aces = 0;

    for (const card of cards) {
      if (card.rank === 'A') {
        aces++;
        total += 11;
      } else {
        total += cardValue(card.rank);
      }
    }

    let reduced = 0;
    while (total > 21 && reduced < aces) {
      total -= 10;
      reduced++;
    }

    const soft = aces > 0 && reduced < aces;
    return { value: total, soft };
  }

  /**
   * Create a BlackjackHand object from cards.
   */
  createHand(cards: Card[]): BlackjackHand {
    const { value, soft } = this.calculateHandValue(cards);
    return {
      cards: [...cards],
      value,
      soft,
      bust: value > 21,
      blackjack: cards.length === 2 && value === 21,
    };
  }

  /**
   * Start a new blackjack game. Deals two cards to player and dealer,
   * checks for natural blackjack, and sets available actions.
   */
  startGame(playerId: string, bet: number, clientSeed?: string): BlackjackState {
    if (!playerId) {
      throw new Error('Player ID is required');
    }
    if (bet <= 0) {
      throw new Error('Bet must be a positive number');
    }

    const serverSeed = this.rng.generateServerSeed();
    const seed = clientSeed || 'default';
    const nonce = ProvablyFairRNG.generateNonce();

    const rawDeck = this.createDeck();
    const deck = this.shuffleDeck(rawDeck, serverSeed, seed, nonce);

    this.logger.debug('Blackjack game started', { playerId, bet });

    // Deal: player, dealer, player, dealer (from end of deck)
    const playerCards = [deck.pop()!, deck.pop()!];
    // Insert dealer's first card, then second
    const dealerCard1 = deck.pop()!;
    // Dealer's second card dealt but one is face-down conceptually
    const dealerCard2 = deck.pop()!;
    const dealerCards = [dealerCard1, dealerCard2];

    const playerHand = this.createHand(playerCards);
    const dealerHand = this.createHand(dealerCards);

    const sessionId = `bj_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;

    const canSplit =
      playerCards.length === 2 &&
      cardValue(playerCards[0].rank) === cardValue(playerCards[1].rank);

    const canDouble = playerCards.length === 2;

    const canInsurance = dealerCards[0].rank === 'A';

    let gameState = GameState.IN_PROGRESS;

    // Check for player blackjack
    if (playerHand.blackjack) {
      if (dealerHand.blackjack) {
        // Push - both have blackjack
        gameState = GameState.COMPLETED;
      } else {
        // Player wins with blackjack
        gameState = GameState.COMPLETED;
      }
    }

    // Store deck state info in the session for subsequent actions
    const state: BlackjackState & {
      _deck: Card[];
      _serverSeed: string;
      _clientSeed: string;
      _nonce: number;
    } = {
      sessionId,
      playerId,
      bet,
      playerHands: [playerHand],
      dealerHand,
      currentHandIndex: 0,
      gameState,
      canSplit: gameState === GameState.IN_PROGRESS && canSplit,
      canDouble: gameState === GameState.IN_PROGRESS && canDouble,
      canInsurance: gameState === GameState.IN_PROGRESS && canInsurance,
      insuranceBet: 0,
      _deck: deck,
      _serverSeed: serverSeed,
      _clientSeed: seed,
      _nonce: nonce,
    };

    return state;
  }

  /**
   * Player hits on current hand - draws one card.
   */
  hit(state: BlackjackState): BlackjackState {
    this.validateInProgress(state);
    const s = this.cloneState(state);
    const handIdx = s.currentHandIndex;
    const deck = (s as any)._deck as Card[];

    if (deck.length === 0) {
      throw new Error('No cards remaining in deck');
    }

    const card = deck.pop()!;
    s.playerHands[handIdx].cards.push(card);

    const { value, soft } = this.calculateHandValue(s.playerHands[handIdx].cards);
    s.playerHands[handIdx].value = value;
    s.playerHands[handIdx].soft = soft;
    s.playerHands[handIdx].bust = value > 21;

    this.logger.debug('Blackjack hit', { hand: handIdx, total: value });

    if (value > 21) {
      // Bust - advance to next hand or finish
      s.playerHands[handIdx].bust = true;
      return this.advanceOrFinish(s);
    }

    if (value === 21) {
      // Auto-stand on 21
      return this.advanceOrFinish(s);
    }

    // Can no longer split or double after hitting
    s.canSplit = false;
    s.canDouble = false;
    s.canInsurance = false;

    return s;
  }

  /**
   * Player stands on current hand - dealer plays out, then determine winner.
   */
  stand(state: BlackjackState): BlackjackState {
    this.validateInProgress(state);
    const s = this.cloneState(state);
    this.logger.debug('Blackjack stand', { hand: s.currentHandIndex });
    return this.advanceOrFinish(s);
  }

  /**
   * Double down: double the bet, receive exactly one card, then stand.
   */
  double(state: BlackjackState): BlackjackState {
    this.validateInProgress(state);
    const s = this.cloneState(state);
    const handIdx = s.currentHandIndex;

    if (s.playerHands[handIdx].cards.length !== 2) {
      throw new Error('Can only double down on initial two cards');
    }

    const deck = (s as any)._deck as Card[];
    if (deck.length === 0) {
      throw new Error('No cards remaining in deck');
    }

    // Double the bet
    s.bet = s.bet * 2;

    const card = deck.pop()!;
    s.playerHands[handIdx].cards.push(card);

    const { value, soft } = this.calculateHandValue(s.playerHands[handIdx].cards);
    s.playerHands[handIdx].value = value;
    s.playerHands[handIdx].soft = soft;
    s.playerHands[handIdx].bust = value > 21;

    this.logger.debug('Blackjack double', { hand: handIdx, total: value });

    // After double, automatically stand
    return this.advanceOrFinish(s);
  }

  /**
   * Split pairs into two hands. Each hand receives one additional card.
   */
  split(state: BlackjackState): BlackjackState {
    this.validateInProgress(state);
    const s = this.cloneState(state);
    const handIdx = s.currentHandIndex;

    if (s.playerHands[handIdx].cards.length !== 2) {
      throw new Error('Can only split initial two cards');
    }

    const card1 = s.playerHands[handIdx].cards[0];
    const card2 = s.playerHands[handIdx].cards[1];

    if (cardValue(card1.rank) !== cardValue(card2.rank)) {
      throw new Error('Can only split cards of equal value');
    }

    const deck = (s as any)._deck as Card[];
    if (deck.length < 2) {
      throw new Error('Not enough cards remaining in deck to split');
    }

    const newCard1 = deck.pop()!;
    const newCard2 = deck.pop()!;

    // Create two new hands
    const hand1 = this.createHand([card1, newCard1]);
    const hand2 = this.createHand([card2, newCard2]);

    // Replace current hand and insert new hand
    s.playerHands[handIdx] = hand1;
    s.playerHands.splice(handIdx + 1, 0, hand2);

    s.canSplit = false;
    s.canDouble = false;
    s.canInsurance = false;

    this.logger.debug('Blackjack split', {
      hand: handIdx,
      hand1Value: hand1.value,
      hand2Value: hand2.value,
    });

    return s;
  }

  /**
   * Take insurance when dealer shows an ace. Costs half the original bet.
   * Pays 2:1 if dealer has blackjack.
   */
  insurance(state: BlackjackState): BlackjackState {
    this.validateInProgress(state);

    if (state.insuranceBet > 0) {
      throw new Error('Insurance already taken');
    }
    if (state.dealerHand.cards[0].rank !== 'A') {
      throw new Error('Insurance is only available when dealer shows an ace');
    }

    const s = this.cloneState(state);
    s.insuranceBet = Math.floor(s.bet / 2);
    s.canInsurance = false;

    this.logger.debug('Blackjack insurance taken', { insuranceBet: s.insuranceBet });

    return s;
  }

  /**
   * Play out the dealer's hand. Dealer hits until reaching hard 17 or above.
   */
  private dealerPlay(state: BlackjackState): BlackjackState {
    const s = state;
    const deck = (s as any)._deck as Card[];

    // Check if any player hand is still alive (not bust)
    const anyAlive = s.playerHands.some((hand) => !hand.bust);

    if (anyAlive) {
      while (s.dealerHand.value < 17 || this.isSoft17(s.dealerHand)) {
        if (deck.length === 0) break;
        const card = deck.pop()!;
        s.dealerHand.cards.push(card);
        const { value, soft } = this.calculateHandValue(s.dealerHand.cards);
        s.dealerHand.value = value;
        s.dealerHand.soft = soft;
        s.dealerHand.bust = value > 21;
      }
    }

    return s;
  }

  /**
   * Evaluate all hands and determine winners, calculate payouts.
   * Blackjack pays 3:2, insurance pays 2:1, push returns bet.
   */
  private evaluateHands(state: BlackjackState): BlackjackResult {
    const s = this.dealerPlay(state);

    let totalPayout = 0;
    const baseBet = s.bet / (s.playerHands.length > 1 ? s.playerHands.length : 1);

    for (const hand of s.playerHands) {
      if (hand.bust) {
        // Player busted, loses bet
        continue;
      }

      if (hand.blackjack && !s.dealerHand.blackjack) {
        // Blackjack pays 3:2
        totalPayout += baseBet + baseBet * 1.5;
      } else if (hand.blackjack && s.dealerHand.blackjack) {
        // Push
        totalPayout += baseBet;
      } else if (s.dealerHand.bust) {
        // Dealer busted
        totalPayout += baseBet * 2;
      } else if (hand.value > s.dealerHand.value) {
        // Player wins
        totalPayout += baseBet * 2;
      } else if (hand.value === s.dealerHand.value) {
        // Push - return bet
        totalPayout += baseBet;
      }
      // else dealer wins, no payout
    }

    // Insurance payout: 2:1 if dealer has blackjack
    if (s.insuranceBet > 0 && s.dealerHand.blackjack) {
      totalPayout += s.insuranceBet * 3; // 2:1 plus original insurance bet
    }

    const totalBet = s.bet + s.insuranceBet;
    const multiplier = totalBet > 0 ? Math.floor((totalPayout / totalBet) * 100) / 100 : 0;
    const serverSeed = (s as any)._serverSeed as string;
    const clientSeed = (s as any)._clientSeed as string;
    const nonce = (s as any)._nonce as number;

    this.logger.info('Blackjack resolved', {
      playerHands: s.playerHands.map((h) => h.value),
      dealerValue: s.dealerHand.value,
      totalPayout,
      totalBet,
    });

    return {
      gameType: 'blackjack',
      playerId: s.playerId,
      bet: totalBet,
      payout: totalPayout,
      multiplier,
      profit: totalPayout - totalBet,
      provablyFair: this.rng.createFairData(serverSeed, clientSeed, nonce),
      timestamp: Date.now(),
      hands: {
        playerHands: s.playerHands,
        dealerHand: s.dealerHand,
      },
    };
  }

  private isSoft17(hand: BlackjackHand): boolean {
    return hand.value === 17 && hand.soft;
  }

  private validateInProgress(state: BlackjackState): void {
    if (state.gameState !== GameState.IN_PROGRESS) {
      throw new Error('Game is not in progress');
    }
  }

  /**
   * Advance to the next hand or finish the game by running dealer play + evaluation.
   */
  private advanceOrFinish(state: BlackjackState): BlackjackState {
    let nextHand = state.currentHandIndex + 1;

    // Find next playable hand
    while (nextHand < state.playerHands.length) {
      if (!state.playerHands[nextHand].bust) {
        break;
      }
      nextHand++;
    }

    if (nextHand < state.playerHands.length) {
      state.currentHandIndex = nextHand;
      state.canDouble = state.playerHands[nextHand].cards.length === 2;
      state.canSplit =
        state.playerHands[nextHand].cards.length === 2 &&
        cardValue(state.playerHands[nextHand].cards[0].rank) ===
          cardValue(state.playerHands[nextHand].cards[1].rank);
      state.canInsurance = false;
      return state;
    }

    // All hands done - evaluate
    state.gameState = GameState.COMPLETED;
    const result = this.evaluateHands(state);

    // Attach result data to state for caller access
    (state as any)._result = result;
    return state;
  }

  private cloneState(state: BlackjackState): BlackjackState {
    const s: any = {
      sessionId: state.sessionId,
      playerId: state.playerId,
      bet: state.bet,
      playerHands: state.playerHands.map((hand) => ({
        cards: hand.cards.map((c) => ({ ...c })),
        value: hand.value,
        soft: hand.soft,
        bust: hand.bust,
        blackjack: hand.blackjack,
      })),
      dealerHand: {
        cards: state.dealerHand.cards.map((c) => ({ ...c })),
        value: state.dealerHand.value,
        soft: state.dealerHand.soft,
        bust: state.dealerHand.bust,
        blackjack: state.dealerHand.blackjack,
      },
      currentHandIndex: state.currentHandIndex,
      gameState: state.gameState,
      canSplit: state.canSplit,
      canDouble: state.canDouble,
      canInsurance: state.canInsurance,
      insuranceBet: state.insuranceBet,
      _deck: (state as any)._deck ? [...(state as any)._deck.map((c: Card) => ({ ...c }))] : [],
      _serverSeed: (state as any)._serverSeed,
      _clientSeed: (state as any)._clientSeed,
      _nonce: (state as any)._nonce,
    };
    return s;
  }
}
