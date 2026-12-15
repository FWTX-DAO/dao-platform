CREATE SCHEMA IF NOT EXISTS talent;

CREATE TABLE IF NOT EXISTS talent.profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  full_name text NOT NULL,
  email text NOT NULL,
  phone text,
  location text NOT NULL,
  current_work text NOT NULL,
  skills text[] NOT NULL DEFAULT '{}',
  opportunity_interests text[] NOT NULL DEFAULT '{}',
  work_preferences text[] NOT NULL DEFAULT '{}',
  linkedin_url text,
  github_url text,
  x_url text,
  instagram_url text,
  portfolio_url text,
  other_social_urls text[] NOT NULL DEFAULT '{}',
  what_do_you_want_to_build text NOT NULL,
  where_do_you_see_yourself_in_25_years text NOT NULL,
  anything_else text,
  consented_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'verified'
    CHECK (status IN ('verified', 'archived')),
  source text NOT NULL DEFAULT 'talent-web-form'
);

CREATE UNIQUE INDEX IF NOT EXISTS talent_profiles_email_unique
  ON talent.profiles ((lower(email)));

CREATE INDEX IF NOT EXISTS talent_profiles_status_created_idx
  ON talent.profiles (status, created_at DESC);
