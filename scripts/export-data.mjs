// Gets the dictionary data the site is built from, into data/build/*.json.
// On Cloudflare Pages (PUBLIC_SUPABASE_URL + PUBLIC_SUPABASE_KEY set): reads the live database, so admin edits
// appear at the next build. Without them (local work): uses the seed files in data/seed.
// Only public, published data is read, with the publishable key (row-level security does the rest).
import fs from "node:fs";
import path from "node:path";

const OUT = path.join(process.cwd(), "data/build");
fs.mkdirSync(OUT, { recursive: true });
const URL_ = process.env.PUBLIC_SUPABASE_URL, KEY = process.env.PUBLIC_SUPABASE_KEY;
const save = (name, rows) => { fs.writeFileSync(path.join(OUT, name + ".json"), JSON.stringify(rows)); console.log(name, rows.length); };

async function all(table, select, filter = "") {
  const rows = [], size = 1000;
  for (let from = 0; ; from += size) {
    const r = await fetch(`${URL_}/rest/v1/${table}?select=${select}${filter}&order=${table === "dict_words" ? "id" : table === "dict_hsk" ? "item" : table === "dict_radicals" ? "number" : table === "dict_characters" ? "char" : "id"}`,
      { headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, Range: `${from}-${from + size - 1}` } });
    if (!r.ok) throw new Error(`${table}: ${r.status} ${await r.text()}`);
    const page = await r.json(); rows.push(...page);
    if (page.length < size) return rows;
  }
}

if (URL_ && KEY) {
  save("characters", await all("dict_characters", "*"));
  save("words", await all("dict_words", "id,simplified,traditional,pinyin,english,pos,usage_note,taiwan_note,sentence_ids", "&published=is.true"));
  save("sentences", await all("dict_sentences", "*"));
  save("radicals", await all("dict_radicals", "*"));
  save("hsk", await all("dict_hsk", "*"));
  save("products", await all("dict_products", "*", "&active=is.true"));
  const top = await fetch(`${URL_}/rest/v1/rpc/dict_top_searches`, { method: "POST", headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" }, body: "{}" });
  save("top-searches", top.ok ? await top.json() : []);
} else {
  console.log("No PUBLIC_SUPABASE_URL / PUBLIC_SUPABASE_KEY: building from data/seed");
  const seed = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), "data/seed", f), "utf8"));
  save("characters", seed("characters.json"));
  const words = fs.readdirSync("data/seed").filter((f) => /^words-\d+\.json$/.test(f)).sort().flatMap(seed).filter((w) => w.published);
  save("words", words.map((w, i) => ({ id: i + 1, ...w })));
  save("sentences", seed("sentences.json"));
  save("radicals", seed("radicals.json"));
  save("hsk", seed("hsk.json"));
  save("products", seed("products.json"));
  save("top-searches", []);
}
