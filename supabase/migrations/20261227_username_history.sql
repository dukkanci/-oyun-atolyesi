create schema if not exists private;

create table if not exists private.app_username_reservations (
  username_normalized text primary key,
  username text not null,
  reserved_by_user_id uuid not null,
  reserved_at timestamptz not null default now()
);

alter table private.app_username_reservations enable row level security;
revoke all on private.app_username_reservations from public, anon, authenticated;

insert into private.app_username_reservations (
  username_normalized,
  username,
  reserved_by_user_id
)
select
  public.normalize_app_username(account.username),
  account.username,
  account.user_id
from public.app_user_accounts account
on conflict (username_normalized) do nothing;

create or replace function private.reserve_app_username()
returns trigger
language plpgsql
security definer
set search_path = public, private, pg_temp
set row_security = off
as $$
declare
  normalized text;
  inserted_rows integer;
begin
  normalized := public.normalize_app_username(new.username);
  if normalized is null or new.user_id is null then
    raise exception 'invalid_username';
  end if;

  new.username := btrim(new.username);
  new.username_normalized := normalized;

  if tg_op = 'UPDATE'
     and old.user_id = new.user_id
     and old.username_normalized = normalized then
    return new;
  end if;

  insert into private.app_username_reservations (
    username_normalized,
    username,
    reserved_by_user_id
  )
  values (normalized, new.username, new.user_id)
  on conflict (username_normalized) do nothing;

  get diagnostics inserted_rows = row_count;
  if inserted_rows = 0 then
    raise exception 'username_taken' using errcode = '23505';
  end if;

  return new;
end;
$$;

revoke all on function private.reserve_app_username() from public, anon, authenticated;

drop trigger if exists app_user_accounts_reserve_username on public.app_user_accounts;
create trigger app_user_accounts_reserve_username
before insert or update of username, username_normalized, user_id
on public.app_user_accounts
for each row execute function private.reserve_app_username();

notify pgrst, 'reload schema';
