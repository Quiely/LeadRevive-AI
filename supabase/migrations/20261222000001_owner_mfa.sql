-- T37. The owner button is discoverable with a first factor. Both protected operations require
-- the server-verified JWT's top-level assurance claim. User metadata never supplies authority.
-- Apply as one transaction, after testing TOTP and owner recovery in staging.
alter function public.owner_dashboard() set schema private;
alter function public.set_test_business(uuid, boolean) set schema private;
revoke all on function private.owner_dashboard(), private.set_test_business(uuid, boolean)
  from public, anon, authenticated, service_role;

create function private.require_verified_owner() returns void
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not public.is_platform_owner() then
    raise exception 'You don''t have access to this page' using errcode = 'insufficient_privilege';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Verify your authenticator code to continue' using errcode = 'insufficient_privilege';
  end if;
end $$;
revoke all on function private.require_verified_owner() from public, anon, authenticated, service_role;

create function public.owner_dashboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_verified_owner();
  return private.owner_dashboard();
end $$;

create function public.set_test_business(p_workspace uuid, p_is_test boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_verified_owner();
  perform private.set_test_business(p_workspace, p_is_test);
end $$;

revoke all on function public.owner_dashboard(), public.set_test_business(uuid, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.owner_dashboard(), public.set_test_business(uuid, boolean)
  to authenticated;
