// Links to Mandarin Zest's main products. Every one opens in a new tab and carries UTM tags,
// so Google Analytics on mandarinzest.com and in the app shows visits from the dictionary.
export const MZ = "https://www.mandarinzest.com";
export const APP = `${MZ}/mandarin-zest-app`;   // the app page on mandarinzest.com (it leads to the 7-day free trial)
export function utm(url: string, content: string) {
  return `${url}${url.includes("?") ? "&" : "?"}utm_source=dictionary&utm_medium=referral&utm_campaign=dictionary&utm_content=${encodeURIComponent(content)}`;
}
export const PRODUCTS = [
  { label: "The app", sub: "7 days free", href: APP, key: "app", top: true },
  { label: "The Club", sub: "Live speaking", href: `${MZ}/mandarin-zest-club`, key: "club", top: true },
  { label: "Materials", sub: "Textbooks & readers", href: `${MZ}/shop`, key: "shop", top: true },
  { label: "Bootcamps", sub: "Short live courses", href: `${MZ}/bootcamps`, key: "bootcamps", top: true },
  { label: "Free tools", sub: "Level test & more", href: `${MZ}/quick-hsk-level-test`, key: "tools", top: false },
  { label: "Blog", sub: "Tips & guides", href: `${MZ}/blog/our-blog-1`, key: "blog", top: false },
];
