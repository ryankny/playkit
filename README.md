# Playkit

A full-featured gambling game engine for Discord bots. Handles game logic, provably fair outcomes, virtual currency, leaderboards, session management, and optional Discord embed/button rendering — all without storing data itself.

## Features

- **8 Games**: Blackjack, Roulette, Crash, Mines, Coin Flip, Duels, Slots, Hi-Lo
- **Provably Fair**: HMAC-SHA256 based verifiable randomness for every game
- **Session Management**: Stateful games (blackjack, mines) with automatic expiry
- **Virtual Currency**: Deposits, withdrawals, bets, wins, transfers with transaction history
- **Leaderboards**: Track player stats, rankings, biggest wins
- **Discord Integration**: Pre-built embeds, interactive buttons, and live game updates (optional)
- **Database Schemas**: Auto-generate tables for PostgreSQL, MySQL, or SQLite
- **Data Adapter Pattern**: Plug in any persistence layer — ships with an in-memory adapter
- **Debug Logging**: Toggle detailed logging at runtime
- **Event System**: Subscribe to wins, losses, big wins, and balance changes
- **Zero External Dependencies**: Only uses Node.js built-in `crypto` and `events` modules
- **TypeScript**: Full type definitions included

## Installation

```bash
npm install playkit
```

For Discord embed/button support (optional):
```bash
npm install playkit discord.js
```

## Quick Start

```ts
import { Playkit } from 'playkit';

const kit = new Playkit({
  houseEdge: 0.02,     // 2% house edge
  debug: true,          // enable logging
  sessionTimeout: 300000 // 5 minute session timeout
});

await kit.initialize();

// Give a player some starting balance
await kit.currency.deposit('user123', 10000, 'Welcome bonus');

// Play a coin flip
const result = await kit.playCoinFlip('user123', 100, 'heads');
console.log(result);
// {
//   gameType: 'coinflip',
//   playerId: 'user123',
//   bet: 100,
//   payout: 196,
//   multiplier: 1.96,
//   profit: 96,
//   choice: 'heads',
//   outcome: 'heads',
//   provablyFair: { serverSeed, clientSeed, nonce, hash },
//   timestamp: 1710700000000
// }
```

## Games

### Blackjack

Full blackjack with hit, stand, double, split, and insurance. Blackjack pays 3:2.

```ts
// Start a game
const state = await kit.startBlackjack('user123', 500);
// state.sessionId — use this for subsequent actions
// state.playerHands — array of hands (supports splits)
// state.dealerHand — dealer's hand (hole card hidden during play)
// state.canDouble, state.canSplit, state.canInsurance

// Hit
const afterHit = await kit.hitBlackjack(state.sessionId);

// Stand — dealer plays out automatically
const afterStand = await kit.standBlackjack(state.sessionId);

// Double down (doubles bet, takes one card, then stands)
const afterDouble = await kit.doubleBlackjack(state.sessionId);

// Split pairs
const afterSplit = await kit.splitBlackjack(state.sessionId);
```

### Roulette

European single-zero roulette. All standard bet types supported.

```ts
const result = await kit.playRoulette('user123', [
  { type: 'red', numbers: [], amount: 100 },        // 1:1 payout
  { type: 'straight', numbers: [17], amount: 50 },   // 35:1 payout
  { type: 'dozen', numbers: [1], amount: 200 },      // 2:1 payout (1st dozen)
  { type: 'split', numbers: [1, 2], amount: 75 },    // 17:1 payout
  { type: 'corner', numbers: [1,2,4,5], amount: 50 },// 8:1 payout
]);

console.log(result.winningNumber); // { number: 17, color: 'red' }
console.log(result.payout);       // total payout across all bets
```

**Bet types & payouts:**
| Type | Payout | Description |
|------|--------|-------------|
| `straight` | 35:1 | Single number |
| `split` | 17:1 | Two adjacent numbers |
| `street` | 11:1 | Row of three |
| `corner` | 8:1 | Four numbers |
| `line` | 5:1 | Six numbers |
| `column` | 2:1 | Column of twelve |
| `dozen` | 2:1 | 1-12, 13-24, 25-36 |
| `red/black` | 1:1 | Color bet |
| `odd/even` | 1:1 | Odd or even |
| `high/low` | 1:1 | 1-18 or 19-36 |

### Crash

Multiplier grows until it crashes. Players cash out before the crash to win.

```ts
// Start a crash round
const state = kit.startCrash('round-001');

// Players join before round starts
const withPlayers = await kit.joinCrash(state, 'user123', 500);
const withMore = await kit.joinCrash(withPlayers, 'user456', 300);

// During the round, players can cash out at the current multiplier
const afterCashout = await kit.cashOutCrash(withMore, 'user123', 2.5);

// When the crash happens, resolve all remaining players
const results = await kit.resolveCrash(afterCashout);
// results is an array of CrashResult for each player

// Utility: get multiplier at a given elapsed time
const multiplier = kit.crash.getMultiplierAtTime(5000); // 5 seconds elapsed
```

### Mines

Minesweeper-style game. Reveal tiles to increase your multiplier, cash out anytime.

```ts
// Start with 3 mines on a 5x5 grid
const state = await kit.startMines('user123', 200, 3);

// Reveal tiles (0-24 for a 5x5 grid)
const after1 = await kit.revealMine(state.sessionId, 7);
const after2 = await kit.revealMine(state.sessionId, 12);

// Check current multiplier
if ('currentMultiplier' in after2) {
  console.log(`Current multiplier: ${after2.currentMultiplier}x`);
}

// Cash out at current multiplier
const result = await kit.cashOutMines(state.sessionId);
console.log(result.payout, result.tilesRevealed);

// If you hit a mine, the game ends automatically
// The return value will have mineHit: true
```

### Coin Flip

Simple heads or tails with configurable odds.

```ts
const result = await kit.playCoinFlip('user123', 100, 'heads');
// Default: ~1.96x multiplier (2x minus house edge)

console.log(result.choice);   // 'heads'
console.log(result.outcome);  // 'heads' or 'tails'
console.log(result.payout);   // 196 if won, 0 if lost
```

### Duels

Two players wager against each other. Winner takes the pot minus house edge.

```ts
// Challenger creates a duel
const duel = await kit.createDuel('user123', 500);

// Opponent accepts (must match the bet)
const accepted = await kit.acceptDuel(duel, 'user456');

// Resolve the duel
const result = await kit.resolveDuel(accepted);
console.log(result.winnerId);     // 'user123' or 'user456'
console.log(result.winnerPayout); // 980 (1000 pot minus 2% house edge)

// Cancel a duel (only challenger, only before accepted)
const cancelled = await kit.cancelDuel(duel, 'user123');
```

### Slots

Configurable slot machine with weighted symbols and paytable.

```ts
const result = await kit.playSlots('user123', 100);
// Default: 3 reels with 7 symbols (cherry, lemon, orange, grape, bell, diamond, seven)

console.log(result.reels);   // [{ name: 'cherry', emoji: '🍒', ... }, ...]
console.log(result.jackpot); // true if all reels match
console.log(result.payout);  // calculated from symbol multiplier

// Custom symbols and reels
import { Slots, PlaykitLogger } from 'playkit';
const customSlots = new Slots(new PlaykitLogger(false), 0.02, {
  reels: 4,
  symbols: [
    { name: 'star', emoji: '⭐', weight: 50, multiplier: 2 },
    { name: 'moon', emoji: '🌙', weight: 10, multiplier: 25 },
  ],
});
```

**Default symbol paytable (jackpot = all reels match):**
| Symbol | Emoji | Weight | Jackpot Multiplier |
|--------|-------|--------|--------------------|
| Cherry | 🍒 | 30 | 2x |
| Lemon | 🍋 | 25 | 3x |
| Orange | 🍊 | 20 | 5x |
| Grape | 🍇 | 12 | 10x |
| Bell | 🔔 | 8 | 20x |
| Diamond | 💎 | 4 | 50x |
| Seven | 7️⃣ | 1 | 100x |

Two-of-a-kind on 3+ reels pays 20% of the symbol's jackpot multiplier.

### Hi-Lo

Roll a number and bet whether it lands higher, lower, or exactly on a target. Payout scales with probability.

```ts
// Default: roll 1-100, target 50
const result = await kit.playHiLo('user123', 100, 'high');
console.log(result.roll);    // 1-100
console.log(result.target);  // 50
console.log(result.choice);  // 'high'

// Custom target and range
const result2 = await kit.playHiLo('user123', 100, 'low', 20);
// Win if roll < 20 → ~5.26x multiplier

// Exact match — high payout
const result3 = await kit.playHiLo('user123', 50, 'exact', 42);
// Win if roll === 42 → ~98x multiplier

// Preview multiplier before betting
const mult = kit.hilo.getMultiplier('high', 75); // odds for rolling > 75
```

## Virtual Currency

Playkit manages virtual currency through the `CurrencyManager`. All operations go through your data adapter.

```ts
// Deposit funds
await kit.currency.deposit('user123', 10000, 'Welcome bonus');

// Check balance
const balance = await kit.currency.getBalance('user123');

// Withdraw
await kit.currency.withdraw('user123', 500, 'Withdrawal');

// Transfer between players
await kit.currency.transfer('user123', 'user456', 1000, 'Gift');

// View transaction history
const history = await kit.currency.getTransactionHistory('user123', 10);
```

## Leaderboards

Track and rank players across multiple metrics.

```ts
// Stats are recorded automatically when using kit.play* methods

// Get top players by profit
const topWinners = await kit.leaderboard.getTopWinners(10);

// Get most active players
const mostActive = await kit.leaderboard.getMostActive(10);

// Get biggest wagerers
const topWagerers = await kit.leaderboard.getTopWagerers(10);

// Get specific player stats
const stats = await kit.leaderboard.getPlayerStats('user123');
// {
//   playerId: 'user123',
//   totalWagered: 50000,
//   totalWon: 48500,
//   totalProfit: -1500,
//   gamesPlayed: 127,
//   wins: 61,
//   losses: 66,
//   biggestWin: 3500
// }
```

## Discord Integration

Playkit provides optional Discord.js integration for rendering game states as interactive embeds with buttons. Discord.js is an optional peer dependency — the library works fine without it.

### Using Pre-built Embeds

```ts
import { Playkit, PlaykitEmbedBuilder, PlaykitComponentBuilder } from 'playkit';
import { Client, GatewayIntentBits } from 'discord.js';

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const kit = new Playkit({ debug: true });
const embeds = new PlaykitEmbedBuilder();
const components = new PlaykitComponentBuilder();

// Blackjack embed with interactive buttons
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === 'blackjack') {
    const bet = interaction.options.getInteger('bet')!;
    const state = await kit.startBlackjack(interaction.user.id, bet);

    const embed = embeds.blackjackEmbed(state);
    const buttons = components.blackjackButtons(state);

    await interaction.reply({
      embeds: [embed],   // EmbedData object — map to discord.js EmbedBuilder
      components: []      // Use buttons array to build ActionRows
    });
  }
});
```

### Available Embed Methods

```ts
const embeds = new PlaykitEmbedBuilder();

// Game embeds
embeds.blackjackEmbed(state)           // Active blackjack game
embeds.blackjackResultEmbed(result)    // Blackjack outcome
embeds.rouletteResultEmbed(result)     // Roulette spin result
embeds.crashEmbed(state, multiplier)   // Live crash game
embeds.crashResultEmbed(results)       // Crash round results
embeds.minesEmbed(state)               // Active mines game with grid
embeds.minesResultEmbed(result)        // Mines outcome
embeds.coinFlipResultEmbed(result)     // Coin flip result
embeds.duelEmbed(state)                // Duel waiting/ready state
embeds.duelResultEmbed(result)         // Duel outcome
embeds.slotsResultEmbed(result)        // Slots spin result
embeds.hiloResultEmbed(result)         // Hi-Lo roll result

// Utility embeds
embeds.leaderboardEmbed(entries)       // Formatted leaderboard
embeds.balanceEmbed(playerId, balance, transactions) // Player balance
```

### Available Button Methods

```ts
const components = new PlaykitComponentBuilder();

components.blackjackButtons(state)         // Hit, Stand, Double, Split, Insurance
components.crashButtons(state, playerId)   // Cash Out, Place Bet
components.minesButtons(state)             // Cash Out + grid tile buttons
components.coinFlipButtons()               // Heads, Tails
components.duelButtons(state, userId)      // Accept, Cancel
components.slotsButtons()                  // Spin
components.hiloButtons()                   // High, Low, Exact
```

### Interactive Game Handler

For live-updating games (blackjack, mines), use the `PlaykitInteractionHandler`:

```ts
import { PlaykitInteractionHandler } from 'playkit';

const handler = new PlaykitInteractionHandler(client, kit.logger);

// Register a game session for live button interactions
handler.registerGame(message, state.sessionId, async (buttonInteraction) => {
  const action = buttonInteraction.customId;

  if (action === 'bj_hit') {
    const newState = await kit.hitBlackjack(state.sessionId);
    return {
      embeds: [embeds.blackjackEmbed(newState)],
      buttons: components.blackjackButtons(newState),
      ephemeral: false
    };
  }

  // Return null to end the game session
  return null;
});

// Clean up when done
handler.dispose();
```

### Using Raw Data (Without Discord.js)

All game methods return plain objects. You can use these to build your own UI:

```ts
const result = await kit.playCoinFlip('user123', 100, 'heads');
// result is a plain CoinFlipResult object
// Build your own embed, send to any platform, log it, etc.
```

### Slash Command Registration

Playkit can auto-generate Discord slash command JSON for all games. Register them with the Discord API in one call.

```ts
import { PlaykitSlashCommandBuilder } from 'playkit';
import { REST, Routes } from 'discord.js';

// Generate all commands
const commands = PlaykitSlashCommandBuilder.generateCommands();

// Register with Discord
const rest = new REST({ version: '10' }).setToken('YOUR_TOKEN');
await rest.put(Routes.applicationCommands('YOUR_CLIENT_ID'), { body: commands });
```

**Customization options:**

```ts
// Only include specific games
const commands = PlaykitSlashCommandBuilder.generateCommands({
  include: ['coinflip', 'slots', 'blackjack', 'balance'],
});

// Exclude certain commands
const commands2 = PlaykitSlashCommandBuilder.generateCommands({
  exclude: ['duel', 'crash'],
});

// Add a prefix to all command names (e.g. /casino-blackjack)
const commands3 = PlaykitSlashCommandBuilder.generateCommands({
  prefix: 'casino-',
});

// Override descriptions or options
const commands4 = PlaykitSlashCommandBuilder.generateCommands({
  overrides: {
    coinflip: { description: 'Flip a lucky coin!' },
    slots: { name: 'spin' }, // rename /slots to /spin
  },
});

// Inspect raw command configs
const configs = PlaykitSlashCommandBuilder.getDefaultConfigs();
```

**Default commands generated:**
`/blackjack`, `/roulette`, `/coinflip`, `/crash`, `/mines`, `/duel`, `/slots`, `/hilo`, `/balance`, `/deposit`, `/leaderboard`

## Data Adapters

Playkit uses an adapter pattern for persistence. It ships with an in-memory adapter (default) and provides schema generators for real databases.

### In-Memory Adapter (Default)

```ts
const kit = new Playkit(); // Uses MemoryAdapter by default
```

### Custom Adapter

Implement the `DataAdapter` interface to connect any database:

```ts
import { DataAdapter, Transaction, LeaderboardEntry, SessionData } from 'playkit';

class PostgresAdapter implements DataAdapter {
  async initialize(): Promise<void> {
    // Run CREATE TABLE statements or migrations
  }

  async getBalance(playerId: string): Promise<number> {
    // SELECT balance FROM playkit_balances WHERE player_id = $1
  }

  async setBalance(playerId: string, balance: number): Promise<void> {
    // UPSERT into playkit_balances
  }

  async addTransaction(transaction: Transaction): Promise<void> {
    // INSERT INTO playkit_transactions
  }

  async getTransactions(playerId: string, limit?: number): Promise<Transaction[]> {
    // SELECT * FROM playkit_transactions WHERE player_id = $1
  }

  async getLeaderboard(limit?: number): Promise<LeaderboardEntry[]> {
    // SELECT * FROM playkit_leaderboard ORDER BY total_profit DESC
  }

  async updateLeaderboardEntry(entry: LeaderboardEntry): Promise<void> {
    // UPSERT into playkit_leaderboard
  }

  async getSession<T>(sessionId: string): Promise<SessionData<T> | null> {
    // SELECT * FROM playkit_sessions WHERE session_id = $1
  }

  async setSession<T>(session: SessionData<T>): Promise<void> {
    // UPSERT into playkit_sessions
  }

  async deleteSession(sessionId: string): Promise<void> {
    // DELETE FROM playkit_sessions WHERE session_id = $1
  }
}

const kit = new Playkit({}, new PostgresAdapter());
await kit.initialize();
```

### Schema Generation

Playkit can generate the SQL to create its tables in your database:

```ts
import { Playkit } from 'playkit';

// Generate PostgreSQL schema
console.log(Playkit.generateSchema('postgresql'));

// Generate SQLite schema
console.log(Playkit.generateSchema('sqlite'));

// Generate MySQL schema
console.log(Playkit.generateSchema('mysql'));

// Get raw schema definitions for custom use
const schemas = Playkit.getSchemaDefinitions();
```

**Generated tables:**
- `playkit_balances` — Player balances
- `playkit_transactions` — Transaction history
- `playkit_leaderboard` — Player statistics
- `playkit_sessions` — Active game sessions

## Provably Fair

Every game uses provably fair randomness. Before a game starts, a server seed is generated and its SHA-256 hash is shared with the player. After the game, the original server seed is revealed so the player can verify the outcome.

```ts
import { ProvablyFairRNG } from 'playkit';

const rng = new ProvablyFairRNG();

// Before the game: share the hash
const serverSeed = rng.generateServerSeed();
const hash = rng.hashServerSeed(serverSeed);
// Share `hash` with the player

// Generate a result
const clientSeed = 'player-chosen-seed';
const nonce = 1;
const result = rng.generateResult(serverSeed, clientSeed, nonce);
// result is a float between 0 and 1

// After the game: player can verify
const isValid = rng.verifyResult(serverSeed, clientSeed, nonce, hash);

// Convert to game outcomes
const diceRoll = rng.floatToInt(result, 1, 6);          // 1-6
const crashPoint = rng.generateCrashPoint(result, 0.02); // crash multiplier
```

## Configuration

```ts
const kit = new Playkit({
  houseEdge: 0.02,          // 2% house edge (default)
  defaultCurrency: 'coins', // Currency name (default: 'coins')
  debug: false,             // Enable debug logging (default: false)
  provablyFair: true,       // Enable provably fair (default: true)
  sessionTimeout: 300000,   // Session timeout in ms (default: 5 minutes)
});

// Toggle debug at runtime
kit.setDebug(true);

// Clean up when shutting down
kit.dispose();
```

## Event System

Playkit emits typed events for game outcomes, making it easy to build features like win announcements, logging, or analytics without polling.

```ts
const kit = new Playkit();

// React to any game win
kit.events.on('win', (result) => {
  console.log(`${result.playerId} won ${result.payout} on ${result.gameType}!`);
});

// React to losses
kit.events.on('loss', (result) => {
  console.log(`${result.playerId} lost ${result.bet} on ${result.gameType}`);
});

// Big win alerts (default threshold: 10x multiplier)
kit.events.on('bigWin', ({ result, threshold }) => {
  channel.send(`🎉 <@${result.playerId}> hit a **${result.multiplier}x** win on ${result.gameType}!`);
});

// Track when any game starts
kit.events.on('gameStart', ({ gameType, playerId, bet }) => {
  console.log(`${playerId} started ${gameType} with ${bet}`);
});

// Track all game completions
kit.events.on('gameEnd', ({ result }) => {
  analytics.track('game_completed', result);
});

// Adjust the big win threshold
kit.events.bigWinThreshold = 5; // now triggers at 5x or higher
```

**Available events:**

| Event | Payload | When |
|-------|---------|------|
| `gameStart` | `{ gameType, playerId, bet, timestamp }` | Any game begins |
| `gameEnd` | `{ result: GameResult }` | Any game completes |
| `win` | `GameResult` | Player wins (payout > 0) |
| `loss` | `GameResult` | Player loses (payout = 0) |
| `bigWin` | `{ result: GameResult, threshold }` | Win multiplier >= threshold |

Events fire from all `kit.play*` / `kit.start*` / `kit.resolve*` methods automatically.

## Using Individual Game Engines

If you don't need currency/leaderboard management, use game classes directly:

```ts
import { Blackjack, Roulette, CoinFlip, PlaykitLogger } from 'playkit';

const logger = new PlaykitLogger(false);
const blackjack = new Blackjack(logger, 0.02);

const state = blackjack.startGame('player1', 100);
const afterHit = blackjack.hit(state);
const afterStand = blackjack.stand(afterHit);
```

## Full Discord Bot Example

```ts
import { Client, GatewayIntentBits, SlashCommandBuilder } from 'discord.js';
import { Playkit, PlaykitEmbedBuilder, PlaykitComponentBuilder } from 'playkit';

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const kit = new Playkit({ houseEdge: 0.03, debug: true });
const embeds = new PlaykitEmbedBuilder();
const components = new PlaykitComponentBuilder();

client.once('ready', async () => {
  await kit.initialize();
  console.log('Bot ready with Playkit!');
});

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  const userId = interaction.user.id;

  switch (interaction.commandName) {
    case 'balance': {
      const balance = await kit.currency.getBalance(userId);
      const embed = embeds.balanceEmbed(userId, balance);
      await interaction.reply({ embeds: [embed as any] });
      break;
    }

    case 'deposit': {
      const amount = interaction.options.getInteger('amount')!;
      await kit.currency.deposit(userId, amount, 'Manual deposit');
      const balance = await kit.currency.getBalance(userId);
      await interaction.reply(`Deposited ${amount}. New balance: ${balance}`);
      break;
    }

    case 'coinflip': {
      const bet = interaction.options.getInteger('bet')!;
      const choice = interaction.options.getString('choice') as 'heads' | 'tails';

      try {
        const result = await kit.playCoinFlip(userId, bet, choice);
        const embed = embeds.coinFlipResultEmbed(result);
        await interaction.reply({ embeds: [embed as any] });
      } catch (err: any) {
        await interaction.reply({ content: err.message, ephemeral: true });
      }
      break;
    }

    case 'slots': {
      const bet = interaction.options.getInteger('bet')!;
      try {
        const result = await kit.playSlots(userId, bet);
        const embed = embeds.slotsResultEmbed(result);
        await interaction.reply({ embeds: [embed as any] });
      } catch (err: any) {
        await interaction.reply({ content: err.message, ephemeral: true });
      }
      break;
    }

    case 'hilo': {
      const bet = interaction.options.getInteger('bet')!;
      const choice = interaction.options.getString('choice') as 'high' | 'low' | 'exact';
      const target = interaction.options.getInteger('target') ?? undefined;
      try {
        const result = await kit.playHiLo(userId, bet, choice, target);
        const embed = embeds.hiloResultEmbed(result);
        await interaction.reply({ embeds: [embed as any] });
      } catch (err: any) {
        await interaction.reply({ content: err.message, ephemeral: true });
      }
      break;
    }

    case 'leaderboard': {
      const top = await kit.leaderboard.getTopWinners(10);
      const embed = embeds.leaderboardEmbed(top, 'Top Winners');
      await interaction.reply({ embeds: [embed as any] });
      break;
    }
  }
});

client.login('YOUR_BOT_TOKEN');
```

## API Reference

### Playkit Class

| Method | Description |
|--------|-------------|
| `initialize()` | Initialize the data adapter |
| `setDiscordClient(client)` | Attach Discord.js client for interactions |
| `setDebug(enabled)` | Toggle debug logging |
| `dispose()` | Clean up resources |
| **Blackjack** | |
| `startBlackjack(playerId, bet, clientSeed?)` | Start a blackjack game |
| `hitBlackjack(sessionId)` | Hit on current hand |
| `standBlackjack(sessionId)` | Stand on current hand |
| `doubleBlackjack(sessionId)` | Double down |
| `splitBlackjack(sessionId)` | Split pairs |
| **Roulette** | |
| `playRoulette(playerId, bets, clientSeed?)` | Spin the wheel |
| **Crash** | |
| `startCrash(gameId, clientSeed?)` | Start a crash round |
| `joinCrash(state, playerId, bet)` | Join a crash round |
| `cashOutCrash(state, playerId, multiplier)` | Cash out |
| `resolveCrash(state)` | End the round |
| **Mines** | |
| `startMines(playerId, bet, mineCount, gridSize?)` | Start a mines game |
| `revealMine(sessionId, position)` | Reveal a tile |
| `cashOutMines(sessionId)` | Cash out |
| **Coin Flip** | |
| `playCoinFlip(playerId, bet, choice)` | Flip a coin |
| **Slots** | |
| `playSlots(playerId, bet, clientSeed?)` | Spin the slots |
| **Hi-Lo** | |
| `playHiLo(playerId, bet, choice, target?, range?)` | Roll and predict |
| **Duels** | |
| `createDuel(challengerId, bet, gameType?)` | Create a duel |
| `acceptDuel(state, opponentId)` | Accept a duel |
| `resolveDuel(state, clientSeed?)` | Resolve a duel |
| `cancelDuel(state, requesterId)` | Cancel a duel |
| **Static** | |
| `Playkit.generateSchema(db)` | Generate SQL schema |
| `Playkit.getSchemaDefinitions()` | Get raw schema objects |

### Sub-Managers

| Manager | Key Methods |
|---------|-------------|
| `kit.currency` | `getBalance`, `deposit`, `withdraw`, `transfer`, `bet`, `win`, `getTransactionHistory` |
| `kit.leaderboard` | `getTopWinners`, `getTopWagerers`, `getMostActive`, `getPlayerStats`, `recordGame` |
| `kit.sessions` | `createSession`, `getSession`, `updateSession`, `endSession`, `cleanupExpired` |

## License

MIT
