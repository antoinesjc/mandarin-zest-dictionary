// Separate sitemaps for characters, words, radicals and HSK pages. Only pages worth indexing are listed.
import { db, charIsRich } from "../lib/data";
const SITE = "https://dictionary.mandarinzest.com";
const url = (p: string) => `<url><loc>${SITE}${encodeURI(p)}</loc></url>`;
export function getStaticPaths() { return ["characters", "words", "radicals", "hsk", "pages"].map((name) => ({ params: { name } })); }
export function GET({ params }: { params: { name: string } }) {
  const d = db(); let paths: string[] = [];
  if (params.name === "characters") paths = d.chars.filter(charIsRich).map((c) => `/${c.char}/`);
  if (params.name === "words") paths = d.words.filter((w) => w.s.length > 1 && w.readings.some((r) => r.en.length)).map((w) => `/word/${w.s}/`);
  if (params.name === "radicals") paths = ["/radicals/", ...d.radicals.filter((r) => (d.charsByRadical.get(r.number)?.length ?? 0) > 0).map((r) => `/radicals/${r.radical}/`)];
  if (params.name === "hsk") paths = ["/hsk/", ...["1", "2", "3", "4", "5", "6", "7-9"].map((l) => `/hsk/${l}/`), ...["1", "2", "3", "4", "5", "6"].map((l) => `/hsk/2.0/${l}/`)];
  if (params.name === "pages") paths = ["/", "/characters/", "/vocabulary/", "/characters/traditional/", "/characters/simplified/", "/about-the-data/",
    ...[...new Set(d.chars.map((c) => c.stroke_count).filter(Boolean))].map((n) => `/characters/strokes/${n}/`)];
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map(url).join("\n")}\n</urlset>\n`, { headers: { "Content-Type": "application/xml" } });
}
