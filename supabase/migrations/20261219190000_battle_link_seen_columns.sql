-- A battle was rebuilt only when a linked session's generated_at was newer than the battle's report_at:
-- one watermark compared across sessions. generated_at is the session's last upload (not its analysis),
-- so a session uploaded 0.6 s before another, analyzed after the battle copied the other one, never
-- rebuilt it; and a link made while a rebuild ran had its reset (report_at = null) overwritten when the
-- rebuild saved (battle 14e80354, 2026-12-19: 1 of 2 recordings, 4 deaths missing). Now each link keeps
-- which analysis of its session the battle read (seen_at), and every analysis stamps analyzed_at: a link
-- whose session has an analysis the battle did not read takes it again. No clocks compared.
alter table public.reports add column if not exists analyzed_at timestamptz;
alter table public.battle_sessions add column if not exists seen_at timestamptz;
-- links made before this read nothing as far as the claim knows: battles still open (24 h) are rebuilt once
update public.reports set analyzed_at = generated_at where analyzed_at is null and generated_at is not null;
