// Playkit - Configurable slash command registration helper

export interface CommandOption {
  name: string;
  description: string;
  type: 'string' | 'integer' | 'number' | 'boolean';
  required: boolean;
  choices?: { name: string; value: string | number }[];
  minValue?: number;
  maxValue?: number;
}

export interface CommandConfig {
  name: string;
  description: string;
  options: CommandOption[];
}

/** Mapping from Playkit option types to Discord ApplicationCommandOptionType values */
const OPTION_TYPE_MAP: Record<string, number> = {
  string: 3,
  integer: 4,
  boolean: 5,
  number: 10,
};

/**
 * Default command configurations for every Playkit game.
 * These can be overridden or filtered when calling `generateCommands()`.
 */
const DEFAULT_COMMANDS: Record<string, CommandConfig> = {
  blackjack: {
    name: 'blackjack',
    description: 'Play a game of blackjack',
    options: [
      { name: 'bet', description: 'Amount to bet', type: 'integer', required: true, minValue: 1 },
    ],
  },
  roulette: {
    name: 'roulette',
    description: 'Play roulette',
    options: [
      { name: 'bet', description: 'Amount to bet', type: 'integer', required: true, minValue: 1 },
      {
        name: 'type',
        description: 'Bet type',
        type: 'string',
        required: true,
        choices: [
          { name: 'Red', value: 'red' },
          { name: 'Black', value: 'black' },
          { name: 'Odd', value: 'odd' },
          { name: 'Even', value: 'even' },
          { name: 'High (19-36)', value: 'high' },
          { name: 'Low (1-18)', value: 'low' },
          { name: 'Straight', value: 'straight' },
          { name: 'Dozen', value: 'dozen' },
        ],
      },
      { name: 'number', description: 'Number for straight/dozen bets', type: 'integer', required: false, minValue: 0, maxValue: 36 },
    ],
  },
  coinflip: {
    name: 'coinflip',
    description: 'Flip a coin - heads or tails',
    options: [
      { name: 'bet', description: 'Amount to bet', type: 'integer', required: true, minValue: 1 },
      {
        name: 'choice',
        description: 'Heads or tails',
        type: 'string',
        required: true,
        choices: [
          { name: 'Heads', value: 'heads' },
          { name: 'Tails', value: 'tails' },
        ],
      },
    ],
  },
  crash: {
    name: 'crash',
    description: 'Join the current crash round',
    options: [
      { name: 'bet', description: 'Amount to bet', type: 'integer', required: true, minValue: 1 },
    ],
  },
  mines: {
    name: 'mines',
    description: 'Play minesweeper-style mines',
    options: [
      { name: 'bet', description: 'Amount to bet', type: 'integer', required: true, minValue: 1 },
      { name: 'mines', description: 'Number of mines (1-24)', type: 'integer', required: true, minValue: 1, maxValue: 24 },
    ],
  },
  duel: {
    name: 'duel',
    description: 'Challenge another player to a duel',
    options: [
      { name: 'bet', description: 'Amount to bet', type: 'integer', required: true, minValue: 1 },
    ],
  },
  slots: {
    name: 'slots',
    description: 'Spin the slot machine',
    options: [
      { name: 'bet', description: 'Amount to bet', type: 'integer', required: true, minValue: 1 },
    ],
  },
  hilo: {
    name: 'hilo',
    description: 'Roll dice and bet high, low, or exact',
    options: [
      { name: 'bet', description: 'Amount to bet', type: 'integer', required: true, minValue: 1 },
      {
        name: 'choice',
        description: 'Predict high, low, or exact',
        type: 'string',
        required: true,
        choices: [
          { name: 'High (above target)', value: 'high' },
          { name: 'Low (below target)', value: 'low' },
          { name: 'Exact (hit target)', value: 'exact' },
        ],
      },
      { name: 'target', description: 'Target number (default: 50)', type: 'integer', required: false, minValue: 1, maxValue: 100 },
    ],
  },
  balance: {
    name: 'balance',
    description: 'Check your balance',
    options: [],
  },
  deposit: {
    name: 'deposit',
    description: 'Deposit funds',
    options: [
      { name: 'amount', description: 'Amount to deposit', type: 'integer', required: true, minValue: 1 },
    ],
  },
  leaderboard: {
    name: 'leaderboard',
    description: 'View the top players',
    options: [],
  },
};

export interface GenerateCommandsOptions {
  /** Which commands to include. Defaults to all. */
  include?: string[];
  /** Commands to exclude. */
  exclude?: string[];
  /** Override default configs per-command. Merged with defaults. */
  overrides?: Record<string, Partial<CommandConfig>>;
  /** Prefix to prepend to command names (e.g. "casino-" → "casino-blackjack"). */
  prefix?: string;
}

export class PlaykitSlashCommandBuilder {
  /**
   * Generate an array of Discord API-compatible slash command JSON objects.
   *
   * These can be passed directly to `REST.put(Routes.applicationCommands(...), { body })`.
   *
   * ```ts
   * import { PlaykitSlashCommandBuilder } from 'playkit';
   * const commands = PlaykitSlashCommandBuilder.generateCommands();
   * await rest.put(Routes.applicationCommands(clientId), { body: commands });
   * ```
   */
  static generateCommands(options?: GenerateCommandsOptions): Record<string, unknown>[] {
    let commandNames = Object.keys(DEFAULT_COMMANDS);

    if (options?.include) {
      commandNames = commandNames.filter(name => options.include!.includes(name));
    }
    if (options?.exclude) {
      commandNames = commandNames.filter(name => !options.exclude!.includes(name));
    }

    const prefix = options?.prefix ?? '';

    return commandNames.map(name => {
      const base = DEFAULT_COMMANDS[name];
      const override = options?.overrides?.[name];

      const config: CommandConfig = {
        name: prefix + (override?.name ?? base.name),
        description: override?.description ?? base.description,
        options: override?.options ?? base.options,
      };

      return PlaykitSlashCommandBuilder.toDiscordJSON(config);
    });
  }

  /**
   * Get the raw CommandConfig objects (before Discord JSON conversion).
   * Useful for inspecting or customizing commands programmatically.
   */
  static getDefaultConfigs(): Record<string, CommandConfig> {
    return { ...DEFAULT_COMMANDS };
  }

  /**
   * Convert a single CommandConfig to Discord API JSON format.
   */
  static toDiscordJSON(config: CommandConfig): Record<string, unknown> {
    return {
      name: config.name,
      description: config.description,
      options: config.options.map(opt => {
        const option: Record<string, unknown> = {
          name: opt.name,
          description: opt.description,
          type: OPTION_TYPE_MAP[opt.type],
          required: opt.required,
        };
        if (opt.choices) {
          option.choices = opt.choices;
        }
        if (opt.minValue !== undefined) {
          option.min_value = opt.minValue;
        }
        if (opt.maxValue !== undefined) {
          option.max_value = opt.maxValue;
        }
        return option;
      }),
    };
  }
}
