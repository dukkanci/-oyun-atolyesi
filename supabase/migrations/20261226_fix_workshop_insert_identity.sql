create or replace function private.sync_workshop_creator_membership()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  current_user_id text;
  member_data jsonb;
  now_ms bigint;
begin
  if new.collection_name <> 'workshops' then
    return new;
  end if;

  current_user_id := auth.uid()::text;
  if current_user_id is null then
    raise exception 'Authenticated Supabase user required to create a workshop.'
      using errcode = '42501';
  end if;

  if jsonb_typeof(new.data) is distinct from 'object' then
    raise exception 'Workshop data must be a JSON object.'
      using errcode = '22023';
  end if;

  now_ms := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  member_data := new.data->'members'->current_user_id;
  if jsonb_typeof(member_data) is distinct from 'object' then
    member_data := jsonb_build_object('joinedAt', now_ms, 'lastSeen', now_ms);
  end if;

  new.workshop_id := new.doc_id;
  new.data := new.data || jsonb_build_object(
    'id', new.doc_id,
    'members', jsonb_build_object(current_user_id, member_data),
    'memberCount', 1
  );

  return new;
end;
$$;

revoke all on function private.sync_workshop_creator_membership() from public, anon, authenticated;

drop trigger if exists app_documents_sync_workshop_creator_membership on public.app_documents;
create trigger app_documents_sync_workshop_creator_membership
before insert on public.app_documents
for each row
when (new.collection_name = 'workshops')
execute function private.sync_workshop_creator_membership();

create or replace function public.create_workshop(target_workshop_id text, workshop_data jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
set row_security = off
as $$
declare
  current_user_id uuid;
  current_user_id_text text;
  member_data jsonb;
  now_ms bigint;
  normalized_data jsonb;
begin
  current_user_id := auth.uid();
  if current_user_id is null then
    raise exception 'Authenticated Supabase user required to create a workshop.'
      using errcode = '42501';
  end if;

  if target_workshop_id is null or btrim(target_workshop_id) = '' or length(target_workshop_id) > 128 then
    raise exception 'Invalid workshop id.'
      using errcode = '22023';
  end if;

  if jsonb_typeof(workshop_data) is distinct from 'object' then
    raise exception 'Workshop data must be a JSON object.'
      using errcode = '22023';
  end if;

  current_user_id_text := current_user_id::text;
  now_ms := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  member_data := workshop_data->'members'->current_user_id_text;
  if jsonb_typeof(member_data) is distinct from 'object' then
    member_data := jsonb_build_object('joinedAt', now_ms, 'lastSeen', now_ms);
  end if;

  normalized_data := workshop_data || jsonb_build_object(
    'id', target_workshop_id,
    'createdBy', current_user_id_text,
    'updatedBy', current_user_id_text,
    'members', jsonb_build_object(current_user_id_text, member_data),
    'memberCount', 1,
    'isDeleted', false
  );

  insert into public.app_documents (collection_name, workshop_id, doc_id, data)
  values ('workshops', target_workshop_id, target_workshop_id, normalized_data);

  return normalized_data;
end;
$$;

revoke all on function public.create_workshop(text, jsonb) from public, anon;
grant execute on function public.create_workshop(text, jsonb) to authenticated;
