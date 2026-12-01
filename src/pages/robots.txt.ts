export function GET() {
  return new Response(`User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /search/\n\nSitemap: https://dictionary.mandarinzest.com/sitemap-index.xml\n`, { headers: { "Content-Type": "text/plain" } });
}
