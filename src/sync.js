const { db, upsertTeam } = require('./db');
const { calculateMatchPoints } = require('./scoring');

const COMPETITION = process.env.FOOTBALL_DATA_COMPETITION || 'WC';
const SEASON = process.env.FOOTBALL_DATA_SEASON || '2026';
const TOKEN = process.env.FOOTBALL_DATA_TOKEN;
const STATIC_FIXTURES_URL = 'https://www.thestatsapi.com/world-cup/data/fixtures.json';

async function fetchJson(url, headers = {}) {
  const res = await fetch(url, { headers });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`API request failed ${res.status}: ${body.slice(0, 300)}`);
  }
  return res.json();
}

function normalizeFootballDataMatch(m) {
  return {
    apiMatchId: String(m.id),
    matchNumber: m.matchday || null,
    utcDate: m.utcDate,
    status: m.status,
    stage: m.stage || null,
    groupName: m.group || null,
    venue: m.venue || null,
    homeTeamApiId: m.homeTeam?.id ? String(m.homeTeam.id) : `home-${m.id}`,
    homeTeamName: m.homeTeam?.name || 'TBD',
    awayTeamApiId: m.awayTeam?.id ? String(m.awayTeam.id) : `away-${m.id}`,
    awayTeamName: m.awayTeam?.name || 'TBD',
    homeScore: m.score?.fullTime?.home ?? m.score?.regularTime?.home ?? null,
    awayScore: m.score?.fullTime?.away ?? m.score?.regularTime?.away ?? null
  };
}

function normalizeStaticFixture(f) {
  return {
    apiMatchId: `static-${f.matchNumber}`,
    matchNumber: f.matchNumber,
    utcDate: f.kickoffUtc,
    status: 'SCHEDULED',
    stage: f.stage || null,
    groupName: f.group || null,
    venue: f.stadium || null,
    homeTeamApiId: f.homeTeam,
    homeTeamName: f.homeTeam || 'TBD',
    awayTeamApiId: f.awayTeam,
    awayTeamName: f.awayTeam || 'TBD',
    homeScore: null,
    awayScore: null
  };
}

function upsertMatch(m) {
  const home = upsertTeam(m.homeTeamApiId, m.homeTeamName);
  const away = upsertTeam(m.awayTeamApiId, m.awayTeamName);
  db.prepare(`
    INSERT INTO matches (
      api_match_id, match_number, utc_date, status, stage, group_name, venue,
      home_team_id, away_team_id, home_score, away_score, last_synced_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(api_match_id) DO UPDATE SET
      match_number = excluded.match_number,
      utc_date = excluded.utc_date,
      status = excluded.status,
      stage = excluded.stage,
      group_name = excluded.group_name,
      venue = excluded.venue,
      home_team_id = excluded.home_team_id,
      away_team_id = excluded.away_team_id,
      home_score = excluded.home_score,
      away_score = excluded.away_score,
      last_synced_at = CURRENT_TIMESTAMP
  `).run(
    m.apiMatchId, m.matchNumber, m.utcDate, m.status, m.stage, m.groupName, m.venue,
    home.id, away.id, m.homeScore, m.awayScore
  );
}

async function syncFixtures() {
  let normalized;
  let source;

  if (TOKEN) {
    const url = `https://api.football-data.org/v4/competitions/${COMPETITION}/matches?season=${SEASON}`;
    const data = await fetchJson(url, { 'X-Auth-Token': TOKEN });
    normalized = (data.matches || []).map(normalizeFootballDataMatch);
    source = 'football-data.org';
  } else {
    const data = await fetchJson(STATIC_FIXTURES_URL);
    normalized = (data.fixtures || []).map(normalizeStaticFixture);
    source = 'thestatsapi-static-fixtures';
  }

  const tx = db.transaction((matches) => matches.forEach(upsertMatch));
  tx(normalized);
  scoreFinishedMatches();
  scoreTournamentPredictions();
  return { source, count: normalized.length };
}

function scoreFinishedMatches() {
  const rows = db.prepare(`
    SELECT p.*, m.home_score, m.away_score, m.status
    FROM match_predictions p
    JOIN matches m ON m.id = p.match_id
    WHERE m.status = 'FINISHED' AND m.home_score IS NOT NULL AND m.away_score IS NOT NULL
  `).all();

  const update = db.prepare('UPDATE match_predictions SET points = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?');
  const tx = db.transaction((predictions) => {
    for (const p of predictions) {
      const points = calculateMatchPoints(p, p);
      update.run(points, p.id);
    }
  });
  tx(rows);
}

function scoreTournamentPredictions() {
  const final = db.prepare(`
    SELECT * FROM matches
    WHERE status = 'FINISHED' AND UPPER(stage) = 'FINAL'
    ORDER BY utc_date DESC LIMIT 1
  `).get();

  if (!final || final.home_score == null || final.away_score == null) return;

  const winnerTeamId = final.home_score > final.away_score ? final.home_team_id : final.away_team_id;
  const finalistIds = [final.home_team_id, final.away_team_id];

  const predictions = db.prepare('SELECT * FROM tournament_predictions').all();
  const update = db.prepare('UPDATE tournament_predictions SET points = ? WHERE id = ?');

  const tx = db.transaction((rows) => {
    for (const p of rows) {
      let points = 0;
      if (p.winner_team_id === winnerTeamId) points += 30;
      const predictedFinalists = [p.finalist_one_team_id, p.finalist_two_team_id];
      const correctCount = predictedFinalists.filter(id => finalistIds.includes(id)).length;
      if (correctCount === 2) points += 25;
      else if (correctCount === 1) points += 10;
      update.run(points, p.id);
    }
  });
  tx(predictions);
}

module.exports = { syncFixtures, scoreFinishedMatches, scoreTournamentPredictions };
