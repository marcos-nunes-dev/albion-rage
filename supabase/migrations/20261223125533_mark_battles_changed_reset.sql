-- mark_battles_changed reset attempts on every battle it marked, a re-analysis of a session already linked
-- included: that undid the watchdog's park (attempts = 3) of a battle that holds the worker, so one upload every
-- 30 s kept such a battle claimed for a day (security review, 2026-12-23). Attempts start over only for the
-- battles a session joined or left (p_reset), as before 20261223123319.
drop function if exists public.mark_battles_changed(uuid[], interval);
create function public.mark_battles_changed(p_ids uuid[], p_reset uuid[] default '{}', p_freeze interval default '24 hours')
returns void
language sql security definer set search_path = '' as $$
  update public.battles
     set dirty_since = coalesce(dirty_since, now()),
         changed_at = now(),
         attempts = case when id = any(p_reset) then 0 else attempts end
   where id = any(p_ids) and created_at > now() - p_freeze;
$$;
revoke all on function public.mark_battles_changed(uuid[], uuid[], interval) from public, anon, authenticated;
grant execute on function public.mark_battles_changed(uuid[], uuid[], interval) to service_role;
