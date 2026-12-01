# Mandarin Zest Chinese Dictionary

The free Chinese character dictionary at **dictionary.mandarinzest.com**: every character with animated stroke order, pinyin and zhuyin,
components, radicals, HSK levels (3.0 and 2.0, kept apart), common words and example sentences, in simplified and traditional Chinese.

- **Putting it online**: [DEPLOYMENT.md](DEPLOYMENT.md) (Cloudflare Pages, DNS, Supabase, Google, Odoo).
- **Where the data comes from and the licences**: [DATA-SOURCES.md](DATA-SOURCES.md).

## How it's built

| Part | Choice | Why |
|---|---|---|
| Site | [Astro](https://astro.build) static site + Tailwind CSS, TypeScript | Every page is plain pre-built HTML: fully indexable, very fast, no server to run. One template per page type. |
| Hosting | Cloudflare Pages | Free for commercial use (Vercel's free plan isn't), same Cloudflare account as the DNS. |
| Database | Supabase (the Club app's project), tables `dict_*` | Shared with the Club app so the app can use the same entries later. Row-level security: public read, admin-only write. |
| Search | In the browser, from `/search-index.json` | Instant results while typing, works offline once loaded, no per-search cost. |
| Stroke order | Hanzi Writer + hanzi-writer-data | Real stroke data, never invented. |

Why not Next.js on Vercel (the brief's first idea): Vercel's free plan forbids commercial sites (Pro is US$20/month), and a static Next.js
export writes two files per page, which would pass Cloudflare Pages' 20,000-file limit. Astro writes one file per page.

## Pages

| URL | Template |
|---|---|
| `/` | `src/pages/index.astro` |
| `/好/` (every character) | `src/pages/[char].astro` |
| `/word/朋友/` (every word with a page) | `src/pages/word/[w].astro` |
| `/radicals/`, `/radicals/水/` | `src/pages/radicals/` |
| `/hsk/`, `/hsk/1/` … `/hsk/7-9/` (HSK 3.0), `/hsk/2.0/1/` … (HSK 2.0) | `src/pages/hsk/` |
| `/characters/`, `/characters/strokes/5/`, `/characters/traditional/`, `/characters/simplified/` | `src/pages/characters/` |
| `/vocabulary/`, `/search/`, `/about-the-data/`, `/admin/` | `src/pages/…` |
| `/sitemap-index.xml` (+ characters, words, radicals, hsk, pages), `/robots.txt`, `/search-index.json` | `src/pages/*.ts` |

URLs use the character itself (`/好/`). Browsers show it as 好; on the wire it is percent-encoded (`/%E5%A5%BD/`), which Google handles
and lists like any other address. Simplified and traditional characters are different characters, so 学 and 學 each have their own page
(no duplicate content); single-character words are `noindex` because the character page covers them.

## Working on it

```bash
npm install
npm run seed -- ../dict-src   # rebuild data/seed/*.json from the open datasets (see scripts/build-seed.mjs)
npm run data                  # data/build/*.json: from Supabase if .env has the keys, otherwise from data/seed
npx astro dev                 # local preview
npm run build                 # what Cloudflare runs: data + full static build into dist/
```

Database changes live in `supabase/migrations/`; the admin's "Publish changes" button is the edge function in `supabase/functions/dict-publish/`.
