-- A fixed search_path for the helper behind the battles' generated columns (security advisor:
-- function_search_path_mutable). It only uses built-ins, which resolve with an empty path.
alter function public.summary_int(jsonb, text) set search_path = '';
