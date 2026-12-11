create extension if not exists pgcrypto;

create table if not exists public.student_accounts (
  id uuid primary key,
  name text not null,
  email text not null unique,
  password_salt text not null,
  password_hash text not null,
  age integer not null check (age between 5 and 120),
  guardian_email text,
  banned_at timestamptz,
  created_at timestamptz not null default now(),
  policy_accepted_at timestamptz not null
);

create table if not exists public.courses (
  id uuid primary key,
  title text not null,
  category text not null check (category in ('college', 'school', 'kindergartens')),
  thumbnail_path text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.course_lessons (
  id uuid primary key,
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  video_path text not null,
  position integer not null check (position > 0),
  created_at timestamptz not null default now(),
  unique (course_id, position)
);

create table if not exists public.course_codes (
  code_hash text primary key,
  course_id uuid not null references public.courses(id) on delete cascade,
  used_by uuid,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists course_codes_course_idx on public.course_codes(course_id);
create index if not exists course_lessons_course_position_idx on public.course_lessons(course_id, position);

create table if not exists public.course_entitlements (
  user_id uuid not null references public.student_accounts(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, course_id)
);

create table if not exists public.pending_registrations (
  ticket_hash text primary key,
  name text not null,
  email text not null,
  password_salt text not null,
  password_hash text not null,
  created_at timestamptz not null,
  policy_accepted_at timestamptz not null,
  expires_at timestamptz not null
);

create index if not exists pending_registrations_expiry_idx on public.pending_registrations(expires_at);

create table if not exists public.auth_rate_limits (
  key_hash text primary key,
  window_started_at timestamptz not null,
  attempts integer not null
);

alter table public.student_accounts enable row level security;
alter table public.courses enable row level security;
alter table public.course_lessons enable row level security;
alter table public.course_codes enable row level security;
alter table public.course_entitlements enable row level security;
alter table public.pending_registrations enable row level security;
alter table public.auth_rate_limits enable row level security;

create or replace function public.consume_auth_attempt(p_key text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  current_attempts integer;
begin
  insert into public.auth_rate_limits (key_hash, window_started_at, attempts)
  values (p_key, now(), 1)
  on conflict (key_hash) do update set
    attempts = case
      when public.auth_rate_limits.window_started_at <= now() - interval '15 minutes' then 1
      else public.auth_rate_limits.attempts + 1
    end,
    window_started_at = case
      when public.auth_rate_limits.window_started_at <= now() - interval '15 minutes' then now()
      else public.auth_rate_limits.window_started_at
    end
  returning attempts into current_attempts;
  return current_attempts <= 12;
end;
$$;

create or replace function public.redeem_course_code(p_code_hash text, p_course_id uuid, p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  code_used_by uuid;
  code_course_id uuid;
begin
  if exists (
    select 1 from public.course_entitlements
    where user_id = p_user_id and course_id = p_course_id
  ) then
    return 'already';
  end if;

  select used_by, course_id into code_used_by, code_course_id
  from public.course_codes
  where code_hash = p_code_hash
  for update;

  if not found or code_course_id <> p_course_id then
    return 'invalid';
  end if;
  if code_used_by is not null then
    return 'used';
  end if;

  update public.course_codes
  set used_by = p_user_id, used_at = now()
  where code_hash = p_code_hash;

  insert into public.course_entitlements (user_id, course_id)
  values (p_user_id, p_course_id)
  on conflict (user_id, course_id) do nothing;

  return 'unlocked';
end;
$$;

revoke all on function public.consume_auth_attempt(text) from public, anon, authenticated;
revoke all on function public.redeem_course_code(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.consume_auth_attempt(text) to service_role;
grant execute on function public.redeem_course_code(text, uuid, uuid) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('course-covers', 'course-covers', true, 8388608, array['image/jpeg', 'image/png', 'image/webp']),
  ('lesson-videos', 'lesson-videos', false, 1073741824, array['video/mp4'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
