create schema if not exists private;

create table if not exists private.workshop_admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table private.workshop_admin_users enable row level security;
revoke all on private.workshop_admin_users from public, anon, authenticated;

insert into private.workshop_admin_users (user_id)
select account.user_id
from public.app_user_accounts account
where account.username_normalized = public.normalize_app_username('admin07onur')
on conflict (user_id) do nothing;

create or replace function private.is_workshop_admin()
returns boolean
language sql
stable
security definer
set search_path = public, private, pg_temp
set row_security = off
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from private.workshop_admin_users admin_user
      join public.app_user_accounts account on account.user_id = admin_user.user_id
      where admin_user.user_id = auth.uid()
        and account.username_normalized = public.normalize_app_username('admin07onur')
        and account.account_type = 'permanent'
    );
$$;

revoke all on function private.is_workshop_admin() from public, anon, authenticated;

create or replace function private.reserve_workshop_admin_username()
returns trigger
language plpgsql
security definer
set search_path = public, private, pg_temp
set row_security = off
as $$
begin
  if new.username_normalized = public.normalize_app_username('admin07onur')
     and not exists (
       select 1
       from private.workshop_admin_users admin_user
       where admin_user.user_id = new.user_id
     ) then
    raise exception 'reserved_username' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function private.reserve_workshop_admin_username() from public, anon, authenticated;

drop trigger if exists reserve_workshop_admin_username on public.app_user_accounts;
create trigger reserve_workshop_admin_username
before insert or update of user_id, username_normalized on public.app_user_accounts
for each row execute function private.reserve_workshop_admin_username();

create or replace function public.get_my_account()
returns jsonb
language sql
stable
security definer
set search_path = public, private, pg_temp
set row_security = off
as $$
  select jsonb_build_object(
    'username', account.username,
    'accountType', account.account_type,
    'createdAt', floor(extract(epoch from account.created_at) * 1000),
    'isAdmin', private.is_workshop_admin()
  )
  from public.app_user_accounts account
  where account.user_id = auth.uid();
$$;

revoke all on function public.get_my_account() from public;
grant execute on function public.get_my_account() to anon, authenticated;

create or replace function public.admin_join_workshop(target_workshop_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
set row_security = off
as $$
declare
  caller_id uuid := auth.uid();
  target_data jsonb;
  next_members jsonb;
  joined_at bigint := floor(extract(epoch from clock_timestamp()) * 1000);
  next_member_count integer;
begin
  if not private.is_workshop_admin() then
    raise exception 'Workshop administrator access is required.' using errcode = '42501';
  end if;
  if target_workshop_id is null or length(btrim(target_workshop_id)) = 0 then
    return null;
  end if;

  select document.data
    into target_data
  from public.app_documents document
  where document.collection_name = 'workshops'
    and document.workshop_id = target_workshop_id
    and document.doc_id = target_workshop_id
    and coalesce(document.data->>'isDeleted', 'false') <> 'true'
  for update;

  if target_data is null then
    return null;
  end if;

  next_members := coalesce(target_data->'members', '{}'::jsonb);
  if not (next_members ? caller_id::text) then
    next_members := next_members || jsonb_build_object(
      caller_id::text,
      jsonb_build_object('joinedAt', joined_at, 'lastSeen', joined_at)
    );
    select count(*)::integer into next_member_count from jsonb_object_keys(next_members);
    target_data := jsonb_set(target_data, '{members}', next_members, true);
    target_data := jsonb_set(target_data, '{memberCount}', to_jsonb(next_member_count), true);
    target_data := jsonb_set(target_data, '{updatedAt}', to_jsonb(joined_at), true);

    perform set_config('app.allow_workshop_membership_update', 'on', true);
    update public.app_documents
      set data = target_data, updated_at = now()
      where collection_name = 'workshops'
        and workshop_id = target_workshop_id
        and doc_id = target_workshop_id;
  end if;

  return jsonb_build_object('id', target_workshop_id, 'data', target_data);
end;
$$;

create or replace function public.admin_delete_workshop(target_workshop_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
set row_security = off
as $$
declare
  caller_id uuid := auth.uid();
  target_data jsonb;
  deleted_at bigint := floor(extract(epoch from clock_timestamp()) * 1000);
begin
  if not private.is_workshop_admin() then
    raise exception 'Workshop administrator access is required.' using errcode = '42501';
  end if;
  if target_workshop_id is null or length(btrim(target_workshop_id)) = 0 then
    return null;
  end if;

  select document.data
    into target_data
  from public.app_documents document
  where document.collection_name = 'workshops'
    and document.workshop_id = target_workshop_id
    and document.doc_id = target_workshop_id
    and coalesce(document.data->>'isDeleted', 'false') <> 'true'
  for update;

  if target_data is null then
    return null;
  end if;

  target_data := target_data || jsonb_build_object(
    'isDeleted', true,
    'updatedAt', deleted_at,
    'updatedBy', caller_id::text
  );

  perform set_config('app.allow_workshop_membership_update', 'on', true);
  update public.app_documents
    set data = target_data, updated_at = now()
    where collection_name = 'workshops'
      and workshop_id = target_workshop_id
      and doc_id = target_workshop_id;

  return jsonb_build_object('id', target_workshop_id, 'data', target_data);
end;
$$;

revoke all on function public.admin_join_workshop(text) from public, anon;
revoke all on function public.admin_delete_workshop(text) from public, anon;
grant execute on function public.admin_join_workshop(text) to authenticated;
grant execute on function public.admin_delete_workshop(text) to authenticated;

notify pgrst, 'reload schema';
