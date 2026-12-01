-- Mandarin Zest dictionary: tables live in the Club app's Supabase project, all prefixed dict_ so they never mix
-- with the app's own tables. Everyone can read published entries (the site and the app need them); only Club
-- admins (public.access_role(email) = 'admin', the same admins as the app) can change anything.

create extension if not exists pg_trgm with schema extensions;

-- ---------- characters ----------
create table if not exists public.dict_characters (
  char            text primary key,
  readings        jsonb not null default '[]',      -- [{py, en[]}] from CC-CEDICT (first = main reading)
  mmah_definition text,                              -- short gloss from Make Me a Hanzi
  explanation     text,                              -- our own explanation, written in the admin (optional)
  stroke_count    int,
  has_strokes     boolean not null default false,    -- stroke-order data exists (hanzi-writer-data)
  radical         text,                              -- as written in the character (氵, 亻…)
  radical_number  int,                               -- Kangxi radical number 1–214
  decomposition   text,                              -- Ideographic Description Sequence, e.g. ⿰女子
  components      text[] not null default '{}',
  etymology       jsonb,                             -- {type, hint, semantic, phonetic} from Make Me a Hanzi (historical)
  traditional     text[] not null default '{}',      -- traditional form(s) of this simplified character
  simplified      text[] not null default '{}',      -- simplified form(s) of this traditional character
  script          text not null default 'both' check (script in ('both','simplified','traditional')),
  hsk3_level      int,                               -- lowest HSK 3.0 level of a word that uses it (7 = 7–9)
  hsk2_level      int,                               -- same for HSK 2.0
  frequency_rank  int,                               -- empty until a reliable source is added
  sentence_ids    bigint[] not null default '{}',
  published       boolean not null default true,
  sources         text[] not null default '{cc-cedict,makemeahanzi,hanzi-writer-data}',
  updated_at      timestamptz not null default now()
);
create index if not exists dict_characters_radical on public.dict_characters (radical_number);
create index if not exists dict_characters_hsk3 on public.dict_characters (hsk3_level);

-- ---------- words ----------
create table if not exists public.dict_words (
  id           bigint generated always as identity primary key,
  simplified   text not null,
  traditional  text not null,
  pinyin       text not null default '',             -- tone marks, syllables separated by spaces
  pinyin_num   text,                                  -- CC-CEDICT numbered pinyin (hao3)
  english      text[] not null default '{}',
  pos          text,                                  -- word type (from the HSK list when known)
  usage_note   text,                                  -- our own note, written in the admin
  taiwan_note  text,                                  -- Taiwan vs Mainland differences, written in the admin
  sentence_ids bigint[] not null default '{}',
  published    boolean not null default false,        -- gets its own page (all HSK 2.0 / 3.0 words to start)
  source       text not null default 'cc-cedict',
  updated_at   timestamptz not null default now()
);
create index if not exists dict_words_simplified on public.dict_words (simplified);
create index if not exists dict_words_traditional on public.dict_words (traditional);
create index if not exists dict_words_published on public.dict_words (published) where published;
create index if not exists dict_words_simp_trgm on public.dict_words using gin (simplified extensions.gin_trgm_ops);

-- ---------- HSK classifications (version always explicit, never mixed) ----------
create table if not exists public.dict_hsk (
  item    text not null,                              -- the word (or character) as listed
  kind    text not null default 'word' check (kind in ('word','char')),
  version text not null check (version in ('2.0','3.0')),
  level   int not null check (level between 1 and 7), -- 7 = HSK 3.0 levels 7–9
  pinyin  text,
  meaning text,
  pos     text,
  primary key (item, kind, version)
);
create index if not exists dict_hsk_level on public.dict_hsk (version, level);

-- ---------- radicals ----------
create table if not exists public.dict_radicals (
  number       int primary key check (number between 1 and 214),
  radical      text not null unique,
  variants     text[] not null default '{}',          -- position variants (氵 for 水…)
  pinyin       text,
  meaning      text,                                  -- from the Unicode Kangxi radical name
  stroke_count int,
  explanation  text,                                  -- our own text, written in the admin
  unicode_name text,
  updated_at   timestamptz not null default now()
);

-- ---------- example sentences ----------
create table if not exists public.dict_sentences (
  id         bigint primary key,                      -- Tatoeba sentence id (own sentences: 900000000+)
  zh_s       text not null,
  zh_t       text not null,
  pinyin     text,                                    -- generated automatically, editable
  english    text not null,
  source     text not null default 'tatoeba',
  source_ids bigint[] not null default '{}',          -- [Chinese id, English id] on tatoeba.org
  hsk_level  int,
  updated_at timestamptz not null default now()
);

-- ---------- Mandarin Zest product recommendations ----------
create table if not exists public.dict_products (
  id         bigint generated always as identity primary key,
  title      text not null,
  blurb      text,
  url        text not null,
  image      text,
  cta        text not null default 'See it in the shop',
  -- where to show it: page kinds (character, word, radical, hsk, home), HSK levels, script, or everywhere
  page_kinds text[] not null default '{character,word,radical,hsk,home}',
  hsk_levels int[] not null default '{}',             -- empty = any level
  script     text not null default 'any' check (script in ('any','simplified','traditional')),
  priority   int not null default 0,
  active     boolean not null default true,
  updated_at timestamptz not null default now()
);

-- ---------- search statistics (counts only, no personal data) ----------
create table if not exists public.dict_searches (
  q          text primary key,
  hits       int not null default 1,
  last_at    timestamptz not null default now()
);
create or replace function public.dict_log_search(p_q text)
returns void language sql security definer set search_path = '' as $$
  insert into public.dict_searches (q) select left(lower(trim(p_q)), 40) where length(trim(p_q)) between 1 and 40
  on conflict (q) do update set hits = public.dict_searches.hits + 1, last_at = now();
$$;
grant execute on function public.dict_log_search(text) to anon, authenticated;

-- ---------- access ----------
create or replace function public.dict_is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.access_role(auth.jwt() ->> 'email') = 'admin', false);
$$;
grant execute on function public.dict_is_admin() to anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['dict_characters','dict_words','dict_hsk','dict_radicals','dict_sentences','dict_products','dict_searches'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "admin write" on public.%I', t);
    execute format('create policy "admin write" on public.%I for all to authenticated using (public.dict_is_admin()) with check (public.dict_is_admin())', t);
  end loop;
end $$;
drop policy if exists "public read" on public.dict_characters; create policy "public read" on public.dict_characters for select using (published);
drop policy if exists "public read" on public.dict_words;      create policy "public read" on public.dict_words for select using (true);
drop policy if exists "public read" on public.dict_hsk;        create policy "public read" on public.dict_hsk for select using (true);
drop policy if exists "public read" on public.dict_radicals;   create policy "public read" on public.dict_radicals for select using (true);
drop policy if exists "public read" on public.dict_sentences;  create policy "public read" on public.dict_sentences for select using (true);
drop policy if exists "public read" on public.dict_products;   create policy "public read" on public.dict_products for select using (active);
-- dict_searches: admins only (read via the admin dashboard); visitors only add through dict_log_search()
revoke all on public.dict_searches from anon;
grant select on public.dict_characters, public.dict_words, public.dict_hsk, public.dict_radicals, public.dict_sentences, public.dict_products to anon, authenticated;
grant insert, update, delete on public.dict_characters, public.dict_words, public.dict_hsk, public.dict_radicals, public.dict_sentences, public.dict_products to authenticated;
grant select, delete on public.dict_searches to authenticated;
