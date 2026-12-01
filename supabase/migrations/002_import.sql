-- Bulk import: dict_import(kind, rows) upserts a JSON array of rows into one table. Used by the admin's
-- CSV/JSON import page and by the seed loader (dict_import_url, which reads a JSON file from the repository).
-- Admins only. Fields missing from a row keep their current value (or the column default for new rows).

create or replace function public.dict_import(p_kind text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n int := 0;
begin
  if not public.dict_is_admin() and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'admins only';
  end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'rows must be a JSON array'; end if;

  if p_kind = 'characters' then
    insert into public.dict_characters as c (char, readings, mmah_definition, explanation, stroke_count, has_strokes, radical, radical_number,
      decomposition, components, etymology, traditional, simplified, script, hsk3_level, hsk2_level, frequency_rank, sentence_ids, published)
    select x->>'char', coalesce(x->'readings','[]'), x->>'mmah_definition', x->>'explanation', (x->>'stroke_count')::int, coalesce((x->>'has_strokes')::boolean,false),
      x->>'radical', (x->>'radical_number')::int, x->>'decomposition',
      coalesce(array(select jsonb_array_elements_text(x->'components')), '{}'), x->'etymology',
      coalesce(array(select jsonb_array_elements_text(x->'traditional')), '{}'), coalesce(array(select jsonb_array_elements_text(x->'simplified')), '{}'),
      coalesce(x->>'script','both'), (x->>'hsk3_level')::int, (x->>'hsk2_level')::int, (x->>'frequency_rank')::int,
      coalesce(array(select (jsonb_array_elements_text(x->'sentence_ids'))::bigint), '{}'), coalesce((x->>'published')::boolean, true)
    from jsonb_array_elements(p_rows) x where coalesce(x->>'char','') <> ''
    on conflict (char) do update set
      readings = case when p_rows->0 ? 'readings' then excluded.readings else c.readings end,
      mmah_definition = coalesce(excluded.mmah_definition, c.mmah_definition), explanation = coalesce(excluded.explanation, c.explanation),
      stroke_count = coalesce(excluded.stroke_count, c.stroke_count), has_strokes = excluded.has_strokes or c.has_strokes,
      radical = coalesce(excluded.radical, c.radical), radical_number = coalesce(excluded.radical_number, c.radical_number),
      decomposition = coalesce(excluded.decomposition, c.decomposition),
      components = case when excluded.components <> '{}' then excluded.components else c.components end,
      etymology = coalesce(excluded.etymology, c.etymology),
      traditional = case when excluded.traditional <> '{}' then excluded.traditional else c.traditional end,
      simplified = case when excluded.simplified <> '{}' then excluded.simplified else c.simplified end,
      script = excluded.script, hsk3_level = coalesce(excluded.hsk3_level, c.hsk3_level), hsk2_level = coalesce(excluded.hsk2_level, c.hsk2_level),
      frequency_rank = coalesce(excluded.frequency_rank, c.frequency_rank),
      sentence_ids = case when excluded.sentence_ids <> '{}' then excluded.sentence_ids else c.sentence_ids end,
      published = excluded.published, updated_at = now();
    get diagnostics n = row_count;

  elsif p_kind = 'words' then
    -- a word is identified by simplified + pinyin; new readings become new rows
    with src as (
      select x->>'simplified' s, coalesce(x->>'traditional', x->>'simplified') t, coalesce(x->>'pinyin','') py, x->>'pinyin_num' pn,
        coalesce(array(select jsonb_array_elements_text(x->'english')), '{}') en, x->>'pos' pos, x->>'usage_note' note, x->>'taiwan_note' tw,
        coalesce(array(select (jsonb_array_elements_text(x->'sentence_ids'))::bigint), '{}') sids, coalesce((x->>'published')::boolean, false) pub,
        coalesce(x->>'source','import') source
      from jsonb_array_elements(p_rows) x where coalesce(x->>'simplified','') <> ''
    ), upd as (
      update public.dict_words w set traditional = src.t, pinyin_num = coalesce(src.pn, w.pinyin_num),
        english = case when src.en <> '{}' then src.en else w.english end, pos = coalesce(src.pos, w.pos),
        usage_note = coalesce(src.note, w.usage_note), taiwan_note = coalesce(src.tw, w.taiwan_note),
        sentence_ids = case when src.sids <> '{}' then src.sids else w.sentence_ids end,
        published = src.pub or w.published, updated_at = now()
      from src where w.simplified = src.s and w.pinyin = src.py returning w.simplified, w.pinyin
    ), ins as (
      insert into public.dict_words (simplified, traditional, pinyin, pinyin_num, english, pos, usage_note, taiwan_note, sentence_ids, published, source)
      select s, t, py, pn, en, pos, note, tw, sids, pub, source from src
      where not exists (select 1 from upd where upd.simplified = src.s and upd.pinyin = src.py)
        and not exists (select 1 from public.dict_words w where w.simplified = src.s and w.pinyin = src.py)
      returning 1
    ) select (select count(*) from upd) + (select count(*) from ins) into n;

  elsif p_kind = 'sentences' then
    insert into public.dict_sentences as s (id, zh_s, zh_t, pinyin, english, source, source_ids, hsk_level)
    select (x->>'id')::bigint, x->>'zh_s', coalesce(x->>'zh_t', x->>'zh_s'), x->>'pinyin', x->>'english', coalesce(x->>'source','import'),
      coalesce(array(select (jsonb_array_elements_text(x->'source_ids'))::bigint), '{}'), (x->>'hsk_level')::int
    from jsonb_array_elements(p_rows) x where x ? 'id' and coalesce(x->>'zh_s','') <> '' and coalesce(x->>'english','') <> ''
    on conflict (id) do update set zh_s = excluded.zh_s, zh_t = excluded.zh_t, pinyin = coalesce(excluded.pinyin, s.pinyin), english = excluded.english,
      source = excluded.source, source_ids = excluded.source_ids, hsk_level = coalesce(excluded.hsk_level, s.hsk_level), updated_at = now();
    get diagnostics n = row_count;

  elsif p_kind = 'hsk' then
    insert into public.dict_hsk as h (item, kind, version, level, pinyin, meaning, pos)
    select x->>'item', coalesce(x->>'kind','word'), x->>'version', (x->>'level')::int, x->>'pinyin', x->>'meaning', x->>'pos'
    from jsonb_array_elements(p_rows) x where coalesce(x->>'item','') <> '' and x->>'version' in ('2.0','3.0')
    on conflict (item, kind, version) do update set level = excluded.level, pinyin = coalesce(excluded.pinyin, h.pinyin),
      meaning = coalesce(excluded.meaning, h.meaning), pos = coalesce(excluded.pos, h.pos);
    get diagnostics n = row_count;

  elsif p_kind = 'radicals' then
    insert into public.dict_radicals as r (number, radical, variants, pinyin, meaning, stroke_count, explanation, unicode_name)
    select (x->>'number')::int, x->>'radical', coalesce(array(select jsonb_array_elements_text(x->'variants')), '{}'), x->>'pinyin', x->>'meaning',
      (x->>'stroke_count')::int, x->>'explanation', x->>'unicode_name'
    from jsonb_array_elements(p_rows) x where x ? 'number'
    on conflict (number) do update set radical = excluded.radical, variants = excluded.variants, pinyin = coalesce(excluded.pinyin, r.pinyin),
      meaning = coalesce(excluded.meaning, r.meaning), stroke_count = coalesce(excluded.stroke_count, r.stroke_count),
      explanation = coalesce(excluded.explanation, r.explanation), unicode_name = coalesce(excluded.unicode_name, r.unicode_name), updated_at = now();
    get diagnostics n = row_count;
  else
    raise exception 'unknown kind %', p_kind;
  end if;
  return jsonb_build_object('kind', p_kind, 'rows', n);
end $$;
revoke all on function public.dict_import(text, jsonb) from public, anon;
grant execute on function public.dict_import(text, jsonb) to authenticated;

-- Loads a seed file from the public GitHub repository (used once to fill the database, and after re-running the builder).
create or replace function public.dict_import_url(p_kind text, p_url text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare body text;
begin
  if not public.dict_is_admin() and session_user not in ('postgres', 'supabase_admin') then raise exception 'admins only'; end if;
  if p_url !~ '^https://raw\.githubusercontent\.com/antoinesjc/mandarin-zest-dictionary/' then raise exception 'only files from the dictionary repository'; end if;
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '120');
  select content into body from extensions.http_get(p_url);
  return public.dict_import(p_kind, body::jsonb);
end $$;
revoke all on function public.dict_import_url(text, text) from public, anon;
grant execute on function public.dict_import_url(text, text) to authenticated;
