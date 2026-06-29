import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import {
  Trophy,
  CalendarDays,
  Users,
  Save,
  RefreshCcw,
  Lock,
  Eye,
} from 'lucide-react';
import './styles.css';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const leagueCode = import.meta.env.VITE_LEAGUE_CODE || 'friends2026';
const fixturesUrl = import.meta.env.VITE_FIXTURES_URL || '/fixtures.json';

const supabase =
  supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey)
    : null;

const fallbackFixtures = [
  {
    id: 'demo-1',
    utcDate: '2026-06-11T19:00:00Z',
    stage: 'Group Stage',
    group: 'Group A',
    homeTeam: 'Mexico',
    awayTeam: 'South Africa',
    status: 'SCHEDULED',
    homeScore: null,
    awayScore: null,
    venue: 'Estadio Azteca',
  },
  {
    id: 'demo-2',
    utcDate: '2026-06-12T00:00:00Z',
    stage: 'Group Stage',
    group: 'Group A',
    homeTeam: 'Canada',
    awayTeam: 'Qatar',
    status: 'FINISHED',
    homeScore: 2,
    awayScore: 1,
    venue: 'BMO Field',
  },
];

function getTeamName(team) {
  if (!team) return 'TBD';

  if (typeof team === 'string') {
    return team;
  }

  if (typeof team === 'object') {
    return team.name || team.shortName || team.tla || 'TBD';
  }

  return 'TBD';
}

function getTextValue(value, fallback = '') {
  if (!value) return fallback;

  if (typeof value === 'string') {
    return value;
  }

  if (typeof value === 'number') {
    return String(value);
  }

  if (typeof value === 'object') {
    return value.name || value.shortName || value.code || value.id || fallback;
  }

  return fallback;
}

function normalizeStatus(status) {
  const normalizedStatus = String(status || 'SCHEDULED').toUpperCase();

  if (normalizedStatus === 'TIMED') return 'SCHEDULED';
  if (normalizedStatus === 'IN_PLAY') return 'LIVE';
  if (normalizedStatus === 'PAUSED') return 'LIVE';
  if (normalizedStatus === 'AWARDED') return 'FINISHED';

  return normalizedStatus;
}

function normalizeFixture(item, index) {
  const home = getTeamName(
    item.homeTeam ||
      item.home_team ||
      item.home ||
      item.teams?.home
  );

  const away = getTeamName(
    item.awayTeam ||
      item.away_team ||
      item.away ||
      item.teams?.away
  );

  const homeScore =
    item.score?.fullTime?.home ??
    item.score?.regularTime?.home ??
    item.homeScore ??
    item.home_score ??
    item.goals?.home ??
    null;

  const awayScore =
    item.score?.fullTime?.away ??
    item.score?.regularTime?.away ??
    item.awayScore ??
    item.away_score ??
    item.goals?.away ??
    null;

  return {
    id: String(
      item.id ||
        item.match_id ||
        item.fixture?.id ||
        `${home}-${away}-${index}`
    ),
    utcDate:
      item.utcDate ||
      item.date ||
      item.kickoff ||
      item.fixture?.date ||
      item.start_time,
    stage: getTextValue(item.stage || item.round || item.matchday, 'Match'),
    group: getTextValue(item.group || item.group_name, ''),
    homeTeam: home,
    awayTeam: away,
    status: normalizeStatus(
      item.status ||
        item.fixture?.status?.short ||
        item.fixture?.status?.long
    ),
    homeScore,
    awayScore,
    venue: getTextValue(
      item.venue ||
        item.stadium ||
        item.fixture?.venue,
      ''
    ),
  };
}

function canPredict(match) {
  const kickoff = new Date(match.utcDate).getTime();
  return Date.now() < kickoff - 10 * 60 * 1000;
}

function isFinished(match) {
  return (
    ['FINISHED', 'FT', 'AET', 'PEN', 'FULL_TIME', 'MATCH FINISHED'].includes(
      match.status
    ) &&
    match.homeScore !== null &&
    match.awayScore !== null
  );
}

function hasConfirmedTeams(match) {
  return (
    match.homeTeam &&
    match.awayTeam &&
    match.homeTeam !== 'TBD' &&
    match.awayTeam !== 'TBD'
  );
}

function resultOf(home, away) {
  if (home > away) return 'HOME';
  if (away > home) return 'AWAY';
  return 'DRAW';
}

function calculateMatchPoints(prediction, match) {
  if (!isFinished(match)) return null;

  const ph = Number(prediction.predicted_home_score);
  const pa = Number(prediction.predicted_away_score);
  const ah = Number(match.homeScore);
  const aa = Number(match.awayScore);

  if (ph === ah && pa === aa) return 10;

  const predictedResult = resultOf(ph, pa);
  const actualResult = resultOf(ah, aa);
  const sameGoalDiff = ph - pa === ah - aa;

  if (predictedResult === actualResult && sameGoalDiff) return 7;
  if (predictedResult === actualResult) return 5;
  if (Math.abs(ph - ah) <= 1 && Math.abs(pa - aa) <= 1) return 2;

  return 0;
}

function App() {
  const [member, setMember] = useState(null);
  const [members, setMembers] = useState([]);
  const [nameInput, setNameInput] = useState(
    localStorage.getItem('wc_name') || ''
  );
  const [fixtures, setFixtures] = useState([]);
  const [predictions, setPredictions] = useState([]);
  const [tournamentPredictions, setTournamentPredictions] = useState([]);
  const [tournamentPrediction, setTournamentPrediction] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [tab, setTab] = useState('fixtures');

  const memberNameById = useMemo(() => {
    const map = new Map();

    members.forEach((item) => {
      map.set(item.id, item.display_name);
    });

    if (member) {
      map.set(member.id, member.display_name);
    }

    return map;
  }, [members, member]);

  const teams = useMemo(() => {
    return [
      ...new Set(
        fixtures
          .flatMap((fixture) => [fixture.homeTeam, fixture.awayTeam])
          .filter((team) => team && team !== 'TBD')
      ),
    ].sort();
  }, [fixtures]);

  async function loadFixtures() {
    try {
      const cacheBuster = fixturesUrl.includes('?') ? '&' : '?';
      const response = await fetch(`${fixturesUrl}${cacheBuster}t=${Date.now()}`);

      if (!response.ok) {
        throw new Error('Fixture API failed');
      }

      const data = await response.json();
      const list = Array.isArray(data)
        ? data
        : data.matches || data.fixtures || data.data || [];

      setFixtures(
        list
          .map(normalizeFixture)
          .sort((a, b) => new Date(a.utcDate) - new Date(b.utcDate))
      );

      setMessage('');
    } catch (error) {
      setFixtures(fallbackFixtures);
      setMessage('Using demo fixtures because the fixture URL is not reachable yet.');
    }
  }

  async function loadPredictions(currentMember = member) {
    if (!supabase || !currentMember) return;

    const [
      { data: memberRows, error: memberError },
      { data: matchRows, error: matchError },
      { data: tournamentRows, error: tournamentError },
    ] = await Promise.all([
      supabase
        .from('members')
        .select('*')
        .eq('league_code', leagueCode),
      supabase
        .from('match_predictions')
        .select('*')
        .eq('league_code', leagueCode),
      supabase
        .from('tournament_predictions')
        .select('*')
        .eq('league_code', leagueCode),
    ]);

    if (memberError || matchError || tournamentError) {
      setMessage(
        memberError?.message ||
          matchError?.message ||
          tournamentError?.message
      );
      return;
    }

    setMembers(memberRows || []);
    setPredictions(matchRows || []);
    setTournamentPredictions(tournamentRows || []);
    setTournamentPrediction(
      (tournamentRows || []).find(
        (prediction) => prediction.member_id === currentMember.id
      ) || null
    );
  }

  async function login() {
    if (!nameInput.trim()) return;

    if (!supabase) {
      setMessage(
        'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
      );
      return;
    }

    setLoading(true);

    const displayName = nameInput.trim();

    const { data, error } = await supabase
      .from('members')
      .upsert(
        {
          league_code: leagueCode,
          display_name: displayName,
        },
        {
          onConflict: 'league_code,display_name',
        }
      )
      .select()
      .single();

    setLoading(false);

    if (error) {
      setMessage(error.message);
      return;
    }

    localStorage.setItem('wc_name', displayName);
    setMember(data);
    await loadPredictions(data);
  }

  async function saveTournament(event) {
    event.preventDefault();

    if (tournamentPrediction) {
      setMessage('Final prediction is already locked and cannot be edited.');
      return;
    }

    const form = new FormData(event.currentTarget);

    const row = {
      league_code: leagueCode,
      member_id: member.id,
      winner: form.get('winner'),
      finalist_one: form.get('finalist_one'),
      finalist_two: form.get('finalist_two'),
      locked: true,
    };

    const { error } = await supabase
      .from('tournament_predictions')
      .insert(row);

    setMessage(error ? error.message : 'Final prediction saved and locked.');
    await loadPredictions();
  }

  async function saveMatchPrediction(match, event) {
    event.preventDefault();

    if (!canPredict(match)) {
      setMessage('Prediction is closed for this match.');
      return;
    }

    const form = new FormData(event.currentTarget);

    const row = {
      league_code: leagueCode,
      member_id: member.id,
      match_id: match.id,
      home_team: match.homeTeam,
      away_team: match.awayTeam,
      predicted_home_score: Number(form.get('home')),
      predicted_away_score: Number(form.get('away')),
      updated_at: new Date().toISOString(),
    };

    const { error } = await supabase
      .from('match_predictions')
      .upsert(row, {
        onConflict: 'league_code,member_id,match_id',
      });

    setMessage(error ? error.message : 'Prediction saved.');
    await loadPredictions();
  }

  async function recalculatePoints() {
    if (!supabase) return;

    const updates = predictions
      .map((prediction) => {
        const match = fixtures.find(
          (fixture) => fixture.id === prediction.match_id
        );

        if (!match) return null;

        const points = calculateMatchPoints(prediction, match);

        if (points === null || points === prediction.points) {
          return null;
        }

        return supabase
          .from('match_predictions')
          .update({ points })
          .eq('id', prediction.id);
      })
      .filter(Boolean);

    await Promise.all(updates);
    await loadPredictions();
    setMessage('Points recalculated for finished matches.');
  }

  useEffect(() => {
    loadFixtures();

    const intervalId = setInterval(loadFixtures, 60_000);

    return () => clearInterval(intervalId);
  }, []);

  useEffect(() => {
    if (member) {
      loadPredictions(member);
    }
  }, [member]);

  const myPredictions = predictions.filter(
    (prediction) => prediction.member_id === member?.id
  );

  const declaredFixtures = useMemo(() => {
    return fixtures
      .filter(hasConfirmedTeams)
      .sort((a, b) => new Date(a.utcDate) - new Date(b.utcDate));
  }, [fixtures]);

  const latestFixtures = useMemo(() => {
    return declaredFixtures
      .filter((fixture) => !isFinished(fixture))
      .slice(0, 10);
  }, [declaredFixtures]);

  const latestFixtureIds = useMemo(() => {
    return new Set(latestFixtures.map((fixture) => fixture.id));
  }, [latestFixtures]);

  const resultsFixtures = useMemo(() => {
    return declaredFixtures
      .filter((fixture) => isFinished(fixture) || !latestFixtureIds.has(fixture.id))
      .sort((a, b) => {
        const aFinished = isFinished(a);
        const bFinished = isFinished(b);

        if (aFinished && !bFinished) return -1;
        if (!aFinished && bFinished) return 1;

        if (aFinished && bFinished) {
          return new Date(b.utcDate) - new Date(a.utcDate);
        }

        return new Date(a.utcDate) - new Date(b.utcDate);
      });
  }, [declaredFixtures, latestFixtureIds]);

  const leaderboard = useMemo(() => {
    const scores = new Map();

    predictions.forEach((prediction) => {
      const current = scores.get(prediction.member_id) || 0;
      scores.set(prediction.member_id, current + (prediction.points || 0));
    });

    return [...scores.entries()]
      .map(([memberId, total]) => ({
        memberId,
        total,
      }))
      .sort((a, b) => b.total - a.total);
  }, [predictions]);

  if (!member) {
    return (
      <main className="shell login">
        <section className="card hero">
          <Trophy size={44} />

          <h1>World Cup Predictor</h1>

          <p>
            Private prediction league for friends. Enter your name to join league{' '}
            <b>{leagueCode}</b>.
          </p>

          <input
            value={nameInput}
            onChange={(event) => setNameInput(event.target.value)}
            placeholder="Your name"
          />

          <button onClick={login} disabled={loading}>
            {loading ? 'Joining...' : 'Join League'}
          </button>

          {message && <p className="message">{message}</p>}
        </section>
      </main>
    );
  }

  return (
    <main className="shell">
      <header className="topbar">
        <div>
          <h1>World Cup Predictor</h1>

          <p>
            Logged in as <b>{member.display_name}</b> · League{' '}
            <b>{leagueCode}</b>
          </p>
        </div>

        <button
          className="secondary"
          onClick={() => {
            loadFixtures();
            loadPredictions();
          }}
        >
          <RefreshCcw size={16} /> Refresh
        </button>
      </header>

      <nav className="tabs">
        <button
          className={tab === 'fixtures' ? 'active' : ''}
          onClick={() => setTab('fixtures')}
        >
          <CalendarDays size={16} /> Fixtures
        </button>

        <button
          className={tab === 'results' ? 'active' : ''}
          onClick={() => setTab('results')}
        >
          <CalendarDays size={16} /> Results
        </button>

        <button
          className={tab === 'tournament' ? 'active' : ''}
          onClick={() => setTab('tournament')}
        >
          <Trophy size={16} /> Final Prediction
        </button>

        <button
          className={tab === 'allPredictions' ? 'active' : ''}
          onClick={() => setTab('allPredictions')}
        >
          <Eye size={16} /> All Predictions
        </button>

        <button
          className={tab === 'leaderboard' ? 'active' : ''}
          onClick={() => setTab('leaderboard')}
        >
          <Users size={16} /> Leaderboard
        </button>
      </nav>

      {message && <p className="message">{message}</p>}

      {tab === 'tournament' && (
        <section className="card">
          <h2>Final prediction</h2>

          {tournamentPrediction ? (
            <div>
              <p className="prediction">
                <Lock size={16} /> Your final prediction is locked and cannot be edited.
              </p>

              <table>
                <tbody>
                  <tr>
                    <th>Winner</th>
                    <td>{tournamentPrediction.winner}</td>
                  </tr>
                  <tr>
                    <th>Finalist 1</th>
                    <td>{tournamentPrediction.finalist_one}</td>
                  </tr>
                  <tr>
                    <th>Finalist 2</th>
                    <td>{tournamentPrediction.finalist_two}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : (
            <>
              <p>
                Submit your final prediction once. After saving, it will be locked.
              </p>

              <form onSubmit={saveTournament} className="grid-form">
                <label>
                  Winner
                  <select name="winner" required>
                    <option value="">Select</option>
                    {teams.map((team) => (
                      <option key={team} value={team}>
                        {team}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Finalist 1
                  <select name="finalist_one" required>
                    <option value="">Select</option>
                    {teams.map((team) => (
                      <option key={team} value={team}>
                        {team}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Finalist 2
                  <select name="finalist_two" required>
                    <option value="">Select</option>
                    {teams.map((team) => (
                      <option key={team} value={team}>
                        {team}
                      </option>
                    ))}
                  </select>
                </label>

                <button>
                  <Save size={16} /> Save and Lock Final Prediction
                </button>
              </form>
            </>
          )}
        </section>
      )}

      {tab === 'fixtures' && (
        <>
          <section className="card">
            <h2>Latest Games</h2>
            <p>
              Showing only the next 10 matches where both teams are confirmed.
              Matches with TBD teams are hidden until both teams are declared.
            </p>
          </section>

          <section className="fixtures">
            {latestFixtures.length === 0 && (
              <section className="card">
                <p>No confirmed upcoming matches available yet.</p>
              </section>
            )}

            {latestFixtures.map((match) => {
              const mine = myPredictions.find(
                (prediction) => prediction.match_id === match.id
              );
              const closed = !canPredict(match);
              const points = mine ? calculateMatchPoints(mine, match) : null;

              return (
                <article className="card match" key={match.id}>
                  <div className="match-head">
                    <div>
                      <h3>
                        {match.homeTeam} vs {match.awayTeam}
                      </h3>

                      <p>
                        {new Date(match.utcDate).toLocaleString()} · {match.stage}
                        {match.group && ` · ${match.group}`}
                      </p>

                      {match.venue && <p>{match.venue}</p>}
                    </div>

                    <div className="score">
                      {match.homeScore ?? '-'} : {match.awayScore ?? '-'}
                      <span>{match.status}</span>
                    </div>
                  </div>

                  {mine && (
                    <p className="prediction">
                      Your prediction: {mine.predicted_home_score} -{' '}
                      {mine.predicted_away_score}
                      {points !== null && (
                        <>
                          {' '}
                          · Points: <b>{points}</b>
                        </>
                      )}
                    </p>
                  )}

                  {closed ? (
                    <p className="prediction">
                      <Lock size={16} /> Prediction closed for this match.
                    </p>
                  ) : (
                    <form
                      onSubmit={(event) => saveMatchPrediction(match, event)}
                      className="predict-form"
                    >
                      <input
                        type="number"
                        name="home"
                        min="0"
                        defaultValue={mine?.predicted_home_score ?? ''}
                        required
                      />

                      <span>-</span>

                      <input
                        type="number"
                        name="away"
                        min="0"
                        defaultValue={mine?.predicted_away_score ?? ''}
                        required
                      />

                      <button>Save Prediction</button>
                    </form>
                  )}
                </article>
              );
            })}
          </section>
        </>
      )}

      {tab === 'results' && (
        <>
          <section className="card">
            <h2>Results / Other Games</h2>
            <p>
              Finished matches and confirmed matches after the first 10 latest games
              are shown here. TBD matches are hidden.
            </p>
          </section>

          <section className="fixtures">
            {resultsFixtures.length === 0 && (
              <section className="card">
                <p>No result or additional confirmed games available yet.</p>
              </section>
            )}

            {resultsFixtures.map((match) => {
              const mine = myPredictions.find(
                (prediction) => prediction.match_id === match.id
              );
              const closed = !canPredict(match);
              const points = mine ? calculateMatchPoints(mine, match) : null;

              return (
                <article className="card match" key={match.id}>
                  <div className="match-head">
                    <div>
                      <h3>
                        {match.homeTeam} vs {match.awayTeam}
                      </h3>

                      <p>
                        {new Date(match.utcDate).toLocaleString()} · {match.stage}
                        {match.group && ` · ${match.group}`}
                      </p>

                      {match.venue && <p>{match.venue}</p>}
                    </div>

                    <div className="score">
                      {match.homeScore ?? '-'} : {match.awayScore ?? '-'}
                      <span>{match.status}</span>
                    </div>
                  </div>

                  {mine ? (
                    <p className="prediction">
                      Your prediction: {mine.predicted_home_score} -{' '}
                      {mine.predicted_away_score}
                      {points !== null && (
                        <>
                          {' '}
                          · Points: <b>{points}</b>
                        </>
                      )}
                    </p>
                  ) : (
                    <p className="prediction">You did not predict this match.</p>
                  )}

                  {isFinished(match) ? null : closed ? (
                    <p className="prediction">
                      <Lock size={16} /> Prediction closed for this match.
                    </p>
                  ) : (
                    <form
                      onSubmit={(event) => saveMatchPrediction(match, event)}
                      className="predict-form"
                    >
                      <input
                        type="number"
                        name="home"
                        min="0"
                        defaultValue={mine?.predicted_home_score ?? ''}
                        required
                      />

                      <span>-</span>

                      <input
                        type="number"
                        name="away"
                        min="0"
                        defaultValue={mine?.predicted_away_score ?? ''}
                        required
                      />

                      <button>Save Prediction</button>
                    </form>
                  )}
                </article>
              );
            })}
          </section>
        </>
      )}

      {tab === 'allPredictions' && (
        <>
          <section className="card">
            <h2>All Predictions</h2>
            <p>
              View final predictions and match predictions submitted by all members.
            </p>
          </section>

          <section className="card">
            <h3>Final Predictions</h3>

            {tournamentPredictions.length === 0 ? (
              <p>No final predictions submitted yet.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Winner</th>
                    <th>Finalist 1</th>
                    <th>Finalist 2</th>
                  </tr>
                </thead>

                <tbody>
                  {tournamentPredictions.map((prediction) => (
                    <tr key={prediction.id}>
                      <td>
                        {memberNameById.get(prediction.member_id) ||
                          prediction.member_id.slice(0, 8)}
                      </td>
                      <td>{prediction.winner}</td>
                      <td>{prediction.finalist_one}</td>
                      <td>{prediction.finalist_two}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="card">
            <h3>Match Predictions</h3>

            {predictions.length === 0 ? (
              <p>No match predictions submitted yet.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Match</th>
                    <th>Prediction</th>
                    <th>Points</th>
                  </tr>
                </thead>

                <tbody>
                  {predictions.map((prediction) => (
                    <tr key={prediction.id}>
                      <td>
                        {memberNameById.get(prediction.member_id) ||
                          prediction.member_id.slice(0, 8)}
                      </td>
                      <td>
                        {prediction.home_team} vs {prediction.away_team}
                      </td>
                      <td>
                        {prediction.predicted_home_score} -{' '}
                        {prediction.predicted_away_score}
                      </td>
                      <td>{prediction.points ?? '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}

      {tab === 'leaderboard' && (
        <section className="card">
          <div className="leader-title">
            <h2>Leaderboard</h2>

            <button className="secondary" onClick={recalculatePoints}>
              Recalculate Points
            </button>
          </div>

          <table>
            <thead>
              <tr>
                <th>Rank</th>
                <th>Member</th>
                <th>Match Points</th>
              </tr>
            </thead>

            <tbody>
              {leaderboard.map((row, index) => (
                <tr key={row.memberId}>
                  <td>{index + 1}</td>
                  <td>
                    {memberNameById.get(row.memberId) || row.memberId.slice(0, 8)}
                  </td>
                  <td>{row.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
