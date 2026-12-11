alter table public.student_accounts
  add column if not exists banned_at timestamptz;
