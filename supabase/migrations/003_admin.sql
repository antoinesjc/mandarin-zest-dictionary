-- Admin helpers: data checks, search statistics, top searches for the homepage.

-- Problems in the data, for the admin's "Incomplete records" page (admins only).
create or replace function public.dict_validation()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare out jsonb;
begin
  if not public.dict_is_admin() and session_user not in ('postgres', 'supabase_admin') then raise exception 'admins only'; end if;
  with
  no_pinyin as (select char from public.dict_characters where published and (readings = '[]'::jsonb or coalesce(readings->0->>'py','') = '') order by char limit 200),
  no_def as (select char from public.dict_characters where published and coalesce(jsonb_array_length(readings->0->'en'),0) = 0 and mmah_definition is null order by char limit 200),
  no_strokes as (select char from public.dict_characters where published and not has_strokes order by char limit 200),
  no_radical as (select char from public.dict_characters where published and radical_number is null order by char limit 200),
  bad_radical as (select c.char from public.dict_characters c left join public.dict_radicals r on r.number = c.radical_number
                  where c.radical_number is not null and r.number is null order by c.char limit 200),
  bad_component as (select distinct c.char from public.dict_characters c, unnest(c.components) p
                    where p ~ '^[㐀-䶿一-鿿]$' and not exists (select 1 from public.dict_characters x where x.char = p) order by c.char limit 200),
  word_no_def as (select simplified from public.dict_words where published and english = '{}' order by simplified limit 200),
  word_no_pinyin as (select simplified from public.dict_words where published and pinyin = '' order by simplified limit 200),
  word_dupes as (select simplified || ' (' || pinyin || ')' w from public.dict_words group by simplified, pinyin, traditional having count(*) > 1 limit 200),
  word_bad_char as (select distinct w.simplified from public.dict_words w, regexp_split_to_table(w.simplified, '') ch
                    where w.published and ch ~ '[㐀-䶿一-鿿]' and not exists (select 1 from public.dict_characters c where c.char = ch) limit 200),
  bad_sentence_ref as (select c.char from public.dict_characters c, unnest(c.sentence_ids) s
                       where not exists (select 1 from public.dict_sentences x where x.id = s) limit 200)
  select jsonb_build_object(
    'Characters without pinyin', (select coalesce(jsonb_agg(char), '[]') from no_pinyin),
    'Characters without a definition', (select coalesce(jsonb_agg(char), '[]') from no_def),
    'Characters without stroke-order data', (select coalesce(jsonb_agg(char), '[]') from no_strokes),
    'Characters without a radical', (select coalesce(jsonb_agg(char), '[]') from no_radical),
    'Characters with an unknown radical number', (select coalesce(jsonb_agg(char), '[]') from bad_radical),
    'Characters with a component that has no entry', (select coalesce(jsonb_agg(char), '[]') from bad_component),
    'Published words without a definition', (select coalesce(jsonb_agg(simplified), '[]') from word_no_def),
    'Published words without pinyin', (select coalesce(jsonb_agg(simplified), '[]') from word_no_pinyin),
    'Duplicate words (same form and pinyin)', (select coalesce(jsonb_agg(w), '[]') from word_dupes),
    'Published words using a character with no entry', (select coalesce(jsonb_agg(simplified), '[]') from word_bad_char),
    'Characters pointing to a missing sentence', (select coalesce(jsonb_agg(char), '[]') from bad_sentence_ref)
  ) into out;
  return out;
end $$;
revoke all on function public.dict_validation() from public, anon;
grant execute on function public.dict_validation() to authenticated;

-- Most searched single characters, for the homepage (counts are not exposed).
create or replace function public.dict_top_searches(p_limit int default 30)
returns setof text language sql stable security definer set search_path = '' as $$
  select q from public.dict_searches where q ~ '^[㐀-䶿一-鿿]$' and hits >= 3 order by hits desc limit least(p_limit, 60);
$$;
grant execute on function public.dict_top_searches(int) to anon, authenticated;

-- Search statistics for the admin.
create or replace function public.dict_search_stats(p_limit int default 100)
returns table (q text, hits int, last_at timestamptz) language sql stable security definer set search_path = '' as $$
  select q, hits, last_at from public.dict_searches where public.dict_is_admin() order by hits desc, last_at desc limit p_limit;
$$;
grant execute on function public.dict_search_stats(int) to authenticated;
