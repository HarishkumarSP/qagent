-- QAgent: initial schema (CLAUDE.md §5).
-- Apply by pasting the whole file into the Supabase SQL editor and clicking Run.
-- Safe to re-run: tables use IF NOT EXISTS, policies are dropped and recreated.

create extension if not exists pgcrypto;
create extension if not exists supabase_vault with schema vault;

-- ===================================================================== tables

create table if not exists public.projects (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  slug             text not null unique,
  base_url         text not null,
  login_url        text not null,
  login_user       text not null,
  secret_id        uuid,                      -- Vault secret id; the password itself is never stored here
  requirements_md  text not null default '',
  allowed_paths    text[] not null default '{}',
  blocked_words    text[] not null default '{Delete}',
  jira_auto_create boolean not null default false,
  status           text not null default 'new',
  created_at       timestamptz not null default now()
);

create table if not exists public.jobs (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  type        text not null check (type in ('preflight','explore','plan','generate','run','send_ticket')),
  payload     jsonb not null default '{}'::jsonb,
  status      text not null default 'queued' check (status in ('queued','running','done','failed')),
  error       text,
  created_at  timestamptz not null default now(),
  started_at  timestamptz,
  finished_at timestamptz
);
create index if not exists jobs_status_created_idx on public.jobs (status, created_at);
create index if not exists jobs_project_idx on public.jobs (project_id, created_at desc);

create table if not exists public.agent_events (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  job_id     uuid references public.jobs(id) on delete set null,
  agent      text not null,
  level      text not null default 'info' check (level in ('info','warn','error','success')),
  message    text not null,
  data       jsonb,
  created_at timestamptz not null default now()
);
create index if not exists agent_events_project_idx on public.agent_events (project_id, created_at);

create table if not exists public.requirements (
  id                 uuid primary key default gen_random_uuid(),
  project_id         uuid not null references public.projects(id) on delete cascade,
  code               text not null,          -- R1, R2, ...
  title              text not null,
  expected_behaviour text not null default '',
  found              boolean,                -- null until explored
  notes              text,
  unique (project_id, code)
);

create table if not exists public.app_maps (
  project_id uuid primary key references public.projects(id) on delete cascade,
  screens    jsonb not null default '[]'::jsonb,
  journeys   jsonb not null default '[]'::jsonb,
  api_calls  jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.scenarios (
  id               uuid primary key default gen_random_uuid(),
  project_id       uuid not null references public.projects(id) on delete cascade,
  requirement_code text not null,
  journey          text not null,
  type             text not null check (type in ('positive','negative','edge')),
  title            text not null,
  steps            jsonb not null default '[]'::jsonb,
  expected         text not null default '',
  test_data        jsonb not null default '{}'::jsonb,
  status           text not null default 'draft' check (status in ('draft','approved','rejected')),
  review_comment   text,
  created_at       timestamptz not null default now()
);
create index if not exists scenarios_project_idx on public.scenarios (project_id);

create table if not exists public.scripts (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  scenario_id uuid references public.scenarios(id) on delete set null,
  kind        text not null check (kind in ('ui','api')),
  file_path   text not null,
  code        text not null default '',
  branch      text,
  created_at  timestamptz not null default now()
);
create index if not exists scripts_project_idx on public.scripts (project_id);

create table if not exists public.runs (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  status      text not null default 'running',
  started_at  timestamptz default now(),
  finished_at timestamptz,
  summary     jsonb                           -- {passed, failed, total}
);
create index if not exists runs_project_idx on public.runs (project_id, started_at desc);

create table if not exists public.results (
  id             uuid primary key default gen_random_uuid(),
  run_id         uuid not null references public.runs(id) on delete cascade,
  scenario_id    uuid references public.scenarios(id) on delete set null,
  kind           text not null check (kind in ('ui','api')),
  status         text not null check (status in ('passed','failed','skipped')),
  duration_ms    integer,
  error_message  text,
  correlation_id text,
  evidence       jsonb not null default '{}'::jsonb, -- storage paths: evidence/<run_id>/<result_id>/<file>
  created_at     timestamptz not null default now()
);
create index if not exists results_run_idx on public.results (run_id);

create table if not exists public.failures (
  id              uuid primary key default gen_random_uuid(),
  result_id       uuid not null references public.results(id) on delete cascade,
  run_id          uuid not null references public.runs(id) on delete cascade,
  scenario_id     uuid references public.scenarios(id) on delete set null,
  category        text not null check (category in ('backend_defect','frontend_defect','script_issue','environment_issue','test_data_issue')),
  explanation     text not null default '',
  confidence      numeric not null default 0 check (confidence >= 0 and confidence <= 1),
  evidence_quotes jsonb not null default '[]'::jsonb,
  needs_review    boolean not null default false, -- runner sets true when confidence < 0.6
  created_at      timestamptz not null default now()
);
create index if not exists failures_run_idx on public.failures (run_id);

create table if not exists public.tickets (
  id          uuid primary key default gen_random_uuid(),
  failure_id  uuid not null references public.failures(id) on delete cascade,
  fingerprint text not null,
  jira_key    text,
  status      text not null default 'draft' check (status in ('draft','created','commented')),
  payload     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists tickets_fingerprint_idx on public.tickets (fingerprint);

-- ===================================================================== grants + RLS
-- Single-team prototype: any signed-in user has full access. anon gets nothing.
-- The runner uses the service role, which bypasses RLS.

grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
revoke all on all tables in schema public from anon;

do $$
declare t text;
begin
  foreach t in array array['projects','jobs','agent_events','requirements','app_maps','scenarios',
                           'scripts','runs','results','failures','tickets']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "authenticated full access" on public.%I', t);
    execute format('create policy "authenticated full access" on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;

-- ===================================================================== Realtime

do $$
declare t text;
begin
  foreach t in array array['agent_events','jobs','scenarios','results','failures','tickets']
  loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ===================================================================== Storage: evidence bucket (private)

insert into storage.buckets (id, name, public)
values ('evidence', 'evidence', false)
on conflict (id) do nothing;

drop policy if exists "authenticated read evidence" on storage.objects;
create policy "authenticated read evidence" on storage.objects
  for select to authenticated using (bucket_id = 'evidence');

-- ===================================================================== Vault RPCs
-- Passwords live only in Vault. The browser stores one via create_project_secret and keeps the uuid.
-- Only the service role (runner) can read a password back.

create or replace function public.create_project_secret(secret text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if secret is null or length(secret) = 0 then
    raise exception 'secret must not be empty';
  end if;
  return vault.create_secret(secret, null, 'qagent project login password');
end;
$$;

revoke all on function public.create_project_secret(text) from public, anon;
grant execute on function public.create_project_secret(text) to authenticated, service_role;

create or replace function public.get_project_secret(p_project_id uuid)
returns text
language sql
security definer
set search_path = ''
as $$
  select ds.decrypted_secret
  from public.projects p
  join vault.decrypted_secrets ds on ds.id = p.secret_id
  where p.id = p_project_id;
$$;

revoke all on function public.get_project_secret(uuid) from public, anon, authenticated;
grant execute on function public.get_project_secret(uuid) to service_role;
