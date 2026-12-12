PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('TECHNICAL_INTERVIEWER', 'HIRING_MANAGER', 'TALENT_RECRUITER')),
  title TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS job_openings (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  department TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS job_opening_members (
  id TEXT PRIMARY KEY,
  job_opening_id TEXT NOT NULL REFERENCES job_openings(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  member_role TEXT NOT NULL CHECK (member_role IN ('INTERVIEWER', 'HIRING_MANAGER', 'RECRUITER')),
  UNIQUE (job_opening_id, user_id)
);

CREATE TABLE IF NOT EXISTS rubric_criteria (
  id TEXT PRIMARY KEY,
  job_opening_id TEXT NOT NULL REFERENCES job_openings(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  weight REAL NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  anchors_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS candidates (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  resume_url TEXT NOT NULL,
  resume_text TEXT NOT NULL DEFAULT '',
  job_opening_id TEXT NOT NULL REFERENCES job_openings(id),
  stage TEXT NOT NULL DEFAULT 'APPLIED' CHECK (
    stage IN ('APPLIED', 'TECH_SCREEN', 'SYSTEM_DESIGN', 'MANAGER_ROUND', 'OFFER_EXTENDED', 'REJECTED')
  ),
  stage_updated_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stage_history (
  id TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
  from_stage TEXT,
  to_stage TEXT NOT NULL,
  entered_at TEXT NOT NULL,
  exited_at TEXT
);

CREATE TABLE IF NOT EXISTS interviews (
  id TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
  interviewer TEXT NOT NULL,
  interviewer_id TEXT REFERENCES users(id),
  round_name TEXT NOT NULL,
  scheduled_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scorecards (
  id TEXT PRIMARY KEY,
  interview_id TEXT NOT NULL UNIQUE REFERENCES interviews(id) ON DELETE CASCADE,
  overall_score REAL NOT NULL,
  recommendation TEXT NOT NULL CHECK (
    recommendation IN ('STRONG_HIRE', 'LEAN_HIRE', 'LEAN_NO_HIRE', 'STRONG_NO_HIRE')
  ),
  notes TEXT NOT NULL,
  strengths TEXT NOT NULL DEFAULT '',
  weaknesses TEXT NOT NULL DEFAULT '',
  submitted_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS score_ratings (
  id TEXT PRIMARY KEY,
  scorecard_id TEXT NOT NULL REFERENCES scorecards(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5)
);
