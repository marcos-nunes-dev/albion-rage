-- The battle's own fight line (its report: every open session read together), kept with it: the list's
-- numbers come from it even when one of its sessions is analyzed again after the battle was built (the
-- session's line is only its part of the fight: 39 kills listed for a fight of 51, 2026-12-09).
alter table public.battles add column if not exists fight jsonb;
