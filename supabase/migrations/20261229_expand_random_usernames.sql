-- Expand random guest username pool in Supabase RPCs for richer, less repetitive Turkish names.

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
  adjective text[] := array[
    'Gizemli','Mavi','Hizli','Gece','Cesur','Uslu','Parlak','Yildizli',
    'Sessiz','Cevik','Bilge','Neseli','Kizil','Altin','Gumus','Zumrut',
    'Sakin','Kuzey','Guney','Ruzgarli','Dalgic','Merakli','Atik','Sicak',
    'Serin','Kivilcim','Bulutlu','Yalin','Efsane','Gunesli','Kehribar','Berrak',
    'Ozgur','Zarif','Dinc','Firtina','Yosun','Sabirli','Taze','Canli',
    'Derin','Durust','Ince','Sansli','Maceraci','Karanfil','Turkuaz','Bakir'
  ];
  noun text[] := array[
    'Kurt','Kartal','Tilki','Panda','Kedi','Ayi','Tavsan','Penguen',
    'Aslan','Kurbaga','Baykus','Sahin','Kugu','Sincap','Kirpi','Yunus',
    'Samur','Geyik','Puma','Kuzgun','Serce','Kelebek','Kirlangic','Kaplumbaga',
    'Vasak','Atmaca','Kaptan','Kasif','Mimar','Ozan','Cizer','Stratejist',
    'Avci','Gezgin','Yolcu','Pilot','Dumenci','Usta','Fener','Pusula',
    'Yildiz','Bulut','Mercan','Kaya','Nehir','Doruk','Kalyon','Simsek'
  ];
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
  adjective text[] := array[
    'Gizemli','Mavi','Hizli','Gece','Cesur','Uslu','Parlak','Yildizli',
    'Sessiz','Cevik','Bilge','Neseli','Kizil','Altin','Gumus','Zumrut',
    'Sakin','Kuzey','Guney','Ruzgarli','Dalgic','Merakli','Atik','Sicak',
    'Serin','Kivilcim','Bulutlu','Yalin','Efsane','Gunesli','Kehribar','Berrak',
    'Ozgur','Zarif','Dinc','Firtina','Yosun','Sabirli','Taze','Canli',
    'Derin','Durust','Ince','Sansli','Maceraci','Karanfil','Turkuaz','Bakir'
  ];
  noun text[] := array[
    'Kurt','Kartal','Tilki','Panda','Kedi','Ayi','Tavsan','Penguen',
    'Aslan','Kurbaga','Baykus','Sahin','Kugu','Sincap','Kirpi','Yunus',
    'Samur','Geyik','Puma','Kuzgun','Serce','Kelebek','Kirlangic','Kaplumbaga',
    'Vasak','Atmaca','Kaptan','Kasif','Mimar','Ozan','Cizer','Stratejist',
    'Avci','Gezgin','Yolcu','Pilot','Dumenci','Usta','Fener','Pusula',
    'Yildiz','Bulut','Mercan','Kaya','Nehir','Doruk','Kalyon','Simsek'
  ];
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
