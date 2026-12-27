create table if not exists public.app_user_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  username_normalized text not null unique,
  auth_email text not null unique,
  account_type text not null check (account_type in ('guest', 'permanent')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.app_user_accounts enable row level security;
revoke all on public.app_user_accounts from public, anon;
grant select, insert, update on public.app_user_accounts to authenticated;

drop policy if exists "Users can read their own account" on public.app_user_accounts;
create policy "Users can read their own account"
on public.app_user_accounts for select to authenticated
using (user_id = auth.uid());

drop policy if exists "Users can update their own account" on public.app_user_accounts;
create policy "Users can update their own account"
on public.app_user_accounts for update to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

create or replace function public.normalize_app_username(p_username text)
returns text
language sql
immutable
strict
set search_path = public, pg_temp
as $$
  select lower(regexp_replace(btrim(p_username), '\s+', '', 'g'));
$$;

revoke all on function public.normalize_app_username(text) from public;
grant execute on function public.normalize_app_username(text) to anon, authenticated;

create or replace function public.ensure_random_username()
returns text
language plpgsql
security definer
set search_path = public, pg_temp
set row_security = off
as $$
declare
  caller_id uuid := auth.uid();
  existing_username text;
  candidate text;
  suffix integer;
  adjective text[] := array['Gizemli','Mavi','Hizli','Gece','Cesur','Uslu','Parlak','Esrarli','Sakir','Yildizli'];
  noun text[] := array['Kurt','Kartal','Tilki','Panda','Kedi','Ayi','Tavsan','Penguen','Aslan','Kurbaga'];
begin
  if caller_id is null then
    raise exception 'Authentication is required.';
  end if;

  select a.username into existing_username
  from public.app_user_accounts a
  where a.user_id = caller_id
  limit 1;
  if existing_username is not null then
    return existing_username;
  end if;

  for attempt in 1..100 loop
    suffix := 10 + floor(random() * 990)::integer;
    candidate := adjective[1 + floor(random() * array_length(adjective, 1))::integer]
      || noun[1 + floor(random() * array_length(noun, 1))::integer]
      || suffix::text;
    begin
      insert into public.app_user_accounts (
        user_id, username, username_normalized, auth_email, account_type
      ) values (
        caller_id,
        candidate,
        public.normalize_app_username(candidate),
        replace(caller_id::text || '-' || gen_random_uuid()::text, '-', '') || '@guest.local',
        'guest'
      );
      return candidate;
    exception when unique_violation then
      null;
    end;
  end loop;

  raise exception 'Could not allocate a unique username.';
end;
$$;

revoke all on function public.ensure_random_username() from public;
grant execute on function public.ensure_random_username() to anon, authenticated;

create or replace function public.change_random_username()
returns text
language plpgsql
security definer
set search_path = public, pg_temp
set row_security = off
as $$
declare
  caller_id uuid := auth.uid();
  current_account record;
  candidate text;
  suffix integer;
  adjective text[] := array['Gizemli','Mavi','Hizli','Gece','Cesur','Uslu','Parlak','Esrarli','Sakir','Yildizli'];
  noun text[] := array['Kurt','Kartal','Tilki','Panda','Ayi','Tavsan','Penguen','Aslan','Kurbaga','Kedi'];
begin
  if caller_id is null then raise exception 'Authentication is required.'; end if;

  select * into current_account
  from public.app_user_accounts
  where user_id = caller_id;

  if current_account.user_id is null then
    return public.ensure_random_username();
  end if;

  for attempt in 1..100 loop
    suffix := 10 + floor(random() * 990)::integer;
    candidate := adjective[1 + floor(random() * array_length(adjective, 1))::integer]
      || noun[1 + floor(random() * array_length(noun, 1))::integer]
      || suffix::text;
    if candidate = current_account.username then continue; end if;
    begin
      update public.app_user_accounts
      set username = candidate,
          username_normalized = public.normalize_app_username(candidate),
          updated_at = now()
      where user_id = caller_id;
      return candidate;
    exception when unique_violation then
      null;
    end;
  end loop;
  raise exception 'Could not allocate a new unique username.';
end;
$$;

revoke all on function public.change_random_username() from public;
grant execute on function public.change_random_username() to anon, authenticated;

create or replace function public.claim_permanent_username(p_username text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
set row_security = off
as $$
declare
  caller_id uuid := auth.uid();
  normalized text;
  existing record;
begin
  if caller_id is null then
    raise exception 'Authentication is required.';
  end if;
  normalized := public.normalize_app_username(p_username);
  if normalized is null or char_length(normalized) < 3 or char_length(normalized) > 30
     or normalized !~ '^[[:alnum:]_çğıöşüÇĞİÖŞÜ-]+$' then
    raise exception 'invalid_username';
  end if;

  select * into existing
  from public.app_user_accounts
  where username_normalized = normalized;
  if existing.user_id is not null and existing.user_id <> caller_id then
    raise exception 'username_taken';
  end if;

  insert into public.app_user_accounts (
    user_id, username, username_normalized, auth_email, account_type
  )
  select caller_id, btrim(p_username), normalized,
         coalesce(u.email, replace(caller_id::text || '-' || gen_random_uuid()::text, '-', '') || '@guest.local'),
         'permanent'
  from auth.users u
  where u.id = caller_id
  on conflict (user_id) do update set
    username = excluded.username,
    username_normalized = excluded.username_normalized,
    auth_email = excluded.auth_email,
    account_type = 'permanent',
    updated_at = now();

  return jsonb_build_object('username', btrim(p_username));
end;
$$;

revoke all on function public.claim_permanent_username(text) from public;
grant execute on function public.claim_permanent_username(text) to authenticated;

create or replace function public.get_account_login_email(p_username text)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
set row_security = off
as $$
  select auth_email
  from public.app_user_accounts
  where username_normalized = public.normalize_app_username(p_username)
    and account_type = 'permanent'
  limit 1;
$$;

revoke all on function public.get_account_login_email(text) from public;
grant execute on function public.get_account_login_email(text) to anon, authenticated;

create or replace function public.get_my_account()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
set row_security = off
as $$
  select jsonb_build_object(
    'username', username,
    'accountType', account_type,
    'createdAt', floor(extract(epoch from created_at) * 1000)
  )
  from public.app_user_accounts
  where user_id = auth.uid();
$$;

revoke all on function public.get_my_account() from public;
grant execute on function public.get_my_account() to anon, authenticated;
