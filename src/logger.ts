// Playkit - Debug logger with runtime toggle

export class PlaykitLogger {
  private enabled: boolean;
  private static readonly PREFIX = '[Playkit]';

  constructor(enabled: boolean = false) {
    this.enabled = enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  debug(message: string, ...args: unknown[]): void {
    if (!this.enabled) return;
    console.debug(`${PlaykitLogger.PREFIX} [DEBUG]`, message, ...args);
  }

  info(message: string, ...args: unknown[]): void {
    if (!this.enabled) return;
    console.info(`${PlaykitLogger.PREFIX} [INFO]`, message, ...args);
  }

  warn(message: string, ...args: unknown[]): void {
    if (!this.enabled) return;
    console.warn(`${PlaykitLogger.PREFIX} [WARN]`, message, ...args);
  }

  error(message: string, ...args: unknown[]): void {
    if (!this.enabled) return;
    console.error(`${PlaykitLogger.PREFIX} [ERROR]`, message, ...args);
  }
}
