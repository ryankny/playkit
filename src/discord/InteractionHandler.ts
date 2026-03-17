// Playkit - Discord interaction handler for live game updates

import type {
  ButtonData,
  ButtonStyle,
  EmbedData,
  InteractiveMessage,
} from '../types';
import type { PlaykitLogger } from '../logger';

// Attempt to load discord.js - it's an optional peer dependency
let DiscordJS: any = null;
try {
  DiscordJS = require('discord.js');
} catch {
  // discord.js not installed - methods will work with raw data objects
}

interface ActiveCollector {
  collector: any;
  sessionId: string;
}

export class PlaykitInteractionHandler {
  private client: any;
  private logger: PlaykitLogger | null;
  private activeCollectors: Map<string, ActiveCollector>;

  constructor(client?: any, logger?: PlaykitLogger) {
    this.client = client ?? null;
    this.logger = logger ?? null;
    this.activeCollectors = new Map();
  }

  registerGame(
    message: any,
    sessionId: string,
    handler: (interaction: any) => Promise<InteractiveMessage | null>,
  ): void {
    // Clean up existing collector for this session if any
    this.unregisterGame(sessionId);

    if (!DiscordJS || !message.createMessageComponentCollector) {
      this.logger?.warn(`discord.js not available or message does not support collectors (session: ${sessionId})`);
      return;
    }

    try {
      const collector = message.createMessageComponentCollector({
        componentType: DiscordJS.ComponentType.Button,
        time: 15 * 60 * 1000, // 15 minute timeout
      });

      collector.on('collect', async (interaction: any) => {
        try {
          const result = await handler(interaction);
          if (result === null) {
            // Null means end the game
            this.unregisterGame(sessionId);
            return;
          }
          await this.updateMessage(interaction, result);
        } catch (error) {
          this.logger?.error(`Error handling interaction for session ${sessionId}:`, error);
          try {
            await interaction.reply({
              content: 'An error occurred while processing your action.',
              ephemeral: true,
            });
          } catch {
            // Interaction may have already been handled
          }
        }
      });

      collector.on('end', () => {
        this.activeCollectors.delete(sessionId);
        this.logger?.debug(`Collector ended for session ${sessionId}`);
      });

      this.activeCollectors.set(sessionId, { collector, sessionId });
      this.logger?.debug(`Registered game collector for session ${sessionId}`);
    } catch (error) {
      this.logger?.error(`Failed to register game collector for session ${sessionId}:`, error);
    }
  }

  unregisterGame(sessionId: string): void {
    const entry = this.activeCollectors.get(sessionId);
    if (entry) {
      try {
        entry.collector.stop('session_ended');
      } catch {
        // Collector may already be stopped
      }
      this.activeCollectors.delete(sessionId);
      this.logger?.debug(`Unregistered game collector for session ${sessionId}`);
    }
  }

  async updateMessage(message: any, data: InteractiveMessage): Promise<void> {
    const payload: any = {};

    // Build embeds
    payload.embeds = data.embeds.map(embed => this.toDiscordEmbed(embed));

    // Build components
    const buttonRows = this.toDiscordButtons(data.buttons);
    if (buttonRows.length > 0) {
      payload.components = buttonRows;
    } else {
      payload.components = [];
    }

    try {
      if (typeof message.update === 'function') {
        // This is a button interaction - use update
        await message.update(payload);
      } else if (typeof message.edit === 'function') {
        // This is a message object - use edit
        await message.edit(payload);
      }
    } catch (error) {
      this.logger?.error('Failed to update message:', error);
    }
  }

  private toDiscordEmbed(data: EmbedData): any {
    if (DiscordJS?.EmbedBuilder) {
      const embed = new DiscordJS.EmbedBuilder()
        .setTitle(data.title)
        .setDescription(data.description)
        .setColor(data.color);

      for (const field of data.fields) {
        embed.addFields({
          name: field.name,
          value: field.value,
          inline: field.inline ?? false,
        });
      }

      if (data.footer) {
        embed.setFooter({ text: data.footer });
      }

      if (data.thumbnail) {
        embed.setThumbnail(data.thumbnail);
      }

      if (data.timestamp) {
        embed.setTimestamp(data.timestamp);
      }

      return embed;
    }

    // Fallback: return raw embed data in Discord API format
    const raw: any = {
      title: data.title,
      description: data.description,
      color: data.color,
      fields: data.fields.map(f => ({
        name: f.name,
        value: f.value,
        inline: f.inline ?? false,
      })),
    };

    if (data.footer) {
      raw.footer = { text: data.footer };
    }

    if (data.thumbnail) {
      raw.thumbnail = { url: data.thumbnail };
    }

    if (data.timestamp) {
      raw.timestamp = new Date(data.timestamp).toISOString();
    }

    return raw;
  }

  private toDiscordButtons(buttons: ButtonData[]): any[] {
    if (buttons.length === 0) return [];

    const BUTTON_STYLE_MAP: Record<ButtonStyle, number> = {
      primary: 1,
      secondary: 2,
      success: 3,
      danger: 4,
    };

    // Discord allows max 5 buttons per action row, max 5 rows
    const rows: any[] = [];
    for (let i = 0; i < buttons.length; i += 5) {
      const chunk = buttons.slice(i, i + 5);

      if (DiscordJS?.ActionRowBuilder && DiscordJS?.ButtonBuilder) {
        const row = new DiscordJS.ActionRowBuilder();
        for (const btn of chunk) {
          const button = new DiscordJS.ButtonBuilder()
            .setCustomId(btn.customId)
            .setLabel(btn.label)
            .setStyle(BUTTON_STYLE_MAP[btn.style])
            .setDisabled(btn.disabled);

          if (btn.emoji) {
            button.setEmoji(btn.emoji);
          }

          row.addComponents(button);
        }
        rows.push(row);
      } else {
        // Fallback: return raw component data in Discord API format
        rows.push({
          type: 1, // ACTION_ROW
          components: chunk.map(btn => {
            const component: any = {
              type: 2, // BUTTON
              custom_id: btn.customId,
              label: btn.label,
              style: BUTTON_STYLE_MAP[btn.style],
              disabled: btn.disabled,
            };
            if (btn.emoji) {
              component.emoji = { name: btn.emoji };
            }
            return component;
          }),
        });
      }

      // Discord allows max 5 action rows
      if (rows.length >= 5) break;
    }

    return rows;
  }

  dispose(): void {
    for (const [sessionId] of this.activeCollectors) {
      this.unregisterGame(sessionId);
    }
    this.activeCollectors.clear();
    this.logger?.debug('Disposed all interaction collectors');
  }
}
