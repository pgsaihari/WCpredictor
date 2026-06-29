require('dotenv').config();
const express = require('express');
const cors = require('cors');
const cron = require('node-cron');
const path = require('path');
const { db, upsertTeam } = require('./db');
const { syncFixtures } = require('./sync');

const app = express();
const PORT = process.env.PORT || 3000;
const LOCK_MINUTES = Number(process.env.PREDICTION_LOCK_MINUTES || 10);

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

function requireUser(req, res, next) {
  const userId = Number(req.header('x-user-id'));
  if (!userId) return res.status(401).json({ error: 'Missing x-user-id header' });
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) return res.status(401).json({ error: 'Invalid user' });
  req.user = user;
  next();
}

function isPredictionOpen(utcDate) {
  const kickoff = new Date(utcDate).getTime();
  const closeAt = kickoff - LOCK_MINUTES * 60 * 1000;
  return Date.now() < closeAt;
}

app.post('/api/login', (req, res) => {
  const name = String(req.body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Name is required' });
  db.prepare('INSERT OR IGNORE INTO users (name) VALUES (?)').run(name);
  const user = db.prepare('SELECT * FROM users WHERE name = ?').get(name);
  res.json(user);
});

app.post('/api/sync', async (_req, res) => {
  try {
    const result = await syncFixtures();
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/teams', (_req, res) => {
  const teams = db.prepare('SELECT * FROM teams ORDER BY name').all();
  res.json(teams);
});

app.get('/api/matches', requireUser, (req, res) => {
  const matches = db.prepare(`
    SELECT
      m.*,
      ht.name AS home_team,
      at.name AS away_team,
      p.predicted_home_score,
      p.predicted_away_score,
      p.points
    FROM matches m
    JOIN teams ht ON ht.id = m.home_team_id
    JOIN teams at ON at.id = m.away_team_id
    LEFT JOIN match_predictions p ON p.match_id = m.id AND p.user_id = ?
    ORDER BY m.utc_date
  `).all(req.user.id).map(m => ({ ...m, prediction_open: isPredictionOpen(m.utc_date) }));
  res.json(matches);
});

app.post('/api/predictions/match', requireUser, (req, res) => {
  const matchId = Number(req.body.matchId);
  const home = Number(req.body.homeScore);
  const away = Number(req.body.awayScore);
  if (!Number.isInteger(home) || !Number.isInteger(away) || home < 0 || away < 0) {
    return res.status(400).json({ error: 'Scores must be zero or positive integers' });
  }

  const match = db.prepare('SELECT * FROM matches WHERE id = ?').get(matchId);
  if (!match) return res.status(404).json({ error: 'Match not found' });
  if (!isPredictionOpen(match.utc_date)) return res.status(400).json({ error: `Prediction is locked ${LOCK_MINUTES} minutes before kickoff` });

  db.prepare(`
    INSERT INTO match_predictions (user_id, match_id, predicted_home_score, predicted_away_score)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, match_id) DO UPDATE SET
      predicted_home_score = excluded.predicted_home_score,
      predicted_away_score = excluded.predicted_away_score,
      updated_at = CURRENT_TIMESTAMP
  `).run(req.user.id, matchId, home, away);

  res.json({ ok: true });
});

app.get('/api/tournament-prediction', requireUser, (req, res) => {
  const prediction = db.prepare(`
    SELECT tp.*, w.name AS winner, f1.name AS finalist_one, f2.name AS finalist_two
    FROM tournament_predictions tp
    JOIN teams w ON w.id = tp.winner_team_id
    JOIN teams f1 ON f1.id = tp.finalist_one_team_id
    JOIN teams f2 ON f2.id = tp.finalist_two_team_id
    WHERE tp.user_id = ?
  `).get(req.user.id);
  res.json(prediction || null);
});

app.post('/api/tournament-prediction', requireUser, (req, res) => {
  const winnerTeamId = Number(req.body.winnerTeamId);
  const finalistOneTeamId = Number(req.body.finalistOneTeamId);
  const finalistTwoTeamId = Number(req.body.finalistTwoTeamId);
  if (!winnerTeamId || !finalistOneTeamId || !finalistTwoTeamId) {
    return res.status(400).json({ error: 'Winner and finalists are required' });
  }

  db.prepare(`
    INSERT INTO tournament_predictions (user_id, winner_team_id, finalist_one_team_id, finalist_two_team_id)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      winner_team_id = excluded.winner_team_id,
      finalist_one_team_id = excluded.finalist_one_team_id,
      finalist_two_team_id = excluded.finalist_two_team_id
  `).run(req.user.id, winnerTeamId, finalistOneTeamId, finalistTwoTeamId);

  res.json({ ok: true });
});

app.get('/api/leaderboard', (_req, res) => {
  const rows = db.prepare(`
    SELECT
      u.name,
      COALESCE(SUM(mp.points), 0) AS match_points,
      COALESCE(tp.points, 0) AS tournament_points,
      COALESCE(SUM(mp.points), 0) + COALESCE(tp.points, 0) AS total_points
    FROM users u
    LEFT JOIN match_predictions mp ON mp.user_id = u.id
    LEFT JOIN tournament_predictions tp ON tp.user_id = u.id
    GROUP BY u.id
    ORDER BY total_points DESC, match_points DESC, u.name
  `).all();
  res.json(rows.map((r, index) => ({ rank: index + 1, ...r })));
});

app.get('/api/config', (_req, res) => {
  res.json({
    lockMinutes: LOCK_MINUTES,
    provider: process.env.FOOTBALL_DATA_TOKEN ? 'football-data.org' : 'TheStatsAPI static fallback'
  });
});

cron.schedule('*/30 * * * *', async () => {
  try {
    const result = await syncFixtures();
    console.log('Scheduled sync completed', result);
  } catch (err) {
    console.error('Scheduled sync failed:', err.message);
  }
});

syncFixtures().catch(err => console.warn('Initial sync failed:', err.message));

app.listen(PORT, () => console.log(`World Cup Predictor running on http://localhost:${PORT}`));
