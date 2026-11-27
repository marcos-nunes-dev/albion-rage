-- The site lists guild members with their Discord name and characters: relations PostgREST can embed.

insert into public.profiles (id) select id from auth.users on conflict (id) do nothing;

alter table public.guild_members
  add constraint guild_members_profile_fkey foreign key (user_id) references public.profiles (id) on delete cascade;
alter table public.characters
  add constraint characters_profile_fkey foreign key (user_id) references public.profiles (id) on delete cascade;
alter table public.sessions
  add constraint sessions_opener_profile_fkey foreign key (opened_by) references public.profiles (id);
