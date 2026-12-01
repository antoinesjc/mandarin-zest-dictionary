// The search index, built with the site: characters, words with a page, and the 214 radicals.
import { db, mainReading, shortMeaning, charIsRich } from "../lib/data";

export function GET() {
  const d = db(), out: any[] = [];
  for (const c of d.chars) {
    if (!charIsRich(c)) continue;
    const r = mainReading(c);
    out.push({ y: "c", k: c.char, t: c.traditional[0] || c.simplified[0] || "", p: r?.py || "", e: shortMeaning(r?.en, 3), h: c.hsk3_level || 0, u: `/${c.char}/` });
  }
  for (const w of d.words) {
    if (w.s.length < 2) continue;                           // single characters are covered by their character page
    const r = w.readings[0];
    out.push({ y: "w", k: w.s, t: w.t !== w.s ? w.t : "", p: r?.py || "", e: shortMeaning(r?.en, 3), h: w.hsk3 || 0, u: `/word/${w.s}/` });
  }
  for (const r of d.radicals) out.push({ y: "r", k: r.radical, t: r.variants.join(""), p: r.pinyin || "", e: `radical ${r.number}: ${r.meaning}`, h: 0, u: `/radicals/${r.radical}/` });
  return new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json" } });
}
