-- The first design's policies on recordings/reports still read the session's scope columns as the
-- caller: keep them readable (they hold no tactical data).
grant select (scope_kind, scope_slug, scope_name, opener_guild_slug) on public.sessions to anon, authenticated;
