import { SchemaDefinition } from '../types';

/**
 * SchemaGenerator produces table definitions and SQL DDL statements
 * for persisting Playkit data across PostgreSQL, SQLite, and MySQL.
 */
export class SchemaGenerator {
  /**
   * Returns an array of SchemaDefinition objects describing all Playkit tables.
   */
  static getSchemas(): SchemaDefinition[] {
    return [
      {
        tableName: 'playkit_balances',
        columns: [
          { name: 'player_id', type: 'VARCHAR(255)', nullable: false, primaryKey: true },
          { name: 'balance', type: 'DECIMAL(18,2)', nullable: false, primaryKey: false, defaultValue: 0 },
          { name: 'updated_at', type: 'BIGINT', nullable: false, primaryKey: false },
        ],
      },
      {
        tableName: 'playkit_transactions',
        columns: [
          { name: 'id', type: 'VARCHAR(36)', nullable: false, primaryKey: true },
          { name: 'player_id', type: 'VARCHAR(255)', nullable: false, primaryKey: false },
          { name: 'amount', type: 'DECIMAL(18,2)', nullable: false, primaryKey: false },
          { name: 'type', type: 'VARCHAR(20)', nullable: false, primaryKey: false },
          { name: 'description', type: 'TEXT', nullable: false, primaryKey: false },
          { name: 'game_id', type: 'VARCHAR(255)', nullable: true, primaryKey: false },
          { name: 'created_at', type: 'BIGINT', nullable: false, primaryKey: false },
        ],
      },
      {
        tableName: 'playkit_leaderboard',
        columns: [
          { name: 'player_id', type: 'VARCHAR(255)', nullable: false, primaryKey: true },
          { name: 'total_wagered', type: 'DECIMAL(18,2)', nullable: false, primaryKey: false, defaultValue: 0 },
          { name: 'total_won', type: 'DECIMAL(18,2)', nullable: false, primaryKey: false, defaultValue: 0 },
          { name: 'total_profit', type: 'DECIMAL(18,2)', nullable: false, primaryKey: false, defaultValue: 0 },
          { name: 'games_played', type: 'INTEGER', nullable: false, primaryKey: false, defaultValue: 0 },
          { name: 'wins', type: 'INTEGER', nullable: false, primaryKey: false, defaultValue: 0 },
          { name: 'losses', type: 'INTEGER', nullable: false, primaryKey: false, defaultValue: 0 },
          { name: 'biggest_win', type: 'DECIMAL(18,2)', nullable: false, primaryKey: false, defaultValue: 0 },
        ],
      },
      {
        tableName: 'playkit_sessions',
        columns: [
          { name: 'session_id', type: 'VARCHAR(36)', nullable: false, primaryKey: true },
          { name: 'player_id', type: 'VARCHAR(255)', nullable: false, primaryKey: false },
          { name: 'game_type', type: 'VARCHAR(50)', nullable: false, primaryKey: false },
          { name: 'state', type: 'JSON', nullable: false, primaryKey: false },
          { name: 'created_at', type: 'BIGINT', nullable: false, primaryKey: false },
          { name: 'expires_at', type: 'BIGINT', nullable: false, primaryKey: false },
        ],
      },
    ];
  }

  /**
   * Generate PostgreSQL-compatible CREATE TABLE and CREATE INDEX statements.
   */
  static generatePostgreSQL(): string {
    const statements: string[] = [];

    // playkit_balances
    statements.push(`CREATE TABLE IF NOT EXISTS playkit_balances (
  player_id VARCHAR(255) PRIMARY KEY,
  balance DECIMAL(18, 2) NOT NULL DEFAULT 0,
  updated_at BIGINT NOT NULL
);`);

    // playkit_transactions
    statements.push(`CREATE TABLE IF NOT EXISTS playkit_transactions (
  id VARCHAR(36) PRIMARY KEY,
  player_id VARCHAR(255) NOT NULL,
  amount DECIMAL(18, 2) NOT NULL,
  type VARCHAR(20) NOT NULL,
  description TEXT NOT NULL,
  game_id VARCHAR(255),
  created_at BIGINT NOT NULL
);`);

    statements.push(
      `CREATE INDEX IF NOT EXISTS idx_transactions_player_id ON playkit_transactions (player_id);`,
    );
    statements.push(
      `CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON playkit_transactions (created_at DESC);`,
    );
    statements.push(
      `CREATE INDEX IF NOT EXISTS idx_transactions_player_created ON playkit_transactions (player_id, created_at DESC);`,
    );

    // playkit_leaderboard
    statements.push(`CREATE TABLE IF NOT EXISTS playkit_leaderboard (
  player_id VARCHAR(255) PRIMARY KEY,
  total_wagered DECIMAL(18, 2) NOT NULL DEFAULT 0,
  total_won DECIMAL(18, 2) NOT NULL DEFAULT 0,
  total_profit DECIMAL(18, 2) NOT NULL DEFAULT 0,
  games_played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  biggest_win DECIMAL(18, 2) NOT NULL DEFAULT 0
);`);

    statements.push(
      `CREATE INDEX IF NOT EXISTS idx_leaderboard_total_profit ON playkit_leaderboard (total_profit DESC);`,
    );
    statements.push(
      `CREATE INDEX IF NOT EXISTS idx_leaderboard_total_wagered ON playkit_leaderboard (total_wagered DESC);`,
    );
    statements.push(
      `CREATE INDEX IF NOT EXISTS idx_leaderboard_games_played ON playkit_leaderboard (games_played DESC);`,
    );

    // playkit_sessions
    statements.push(`CREATE TABLE IF NOT EXISTS playkit_sessions (
  session_id VARCHAR(36) PRIMARY KEY,
  player_id VARCHAR(255) NOT NULL,
  game_type VARCHAR(50) NOT NULL,
  state JSONB NOT NULL,
  created_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL
);`);

    statements.push(
      `CREATE INDEX IF NOT EXISTS idx_sessions_player_id ON playkit_sessions (player_id);`,
    );
    statements.push(
      `CREATE INDEX IF NOT EXISTS idx_sessions_player_game ON playkit_sessions (player_id, game_type);`,
    );
    statements.push(
      `CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON playkit_sessions (expires_at);`,
    );

    return statements.join('\n\n');
  }

  /**
   * Generate SQLite-compatible CREATE TABLE and CREATE INDEX statements.
   */
  static generateSQLite(): string {
    const statements: string[] = [];

    // playkit_balances
    statements.push(`CREATE TABLE IF NOT EXISTS playkit_balances (
  player_id TEXT PRIMARY KEY,
  balance REAL NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);`);

    // playkit_transactions
    statements.push(`CREATE TABLE IF NOT EXISTS playkit_transactions (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  amount REAL NOT NULL,
  type TEXT NOT NULL,
  description TEXT NOT NULL,
  game_id TEXT,
  created_at INTEGER NOT NULL
);`);

    statements.push(
      `CREATE INDEX IF NOT EXISTS idx_transactions_player_id ON playkit_transactions (player_id);`,
    );
    statements.push(
      `CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON playkit_transactions (created_at DESC);`,
    );
    statements.push(
      `CREATE INDEX IF NOT EXISTS idx_transactions_player_created ON playkit_transactions (player_id, created_at DESC);`,
    );

    // playkit_leaderboard
    statements.push(`CREATE TABLE IF NOT EXISTS playkit_leaderboard (
  player_id TEXT PRIMARY KEY,
  total_wagered REAL NOT NULL DEFAULT 0,
  total_won REAL NOT NULL DEFAULT 0,
  total_profit REAL NOT NULL DEFAULT 0,
  games_played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  biggest_win REAL NOT NULL DEFAULT 0
);`);

    statements.push(
      `CREATE INDEX IF NOT EXISTS idx_leaderboard_total_profit ON playkit_leaderboard (total_profit DESC);`,
    );
    statements.push(
      `CREATE INDEX IF NOT EXISTS idx_leaderboard_total_wagered ON playkit_leaderboard (total_wagered DESC);`,
    );
    statements.push(
      `CREATE INDEX IF NOT EXISTS idx_leaderboard_games_played ON playkit_leaderboard (games_played DESC);`,
    );

    // playkit_sessions
    statements.push(`CREATE TABLE IF NOT EXISTS playkit_sessions (
  session_id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  game_type TEXT NOT NULL,
  state TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);`);

    statements.push(
      `CREATE INDEX IF NOT EXISTS idx_sessions_player_id ON playkit_sessions (player_id);`,
    );
    statements.push(
      `CREATE INDEX IF NOT EXISTS idx_sessions_player_game ON playkit_sessions (player_id, game_type);`,
    );
    statements.push(
      `CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON playkit_sessions (expires_at);`,
    );

    return statements.join('\n\n');
  }

  /**
   * Generate MySQL-compatible CREATE TABLE and CREATE INDEX statements.
   */
  static generateMySQL(): string {
    const statements: string[] = [];

    // playkit_balances
    statements.push(`CREATE TABLE IF NOT EXISTS playkit_balances (
  player_id VARCHAR(255) NOT NULL,
  balance DECIMAL(18, 2) NOT NULL DEFAULT 0,
  updated_at BIGINT NOT NULL,
  PRIMARY KEY (player_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`);

    // playkit_transactions
    statements.push(`CREATE TABLE IF NOT EXISTS playkit_transactions (
  id VARCHAR(36) NOT NULL,
  player_id VARCHAR(255) NOT NULL,
  amount DECIMAL(18, 2) NOT NULL,
  type VARCHAR(20) NOT NULL,
  description TEXT NOT NULL,
  game_id VARCHAR(255) DEFAULT NULL,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (id),
  INDEX idx_transactions_player_id (player_id),
  INDEX idx_transactions_created_at (created_at DESC),
  INDEX idx_transactions_player_created (player_id, created_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`);

    // playkit_leaderboard
    statements.push(`CREATE TABLE IF NOT EXISTS playkit_leaderboard (
  player_id VARCHAR(255) NOT NULL,
  total_wagered DECIMAL(18, 2) NOT NULL DEFAULT 0,
  total_won DECIMAL(18, 2) NOT NULL DEFAULT 0,
  total_profit DECIMAL(18, 2) NOT NULL DEFAULT 0,
  games_played INT NOT NULL DEFAULT 0,
  wins INT NOT NULL DEFAULT 0,
  losses INT NOT NULL DEFAULT 0,
  biggest_win DECIMAL(18, 2) NOT NULL DEFAULT 0,
  PRIMARY KEY (player_id),
  INDEX idx_leaderboard_total_profit (total_profit DESC),
  INDEX idx_leaderboard_total_wagered (total_wagered DESC),
  INDEX idx_leaderboard_games_played (games_played DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`);

    // playkit_sessions
    statements.push(`CREATE TABLE IF NOT EXISTS playkit_sessions (
  session_id VARCHAR(36) NOT NULL,
  player_id VARCHAR(255) NOT NULL,
  game_type VARCHAR(50) NOT NULL,
  state JSON NOT NULL,
  created_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL,
  PRIMARY KEY (session_id),
  INDEX idx_sessions_player_id (player_id),
  INDEX idx_sessions_player_game (player_id, game_type),
  INDEX idx_sessions_expires_at (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`);

    return statements.join('\n\n');
  }
}
