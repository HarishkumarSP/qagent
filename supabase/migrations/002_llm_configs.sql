-- AI provider settings, chosen on the "AI model" page. Safe to run more than once.
-- API keys live only in Vault (secret name qagent_llm_<provider>). The browser can save a key but never read it.

create table if not exists public.llm_configs (
  provider       text primary key check (provider in ('anthropic','openai','xai','groq','gemini','openrouter','custom')),
  model          text not null default '',
  base_url       text,                              -- only for 'custom'
  has_key        boolean not null default false,
  is_active      boolean not null default false,
  models         text[] not null default '{}',      -- model ids offered by the provider
  check_status   text not null default 'idle' check (check_status in ('idle','queued','running','ok','failed')),
  check_message  text,
  updated_at     timestamptz not null default now()
);
create unique index if not exists llm_configs_one_active on public.llm_configs (is_active) where is_active;

alter table public.llm_configs enable row level security;
revoke all on public.llm_configs from public, anon, authenticated;
grant select on public.llm_configs to authenticated;          -- changes go through the functions below
grant select, insert, update, delete on public.llm_configs to service_role;
drop policy if exists "authenticated read llm_configs" on public.llm_configs;
create policy "authenticated read llm_configs" on public.llm_configs for select to authenticated using (true);

-- Saves the settings and asks the runner to test them. An empty key keeps the saved one.
create or replace function public.save_llm_config(p_provider text, p_model text, p_base_url text default null, p_api_key text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name   text := 'qagent_llm_' || p_provider;
  v_secret uuid;
  v_old    public.llm_configs;
  v_key    text := nullif(btrim(coalesce(p_api_key, '')), '');
  v_url    text := nullif(btrim(coalesce(p_base_url, '')), '');
begin
  select * into v_old from public.llm_configs where provider = p_provider;
  select id into v_secret from vault.secrets where name = v_name;

  if v_key is not null then
    if v_secret is null then
      perform vault.create_secret(v_key, v_name, 'qagent AI provider key');
    else
      perform vault.update_secret(v_secret, v_key);
    end if;
  elsif v_secret is not null and v_old.base_url is distinct from v_url then
    -- A saved key must never be sent to a different address.
    delete from vault.secrets where id = v_secret;
    v_secret := null;
  end if;

  insert into public.llm_configs (provider, model, base_url, has_key, check_status)
  values (p_provider, btrim(coalesce(p_model, '')), v_url, v_key is not null or v_secret is not null, 'queued')
  on conflict (provider) do update
    set model = excluded.model, base_url = excluded.base_url, has_key = excluded.has_key,
        check_status = 'queued', check_message = null, updated_at = now();
end;
$$;

-- Makes one provider the active one. Null = none, so the runner uses ANTHROPIC_API_KEY from its .env.
create or replace function public.activate_llm_config(p_provider text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.llm_configs set is_active = false where is_active;
  if p_provider is not null then
    update public.llm_configs set is_active = true where provider = p_provider and check_status = 'ok';
    if not found then
      raise exception 'Test this provider successfully before using it';
    end if;
  end if;
end;
$$;

create or replace function public.remove_llm_config(p_provider text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from vault.secrets where name = 'qagent_llm_' || p_provider;
  delete from public.llm_configs where provider = p_provider;
end;
$$;

create or replace function public.get_llm_key(p_provider text)
returns text
language sql
security definer
set search_path = ''
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'qagent_llm_' || p_provider;
$$;

revoke all on function public.save_llm_config(text, text, text, text) from public, anon;
revoke all on function public.activate_llm_config(text) from public, anon;
revoke all on function public.remove_llm_config(text) from public, anon;
revoke all on function public.get_llm_key(text) from public, anon, authenticated;
grant execute on function public.save_llm_config(text, text, text, text) to authenticated, service_role;
grant execute on function public.activate_llm_config(text) to authenticated, service_role;
grant execute on function public.remove_llm_config(text) to authenticated, service_role;
grant execute on function public.get_llm_key(text) to service_role;

notify pgrst, 'reload schema';
