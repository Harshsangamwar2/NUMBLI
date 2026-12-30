-- NUMBLI PostgreSQL Schema (Neon)
-- Repeatable & idempotent migration

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Users
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  google_sub TEXT UNIQUE,
  email TEXT UNIQUE NOT NULL,
  username TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  country_code CHAR(2) NOT NULL DEFAULT 'IN',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_users_username_lower ON users (LOWER(username));
CREATE INDEX IF NOT EXISTS idx_users_country ON users (country_code);

-- 2. User profiles & settings
CREATE TABLE IF NOT EXISTS user_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  bio TEXT DEFAULT '',
  theme TEXT NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light')),
  daily_goal_xp INT NOT NULL DEFAULT 50 CHECK (daily_goal_xp BETWEEN 10 AND 1000),
  total_xp INT NOT NULL DEFAULT 0 CHECK (total_xp >= 0),
  weekly_xp INT NOT NULL DEFAULT 0 CHECK (weekly_xp >= 0),
  weekly_reset_at TIMESTAMPTZ NOT NULL DEFAULT date_trunc('week', NOW()),
  league TEXT NOT NULL DEFAULT 'Bronze' CHECK (league IN ('Bronze','Silver','Gold','Platinum','Diamond','Master')),
  total_questions INT NOT NULL DEFAULT 0,
  total_correct INT NOT NULL DEFAULT 0,
  total_study_seconds INT NOT NULL DEFAULT 0,
  best_compete_score INT NOT NULL DEFAULT 0,
  best_compete_accuracy NUMERIC(5,2) NOT NULL DEFAULT 0,
  profile_public BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_profiles_total_xp ON user_profiles (total_xp DESC);
CREATE INDEX IF NOT EXISTS idx_profiles_weekly_xp ON user_profiles (weekly_xp DESC);

-- 3. Subjects
CREATE TABLE IF NOT EXISTS subjects (
  id SERIAL PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  description TEXT NOT NULL,
  accent_color TEXT NOT NULL,
  icon_name TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0
);

-- 4. Topics
CREATE TABLE IF NOT EXISTS topics (
  id SERIAL PRIMARY KEY,
  subject_id INT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  UNIQUE(subject_id, slug)
);

-- 5. Curated Questions (separate from user progress)
CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  subject_id INT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  topic_id INT REFERENCES topics(id) ON DELETE SET NULL,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy','medium','hard')),
  format TEXT NOT NULL CHECK (format IN ('mcq','numerical','true_false','matching')),
  prompt TEXT NOT NULL,
  correct_option_id TEXT,
  correct_numeric NUMERIC,
  numeric_tolerance NUMERIC DEFAULT 0.01,
  correct_boolean BOOLEAN,
  correct_pairs JSONB,
  match_left JSONB,
  match_right JSONB,
  hint TEXT,
  explanation TEXT NOT NULL,
  xp_reward INT NOT NULL DEFAULT 10,
  is_verified BOOLEAN NOT NULL DEFAULT TRUE,
  source TEXT NOT NULL DEFAULT 'curated',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_questions_subject_diff ON questions (subject_id, difficulty);

-- 6. Answer options
CREATE TABLE IF NOT EXISTS answer_options (
  id BIGSERIAL PRIMARY KEY,
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  option_key TEXT NOT NULL,
  option_text TEXT NOT NULL,
  is_correct BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE(question_id, option_key)
);

-- 7. Learning sessions
CREATE TABLE IF NOT EXISTS learning_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_slug TEXT NOT NULL,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy','medium','hard')),
  mode TEXT NOT NULL DEFAULT 'practice' CHECK (mode IN ('practice','daily','review','compete')),
  question_count INT NOT NULL DEFAULT 0,
  correct_count INT NOT NULL DEFAULT 0,
  xp_earned INT NOT NULL DEFAULT 0,
  duration_seconds INT NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_started ON learning_sessions (user_id, started_at DESC);

-- 8. User answers
CREATE TABLE IF NOT EXISTS user_answers (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id UUID REFERENCES learning_sessions(id) ON DELETE SET NULL,
  question_id TEXT NOT NULL,
  subject_slug TEXT NOT NULL,
  topic TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  format TEXT NOT NULL,
  user_response TEXT NOT NULL,
  is_correct BOOLEAN NOT NULL,
  response_time_ms INT NOT NULL DEFAULT 0,
  xp_awarded INT NOT NULL DEFAULT 0,
  answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_answers_user_time ON user_answers (user_id, answered_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_answers_user_subject ON user_answers (user_id, subject_slug, topic);

-- 9. XP transactions ledger
CREATE TABLE IF NOT EXISTS xp_transactions (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount INT NOT NULL,
  reason TEXT NOT NULL,
  subject_slug TEXT,
  ref_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_xp_tx_user_time ON xp_transactions (user_id, created_at DESC);

-- 10. Streaks
CREATE TABLE IF NOT EXISTS streaks (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  current_streak INT NOT NULL DEFAULT 0,
  longest_streak INT NOT NULL DEFAULT 0,
  last_activity_date DATE,
  streak_freeze_count INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Achievements catalog
CREATE TABLE IF NOT EXISTS achievements (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  icon TEXT NOT NULL,
  category TEXT NOT NULL,
  xp_req INT NOT NULL DEFAULT 0
);

-- 12. User achievements
CREATE TABLE IF NOT EXISTS user_achievements (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  achievement_code TEXT NOT NULL REFERENCES achievements(code) ON DELETE CASCADE,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, achievement_code)
);

-- 13. Daily missions
CREATE TABLE IF NOT EXISTS daily_missions (
  code TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  target INT NOT NULL,
  xp_reward INT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_daily_missions (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mission_code TEXT NOT NULL REFERENCES daily_missions(code) ON DELETE CASCADE,
  mission_date DATE NOT NULL,
  progress INT NOT NULL DEFAULT 0,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, mission_code, mission_date)
);

-- 14. Flashcards catalog
CREATE TABLE IF NOT EXISTS flashcards (
  id TEXT PRIMARY KEY,
  subject_id INT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  topic TEXT NOT NULL,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy','medium','hard')),
  front TEXT NOT NULL,
  back TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_flashcards_subject ON flashcards (subject_id, difficulty);

-- 15. Flashcard spaced repetition progress (SM-2)
CREATE TABLE IF NOT EXISTS flashcard_progress (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  flashcard_id TEXT NOT NULL REFERENCES flashcards(id) ON DELETE CASCADE,
  ease_factor NUMERIC(4,2) NOT NULL DEFAULT 2.50,
  interval_days INT NOT NULL DEFAULT 0,
  repetitions INT NOT NULL DEFAULT 0,
  lapses INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','learning','review','known')),
  due_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_reviewed_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, flashcard_id)
);
CREATE INDEX IF NOT EXISTS idx_flash_prog_due ON flashcard_progress (user_id, due_at ASC);

-- 16. Friend relationships
CREATE TABLE IF NOT EXISTS friendships (
  id BIGSERIAL PRIMARY KEY,
  requester_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','blocked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (requester_id <> addressee_id),
  UNIQUE (requester_id, addressee_id)
);
CREATE INDEX IF NOT EXISTS idx_friendships_addressee ON friendships (addressee_id, status);

-- 17. Real activity feed
CREATE TABLE IF NOT EXISTS activity_feed (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  xp_delta INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_activity_user_time ON activity_feed (user_id, created_at DESC);

-- 18. Competitions (future multiplayer-ready)
CREATE TABLE IF NOT EXISTS competitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mode TEXT NOT NULL DEFAULT 'blitz_60s' CHECK (mode IN ('blitz_60s','daily_challenge','duel')),
  subject_slug TEXT NOT NULL DEFAULT 'all',
  difficulty TEXT NOT NULL DEFAULT 'medium',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending','active','completed')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ends_at TIMESTAMPTZ
);

-- 19. Competition results (server-validated)
CREATE TABLE IF NOT EXISTS competition_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES competitions(id) ON DELETE SET NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_slug TEXT NOT NULL DEFAULT 'all',
  difficulty TEXT NOT NULL DEFAULT 'medium',
  attempted INT NOT NULL CHECK (attempted >= 0 AND attempted <= 120),
  correct INT NOT NULL CHECK (correct >= 0 AND correct <= attempted),
  accuracy NUMERIC(5,2) NOT NULL CHECK (accuracy >= 0 AND accuracy <= 100),
  avg_response_ms INT NOT NULL DEFAULT 0,
  score INT NOT NULL DEFAULT 0,
  xp_awarded INT NOT NULL DEFAULT 0,
  duration_seconds INT NOT NULL DEFAULT 60,
  nonce TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_comp_results_user ON competition_results (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comp_results_subject_score ON competition_results (subject_slug, score DESC);

-- 20. Leaderboard snapshots
CREATE TABLE IF NOT EXISTS leaderboard_snapshots (
  id BIGSERIAL PRIMARY KEY,
  period TEXT NOT NULL CHECK (period IN ('daily','weekly','all_time')),
  scope TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  xp INT NOT NULL,
  rank INT NOT NULL,
  snapshot_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 21. Device tokens (FCM multi-device web & Android)
CREATE TABLE IF NOT EXISTS device_tokens (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token TEXT UNIQUE NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('web','android','ios')),
  device_label TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_device_tokens_user ON device_tokens (user_id) WHERE is_active = TRUE;

-- 22. Notification preferences (5 default IST daily slots)
CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  quiet_hours_start TEXT NOT NULL DEFAULT '22:30',
  quiet_hours_end TEXT NOT NULL DEFAULT '07:00',
  slots JSONB NOT NULL DEFAULT '[
    {"id":"slot_0800","time":"08:00","label":"Daily learning reminder","enabled":true},
    {"id":"slot_1100","time":"11:00","label":"Quick brain challenge","enabled":true},
    {"id":"slot_1400","time":"14:00","label":"Practice reminder","enabled":true},
    {"id":"slot_1800","time":"18:00","label":"Daily challenge or competition","enabled":true},
    {"id":"slot_2100","time":"21:00","label":"Streak and daily progress reminder","enabled":true}
  ]'::jsonb,
  categories JSONB NOT NULL DEFAULT '{
    "learningReminders":true,
    "dailyChallenges":true,
    "streakReminders":true,
    "friendActivity":true,
    "leaderboardChanges":true,
    "achievements":true,
    "competitions":true,
    "progressSummaries":true
  }'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 23. Scheduled notifications (deduped per user/slot/local_date)
CREATE TABLE IF NOT EXISTS scheduled_notifications (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot_id TEXT NOT NULL,
  local_date DATE NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  target_url TEXT NOT NULL DEFAULT '/',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','skipped','failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ,
  UNIQUE (user_id, slot_id, local_date)
);

-- 24. Notification history
CREATE TABLE IF NOT EXISTS notification_history (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot_id TEXT,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  platform TEXT,
  delivery_status TEXT NOT NULL CHECK (delivery_status IN ('sent','failed','skipped_quiet','no_token','duplicate')),
  fcm_message_id TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notif_hist_user ON notification_history (user_id, created_at DESC);

-- 25. Lightweight DB-backed rate limiter
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  count INT NOT NULL DEFAULT 1,
  window_start TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
