const Database = require('better-sqlite3');
const path = require('path');

const dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'worldcup.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS teams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  api_team_id TEXT UNIQUE,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  api_match_id TEXT NOT NULL UNIQUE,
  match_number INTEGER,
  utc_date TEXT NOT NULL,
  status TEXT NOT NULL,
  stage TEXT,
  group_name TEXT,
  venue TEXT,
  home_team_id INTEGER,
  away_team_id INTEGER,
  home_score INTEGER,
  away_score INTEGER,
  last_synced_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(home_team_id) REFERENCES teams(id),
  FOREIGN KEY(away_team_id) REFERENCES teams(id)
);

CREATE TABLE IF NOT EXISTS match_predictions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  match_id INTEGER NOT NULL,
  predicted_home_score INTEGER NOT NULL,
  predicted_away_score INTEGER NOT NULL,
  points INTEGER,
  submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, match_id),
  FOREIGN KEY(user_id) REFERENCES users(id),
  FOREIGN KEY(match_id) REFERENCES matches(id)
);

CREATE TABLE IF NOT EXISTS tournament_predictions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE,
  winner_team_id INTEGER NOT NULL,
  finalist_one_team_id INTEGER NOT NULL,
  finalist_two_team_id INTEGER NOT NULL,
  points INTEGER DEFAULT 0,
  submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(user_id) REFERENCES users(id),
  FOREIGN KEY(winner_team_id) REFERENCES teams(id),
  FOREIGN KEY(finalist_one_team_id) REFERENCES teams(id),
  FOREIGN KEY(finalist_two_team_id) REFERENCES teams(id)
);
`);

function upsertTeam(apiTeamId, name) {
  const cleanName = name || 'TBD';
  const key = apiTeamId ? String(apiTeamId) : cleanName;
  db.prepare(`
    INSERT INTO teams (api_team_id, name)
    VALUES (?, ?)
    ON CONFLICT(api_team_id) DO UPDATE SET name = excluded.name
  `).run(key, cleanName);
  return db.prepare('SELECT * FROM teams WHERE api_team_id = ?').get(key);
}

module.exports = { db, upsertTeam };
