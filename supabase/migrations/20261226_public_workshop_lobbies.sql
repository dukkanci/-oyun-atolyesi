create table if not exists public.workshop_lobbies (
  workshop_id text primary key,
  game text not null,
  created_at_ms bigint not null,
  member_count integer not null,
  max_members integer not null,
  updated_at timestamptz not null default now()
);

alter table public.workshop_lobbies enable row level security;
revoke all on public.workshop_lobbies from public, anon;
grant select on public.workshop_lobbies to authenticated;

drop policy if exists "Authenticated users can read public workshop lobbies" on public.workshop_lobbies;
create policy "Authenticated users can read public workshop lobbies"
on public.workshop_lobbies
for select
to authenticated
using (true);

create or replace function private.sync_workshop_lobby()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
set row_security = off
as $$
begin
  if tg_op = 'DELETE' then
    if old.collection_name = 'workshops' then
      delete from public.workshop_lobbies where workshop_id = old.doc_id;
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE'
     and old.collection_name = 'workshops'
     and (
       new.collection_name <> 'workshops'
       or new.doc_id <> old.doc_id
       or new.workshop_id <> old.workshop_id
     ) then
    delete from public.workshop_lobbies where workshop_id = old.doc_id;
  end if;

  if new.collection_name <> 'workshops' or new.workshop_id <> new.doc_id then
    return new;
  end if;

  if coalesce(new.data->>'isDeleted', 'false') = 'true' then
    delete from public.workshop_lobbies where workshop_id = new.doc_id;
    return new;
  end if;

  insert into public.workshop_lobbies (
    workshop_id,
    game,
    created_at_ms,
    member_count,
    max_members,
    updated_at
  )
  values (
    new.doc_id,
    coalesce(new.data->>'game', new.data#>>'{settings,game}', 'Oyun Atölyesi'),
    case
      when coalesce(new.data->>'createdAt', '') ~ '^[0-9]+$'
        then (new.data->>'createdAt')::bigint
      else floor(extract(epoch from new.created_at) * 1000)::bigint
    end,
    case
      when jsonb_typeof(new.data->'members') = 'object'
        then (select count(*)::integer from jsonb_object_keys(new.data->'members'))
      else 0
    end,
    case
      when coalesce(new.data->>'maxMembers', '') ~ '^[0-9]+$'
        then greatest((new.data->>'maxMembers')::integer, 1)
      else 999
    end,
    now()
  )
  on conflict (workshop_id) do update set
    game = excluded.game,
    created_at_ms = excluded.created_at_ms,
    member_count = excluded.member_count,
    max_members = excluded.max_members,
    updated_at = excluded.updated_at;

  return new;
end;
$$;

revoke all on function private.sync_workshop_lobby() from public, anon, authenticated;

drop trigger if exists app_documents_sync_workshop_lobby on public.app_documents;
create trigger app_documents_sync_workshop_lobby
after insert or update or delete on public.app_documents
for each row execute function private.sync_workshop_lobby();

update public.app_documents
set data = jsonb_set(
      data,
      '{inviteToken}',
      to_jsonb(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
      true
    ),
    updated_at = now()
where collection_name = 'workshops'
  and workshop_id = doc_id
  and coalesce(data->>'isDeleted', 'false') <> 'true'
  and nullif(btrim(data->>'inviteToken'), '') is null;

insert into public.workshop_lobbies (
  workshop_id,
  game,
  created_at_ms,
  member_count,
  max_members,
  updated_at
)
select
  d.doc_id,
  coalesce(d.data->>'game', d.data#>>'{settings,game}', 'Oyun Atölyesi'),
  case
    when coalesce(d.data->>'createdAt', '') ~ '^[0-9]+$'
      then (d.data->>'createdAt')::bigint
    else floor(extract(epoch from d.created_at) * 1000)::bigint
  end,
  case
    when jsonb_typeof(d.data->'members') = 'object'
      then (select count(*)::integer from jsonb_object_keys(d.data->'members'))
    else 0
  end,
  case
    when coalesce(d.data->>'maxMembers', '') ~ '^[0-9]+$'
      then greatest((d.data->>'maxMembers')::integer, 1)
    else 999
  end,
  now()
from public.app_documents d
where d.collection_name = 'workshops'
  and d.workshop_id = d.doc_id
  and coalesce(d.data->>'isDeleted', 'false') <> 'true'
on conflict (workshop_id) do update set
  game = excluded.game,
  created_at_ms = excluded.created_at_ms,
  member_count = excluded.member_count,
  max_members = excluded.max_members,
  updated_at = excluded.updated_at;

create or replace function public.list_public_workshops()
returns table (
  workshop_id text,
  game text,
  created_at_ms bigint,
  member_count integer,
  max_members integer,
  is_creator boolean,
  is_member boolean
)
language sql
stable
security definer
set search_path = public, pg_temp
set row_security = off
as $$
  select
    lobby.workshop_id,
    lobby.game,
    lobby.created_at_ms,
    lobby.member_count,
    lobby.max_members,
    coalesce(workshop.data->>'createdBy' = auth.uid()::text, false),
    coalesce(workshop.data->'members' ? auth.uid()::text, false)
  from public.workshop_lobbies lobby
  join public.app_documents workshop
    on workshop.collection_name = 'workshops'
   and workshop.workshop_id = lobby.workshop_id
   and workshop.doc_id = lobby.workshop_id
  where auth.uid() is not null
  order by lobby.updated_at desc, lobby.workshop_id;
$$;

revoke all on function public.list_public_workshops() from public, anon;
grant execute on function public.list_public_workshops() to authenticated;

create or replace function public.join_workshop_by_invite_for_lobby(
  target_workshop_id text,
  invite_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
set row_security = off
as $$
declare
  caller_id uuid := auth.uid();
  target_data jsonb;
  current_members jsonb;
  next_members jsonb;
  member_limit integer;
  current_member_count integer;
  next_member_count integer;
  joined_at bigint := floor(extract(epoch from clock_timestamp()) * 1000);
begin
  if caller_id is null then
    raise exception 'Authentication is required to join a workshop.';
  end if;
  if target_workshop_id is null
     or invite_code is null
     or length(btrim(invite_code)) < 4
     or length(btrim(invite_code)) > 128 then
    return null;
  end if;

  select d.data
    into target_data
  from public.app_documents d
  where d.collection_name = 'workshops'
    and d.workshop_id = target_workshop_id
    and d.doc_id = target_workshop_id
    and lower(btrim(d.data->>'inviteToken')) = lower(btrim(invite_code))
    and coalesce(d.data->>'isDeleted', 'false') <> 'true'
  for update;

  if target_data is null then
    return null;
  end if;

  current_members := coalesce(target_data->'members', '{}'::jsonb);
  if not (current_members ? caller_id::text) then
    member_limit := greatest(coalesce(nullif(target_data->>'maxMembers', '')::integer, 999), 1);
    select count(*)::integer into current_member_count from jsonb_object_keys(current_members);
    if current_member_count >= member_limit then
      raise exception 'workshop_full' using errcode = 'P0001';
    end if;

    next_members := current_members || jsonb_build_object(
      caller_id::text,
      jsonb_build_object('joinedAt', joined_at, 'lastSeen', joined_at)
    );
    target_data := jsonb_set(target_data, '{members}', next_members, true);
    select count(*)::integer into next_member_count from jsonb_object_keys(next_members);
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

revoke all on function public.join_workshop_by_invite_for_lobby(text, text) from public, anon;
grant execute on function public.join_workshop_by_invite_for_lobby(text, text) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1
       from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'workshop_lobbies'
     ) then
    alter publication supabase_realtime add table public.workshop_lobbies;
  end if;
end;
$$;