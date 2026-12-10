-- Deleting sessions is gone from the product (no delete anywhere, by decision): no app or site calls
-- delete_session any more. Clients lose the right to call it; the function and every row stay
-- (sessions already deleted keep their deleted_at, and the worker still honors it).
revoke all on function public.delete_session(uuid, text) from public, anon, authenticated;
grant execute on function public.delete_session(uuid, text) to service_role;
