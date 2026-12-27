revoke all on public.app_user_accounts from public, anon, authenticated;

drop policy if exists "Users can read their own account" on public.app_user_accounts;
drop policy if exists "Users can update their own account" on public.app_user_accounts;

drop function if exists public.get_account_login_email(text);

notify pgrst, 'reload schema';
