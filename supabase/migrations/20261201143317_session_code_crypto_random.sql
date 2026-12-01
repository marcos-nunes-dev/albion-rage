-- Session codes from cryptographic random bytes (pgcrypto) instead of random(), which is not meant
-- to be unpredictable. 32 letters: each byte mod 32 picks one with no bias (256 = 8 × 32).
create or replace function public.new_session_code()
returns text language plpgsql set search_path = '' as $$
declare
  alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_code text;
  v_bytes bytea;
begin
  loop
    v_bytes := extensions.gen_random_bytes(7);
    v_code := '';
    for i in 0..6 loop
      v_code := v_code || substr(alphabet, 1 + (get_byte(v_bytes, i) % 32), 1);
      if i = 3 then v_code := v_code || '-'; end if;
    end loop;
    exit when not exists (select 1 from public.session_codes c where c.code = v_code);
  end loop;
  return v_code;
end $$;
