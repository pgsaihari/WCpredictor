function resultOf(home, away) {
  if (home > away) return 'HOME';
  if (away > home) return 'AWAY';
  return 'DRAW';
}

function calculateMatchPoints(prediction, match) {
  const ph = Number(prediction.predicted_home_score);
  const pa = Number(prediction.predicted_away_score);
  const ah = Number(match.home_score);
  const aa = Number(match.away_score);

  if (Number.isNaN(ah) || Number.isNaN(aa)) return null;
  if (ph === ah && pa === aa) return 10;

  const predictedResult = resultOf(ph, pa);
  const actualResult = resultOf(ah, aa);
  const predictedDiff = ph - pa;
  const actualDiff = ah - aa;

  if (predictedResult === actualResult && predictedDiff === actualDiff) return 7;
  if (predictedResult === actualResult) return 5;

  if (Math.abs(ph - ah) <= 1 && Math.abs(pa - aa) <= 1) return 2;
  return 0;
}

module.exports = { calculateMatchPoints };
