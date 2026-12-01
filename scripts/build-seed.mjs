// Builds the dictionary's seed data (data/seed/*.json) from open datasets. Run: node scripts/build-seed.mjs <sources-dir>
// The seed files are then loaded into Supabase (see supabase/README.md). Nothing here is invented: every field comes
// from a named source, and missing information stays empty.
//
// Sources (licences in DATA-SOURCES.md):
//   <src>/raw/mmah-dictionary.txt                 Make Me a Hanzi dictionary.txt (LGPL-3.0): decomposition, radical, etymology
//   <src>/npm/node_modules/cedict-json/cedict.json CC-CEDICT (CC BY-SA 4.0): words, pinyin, English, traditional/simplified
//   <src>/npm/node_modules/tatoeba-sentence-pairs-in-mandarin-chinese-english/sentences.json  Tatoeba (CC BY 2.0 FR)
//   <src>/raw/chv/complete.json                   complete-hsk-vocabulary (MIT): HSK 2.0 word levels
//   <src>/hsk3.json                               Mandarin Zest's HSK 3.0 word list (same list as the Club app and the HSK Map)
//   node_modules/hanzi-writer-data                stroke data (Arphic Public License), used here only to count strokes
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pinyin as toPinyin } from "pinyin-pro";
import * as OpenCC from "opencc-js";

const require = createRequire(import.meta.url);
const SRC = process.argv[2] || "../dict-src";
const OUT = path.join(process.cwd(), "data/seed");
fs.mkdirSync(OUT, { recursive: true });
const read = (p) => fs.readFileSync(path.join(SRC, p), "utf8");
const t2s = OpenCC.Converter({ from: "tw", to: "cn" }), s2t = OpenCC.Converter({ from: "cn", to: "tw" });
const isHan = (c) => /\p{Script=Han}/u.test(c);

/* ---------- pinyin helpers ---------- */
const MARKS = { a: "āáǎà", e: "ēéěè", i: "īíǐì", o: "ōóǒò", u: "ūúǔù", ü: "ǖǘǚǜ" };
function syllableMark(s) {               // "hao3" → "hǎo", "lu:4" → "lǜ", "r5" → "r"
  const m = /^([a-zü:]+)([1-5])$/i.exec(s);
  if (!m) return s.replace(/u:/g, "ü");
  let [, base, t] = m; base = base.replace(/u:/g, "ü").replace(/v/g, "ü"); const tone = +t;
  if (tone === 5) return base;
  const low = base.toLowerCase();
  let i = low.indexOf("a"); if (i < 0) i = low.indexOf("e"); if (i < 0 && low.includes("ou")) i = low.indexOf("o");
  if (i < 0) { for (let k = low.length - 1; k >= 0; k--) if ("aeiouü".includes(low[k])) { i = k; break; } }
  if (i < 0) return base;
  const v = low[i], mark = MARKS[v][tone - 1];
  return base.slice(0, i) + (base[i] === base[i].toUpperCase() && base[i] !== base[i].toLowerCase() ? mark.toUpperCase() : mark) + base.slice(i + 1);
}
const numToMarks = (py) => py.split(/\s+/).map(syllableMark).join(" ");
const plain = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ü/g, "u").toLowerCase();

/* ---------- 1. CC-CEDICT ---------- */
const cedict = JSON.parse(read("npm/node_modules/cedict-json/cedict.json"));
const words = [];               // every CC-CEDICT entry
const byS = new Map(), byT = new Map();
for (const e of cedict) {
  if (![...e.simplified].some(isHan)) continue;
  const w = { s: e.simplified, t: e.traditional, pn: e.pinyin, py: numToMarks(e.pinyin), en: e.english };
  words.push(w);
  if (!byS.has(w.s)) byS.set(w.s, []); byS.get(w.s).push(w);
  if (!byT.has(w.t)) byT.set(w.t, []); byT.get(w.t).push(w);
}

/* ---------- 2. HSK ---------- */
const hsk3 = JSON.parse(read("hsk3.json"));          // [{level:"1".."7-9", hanzi, hanzi_trad, pinyin, meaning, types}]
const hsk3Of = new Map();
for (const w of hsk3) {
  const lv = w.level === "7-9" ? 7 : +w.level;
  const cur = hsk3Of.get(w.hanzi);
  if (!cur || lv < cur.level) hsk3Of.set(w.hanzi, { level: lv, pinyin: w.pinyin, meaning: w.meaning, types: w.types, trad: w.hanzi_trad });
}
const chv = JSON.parse(read("raw/chv/complete.json"));
const hsk2Of = new Map();
for (const x of chv) for (const l of x.level) {
  const m = /^old-(\d)$/.exec(l); if (!m) continue;
  const lv = +m[1], cur = hsk2Of.get(x.simplified);
  if (!cur || lv < cur.level) hsk2Of.set(x.simplified, { level: lv, pinyin: x.forms[0]?.transcriptions?.pinyin || "", trad: x.forms[0]?.traditional || "" });
}

/* ---------- 3. words to publish as pages: every HSK 2.0 / 3.0 word ---------- */
// published words = every HSK word + a short list of places people look up (countries, Taiwan's cities…) in extra-words.json
const EXTRA = JSON.parse(fs.readFileSync(new URL("./extra-words.json", import.meta.url), "utf8"));
const pubWords = new Set([...hsk3Of.keys(), ...hsk2Of.keys(), ...EXTRA].filter((w) => [...w].some(isHan)));

/* ---------- 4. characters ---------- */
const mmah = new Map();
for (const line of read("raw/mmah-dictionary.txt").split("\n")) { if (!line.trim()) continue; const o = JSON.parse(line); mmah.set(o.character, o); }
const strokeCount = (c) => { try { return require(`hanzi-writer-data/${c}.json`).strokes.length; } catch { return null; } };

const charSet = new Set();
for (const w of pubWords) for (const c of w) if (isHan(c)) { charSet.add(c); }
for (const w of pubWords) {
  const tr = (hsk3Of.get(w)?.trad) || (hsk2Of.get(w)?.trad) || (byS.get(w)?.[0]?.t) || "";
  for (const c of tr) if (isHan(c)) charSet.add(c);
}
// components one level down (so every component on a page has a page too), when Make Me a Hanzi knows them
for (const c of [...charSet]) {
  const d = mmah.get(c); if (!d?.decomposition) continue;
  for (const p of d.decomposition) if (isHan(p) && mmah.has(p) && (byS.has(p) || byT.has(p))) charSet.add(p);
}

function readings(c) {                     // CC-CEDICT single-character entries for c, as simplified or traditional
  const list = [...(byS.get(c) || []), ...(byT.get(c) || [])].filter((w, i, a) => a.indexOf(w) === i);
  const out = new Map();
  for (const w of list) {
    const key = w.py.toLowerCase();
    if (!out.has(key)) out.set(key, { py: w.py, en: [] });
    if (w.py === w.py.toLowerCase()) out.get(key).py = w.py;          // prefer "shuǐ" over the surname "Shuǐ"
    for (const e of w.en) if (!out.get(key).en.includes(e)) out.get(key).en.push(e);
  }
  // Main reading first: the HSK list's reading when the character is an HSK word on its own (了 → le), then the
  // reading most used for this character inside HSK words (那 → nà, not the rare nuó), surname/variant-only readings last.
  const plainSyl = (x) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const hskPy = (hsk3Of.get(c)?.pinyin || hsk2Of.get(c)?.pinyin || "").toLowerCase();
  const uses = usesOf(c);
  const real = (r) => r.en.filter((e) => !/^(surname|(erhua |old |archaic |)variant of|used in|see )/i.test(e)).length;
  const score = (r) => (real(r) ? 1e6 : 0) + (hskPy && r.py.toLowerCase() === hskPy ? 1e5 : 0) + (uses.get(r.py.toLowerCase()) || 0) * 10 + (r.py === r.py.toLowerCase() ? 5 : 0) + Math.min(real(r), 4);
  return [...out.values()].sort((a, b) => score(b) - score(a));
}
// how often each toned reading of c is used inside HSK words (syllable aligned with the character)
const useCache = new Map();
function usesOf(c) {
  if (useCache.has(c)) return useCache.get(c);
  const m = new Map();
  for (const w of pubWords) {
    if (w.length < 2 || !w.includes(c)) continue;
    const e = (byS.get(w) || []).find((x) => x.py === x.py.toLowerCase()); if (!e) continue;
    const syl = e.py.split(/\s+/); if (syl.length !== w.length) continue;
    [...w].forEach((ch, i) => { if (ch === c) { const k = syl[i].toLowerCase(); m.set(k, (m.get(k) || 0) + 1); } });
  }
  useCache.set(c, m); return m;
}

const charHsk = (c, table) => {          // lowest level of a word containing c (or its other script form)
  let best = null;
  for (const [w, v] of table) if (w.includes(c) || (v.trad || "").includes(c)) if (best === null || v.level < best) best = v.level;
  return best;
};

const characters = [];
for (const c of charSet) {
  const r = readings(c), d = mmah.get(c), sc = strokeCount(c);
  if (!r.length && !d) continue;
  const simpForms = [...new Set((byT.get(c) || []).filter((w) => w.t === c && w.s !== c).map((w) => w.s))];
  const tradForms = [...new Set((byS.get(c) || []).filter((w) => w.s === c && w.t !== c).map((w) => w.t))];
  const comps = d?.decomposition ? [...d.decomposition].filter((p) => isHan(p)) : [];
  characters.push({
    char: c,
    readings: r,                                        // [{py, en[]}] from CC-CEDICT
    mmah_definition: d?.definition || null,
    stroke_count: sc,
    has_strokes: sc !== null,
    radical: d?.radical || null,
    decomposition: d?.decomposition && !d.decomposition.includes("？") ? d.decomposition : null,
    components: comps,
    etymology: d?.etymology || null,                    // {type, hint, semantic, phonetic} from Make Me a Hanzi
    traditional: tradForms, simplified: simpForms,
    script: simpForms.length ? "traditional" : tradForms.length ? "simplified" : "both",
    hsk3_level: charHsk(c, hsk3Of), hsk2_level: charHsk(c, hsk2Of),
  });
}

/* ---------- 5. word rows ---------- */
const wordRows = words.map((w) => ({ simplified: w.s, traditional: w.t, pinyin: w.py, pinyin_num: w.pn, english: w.en,
  published: pubWords.has(w.s) }));
// HSK words missing from CC-CEDICT still get a row, from the HSK list itself
for (const w of pubWords) if (!byS.has(w)) {
  const h = hsk3Of.get(w) || hsk2Of.get(w);
  wordRows.push({ simplified: w, traditional: h.trad || s2t(w), pinyin: h.pinyin, pinyin_num: null, english: h.meaning ? [h.meaning] : [], published: true });
}
const hskRows = [];
for (const [w, v] of hsk3Of) hskRows.push({ item: w, kind: "word", version: "3.0", level: v.level, pinyin: v.pinyin, meaning: v.meaning, pos: v.types || null });
for (const [w, v] of hsk2Of) hskRows.push({ item: w, kind: "word", version: "2.0", level: v.level, pinyin: v.pinyin, meaning: null, pos: null });

/* ---------- 6. example sentences (Tatoeba) ---------- */
const pairs = JSON.parse(read("npm/node_modules/tatoeba-sentence-pairs-in-mandarin-chinese-english/sentences.json"));
const sent = new Map();
for (const [zid, zh, eid, en] of pairs) {
  if (sent.has(zid)) continue;
  const z = zh.trim();
  if (z.length < 4 || z.length > 22) continue;
  if (/[A-Za-z0-9０-９Ａ-Ｚａ-ｚ「」『』《》<>“”"]/.test(z)) continue;          // names, numbers, quotes: skip
  sent.set(zid, { id: +zid, zh: z, en_id: +eid, en: en.trim() });
}
const levelOfChar = new Map(characters.map((c) => [c.char, c.hsk3_level ?? 9]));
const sentences = [...sent.values()].map((s) => {
  const zs = t2s(s.zh), zt = s2t(zs);
  const diff = Math.max(...[...zs].filter(isHan).map((c) => levelOfChar.get(c) ?? 9));
  return { ...s, zh_s: zs, zh_t: zt, diff };
}).filter((s) => s.diff <= 7);
sentences.sort((a, b) => a.diff - b.diff || Math.abs(a.zh_s.length - 10) - Math.abs(b.zh_s.length - 10));

const PER = 3, picked = new Map();      // sentence id → sentence
function pick(target, key, max = PER) {
  const out = [];
  for (const s of sentences) {
    if (out.length >= max) break;
    if (s.zh_s.includes(key) || s.zh_t.includes(key)) {
      if (out.some((o) => o.zh_s === s.zh_s)) continue;
      out.push(s.id); picked.set(s.id, s);
    }
  }
  target.sentence_ids = out;
}
for (const c of characters) pick(c, c.char);
const pubRows = wordRows.filter((w) => w.published);
const seenPub = new Set();
for (const w of pubRows) { if (seenPub.has(w.simplified)) { w.sentence_ids = []; continue; } seenPub.add(w.simplified); if (w.simplified.length > 1) pick(w, w.simplified); else w.sentence_ids = []; }
// Sentence pinyin: tones from pinyin-pro (reads each character in context), grouped into words with CC-CEDICT
// (longest match), and a word's CC-CEDICT pinyin when it has only one reading. Marked as automatic on the site.
function sentencePinyin(zh) {
  const syl = toPinyin(zh, { type: "array", nonZh: "consecutive" });
  const out = []; let i = 0;
  while (i < zh.length) {
    const ch = zh[i];
    if (!isHan(ch)) { if (out.length) out[out.length - 1] += ch; else out.push(ch); i++; continue; }
    let len = 1;
    for (let L = Math.min(6, zh.length - i); L > 1; L--) if (byS.has(zh.slice(i, i + L))) { len = L; break; }
    const w = zh.slice(i, i + len), entries = (byS.get(w) || []).filter((e) => e.py === e.py.toLowerCase());
    const readingsLower = [...new Set(entries.map((e) => e.py))];
    out.push(len > 1 && readingsLower.length === 1 ? readingsLower[0].replace(/\s+/g, "") : syl.slice(i, i + len).join(""));
    i += len;
  }
  return out.join(" ").replace(/\s+([，。！？、；：])/g, "$1");
}
const sentenceRows = [...picked.values()].map((s) => ({ id: s.id, zh_s: s.zh_s, zh_t: s.zh_t,
  pinyin: sentencePinyin(s.zh_s), english: s.en, source: "tatoeba", source_ids: [s.id, s.en_id], hsk_level: s.diff }));

/* ---------- 7. radicals (the 214 Kangxi radicals) ---------- */
const KX_STROKES = [[1, 6, 1], [7, 29, 2], [30, 60, 3], [61, 94, 4], [95, 117, 5], [118, 146, 6], [147, 166, 7], [167, 175, 8], [176, 186, 9], [187, 194, 10], [195, 200, 11], [201, 204, 12], [205, 208, 13], [209, 210, 14], [211, 211, 15], [212, 213, 16], [214, 214, 17]];
const radNames = JSON.parse(read("kangxi-names.json"));   // [{n, char, name}] from the Unicode Kangxi Radicals block (U+2F00–2FD5)
// common position variants → their Kangxi radical (only well-known equivalences)
const VARIANTS = { "氵": "水", "氺": "水", "扌": "手", "忄": "心", "㣺": "心", "亻": "人", "𠆢": "人", "讠": "言", "訁": "言", "钅": "金", "釒": "金", "饣": "食", "飠": "食",
  "纟": "糸", "糹": "糸", "艹": "艸", "⺿": "艸", "辶": "辵", "⻌": "辵", "刂": "刀", "⺈": "刀", "犭": "犬", "礻": "示", "衤": "衣", "灬": "火", "罒": "网", "⺲": "网", "⺮": "竹",
  "牜": "牛", "攵": "攴", "爫": "爪", "⺼": "肉", "王": "玉", "⺶": "羊", "⺷": "羊", "𦍌": "羊", "龵": "手", "⺌": "小", "⺍": "小", "彑": "彐", "⺆": "冂", "⻊": "足",
  "⻏": "邑", "⻖": "阜", "阝": "阜", "⺗": "心", "⺀": "冫", "丬": "爿", "⻗": "雨", "⻆": "角", "⺧": "牛", "⻠": "食", "⻢": "馬", "马": "馬", "鸟": "鳥", "鱼": "魚",
  "页": "頁", "贝": "貝", "车": "車", "见": "見", "门": "門", "韦": "韋", "风": "風", "龙": "龍", "齿": "齒", "麦": "麥", "黾": "黽", "长": "長", "卤": "鹵", "龟": "龜", "⻓": "長" };
const radNum = new Map(radNames.map((r) => [r.char, r.n]));
const radicalOf = (r) => radNum.get(r) ?? radNum.get(VARIANTS[r]) ?? null;
const radicals = radNames.map((r) => {
  const sc = KX_STROKES.find(([a, b]) => r.n >= a && r.n <= b)[2];
  const rd = readings(r.char)[0];
  const variants = Object.entries(VARIANTS).filter(([, k]) => k === r.char).map(([v]) => v);
  return { number: r.n, radical: r.char, unicode_name: r.name, meaning: r.name.toLowerCase(), stroke_count: sc,
    pinyin: rd ? rd.py : null, variants };
});
for (const c of characters) c.radical_number = c.radical ? radicalOf(c.radical) : null;

/* ---------- write ---------- */
const write = (name, data) => { fs.writeFileSync(path.join(OUT, name), JSON.stringify(data)); return `${name} ${data.length} rows ${(fs.statSync(path.join(OUT, name)).size / 1e6).toFixed(1)} MB`; };
console.log(write("characters.json", characters));
console.log(write("radicals.json", radicals));
console.log(write("sentences.json", sentenceRows));
console.log(write("hsk.json", hskRows));
const CH = 25000;
for (let i = 0; i * CH < wordRows.length; i++) console.log(write(`words-${String(i + 1).padStart(2, "0")}.json`, wordRows.slice(i * CH, (i + 1) * CH)));
console.log("published words", pubRows.length, "characters", characters.length, "with strokes", characters.filter((c) => c.has_strokes).length);
