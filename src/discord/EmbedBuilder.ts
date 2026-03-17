// Playkit - Discord embed builder for game result visualization

import type {
  BlackjackHand,
  BlackjackResult,
  BlackjackState,
  Card,
  CoinFlipResult,
  CrashResult,
  CrashState,
  DuelResult,
  DuelState,
  EmbedData,
  EmbedField,
  GameState,
  HiLoResult,
  LeaderboardEntry,
  MinesResult,
  MinesState,
  RouletteResult,
  SlotsResult,
  Transaction,
} from '../types';

export interface ThemeConfig {
  primaryColor: number;
  successColor: number;
  dangerColor: number;
  warningColor: number;
  infoColor: number;
}

const DEFAULT_THEME: ThemeConfig = {
  primaryColor: 0x5865f2,
  successColor: 0x57f287,
  dangerColor: 0xed4245,
  warningColor: 0xfee75c,
  infoColor: 0x5865f2,
};

export class PlaykitEmbedBuilder {
  private theme: ThemeConfig;

  constructor(theme?: Partial<ThemeConfig>) {
    this.theme = { ...DEFAULT_THEME, ...theme };
  }

  blackjackEmbed(state: BlackjackState): EmbedData {
    const inProgress = state.gameState === 'IN_PROGRESS';
    const fields: EmbedField[] = [];

    // Player hands
    state.playerHands.forEach((hand, index) => {
      const label = state.playerHands.length > 1 ? `Hand ${index + 1}` : 'Your Hand';
      const active = inProgress && index === state.currentHandIndex ? ' (Active)' : '';
      fields.push({
        name: `${label}${active}`,
        value: `${this.handToString(hand)}\nValue: **${hand.value}**${hand.soft ? ' (soft)' : ''}${hand.bust ? ' - BUST' : ''}${hand.blackjack ? ' - BLACKJACK!' : ''}`,
        inline: true,
      });
    });

    // Dealer hand - hide hole card if in progress
    const dealerCards = state.dealerHand.cards;
    let dealerDisplay: string;
    let dealerValue: string;
    if (inProgress && dealerCards.length >= 2) {
      dealerDisplay = `${this.cardToEmoji(dealerCards[0])} 🂠`;
      dealerValue = `${dealerCards[0].value}`;
    } else {
      dealerDisplay = this.handToString(state.dealerHand);
      dealerValue = `${state.dealerHand.value}`;
    }

    fields.push({
      name: 'Dealer Hand',
      value: `${dealerDisplay}\nValue: **${dealerValue}**${state.dealerHand.bust ? ' - BUST' : ''}${state.dealerHand.blackjack ? ' - BLACKJACK!' : ''}`,
      inline: true,
    });

    // Available actions
    if (inProgress) {
      const actions: string[] = ['Hit', 'Stand'];
      if (state.canDouble) actions.push('Double Down');
      if (state.canSplit) actions.push('Split');
      if (state.canInsurance) actions.push('Insurance');
      fields.push({
        name: 'Available Actions',
        value: actions.join(' | '),
        inline: false,
      });
    }

    return {
      title: '🃏 Blackjack',
      description: `Bet: **${this.formatCurrency(state.bet)}**`,
      color: inProgress ? this.theme.primaryColor : this.theme.infoColor,
      fields,
      footer: `Session: ${state.sessionId}`,
    };
  }

  blackjackResultEmbed(result: BlackjackResult): EmbedData {
    const won = result.payout > 0;
    const fields: EmbedField[] = [];

    result.hands.playerHands.forEach((hand, index) => {
      const label = result.hands.playerHands.length > 1 ? `Hand ${index + 1}` : 'Your Hand';
      fields.push({
        name: label,
        value: `${this.handToString(hand)}\nValue: **${hand.value}**${hand.blackjack ? ' - BLACKJACK!' : ''}${hand.bust ? ' - BUST' : ''}`,
        inline: true,
      });
    });

    fields.push({
      name: 'Dealer Hand',
      value: `${this.handToString(result.hands.dealerHand)}\nValue: **${result.hands.dealerHand.value}**${result.hands.dealerHand.blackjack ? ' - BLACKJACK!' : ''}${result.hands.dealerHand.bust ? ' - BUST' : ''}`,
      inline: true,
    });

    fields.push({
      name: 'Outcome',
      value: won
        ? `✅ You won **${this.formatCurrency(result.payout)}**!`
        : result.payout === 0
          ? '➖ Push - bet returned'
          : `❌ You lost **${this.formatCurrency(result.bet)}**`,
      inline: false,
    });

    return {
      title: '🃏 Blackjack - Result',
      description: `Bet: **${this.formatCurrency(result.bet)}** | Payout: **${this.formatCurrency(result.payout)}**`,
      color: won ? this.theme.successColor : result.payout === 0 ? this.theme.warningColor : this.theme.dangerColor,
      fields,
      timestamp: result.timestamp,
    };
  }

  rouletteResultEmbed(result: RouletteResult): EmbedData {
    const { winningNumber } = result;
    const colorEmoji = winningNumber.color === 'red' ? '🔴' : winningNumber.color === 'black' ? '⚫' : '🟢';

    const fields: EmbedField[] = [
      {
        name: 'Winning Number',
        value: `${colorEmoji} **${winningNumber.number}** (${winningNumber.color})`,
        inline: false,
      },
    ];

    // Bets breakdown
    result.bets.forEach((bet, index) => {
      const betNumbers = bet.numbers.length <= 6
        ? bet.numbers.join(', ')
        : `${bet.numbers.slice(0, 5).join(', ')}... (${bet.numbers.length} numbers)`;
      fields.push({
        name: `Bet ${index + 1}: ${bet.type}`,
        value: `Numbers: ${betNumbers}\nAmount: **${this.formatCurrency(bet.amount)}**`,
        inline: true,
      });
    });

    const totalBet = result.bets.reduce((sum, b) => sum + b.amount, 0);
    const won = result.payout > 0;

    fields.push({
      name: 'Total Payout',
      value: won
        ? `✅ **${this.formatCurrency(result.payout)}** (profit: ${this.formatCurrency(result.profit)})`
        : `❌ Lost **${this.formatCurrency(totalBet)}**`,
      inline: false,
    });

    return {
      title: '🎰 Roulette - Result',
      description: `Total wagered: **${this.formatCurrency(totalBet)}**`,
      color: won ? this.theme.successColor : this.theme.dangerColor,
      fields,
      timestamp: result.timestamp,
    };
  }

  crashEmbed(state: CrashState, currentMultiplier: number): EmbedData {
    const fields: EmbedField[] = [];

    const playerEntries: string[] = [];
    state.players.forEach((player, playerId) => {
      if (player.cashedOut) {
        playerEntries.push(`✅ <@${playerId}> - Cashed out at **${player.cashoutMultiplier.toFixed(2)}x** (${this.formatCurrency(player.bet * player.cashoutMultiplier)})`);
      } else if (state.crashed) {
        playerEntries.push(`❌ <@${playerId}> - Crashed (lost ${this.formatCurrency(player.bet)})`);
      } else {
        playerEntries.push(`🎮 <@${playerId}> - Riding at **${this.formatCurrency(player.bet)}**`);
      }
    });

    if (playerEntries.length > 0) {
      fields.push({
        name: 'Players',
        value: playerEntries.join('\n'),
        inline: false,
      });
    }

    const crashed = state.crashed;
    return {
      title: '📈 Crash',
      description: crashed
        ? `💥 Crashed at **${state.crashPoint.toFixed(2)}x**!`
        : `Current Multiplier: **${currentMultiplier.toFixed(2)}x**`,
      color: crashed ? this.theme.dangerColor : this.theme.successColor,
      fields,
      footer: `Game: ${state.gameId}`,
    };
  }

  crashResultEmbed(results: CrashResult[]): EmbedData {
    if (results.length === 0) {
      return {
        title: '📈 Crash - Result',
        description: 'No players in this round.',
        color: this.theme.infoColor,
        fields: [],
      };
    }

    const crashPoint = results[0].crashPoint;
    const fields: EmbedField[] = [];

    const winners = results.filter(r => r.payout > 0);
    const losers = results.filter(r => r.payout <= 0);

    if (winners.length > 0) {
      fields.push({
        name: `✅ Winners (${winners.length})`,
        value: winners.map(r =>
          `<@${r.playerId}> - Cashed at **${r.cashoutMultiplier.toFixed(2)}x** → **${this.formatCurrency(r.payout)}**`
        ).join('\n'),
        inline: false,
      });
    }

    if (losers.length > 0) {
      fields.push({
        name: `❌ Losers (${losers.length})`,
        value: losers.map(r =>
          `<@${r.playerId}> - Lost **${this.formatCurrency(r.bet)}**`
        ).join('\n'),
        inline: false,
      });
    }

    return {
      title: '📈 Crash - Result',
      description: `💥 Crashed at **${crashPoint.toFixed(2)}x**`,
      color: this.theme.dangerColor,
      fields,
      timestamp: results[0].timestamp,
    };
  }

  minesEmbed(state: MinesState): EmbedData {
    const gridSize = state.gridSize;
    const rows: string[] = [];

    for (let row = 0; row < gridSize; row++) {
      const cells: string[] = [];
      for (let col = 0; col < gridSize; col++) {
        const index = row * gridSize + col;
        if (state.revealed.includes(index)) {
          cells.push('✅');
        } else {
          cells.push('⬜');
        }
      }
      rows.push(cells.join(' '));
    }

    const fields: EmbedField[] = [
      {
        name: 'Grid',
        value: rows.join('\n'),
        inline: false,
      },
      {
        name: 'Current Multiplier',
        value: `**${state.currentMultiplier.toFixed(2)}x**`,
        inline: true,
      },
      {
        name: 'Mines',
        value: `💣 **${state.mineCount}**`,
        inline: true,
      },
      {
        name: 'Tiles Revealed',
        value: `**${state.revealed.length}** / **${gridSize * gridSize - state.mineCount}**`,
        inline: true,
      },
    ];

    const inProgress = state.gameState === 'IN_PROGRESS';
    return {
      title: '💣 Mines',
      description: `Bet: **${this.formatCurrency(state.bet)}** | Potential payout: **${this.formatCurrency(state.bet * state.currentMultiplier)}**`,
      color: inProgress ? this.theme.primaryColor : this.theme.infoColor,
      fields,
      footer: `Session: ${state.sessionId}`,
    };
  }

  minesResultEmbed(result: MinesResult): EmbedData {
    const won = !result.mineHit;

    const fields: EmbedField[] = [
      {
        name: 'Tiles Revealed',
        value: `**${result.tilesRevealed}**`,
        inline: true,
      },
      {
        name: 'Result',
        value: result.mineHit ? '💥 Hit a mine!' : '💰 Cashed out safely!',
        inline: true,
      },
      {
        name: 'Payout',
        value: won
          ? `✅ **${this.formatCurrency(result.payout)}** (${result.multiplier.toFixed(2)}x)`
          : `❌ Lost **${this.formatCurrency(result.bet)}**`,
        inline: false,
      },
    ];

    return {
      title: '💣 Mines - Result',
      description: `Bet: **${this.formatCurrency(result.bet)}**`,
      color: won ? this.theme.successColor : this.theme.dangerColor,
      fields,
      timestamp: result.timestamp,
    };
  }

  coinFlipResultEmbed(result: CoinFlipResult): EmbedData {
    const coinEmoji = result.outcome === 'heads' ? '🪙' : '🪙';
    const won = result.choice === result.outcome;

    const fields: EmbedField[] = [
      {
        name: 'Your Choice',
        value: `**${result.choice.charAt(0).toUpperCase() + result.choice.slice(1)}**`,
        inline: true,
      },
      {
        name: 'Outcome',
        value: `${coinEmoji} **${result.outcome.charAt(0).toUpperCase() + result.outcome.slice(1)}**`,
        inline: true,
      },
      {
        name: 'Payout',
        value: won
          ? `✅ **${this.formatCurrency(result.payout)}**`
          : `❌ Lost **${this.formatCurrency(result.bet)}**`,
        inline: false,
      },
    ];

    return {
      title: `${coinEmoji} Coin Flip - ${won ? 'WIN!' : 'LOSS'}`,
      description: `Bet: **${this.formatCurrency(result.bet)}**`,
      color: won ? this.theme.successColor : this.theme.dangerColor,
      fields,
      timestamp: result.timestamp,
    };
  }

  duelEmbed(state: DuelState): EmbedData {
    const waiting = state.opponent === null;
    const fields: EmbedField[] = [
      {
        name: 'Challenger',
        value: `<@${state.challenger.id}> - **${this.formatCurrency(state.challenger.bet)}**`,
        inline: true,
      },
    ];

    if (state.opponent) {
      fields.push({
        name: 'Opponent',
        value: `<@${state.opponent.id}> - **${this.formatCurrency(state.opponent.bet)}**`,
        inline: true,
      });
    } else {
      fields.push({
        name: 'Opponent',
        value: '⏳ Waiting for an opponent...',
        inline: true,
      });
    }

    fields.push({
      name: 'Game Type',
      value: state.gameType,
      inline: true,
    });

    return {
      title: '⚔️ Duel',
      description: waiting
        ? 'Waiting for an opponent to accept the challenge!'
        : 'Both players ready - let the duel begin!',
      color: waiting ? this.theme.warningColor : this.theme.primaryColor,
      fields,
      footer: `Duel: ${state.duelId}`,
    };
  }

  duelResultEmbed(result: DuelResult): EmbedData {
    const fields: EmbedField[] = [
      {
        name: '🏆 Winner',
        value: `<@${result.winnerId}>`,
        inline: true,
      },
      {
        name: '💀 Loser',
        value: `<@${result.loserId}>`,
        inline: true,
      },
      {
        name: 'Prize',
        value: `**${this.formatCurrency(result.winnerPayout)}**`,
        inline: false,
      },
    ];

    return {
      title: '⚔️ Duel - Result',
      description: `<@${result.winnerId}> wins the duel!`,
      color: this.theme.successColor,
      fields,
    };
  }

  slotsResultEmbed(result: SlotsResult): EmbedData {
    const reelDisplay = result.reels.map(s => s.emoji).join(' | ');
    const won = result.payout > 0;

    const fields: EmbedField[] = [
      {
        name: 'Reels',
        value: `[ ${reelDisplay} ]`,
        inline: false,
      },
      {
        name: 'Result',
        value: result.jackpot
          ? '🎉 **JACKPOT!** All reels match!'
          : won
            ? '✨ Partial match!'
            : '💨 No match',
        inline: true,
      },
      {
        name: 'Payout',
        value: won
          ? `✅ **${this.formatCurrency(result.payout)}** (${result.multiplier.toFixed(2)}x)`
          : `❌ Lost **${this.formatCurrency(result.bet)}**`,
        inline: true,
      },
    ];

    return {
      title: `🎰 Slots - ${result.jackpot ? 'JACKPOT!' : won ? 'WIN!' : 'LOSS'}`,
      description: `Bet: **${this.formatCurrency(result.bet)}**`,
      color: result.jackpot ? this.theme.warningColor : won ? this.theme.successColor : this.theme.dangerColor,
      fields,
      timestamp: result.timestamp,
    };
  }

  hiloResultEmbed(result: HiLoResult): EmbedData {
    const won = result.payout > 0;

    const fields: EmbedField[] = [
      {
        name: 'Your Prediction',
        value: `**${result.choice.charAt(0).toUpperCase() + result.choice.slice(1)}** (target: ${result.target})`,
        inline: true,
      },
      {
        name: 'Roll',
        value: `🎲 **${result.roll}** / ${result.range}`,
        inline: true,
      },
      {
        name: 'Payout',
        value: won
          ? `✅ **${this.formatCurrency(result.payout)}** (${result.multiplier.toFixed(2)}x)`
          : `❌ Lost **${this.formatCurrency(result.bet)}**`,
        inline: false,
      },
    ];

    return {
      title: `🎲 Hi-Lo - ${won ? 'WIN!' : 'LOSS'}`,
      description: `Bet: **${this.formatCurrency(result.bet)}**`,
      color: won ? this.theme.successColor : this.theme.dangerColor,
      fields,
      timestamp: result.timestamp,
    };
  }

  leaderboardEmbed(entries: LeaderboardEntry[], title?: string): EmbedData {
    const medals = ['🥇', '🥈', '🥉'];
    const lines = entries.map((entry, index) => {
      const prefix = index < 3 ? medals[index] : `**${index + 1}.**`;
      const winRate = entry.gamesPlayed > 0
        ? ((entry.wins / entry.gamesPlayed) * 100).toFixed(1)
        : '0.0';
      return `${prefix} <@${entry.playerId}> - Profit: **${this.formatCurrency(entry.totalProfit)}** | Played: ${entry.gamesPlayed} | Win rate: ${winRate}%`;
    });

    const fields: EmbedField[] = [];
    if (lines.length > 0) {
      fields.push({
        name: 'Rankings',
        value: lines.join('\n') || 'No entries yet.',
        inline: false,
      });
    }

    return {
      title: title ?? '🏆 Leaderboard',
      description: `Top ${entries.length} players`,
      color: this.theme.primaryColor,
      fields,
    };
  }

  balanceEmbed(playerId: string, balance: number, recentTransactions?: Transaction[]): EmbedData {
    const fields: EmbedField[] = [
      {
        name: 'Balance',
        value: `💰 **${this.formatCurrency(balance)}**`,
        inline: false,
      },
    ];

    if (recentTransactions && recentTransactions.length > 0) {
      const txLines = recentTransactions.map(tx => {
        const sign = tx.amount >= 0 ? '+' : '';
        const emoji = tx.type === 'win' ? '✅' : tx.type === 'bet' ? '🎲' : tx.type === 'deposit' ? '📥' : tx.type === 'withdraw' ? '📤' : '🔄';
        return `${emoji} ${sign}${this.formatCurrency(tx.amount)} - ${tx.description}`;
      });

      fields.push({
        name: 'Recent Transactions',
        value: txLines.join('\n'),
        inline: false,
      });
    }

    return {
      title: '💰 Balance',
      description: `<@${playerId}>`,
      color: this.theme.infoColor,
      fields,
    };
  }

  private cardToEmoji(card: Card): string {
    const suitEmoji: Record<string, string> = {
      hearts: '♥️',
      diamonds: '♦️',
      clubs: '♣️',
      spades: '♠️',
    };
    return `\`${card.rank}${suitEmoji[card.suit]}\``;
  }

  private formatCurrency(amount: number): string {
    return amount.toLocaleString('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
  }

  private handToString(hand: BlackjackHand): string {
    return hand.cards.map(card => this.cardToEmoji(card)).join(' ');
  }
}
