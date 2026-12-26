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
      and doc_id = target_workshop_id
      and workshop_id = target_workshop_id;

  return jsonb_build_object('id', target_workshop_id, 'data', target_data);
end;
$$;

revoke all on function public.join_workshop_by_invite(text) from public, anon;
revoke all on function public.leave_workshop(text) from public, anon;
grant execute on function public.join_workshop_by_invite(text) to authenticated;
grant execute on function public.leave_workshop(text) to authenticated;
