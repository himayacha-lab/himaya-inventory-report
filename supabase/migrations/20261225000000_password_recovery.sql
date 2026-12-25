alter table public.app_users
  add column if not exists email text,
  add column if not exists auth_user_id uuid unique references auth.users(id) on delete cascade;

alter table public.app_users
  alter column password_hash set default '';

create unique index if not exists app_users_email_unique
  on public.app_users(email)
  where email is not null;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.app_users (
    username,
    name,
    role,
    status,
    password_hash,
    email,
    auth_user_id
  )
  values (
    coalesce(
      new.raw_user_meta_data ->> 'username',
      split_part(new.email, '@', 1)
    ),
    coalesce(
      new.raw_user_meta_data ->> 'name',
      split_part(new.email, '@', 1)
    ),
    'member',
    'pending',
    '',
    new.email,
    new.id
  )
  on conflict (username) do update
    set email = excluded.email,
        auth_user_id = excluded.auth_user_id;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

drop policy if exists app_users_select_own on public.app_users;
create policy app_users_select_own
  on public.app_users
  for select
  to authenticated
  using (auth_user_id = auth.uid());

drop policy if exists app_users_insert_own on public.app_users;
create policy app_users_insert_own
  on public.app_users
  for insert
  to authenticated
  with check (auth_user_id = auth.uid());
