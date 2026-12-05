-- Tabelas normalizadas para sync incremental (reduz dependência de profiles.full_data JSONB)
-- Execute no SQL Editor do Supabase. O app detecta automaticamente quando disponíveis e faz fallback gracioso antes disso.

create table if not exists public.fsrs_review_records (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  review_id text not null,
  payload jsonb not null default '{}'::jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (user_id, review_id)
);

create index if not exists idx_fsrs_review_records_user_updated
  on public.fsrs_review_records (user_id, updated_at desc);

alter table public.fsrs_review_records enable row level security;

drop policy if exists "Users read own fsrs_review_records" on public.fsrs_review_records;
create policy "Users read own fsrs_review_records"
  on public.fsrs_review_records for select
  using (auth.uid() = user_id);

drop policy if exists "Users insert own fsrs_review_records" on public.fsrs_review_records;
create policy "Users insert own fsrs_review_records"
  on public.fsrs_review_records for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users update own fsrs_review_records" on public.fsrs_review_records;
create policy "Users update own fsrs_review_records"
  on public.fsrs_review_records for update
  using (auth.uid() = user_id);

drop policy if exists "Users delete own fsrs_review_records" on public.fsrs_review_records;
create policy "Users delete own fsrs_review_records"
  on public.fsrs_review_records for delete
  using (auth.uid() = user_id);

-- Simulados
create table if not exists public.simulado_records (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  simulado_id text not null,
  payload jsonb not null default '{}'::jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (user_id, simulado_id)
);

create index if not exists idx_simulado_records_user_updated
  on public.simulado_records (user_id, updated_at desc);

alter table public.simulado_records enable row level security;

drop policy if exists "Users read own simulado_records" on public.simulado_records;
create policy "Users read own simulado_records"
  on public.simulado_records for select
  using (auth.uid() = user_id);

drop policy if exists "Users insert own simulado_records" on public.simulado_records;
create policy "Users insert own simulado_records"
  on public.simulado_records for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users update own simulado_records" on public.simulado_records;
create policy "Users update own simulado_records"
  on public.simulado_records for update
  using (auth.uid() = user_id);

drop policy if exists "Users delete own simulado_records" on public.simulado_records;
create policy "Users delete own simulado_records"
  on public.simulado_records for delete
  using (auth.uid() = user_id);

-- Histórico diário de estudo e revisões
create table if not exists public.study_activity_days (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  study_date text not null,
  minutes integer not null default 0,
  review_total integer not null default 0,
  review_correct integer not null default 0,
  updated_at timestamptz not null default now(),
  unique (user_id, study_date)
);

create index if not exists idx_study_activity_days_user_updated
  on public.study_activity_days (user_id, updated_at desc);

alter table public.study_activity_days enable row level security;

drop policy if exists "Users read own study_activity_days" on public.study_activity_days;
create policy "Users read own study_activity_days"
  on public.study_activity_days for select
  using (auth.uid() = user_id);

drop policy if exists "Users insert own study_activity_days" on public.study_activity_days;
create policy "Users insert own study_activity_days"
  on public.study_activity_days for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users update own study_activity_days" on public.study_activity_days;
create policy "Users update own study_activity_days"
  on public.study_activity_days for update
  using (auth.uid() = user_id);

drop policy if exists "Users delete own study_activity_days" on public.study_activity_days;
create policy "Users delete own study_activity_days"
  on public.study_activity_days for delete
  using (auth.uid() = user_id);

-- Remove public.profiles do supabase_realtime para proteger Egress na origem
do $$
begin
  if exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'profiles'
  ) then
    alter publication supabase_realtime drop table public.profiles;
  end if;
exception when others then
  null;
end $$;
