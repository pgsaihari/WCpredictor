create extension if not exists "uuid-ossp";

create table if not exists members (
  id uuid primary key default uuid_generate_v4(),
  league_code text not null,
  display_name text not null,
  created_at timestamptz default now(),
  unique (league_code, display_name)
);

create table if not exists tournament_predictions (
  id uuid primary key default uuid_generate_v4(),
  league_code text not null,
  member_id uuid references members(id) on delete cascade,
  winner text not null,
  finalist_one text not null,
  finalist_two text not null,
  points int default 0,
  locked boolean default true,
  created_at timestamptz default now(),
  unique (league_code, member_id)
);

create table if not exists match_predictions (
  id uuid primary key default uuid_generate_v4(),
  league_code text not null,
  member_id uuid references members(id) on delete cascade,
  match_id text not null,
  home_team text not null,
  away_team text not null,
  predicted_home_score int not null,
  predicted_away_score int not null,
  points int default null,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique (league_code, member_id, match_id)
);

alter table members enable row level security;
alter table tournament_predictions enable row level security;
alter table match_predictions enable row level security;

create policy "members read" on members for select using (true);
create policy "members insert" on members for insert with check (true);
create policy "members update" on members for update using (true);

create policy "tournament read" on tournament_predictions for select using (true);
create policy "tournament insert" on tournament_predictions for insert with check (true);
create policy "tournament update" on tournament_predictions for update using (true);

create policy "match read" on match_predictions for select using (true);
create policy "match insert" on match_predictions for insert with check (true);
create policy "match update" on match_predictions for update using (true);
