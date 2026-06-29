# World Cup Predictor

A lightweight prediction league for friends.

Features:
- Friend name login, no password
- One-time tournament prediction: winner + two finalists
- Daily match score predictions
- Prediction lock: 10 minutes before kickoff
- Fixtures pulled from a free configurable JSON endpoint
- Result checking and points calculation
- Leaderboard

## Free hosting

Recommended:
- Frontend: Vercel or Netlify free tier
- Database: Supabase free tier
- Fixtures: `VITE_FIXTURES_URL` from a free JSON fixtures endpoint

## Setup

1. Create a Supabase project.
2. Open Supabase SQL Editor and run `supabase-schema.sql`.
3. Copy `.env.example` to `.env` and fill:

```bash
VITE_SUPABASE_URL=...
VITE_SUPABASE_ANON_KEY=...
VITE_LEAGUE_CODE=friends2026
VITE_FIXTURES_URL=https://www.thestatsapi.com/world-cup/data/fixtures.json
```

4. Install and run:

```bash
npm install
npm run dev
```

5. Deploy to Vercel:

```bash
npm run build
```

Then import the project in Vercel and add the same env variables.

## Notes

This is built for a private friends league. The Supabase policies are intentionally simple and permissive for easy setup. Do not use this as-is for a public/high-stakes application.

## Scoring

Match prediction:
- Exact score: 10 points
- Correct result and goal difference: 7 points
- Correct result only: 5 points
- Close score where both team scores are within 1: 2 points
- Wrong: 0 points

Tournament prediction:
- Correct winner: 30 points
- Both finalists correct: 25 points
- One finalist correct: 10 points
