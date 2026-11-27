-- new_session_code(): the local variable shadowed session_codes.code (ambiguous reference).

create or replace function public.new_session_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  -- no 0/O/1/I: codes are read aloud and typed
  alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_code text;
begin
  loop
    v_code := '';
    for i in 1..7 loop
      v_code := v_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
      if i = 4 then v_code := v_code || '-'; end if;
    end loop;
    exit when not exists (select 1 from public.session_codes c where c.code = v_code);
  end loop;
  return v_code;
end $$;
