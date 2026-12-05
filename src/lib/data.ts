// Build-time data access. Everything is read once from data/build/*.json (see scripts/export-data.mjs)
// and indexed in memory, so building thousands of pages stays fast.
import fs from "node:fs";
import path from "node:path";
import { toZhuyin } from "./zhuyin.js";

export type Reading = { py: string; en: string[] };
export type Char = {
  char: string; readings: Reading[]; mmah_definition: string | null; explanation?: string | null;
  stroke_count: number | null; has_strokes: boolean; radical: string | null; radical_number: number | null;
  decomposition: string | null; components: string[]; etymology: { type?: string; hint?: string; semantic?: string; phonetic?: string } | null;
  traditional: string[]; simplified: string[]; script: "both" | "simplified" | "traditional";
  hsk3_level: number | null; hsk2_level: number | null; frequency_rank?: number | null; sentence_ids: number[]; published?: boolean;
};
export type WordRow = { id: number; simplified: string; traditional: string; pinyin: string; english: string[]; pos?: string | null;
  usage_note?: string | null; taiwan_note?: string | null; sentence_ids?: number[] };
export type Word = { s: string; t: string; readings: { py: string; en: string[]; t: string }[]; pos: string | null; usage: string | null;
  taiwan: string | null; sentence_ids: number[]; hsk3: number | null; hsk2: number | null };
export type Sentence = { id: number; zh_s: string; zh_t: string; pinyin: string | null; english: string; source: string; source_ids: number[]; hsk_level: number | null };
export type Radical = { number: number; radical: string; variants: string[]; pinyin: string | null; meaning: string | null; stroke_count: number | null; explanation?: string | null };
export type Product = { id: number; title: string; blurb: string | null; url: string; image: string | null; cta: string; page_kinds: string[]; hsk_levels: number[]; script: string; priority: number };
export type Hsk = { item: string; kind: string; version: "2.0" | "3.0"; level: number; pinyin: string | null; meaning: string | null; pos: string | null };

const DIR = path.join(process.cwd(), "data/build");
const load = <T>(n: string): T[] => JSON.parse(fs.readFileSync(path.join(DIR, n + ".json"), "utf8"));

let cache: ReturnType<typeof build> | null = null;
export function db() { return (cache ??= build()); }

function build() {
  const chars = load<Char>("characters").filter((c) => c.published !== false);
  const charMap = new Map(chars.map((c) => [c.char, c]));
  // Old variants ("old variant of 春[chun1]"): older ways of writing another character. They are not the
  // traditional form of anything and not part of HSK, whatever the source data says (旾 had "traditional, HSK 3").
  for (const c of chars) if (isOldVariant(c)) { c.hsk2_level = null; c.hsk3_level = null; }
  const sentences = new Map(load<Sentence>("sentences").map((s) => [s.id, s]));
  const radicals = load<Radical>("radicals").sort((a, b) => a.number - b.number);
  const radByNum = new Map(radicals.map((r) => [r.number, r]));
  const hsk = load<Hsk>("hsk");
  const hsk3 = new Map<string, Hsk>(), hsk2 = new Map<string, Hsk>();
  for (const h of hsk) if (h.kind === "word") (h.version === "3.0" ? hsk3 : hsk2).set(h.item, h);
  const products = load<Product>("products").sort((a, b) => b.priority - a.priority);

  // words: one page per simplified form, all readings together
  const wordMap = new Map<string, Word>();
  for (const r of load<WordRow>("words")) {
    if (!r.simplified) continue;
    // a row like "旾 → 春: old variant of 春" is not the traditional form of 春: keep it off 春's word page
    if (r.traditional && r.traditional !== r.simplified && (r.english || []).length && (r.english || []).every((e) => REF.test(e)) && (r.english || []).some((e) => OLD_VAR.test(e))) continue;
    let w = wordMap.get(r.simplified);
    if (!w) {
      w = { s: r.simplified, t: r.traditional, readings: [], pos: r.pos ?? null, usage: r.usage_note ?? null, taiwan: r.taiwan_note ?? null,
        sentence_ids: [], hsk3: hsk3.get(r.simplified)?.level ?? null, hsk2: hsk2.get(r.simplified)?.level ?? null };
      wordMap.set(r.simplified, w);
    }
    const lower = r.pinyin === r.pinyin.toLowerCase();
    // proper nouns: CC-CEDICT writes "Tái wān"; written the usual way, syllables join and a capital starts a new word (Táiwān, Zhōnghuá Rénmín Gònghéguó)
    const py = /^\p{Lu}/u.test(r.pinyin) ? r.pinyin.split(" ").reduce((o, x, i) => o + (i && /^\p{Lu}/u.test(x) ? " " : "") + x, "") : r.pinyin;
    const reading = { py, en: r.english || [], t: r.traditional };
    if (lower) w.readings.unshift(reading); else w.readings.push(reading);     // proper-noun readings (capitalised) last
    if (!w.pos && r.pos) w.pos = r.pos;
    w.usage ||= r.usage_note ?? null; w.taiwan ||= r.taiwan_note ?? null;
    for (const id of r.sentence_ids || []) if (!w.sentence_ids.includes(id)) w.sentence_ids.push(id);
  }
  for (const w of wordMap.values()) {
    // readings that only point to another word ("variant of 復習") go after real definitions
    w.readings.sort((a, b) => Number(isOnlyReference(a.en)) - Number(isOnlyReference(b.en)));
    const h = hsk3.get(w.s);
    // the HSK list's pinyin is the reading taught at that level: put the matching reading first
    if (h?.pinyin) {
      const k = plain(h.pinyin).replace(/\s/g, ""); const i = w.readings.findIndex((r) => plain(r.py).replace(/\s/g, "") === k);
      if (i > 0) w.readings.unshift(...w.readings.splice(i, 1));
      // show the reading the way the HSK list writes it (xuéxí, not CC-CEDICT's xué xí) when it is the same reading
      if (i >= 0 && h.pinyin.replace(/\s/g, "").normalize("NFC") === w.readings[0].py.replace(/\s/g, "").normalize("NFC")) w.readings[0].py = h.pinyin;
    }
    if (!w.pos && h?.pos) w.pos = h.pos;
    if (!w.readings.length && h) w.readings.push({ py: h.pinyin || "", en: h.meaning ? [h.meaning] : [], t: w.t });
  }
  const words = [...wordMap.values()];

  // traditional forms of each character as actually written in the words (方法 → 方法, 台湾 → 臺灣), to drop rare
  // variants CC-CEDICT lists as "traditional" (法 → 㳒, 德 → 悳) when the character is written the same in Taiwan
  const tradSeen = new Map<string, Map<string, number>>();
  for (const w of words) { const S = [...w.s], T = [...w.t]; if (S.length !== T.length || S.length < 2) continue;
    S.forEach((ch, i) => { const m = tradSeen.get(ch) ?? new Map(); m.set(T[i], (m.get(T[i]) ?? 0) + 1); tradSeen.set(ch, m); }); }
  for (const c of chars) {
    const seen = tradSeen.get(c.char);
    if (c.script !== "simplified" || !seen || !c.traditional.length) continue;
    const used = c.traditional.filter((t) => seen.has(t)).sort((a, b) => seen.get(b)! - seen.get(a)!);
    if (used.length) c.traditional = used;
    else if (seen.has(c.char)) { c.traditional = []; c.script = "both"; }
  }
  // meanings: everyday senses before proper-noun ones (France, Taiwan (abbr.), surname…), which CC-CEDICT lists first
  const PROPER = (e: string) => { const t = e.replace(/^\([^)]*\)\s*/, ""); return (/^\p{Lu}/u.test(t) && !/^(I|OK|Mr|Mrs|Ms|Dr|TV|DNA)\b/.test(t)) || /^(abbr\. for|surname|taiwan pr|variant of|old variant|used in)/i.test(t); };
  for (const c of chars) for (const r of c.readings) if (r.en.some((e) => !PROPER(e))) r.en = [...r.en.filter((e) => !PROPER(e)), ...r.en.filter(PROPER)];

  // which words contain each character (simplified or traditional form)
  const wordsByChar = new Map<string, Word[]>();
  for (const w of words) for (const c of new Set([...w.s, ...w.t])) { if (!wordsByChar.has(c)) wordsByChar.set(c, []); wordsByChar.get(c)!.push(w); }
  const lvl = (w: Word) => w.hsk3 ?? 10;
  // words that only point to another word (erhua or old variants) don't make good examples
  for (const [k, list] of wordsByChar) wordsByChar.set(k, list.filter((w) => !w.readings.every((r) => isOnlyReference(r.en))));
  for (const list of wordsByChar.values()) list.sort((a, b) => lvl(a) - lvl(b) || a.s.length - b.s.length);

  const charsByRadical = new Map<number, Char[]>(), charsByComponent = new Map<string, Char[]>();
  const clvl = (c: Char) => c.hsk3_level ?? 10;
  for (const c of chars) {
    if (c.radical_number) { if (!charsByRadical.has(c.radical_number)) charsByRadical.set(c.radical_number, []); charsByRadical.get(c.radical_number)!.push(c); }
    for (const p of new Set(c.components)) { if (!charsByComponent.has(p)) charsByComponent.set(p, []); charsByComponent.get(p)!.push(c); }
  }
  // sound families: characters whose sound part (Make Me a Hanzi etymology "phonetic") is the same character
  const charsByPhonetic = new Map<string, Char[]>();
  for (const c of chars) {
    const ph = c.etymology?.type === "pictophonetic" ? c.etymology.phonetic : null;
    if (!ph || [...ph].length !== 1 || ph === c.char) continue;
    if (!charsByPhonetic.has(ph)) charsByPhonetic.set(ph, []); charsByPhonetic.get(ph)!.push(c);
  }
  for (const m of [charsByRadical, charsByComponent, charsByPhonetic]) for (const l of m.values()) l.sort((a, b) => clvl(a) - clvl(b) || (a.stroke_count ?? 99) - (b.stroke_count ?? 99));

  return { chars, charMap, words, wordMap, wordsByChar, sentences, radicals, radByNum, charsByRadical, charsByComponent, charsByPhonetic, hsk, hsk3, hsk2, products };
}

/* ---------- helpers ---------- */
export const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ü/g, "v").toLowerCase();
export const zhuyin = (py: string) => toZhuyin(py);
export const mainReading = (c: Char): Reading | null => c.readings[0] ?? null;
const REF = /^(surname |(erhua |old |archaic |Japanese |)variant of|used in |see |also written )/i;
const OLD_VAR = /^(old |archaic )variant of /i;
/** every meaning of the main reading only says "old variant of X" (or points elsewhere, with at least one old variant) */
export function isOldVariant(c: { readings: { en: string[] }[] }) {
  const en = c.readings?.[0]?.en || [];
  return en.length > 0 && en.every((e) => REF.test(e)) && en.some((e) => OLD_VAR.test(e));
}
export const isOnlyReference = (en: string[] | undefined) => !(en || []).some((e) => !REF.test(e));
/** CC-CEDICT measure-word notes ("CL:個|个[ge4],位[wei4]") → ["个", "位"] */
export function measureWords(en: string[] | undefined) {
  const cl = (en || []).find((e) => /^CL:/.test(e)); if (!cl) return [];
  return cl.slice(3).split(",").map((x) => x.replace(/\[.*?\]/g, "").split("|").pop()!.trim()).filter(Boolean);
}
export const meanings = (en: string[] | undefined) => (en || []).filter((e) => !/^CL:/.test(e)).map((e) => e.replace(/\[[A-Za-z0-9: ]+\]/g, "").replace(/\|[^\s;,)]+/g, ""));
export function shortMeaning(en: string[] | undefined, n = 3) {
  const RARE = /^\((archaic|old|literary|classical|dialect|obsolete)\)/i;   // rare senses go after the common ones
  const list = (en || []).filter((e) => !REF.test(e) && !/^CL:/.test(e)).sort((x, y) => Number(RARE.test(x)) - Number(RARE.test(y)));
  // CC-CEDICT cross-references carry pinyin in brackets: 好玩[hao3 wan2] → 好玩
  return (list.length ? list : en || []).slice(0, n).join("; ").replace(/\[[A-Za-z0-9: ]+\]/g, "").replace(/\|[^\s;,)]+/g, "");
}
/* CC-CEDICT cross-references ("old variant of 春[chun1]", "see 好玩[hao3 wan2]", "variant of 復習|复习[fu4 xi2]")
   → links to the character or word page when we have one (3 Dec 2026). */
const escH = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const REF_RX = /([\p{Script=Han}·]+)(?:\|([\p{Script=Han}·]+))?\[([A-Za-z0-9:, ]+)\]/gu;
/** the form (traditional or simplified) of a reference that has a page here, and its URL */
export function refTarget(a: string, b?: string): { text: string; url: string } | null {
  for (const x of [b, a].filter(Boolean) as string[]) {
    if ([...x].length === 1 && charHasPage(x)) return { text: x, url: `/${x}/` };
    if ([...x].length > 1 && wordHasPage(x)) return { text: x, url: `/word/${x}/` };
  }
  return null;
}
export function linkRefs(text: string) {
  return escH(text).replace(REF_RX, (_m, a: string, b: string | undefined) => {
    const t = refTarget(a, b), shown = b || a;
    return t ? `<a href="${t.url}" class="link zh">${t.text}</a>` : `<span class="zh">${shown}</span>`;
  }).replace(/\|[^\s;,)]+/g, "");
}
export function shortMeaningHtml(en: string[] | undefined, n = 3) {
  const RARE = /^\((archaic|old|literary|classical|dialect|obsolete)\)/i;
  const list = (en || []).filter((e) => !REF.test(e) && !/^CL:/.test(e)).sort((x, y) => Number(RARE.test(x)) - Number(RARE.test(y)));
  return (list.length ? list : en || []).slice(0, n).map(linkRefs).join("; ");
}
export const meaningsHtml = (en: string[] | undefined) => (en || []).filter((e) => !/^CL:/.test(e)).map(linkRefs);
/** When every meaning only points elsewhere ("old variant of 春"), the entry it points to. */
export function variantOf(en: string[] | undefined): { label: string; text: string; url: string } | null {
  if (!en?.length || !isOnlyReference(en)) return null;
  for (const e of en) {
    const m = e.match(/^(.*?)\s*([\p{Script=Han}·]+)(?:\|([\p{Script=Han}·]+))?\[/u);
    if (!m) continue;
    const t = refTarget(m[2], m[3]);
    if (t) return { label: m[1].replace(/\s+$/, "") || "see", ...t };
  }
  return null;
}
export const hskLabel = (n: number | null | undefined) => (n == null ? null : n === 7 ? "HSK 7–9" : `HSK ${n}`);

/** A character page is worth indexing when it has a real definition and either stroke data or words that use it. */
export function charIsRich(c: Char) {
  const d = db(); const r = mainReading(c);
  return !!r && shortMeaning(r.en).length > 0 && (c.has_strokes || (d.wordsByChar.get(c.char)?.length ?? 0) > 0);
}
export const charHasPage = (ch: string) => db().charMap.has(ch);
export const wordHasPage = (w: string) => db().wordMap.has(w);
export const charUrl = (ch: string) => `/${ch}/`;
export const wordUrl = (w: string) => `/word/${w}/`;
export const radicalUrl = (r: Radical) => `/radicals/${r.radical}/`;

/** Products for a page, chosen by the rules stored with each product (page kind, HSK level, script). */
export function productsFor(kind: string, opts: { level?: number | null; script?: string } = {}, max = 2) {
  const out: Product[] = [];
  for (const p of db().products) {
    if (!p.page_kinds.includes(kind)) continue;
    if (p.hsk_levels.length && (opts.level == null || !p.hsk_levels.includes(opts.level))) continue;
    if (p.script !== "any" && p.script !== opts.script) continue;
    out.push(p); if (out.length >= max) break;
  }
  return out;
}

/** Ideographic Description Characters → plain-English layout */
export const IDC: Record<string, string> = { "⿰": "left and right", "⿱": "top and bottom", "⿲": "left, middle and right", "⿳": "top, middle and bottom",
  "⿴": "surrounded on all sides", "⿵": "surrounded from above", "⿶": "surrounded from below", "⿷": "surrounded from the left",
  "⿸": "surrounded from the upper left", "⿹": "surrounded from the upper right", "⿺": "surrounded from the lower left", "⿻": "overlaid" };

/** toneless syllable of a character's main reading (mā → ma), to compare sounds */
export const syllable = (ch: string) => { const c = db().charMap.get(ch); const r = c ? mainReading(c) : null; return r ? plain(r.py).replace(/[^a-z]/g, "") : null; };

/** Full breakdown of a character down to its smallest parts (Make Me a Hanzi decompositions), max 3 levels deep */
export type BNode = { char: string; layout: string | null; children: BNode[] };
export function breakdown(ch: string, depth = 0, seen = new Set<string>()): BNode {
  const c = db().charMap.get(ch);
  // stop at simple parts (4 strokes or fewer, like 口, 木, 心): splitting them into single strokes doesn't help learners
  if (depth > 0 && (c?.stroke_count ?? 0) <= 4) return { char: ch, layout: null, children: [] };
  const dec = c?.decomposition || null;
  const parts = dec ? [...dec].filter((p) => /[\u3400-\u9fff\u2e80-\u2fdf\uf900-\ufaff]/.test(p) && p !== ch) : [];
  if (!parts.length || depth >= 3 || seen.has(ch)) return { char: ch, layout: null, children: [] };
  const next = new Set(seen).add(ch);
  return { char: ch, layout: dec && IDC[dec[0]] ? IDC[dec[0]] : null, children: parts.map((p) => breakdown(p, depth + 1, next)) };
}
export const treeDepth = (n: BNode): number => (n.children.length ? 1 + Math.max(...n.children.map(treeDepth)) : 0);
