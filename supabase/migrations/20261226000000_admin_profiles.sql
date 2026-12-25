create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.app_users
    where auth_user_id = auth.uid()
      and role = 'admin'
      and status = 'accepted'
  );
$$;

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.app_users to authenticated;

drop policy if exists app_users_admin_select on public.app_users;
create policy app_users_admin_select
  on public.app_users
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists app_users_admin_update on public.app_users;
create policy app_users_admin_update
  on public.app_users
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists app_users_admin_delete on public.app_users;
create policy app_users_admin_delete
  on public.app_users
  for delete
  to authenticated
  using (public.is_admin());
