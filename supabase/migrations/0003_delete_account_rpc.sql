-- MisFinanzas: funcion RPC para eliminar la cuenta autenticada y sus datos en cascada.
-- Requisito de Google Play Store cuando la app ofrece registro de cuenta en la nube.
-- Aplica security definer con search_path vacio y validacion explicita de auth.uid().

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  -- Elimina la cuenta en auth.users; las tablas public.* se eliminan por ON DELETE CASCADE.
  delete from auth.users where id = v_uid;
end;
$$;

revoke all on function public.delete_my_account() from public;
revoke all on function public.delete_my_account() from anon;
grant execute on function public.delete_my_account() to authenticated;
