create table if not exists public.app_documents (
  collection_name text not null,
  workshop_id text not null,
  doc_id text not null,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (collection_name, workshop_id, doc_id)
);

alter table public.app_documents enable row level security;
revoke all on public.app_documents from public, anon;
grant select, insert, update, delete on public.app_documents to authenticated;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create index if not exists app_documents_workshop_invite_idx
on public.app_documents (lower(btrim(data->>'inviteToken')))
where collection_name = 'workshops';

create or replace function private.is_workshop_member(target_workshop_id text, target_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
set row_security = off
as $$
  select target_user_id is not null and exists (
    select 1
    from public.app_documents d
    where d.collection_name = 'workshops'
      and d.doc_id = target_workshop_id
      and d.workshop_id = target_workshop_id
      and coalesce(d.data->'members', '{}'::jsonb) ? target_user_id::text
      and coalesce(d.data->>'isDeleted', 'false') <> 'true'
  );
$$;

revoke all on function private.is_workshop_member(text, uuid) from public, anon;
grant execute on function private.is_workshop_member(text, uuid) to authenticated;

create policy "Members can read their workshop documents"
on public.app_documents
for select
to authenticated
using (
  (collection_name = 'workshops' and workshop_id = doc_id and private.is_workshop_member(doc_id))
  or
  (collection_name <> 'workshops' and private.is_workshop_member(workshop_id))
);

create policy "Members can create documents in their workshops"
on public.app_documents
for insert
to authenticated
with check (
  (
    collection_name = 'workshops'
    and workshop_id = doc_id
    and coalesce(data->'members', '{}'::jsonb) ? auth.uid()::text
  )
  or
  (collection_name <> 'workshops' and private.is_workshop_member(workshop_id))
);

create policy "Members can update their workshop documents"
on public.app_documents
for update
to authenticated
using (
  (collection_name = 'workshops' and workshop_id = doc_id and private.is_workshop_member(doc_id))
  or
  (collection_name <> 'workshops' and private.is_workshop_member(workshop_id))
)
with check (
  (collection_name = 'workshops' and workshop_id = doc_id and private.is_workshop_member(doc_id))
  or
  (collection_name <> 'workshops' and private.is_workshop_member(workshop_id))
);

create policy "Members can delete their workshop documents"
on public.app_documents
for delete
to authenticated
using (
  (collection_name = 'workshops' and workshop_id = doc_id and private.is_workshop_member(doc_id))
  or
  (collection_name <> 'workshops' and private.is_workshop_member(workshop_id))
);

create or replace function public.prevent_direct_member_changes()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.collection_name = 'workshops'
     and old.data->'members' is distinct from new.data->'members'
     and coalesce(current_setting('app.allow_workshop_membership_update', true), '') <> 'on' then
    raise exception 'Workshop membership can only be changed through invite or leave functions.';
  end if;
  return new;
end;
$$;

drop trigger if exists app_documents_prevent_direct_member_changes on public.app_documents;
create trigger app_documents_prevent_direct_member_changes
before update on public.app_documents
for each row execute function public.prevent_direct_member_changes();

create or replace function public.join_workshop_by_invite(invite_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
set row_security = off
as $$
declare
  caller_id uuid := auth.uid();
  target_id text;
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
  if invite_code is null or length(btrim(invite_code)) < 4 or length(btrim(invite_code)) > 128 then
    return null;
  end if;

  select d.doc_id, d.data
    into target_id, target_data
  from public.app_documents d
  where d.collection_name = 'workshops'
    and d.workshop_id = d.doc_id
    and lower(btrim(d.data->>'inviteToken')) = lower(btrim(invite_code))
    and coalesce(d.data->>'isDeleted', 'false') <> 'true'
  limit 1
  for update;

  if target_id is null then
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
        and workshop_id = target_id
        and doc_id = target_id;
  end if;

  return jsonb_build_object('id', target_id, 'data', target_data);
end;
$$;

create or replace function public.leave_workshop(target_workshop_id text)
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
  current_member_count integer;
  next_member_count integer;
  changed_at bigint := floor(extract(epoch from clock_timestamp()) * 1000);
begin
  if caller_id is null then
    raise exception 'Authentication is required to leave a workshop.';
  end if;

  select d.data
    into target_data
  from public.app_documents d
  where d.collection_name = 'workshops'
    and d.doc_id = target_workshop_id
    and d.workshop_id = target_workshop_id
  for update;

  if target_data is null then
    return null;
  end if;

  current_members := coalesce(target_data->'members', '{}'::jsonb);
  if not (current_members ? caller_id::text) then
    raise exception 'You are not a member of this workshop.';
  end if;
  select count(*)::integer into current_member_count from jsonb_object_keys(current_members);
  if current_member_count <= 1 then
    raise exception 'last_member_cannot_leave' using errcode = 'P0001';
  end if;

  next_members := current_members - caller_id::text;
  target_data := jsonb_set(target_data, '{members}', next_members, true);
  select count(*)::integer into next_member_count from jsonb_object_keys(next_members);
  target_data := jsonb_set(target_data, '{memberCount}', to_jsonb(next_member_count), true);
  target_data := jsonb_set(target_data, '{updatedAt}', to_jsonb(changed_at), true);

  perform set_config('app.allow_workshop_membership_update', 'on', true);
  update public.app_documents
    set data = target_data, updated_at = now()
    where collection_name = 'workshops'
      and workshop_id = target_workshop_id
      and doc_id = target_workshop_id;

  return jsonb_build_object('id', target_workshop_id, 'data', target_data);
end;
$$;

revoke all on function public.join_workshop_by_invite(text) from public, anon;
revoke all on function public.leave_workshop(text) from public, anon;
grant execute on function public.join_workshop_by_invite(text) to authenticated;
grant execute on function public.leave_workshop(text) to authenticated;

create or replace function public.remove_workshop_member(target_workshop_id text, target_member_id uuid)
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
  next_member_count integer;
  changed_at bigint := floor(extract(epoch from clock_timestamp()) * 1000);
begin
  if caller_id is null then
    raise exception 'Authentication is required to remove a workshop member.';
  end if;

  select d.data
    into target_data
  from public.app_documents d
  where d.collection_name = 'workshops'
    and d.doc_id = target_workshop_id
    and d.workshop_id = target_workshop_id
  for update;

  if target_data is null then
    return null;
  end if;

  current_members := coalesce(target_data->'members', '{}'::jsonb);
  if target_data->>'createdBy' is distinct from caller_id::text
     or not (current_members ? caller_id::text) then
    raise exception 'Only the workshop creator can remove members.' using errcode = '42501';
  end if;
  if target_member_id is null or target_member_id = caller_id then
    raise exception 'The workshop creator cannot be removed.' using errcode = 'P0001';
  end if;
  if not (current_members ? target_member_id::text) then
    raise exception 'workshop_member_not_found' using errcode = 'P0002';
  end if;

  next_members := current_members - target_member_id::text;
  target_data := jsonb_set(target_data, '{members}', next_members, true);
  select count(*)::integer into next_member_count from jsonb_object_keys(next_members);
  target_data := jsonb_set(target_data, '{memberCount}', to_jsonb(next_member_count), true);
  target_data := jsonb_set(target_data, '{updatedAt}', to_jsonb(changed_at), true);
  target_data := jsonb_set(target_data, '{updatedBy}', to_jsonb(caller_id::text), true);

  perform set_config('app.allow_workshop_membership_update', 'on', true);
  update public.app_documents
    set data = target_data, updated_at = now()
    where collection_name = 'workshops'
      and workshop_id = target_workshop_id
      and doc_id = target_workshop_id;

  return jsonb_build_object('id', target_workshop_id, 'data', target_data);
end;
$$;

revoke all on function public.remove_workshop_member(text, uuid) from public, anon;
grant execute on function public.remove_workshop_member(text, uuid) to authenticated;

insert into storage.buckets (id, name, public)
values ('workshop-assets', 'workshop-assets', false)
on conflict (id) do update set public = false;

create policy "Workshop members can read files"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'workshop-assets'
  and private.is_workshop_member((storage.foldername(name))[1])
);

create policy "Workshop members can upload files"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'workshop-assets'
  and private.is_workshop_member((storage.foldername(name))[1])
);

create policy "Workshop members can update files"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'workshop-assets'
  and private.is_workshop_member((storage.foldername(name))[1])
)
with check (
  bucket_id = 'workshop-assets'
  and private.is_workshop_member((storage.foldername(name))[1])
);

create policy "Workshop members can delete files"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'workshop-assets'
  and private.is_workshop_member((storage.foldername(name))[1])
);

alter publication supabase_realtime add table public.app_documents;
