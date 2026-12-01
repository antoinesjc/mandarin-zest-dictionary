# Putting the dictionary online: step-by-step guide

This guide takes the dictionary from this GitHub repository to **https://dictionary.mandarinzest.com**.
You don't need to know anything about servers. Follow the parts in order; each step says exactly what to click.

**How it fits together**

- **GitHub** (this repository) holds the code.
- **Supabase** (the Club app's project, already set up) holds the dictionary data in tables starting with `dict_`.
- **Cloudflare Pages** builds the site from GitHub + Supabase and serves it, free, on your own subdomain.
- **mandarinzest.com** (Odoo) stays exactly as it is. It only gets links to the dictionary.

Nothing secret is needed by the website: it only uses Supabase's *publishable* key, which can read published
dictionary data and nothing else. Never paste the Supabase *service role* key or a database password anywhere.

---

## A. Supabase (already done)

The database is ready. For reference, this is what exists and how to redo it if ever needed:

1. **Tables**: `dict_characters`, `dict_words`, `dict_sentences`, `dict_radicals`, `dict_hsk`, `dict_products`, `dict_searches`,
   created by `supabase/migrations/001_dictionary_schema.sql`, with the import and admin functions in `002_import.sql` and `003_admin.sql`.
   To recreate them: Supabase dashboard → your project → **SQL Editor** → **New query** → paste each file in order → **Run**.
2. **Data**: loaded from the seed files in `data/seed/`. To reload one, run in the SQL Editor (example for characters):
   `select public.dict_import_url('characters', 'https://raw.githubusercontent.com/antoinesjc/mandarin-zest-dictionary/main/data/seed/characters.json');`
3. **Who can change data**: only Club admins (the same people who are admins in the Club app). Everyone else can only read published entries.
4. **Keys** (Supabase dashboard → **Project Settings** → **API Keys**): the site uses the **Publishable key** (`sb_publishable_…`). That's the only key you'll ever copy for the dictionary.
5. **Backups**: Supabase dashboard → **Database** → **Backups**. The paid plan keeps daily backups for 7 days; on the free plan, make your own: on this page or with the admin's Import page you can always re-import the seed files, and once a month download a copy: SQL Editor → run `select * from dict_characters` (then words, sentences…) → **Download CSV**.

## B. Cloudflare Pages (create the site)

1. Go to **dash.cloudflare.com** and sign in (the same account that manages mandarinzest.com's DNS).
2. In the left menu: **Workers & Pages** → **Create** → **Pages** tab → **Connect to Git**.
3. Choose **GitHub**, allow Cloudflare to see the repository **antoinesjc/mandarin-zest-dictionary** (you can allow only that one), then select it → **Begin setup**.
4. Fill in:
   - **Project name**: `mandarin-zest-dictionary`
   - **Production branch**: `main`
   - **Framework preset**: `Astro`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
5. Open **Environment variables (advanced)** and add (as plain text, they're public values):

   | Variable name | Value |
   |---|---|
   | `PUBLIC_SUPABASE_URL` | `https://eypehvhcqzhwssydvrhn.supabase.co` |
   | `PUBLIC_SUPABASE_KEY` | `sb_publishable_sFnX5WLyN96IvLDDRY96mw_6dJaG6BG` |
   | `PUBLIC_GA_ID` | `G-Y4ESTYK0D6` (your GA4 measurement ID; leave it out to switch analytics off) |
   | `NODE_VERSION` | `20` |

6. Click **Save and Deploy**. The first build takes about 3–5 minutes. When it says **Success**, click the link
   ending in `.pages.dev` (for example `mandarin-zest-dictionary.pages.dev`) and check that the homepage and a page such as `/好/` open.

**Check the deployment worked**: open `https://<your-project>.pages.dev/好/`. You should see 好 with its stroke animation.

## C. The address dictionary.mandarinzest.com (Cloudflare DNS)

Because your DNS is already on Cloudflare, Cloudflare creates the record for you.

1. In the Pages project: **Custom domains** tab → **Set up a custom domain**.
2. Type `dictionary.mandarinzest.com` → **Continue**.
3. Cloudflare shows the record it will add: a **CNAME** record, **Name** `dictionary`, **Target** `mandarin-zest-dictionary.pages.dev`
   (use exactly the target Cloudflare shows you; it's your project's `.pages.dev` address). Click **Activate domain**.
4. **If Cloudflare says a record already exists**: go to the mandarinzest.com zone → **DNS** → **Records**, look for any record whose Name is
   `dictionary` (A, AAAA or CNAME). If it's not used for anything else, **Delete** it, then repeat step 2. Don't touch the records for `www`,
   `@` (mandarinzest.com itself), `app` (the Club app) or the email (MX/TXT) records.
5. **Proxy status**: leave it **Proxied** (orange cloud). That is what Cloudflare Pages expects.
6. Wait a few minutes. The domain status turns from **Verifying** / **Initializing** to **Active**.
7. **SSL**: nothing to do. Cloudflare issues the certificate automatically for Pages custom domains. In the mandarinzest.com zone,
   **SSL/TLS** → **Overview** should be **Full** or **Full (strict)** (not "Flexible"); since Odoo already works over HTTPS, it most likely is.

**Check DNS**: open https://dictionary.mandarinzest.com. You can also check from anywhere with https://dnschecker.org (type
`dictionary.mandarinzest.com`, choose **CNAME**).

**Troubleshooting**

| You see | What to do |
|---|---|
| "This site can't be reached" / DNS error | Wait 10–15 minutes; check the CNAME exists in DNS → Records with Name `dictionary`. |
| Error 1014 or 1016 | The CNAME target is wrong: it must be your project's `.pages.dev` address. Delete it and redo step C.2. |
| Too many redirects | SSL/TLS mode is "Flexible": set it to **Full**. |
| Custom domain stuck on "Verifying" | Make sure there's only one `dictionary` record, proxied, then click **Check again**. |
| Old content after an edit | Press **Publish changes** in the admin (or wait for the nightly rebuild), then hard-refresh (Ctrl/Cmd+Shift+R). |

## D. Publish button and nightly rebuild

The site is rebuilt from the database each time Cloudflare builds it. Two ways to trigger a build:

1. **Create a deploy hook**: Pages project → **Settings** → **Builds** (or **Builds & deployments**) → **Deploy hooks** → **Add deploy hook**,
   name `admin-publish`, branch `main` → **Save**. Copy the URL it shows (keep it private: anyone with it can start builds).
2. **Admin "Publish changes" button**: Supabase dashboard → **Edge Functions** → **Secrets** (or Project Settings → Edge Functions) →
   **Add new secret**: name `DICT_DEPLOY_HOOK`, value = the deploy hook URL → **Save**.
3. **Nightly rebuild**: GitHub → this repository → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**:
   name `CF_DEPLOY_HOOK`, value = the same URL. The workflow `.github/workflows/nightly-rebuild.yml` then rebuilds every night at 03:17 Taiwan time.

Pushing code to GitHub also rebuilds the site automatically.

## E. Google Search Console and Analytics

**Search Console** (so Google finds every page):

1. Go to https://search.google.com/search-console. If `mandarinzest.com` is already there as a **Domain** property (verified by DNS),
   the subdomain is already covered: open that property and skip to step 4.
2. Otherwise **Add property** → **URL prefix** → `https://dictionary.mandarinzest.com/` → **Continue**.
3. Verify with **DNS record** (recommended): Search Console gives a TXT value; in Cloudflare → mandarinzest.com → DNS → **Add record**:
   Type `TXT`, Name `@`, Content = the value → **Save** → back in Search Console click **Verify**.
   (Alternative: "Google Analytics" verification works too once the site sends data with your GA ID.)
4. In the property: **Sitemaps** → enter `https://dictionary.mandarinzest.com/sitemap-index.xml` → **Submit**.
   It lists five sitemaps: characters, words, radicals, HSK pages and other pages.
5. **Check indexing** a few days later: **Pages** report (how many pages are indexed), and **URL inspection** → paste a page such as
   `https://dictionary.mandarinzest.com/好/` → **Request indexing** for a few important pages.

**Google Analytics**: the site already sends data to your GA4 property when `PUBLIC_GA_ID` is set (step B.5), in consent mode
(nothing is stored until a visitor clicks "I agree", like on mandarinzest.com). To see the dictionary separately in GA:
**Reports** → add a filter **Hostname** = `dictionary.mandarinzest.com`. Events sent: `search`, `play_audio`, `practise_writing`,
`product_click`, `club_click`, `display_setting`, plus normal page views (character, word, radical and HSK pages are tagged with `page_kind`).

## F. Linking from mandarinzest.com (Odoo)

Nothing on the Odoo site changes except these links:

1. **Menu item**: Odoo → **Website** → **Site** → **Menus** (or in the editor: **Edit Menu**) → **Add Menu Item** → Name `Dictionary`,
   URL `https://dictionary.mandarinzest.com` → **Save**. Drag it where you want it (for example under "Free tools").
2. **Blog posts**: when a post mentions a character or word, link it: select the text → link icon → paste
   `https://dictionary.mandarinzest.com/好/` (character) or `https://dictionary.mandarinzest.com/word/朋友/` (word). Chinese in the address is fine.
3. **Product pages** (HSK books, character workbook): add a line such as "Look up any HSK 1 character in our free dictionary" linking to
   `https://dictionary.mandarinzest.com/hsk/1/`.
4. **Free tools / HSK pages**: link `https://dictionary.mandarinzest.com/hsk/` from the HSK vocabulary lists page, and
   `https://dictionary.mandarinzest.com/radicals/` from the radicals PDF page.

## G. Day-to-day: updates, data, monitoring

- **Edit a character, word, sentence, radical, HSK level or product**: https://dictionary.mandarinzest.com/admin/ → sign in with your Club
  admin email (code by email) → edit → **Save** → **Publish changes**. The site updates 5–10 minutes later.
- **Import many entries**: admin → **Import** → choose the type → upload a CSV or JSON → read the check report → **Import**. Then **Publish changes**.
- **See what's incomplete**: admin → **Incomplete records** (missing pinyin, definitions, stroke data, wrong radicals, duplicates…).
- **What people search**: admin → **Searches**.
- **Add many more characters/words**: re-run `npm run seed` (developer task) after changing `scripts/build-seed.mjs`, push, then reload the seed files (part A.2).
  Cloudflare Pages' free plan allows 20,000 files per site; today's site has about 15,700. Past that, move to Cloudflare Workers' paid plan (US$5/month, 100,000 files).
- **Code updates**: changes pushed to the `main` branch on GitHub are built and published automatically.
- **Errors**: Cloudflare → Pages project → **Deployments** shows each build and its log (a failed build keeps the previous version online).
  Supabase → **Logs** shows database and edge-function errors.
- **Backups**: see A.5. The code is in GitHub; the seed data is in `data/seed/`.
- **Domain renewal and SSL**: the certificate renews itself. Only mandarinzest.com's own registration needs renewing, as today.
