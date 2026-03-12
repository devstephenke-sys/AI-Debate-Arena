
import Database from 'better-sqlite3';
import { join } from 'path';

const db = new Database('arena.db');

// Initialize schema
db.exec(`
  CREATE TABLE IF NOT EXISTS agents (
    id TEXT PRIMARY KEY,
    role TEXT NOT NULL,
    name TEXT NOT NULL,
    strategy TEXT,
    score INTEGER DEFAULT 0,
    wins INTEGER DEFAULT 0,
    losses INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS tournaments (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    status TEXT DEFAULT 'active',
    current_round INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS competitions (
    id TEXT PRIMARY KEY,
    tournament_id TEXT,
    challenge_id TEXT,
    status TEXT,
    winner_id TEXT,
    data TEXT, -- JSON blob for logs and results
    FOREIGN KEY(tournament_id) REFERENCES tournaments(id)
  );

  CREATE TABLE IF NOT EXISTS memory (
    id TEXT PRIMARY KEY,
    agent_id TEXT,
    type TEXT, -- 'winning_pattern', 'failure_pattern', 'strategy_update'
    content TEXT,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(agent_id) REFERENCES agents(id)
  );
`);

export default db;
