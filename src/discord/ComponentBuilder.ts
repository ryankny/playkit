// Playkit - Discord component builder for interactive game buttons

import type {
  BlackjackState,
  ButtonData,
  CrashState,
  DuelState,
  MinesState,
} from '../types';

// Attempt to load discord.js - it's an optional peer dependency
let DiscordJS: any = null;
try {
  DiscordJS = require('discord.js');
} catch {
  // discord.js not installed - we'll return raw ButtonData objects
}

export class PlaykitComponentBuilder {
  private discordAvailable: boolean;

  constructor() {
    this.discordAvailable = DiscordJS !== null;
  }

  blackjackButtons(state: BlackjackState): ButtonData[] {
    const gameOver = state.gameState === 'COMPLETED' || state.gameState === 'CANCELLED';
    const buttons: ButtonData[] = [];

    buttons.push(
      this.createButton({
        customId: `bj_hit_${state.sessionId}`,
        label: 'Hit',
        style: 'primary',
        disabled: gameOver,
        emoji: '👆',
      }),
      this.createButton({
        customId: `bj_stand_${state.sessionId}`,
        label: 'Stand',
        style: 'secondary',
        disabled: gameOver,
        emoji: '✋',
      }),
    );

    if (state.canDouble) {
      buttons.push(
        this.createButton({
          customId: `bj_double_${state.sessionId}`,
          label: 'Double',
          style: 'success',
          disabled: gameOver,
          emoji: '💰',
        }),
      );
    }

    if (state.canSplit) {
      buttons.push(
        this.createButton({
          customId: `bj_split_${state.sessionId}`,
          label: 'Split',
          style: 'success',
          disabled: gameOver,
          emoji: '✌️',
        }),
      );
    }

    if (state.canInsurance) {
      buttons.push(
        this.createButton({
          customId: `bj_insurance_${state.sessionId}`,
          label: 'Insurance',
          style: 'danger',
          disabled: gameOver,
          emoji: '🛡️',
        }),
      );
    }

    return buttons;
  }

  crashButtons(state: CrashState, playerId: string): ButtonData[] {
    const player = state.players.get(playerId);
    const crashed = state.crashed;
    const alreadyCashed = player?.cashedOut ?? false;

    const buttons: ButtonData[] = [];

    buttons.push(
      this.createButton({
        customId: `crash_cashout_${state.gameId}`,
        label: 'Cash Out',
        style: 'success',
        disabled: crashed || alreadyCashed || !player,
        emoji: '💰',
      }),
      this.createButton({
        customId: `crash_bet_${state.gameId}`,
        label: 'Place Bet',
        style: 'primary',
        disabled: !crashed,
        emoji: '🎲',
      }),
    );

    return buttons;
  }

  minesButtons(state: MinesState): ButtonData[] {
    const gameOver = state.gameState === 'COMPLETED' || state.gameState === 'CANCELLED';
    const buttons: ButtonData[] = [];

    // Cash out button
    buttons.push(
      this.createButton({
        customId: `mines_cashout_${state.sessionId}`,
        label: 'Cash Out',
        style: 'success',
        disabled: gameOver || state.revealed.length === 0,
        emoji: '💰',
      }),
    );

    // 5x5 grid buttons for tile selection
    const gridSize = state.gridSize;
    for (let row = 0; row < gridSize; row++) {
      for (let col = 0; col < gridSize; col++) {
        const index = row * gridSize + col;
        const isRevealed = state.revealed.includes(index);

        buttons.push(
          this.createButton({
            customId: `mines_tile_${state.sessionId}_${index}`,
            label: isRevealed ? '✅' : `${row + 1},${col + 1}`,
            style: isRevealed ? 'secondary' : 'primary',
            disabled: gameOver || isRevealed,
          }),
        );
      }
    }

    return buttons;
  }

  coinFlipButtons(): ButtonData[] {
    return [
      this.createButton({
        customId: 'coinflip_heads',
        label: 'Heads',
        style: 'primary',
        disabled: false,
        emoji: '🪙',
      }),
      this.createButton({
        customId: 'coinflip_tails',
        label: 'Tails',
        style: 'danger',
        disabled: false,
        emoji: '🪙',
      }),
    ];
  }

  slotsButtons(): ButtonData[] {
    return [
      this.createButton({
        customId: 'slots_spin',
        label: 'Spin',
        style: 'primary',
        disabled: false,
        emoji: '🎰',
      }),
    ];
  }

  hiloButtons(): ButtonData[] {
    return [
      this.createButton({
        customId: 'hilo_high',
        label: 'High',
        style: 'success',
        disabled: false,
        emoji: '⬆️',
      }),
      this.createButton({
        customId: 'hilo_low',
        label: 'Low',
        style: 'danger',
        disabled: false,
        emoji: '⬇️',
      }),
      this.createButton({
        customId: 'hilo_exact',
        label: 'Exact',
        style: 'primary',
        disabled: false,
        emoji: '🎯',
      }),
    ];
  }

  duelButtons(state: DuelState, userId: string): ButtonData[] {
    const resolved = state.gameState === 'COMPLETED' || state.gameState === 'CANCELLED';
    const isChallenger = userId === state.challenger.id;
    const buttons: ButtonData[] = [];

    buttons.push(
      this.createButton({
        customId: `duel_accept_${state.duelId}`,
        label: 'Accept',
        style: 'success',
        disabled: resolved || isChallenger,
        emoji: '⚔️',
      }),
      this.createButton({
        customId: `duel_cancel_${state.duelId}`,
        label: 'Cancel',
        style: 'danger',
        disabled: resolved || !isChallenger,
        emoji: '❌',
      }),
    );

    return buttons;
  }

  private createButton(data: ButtonData): ButtonData {
    return {
      customId: data.customId,
      label: data.label,
      style: data.style,
      disabled: data.disabled,
      emoji: data.emoji,
    };
  }
}
