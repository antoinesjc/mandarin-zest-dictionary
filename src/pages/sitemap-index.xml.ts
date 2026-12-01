const SITE = "https://dictionary.mandarinzest.com";
export function GET() {
  const today = new Date().toISOString().slice(0, 10);
  const maps = ["characters", "words", "radicals", "hsk", "pages"];
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${maps.map((m) => `<sitemap><loc>${SITE}/sitemap-${m}.xml</loc><lastmod>${today}</lastmod></sitemap>`).join("\n")}\n</sitemapindex>\n`, { headers: { "Content-Type": "application/xml" } });
}
