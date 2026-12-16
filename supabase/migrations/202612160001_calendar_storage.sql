-- Apply once in the Supabase SQL editor or with the Supabase migration CLI.
-- User-visible records are isolated with RLS. Provider tokens and mappings are
-- service-role only and must never be queried with a browser client.

create table if not exists public.planner_states (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 0 check (revision >= 0),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.planner_states enable row level security;
revoke all on public.planner_states from public, anon, authenticated;
grant select on public.planner_states to authenticated;
grant all on public.planner_states to service_role;
drop policy if exists "Read own calendar" on public.planner_states;
create policy "Read own calendar" on public.planner_states
  for select to authenticated using ((select auth.uid()) = user_id);

create or replace function public.save_planner_state(expected_revision bigint, data jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  owner_id uuid := auth.uid();
  new_data alias for $2;
  new_revision bigint;
  current_revision bigint;
begin
  if owner_id is null then
    raise exception 'Sign in to save your calendar' using errcode = '28000';
  end if;
  if expected_revision is null or expected_revision < 0 then
    raise exception 'Invalid expected revision' using errcode = '22023';
  end if;
  if new_data is null or jsonb_typeof(new_data) <> 'object' or octet_length(new_data::text) > 2097152 then
    raise exception 'Calendar state must be a JSON object smaller than 2 MB' using errcode = '22023';
  end if;

  update public.planner_states as state
    set data = new_data, revision = state.revision + 1, updated_at = now()
    where state.user_id = owner_id and state.revision = expected_revision
    returning state.revision into new_revision;
  if found then
    return jsonb_build_object('ok', true, 'conflict', false, 'revision', new_revision);
  end if;

  if expected_revision = 0 then
    insert into public.planner_states(user_id, revision, data)
      values (owner_id, 1, new_data)
      on conflict (user_id) do nothing
      returning revision into new_revision;
    if found then
      return jsonb_build_object('ok', true, 'conflict', false, 'revision', new_revision);
    end if;
  end if;

  select state.revision into current_revision from public.planner_states as state where state.user_id = owner_id;
  return jsonb_build_object('ok', false, 'conflict', true, 'revision', coalesce(current_revision, 0));
end;
$$;
revoke all on function public.save_planner_state(bigint, jsonb) from public, anon;
grant execute on function public.save_planner_state(bigint, jsonb) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('planner-photos', 'planner-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Read own planner photos" on storage.objects;
create policy "Read own planner photos" on storage.objects
  for select to authenticated using (bucket_id = 'planner-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Upload own planner photos" on storage.objects;
create policy "Upload own planner photos" on storage.objects
  for insert to authenticated with check (bucket_id = 'planner-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Update own planner photos" on storage.objects;
create policy "Update own planner photos" on storage.objects
  for update to authenticated
  using (bucket_id = 'planner-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'planner-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Delete own planner photos" on storage.objects;
create policy "Delete own planner photos" on storage.objects
  for delete to authenticated using (bucket_id = 'planner-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create table if not exists public.provider_connections (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('notion', 'pinterest')),
  token_ciphertext text not null,
  token_version integer not null default 1 check (token_version > 0),
  needs_reconnect boolean not null default false,
  refresh_lock_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, provider)
);
alter table public.provider_connections enable row level security;
revoke all on public.provider_connections from public, anon, authenticated;
grant all on public.provider_connections to service_role;

create table if not exists public.notion_occurrence_links (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null default 'notion' check (provider = 'notion'),
  page_id uuid not null,
  data_source_id uuid not null,
  checkbox_property_id text not null,
  date_property_id text not null,
  occurrence_date date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, page_id),
  foreign key (user_id, provider) references public.provider_connections(user_id, provider) on delete cascade
);
alter table public.notion_occurrence_links enable row level security;
revoke all on public.notion_occurrence_links from public, anon, authenticated;
grant all on public.notion_occurrence_links to service_role;

create or replace function public.save_provider_connection(p_user_id uuid, p_provider text, p_token_ciphertext text)
returns void
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  insert into public.provider_connections as current_connection(user_id, provider, token_ciphertext)
  values (p_user_id, p_provider, p_token_ciphertext)
  on conflict (user_id, provider) do update
    set token_ciphertext = excluded.token_ciphertext,
        token_version = current_connection.token_version + 1,
        needs_reconnect = false, refresh_lock_until = null, updated_at = now();
  if p_provider = 'notion' then
    delete from public.notion_occurrence_links where user_id = p_user_id;
  end if;
end;
$$;
revoke all on function public.save_provider_connection(uuid, text, text) from public, anon, authenticated;
grant execute on function public.save_provider_connection(uuid, text, text) to service_role;

create or replace function public.claim_provider_refresh(p_user_id uuid, p_provider text, p_token_version integer)
returns boolean
language sql
set search_path = pg_catalog, public
as $$
  with claimed as (
    update public.provider_connections
      set refresh_lock_until = now() + interval '30 seconds'
      where user_id = p_user_id and provider = p_provider and token_version = p_token_version
        and (refresh_lock_until is null or refresh_lock_until < now())
      returning 1
  )
  select exists(select 1 from claimed);
$$;
revoke all on function public.claim_provider_refresh(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.claim_provider_refresh(uuid, text, integer) to service_role;
