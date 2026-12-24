// Numbers typed in the search box (0, 15, 2026, 3.5, -7, 1,000…) → how to say and write them in Chinese (24 Dec 2026).
// The same rules run in the database for the app (public.dict_number in Supabase), so both give the same answer.
//  - groups of four digits: 万 (10^4), 亿 (10^8), 万亿 (10^12); up to 16 digits
//  - 零 for every gap inside the number, once: 1005 → 一千零五, 10010 → 一万零一十, 100000001 → 一亿零一
//  - 10–19 at the start: 十, not 一十 (15 → 十五, 150000 → 十五万), but 一十 inside (110 → 一百一十)
//  - 两 for 2 before 千 (两千), and for 2 on its own before 万 / 亿 (两万, 两亿); a leading 2 before 百 → 两百 (二百 also given)
//  - decimals digit by digit after 点 (3.14 → 三点一四), negative → 负
//  - 4-digit numbers from 1000 to 2999 are also given as a year, digit by digit (2026 → 二〇二六年)
const D = "零一二三四五六七八九";
const PY: Record<string, string> = { 零: "líng", 〇: "líng", 一: "yī", 二: "èr", 两: "liǎng", 三: "sān", 四: "sì", 五: "wǔ", 六: "liù", 七: "qī", 八: "bā", 九: "jiǔ", 十: "shí", 百: "bǎi", 千: "qiān", 万: "wàn", 亿: "yì", 点: "diǎn", 负: "fù", 年: "nián" };
const TRAD: Record<string, string> = { 两: "兩", 万: "萬", 亿: "億", 点: "點", 负: "負" };
const UNIT4 = ["", "十", "百", "千"], BIG = ["", "万", "亿", "万亿"];

function group(g: string) { // "0205" → 二百零五 (no leading/trailing 零)
  let out = "", gap = false;
  for (let i = 0; i < 4; i++) {
    const d = +g[i], pos = 3 - i;
    if (!d) { if (out) gap = true; continue; }
    if (gap) { out += "零"; gap = false; }
    out += (d === 2 && pos === 3 ? "两" : D[d]) + UNIT4[pos];
  }
  return out;
}
function integer(s: string) {
  s = s.replace(/^0+(?=\d)/, "");
  if (s === "0") return "零";
  const pad = s.padStart(Math.ceil(s.length / 4) * 4, "0"), groups: string[] = [];
  for (let i = 0; i < pad.length; i += 4) groups.push(pad.slice(i, i + 4));
  let out = "", gap = false;
  groups.forEach((g, i) => {
    const big = BIG[groups.length - 1 - i], v = +g;
    if (!v) { if (out) gap = true; return; }
    if (out && (gap || v < 1000)) out += "零";
    gap = false;
    let w = group(g);
    if (w === "二" && big) w = "两";
    out += w + big;
  });
  if (out.startsWith("一十")) out = out.slice(1);
  if (out.startsWith("二百") && s.length === 3) out = "两" + out.slice(1);
  return out;
}
const pinyin = (zh: string) => [...zh].map((c) => PY[c] ?? c).join(" ");
const trad = (zh: string) => [...zh].map((c) => TRAD[c] ?? c).join("");

export type NumberReading = { n: string; s: string; t: string; py: string; alt?: { s: string; py: string }; year?: { s: string; t: string; py: string } };

/** "2026" → { s: 两千零二十六, py: "liǎng qiān líng èr shí liù", year: 二〇二六年 … }; anything that isn't a plain number → null */
export function readNumber(q: string): NumberReading | null {
  let x = q.normalize("NFKC").trim().replace(/[\s,_’']/g, "");
  if (!/^[-−]?\d+(\.\d+)?$/.test(x)) return null;
  const neg = /^[-−]/.test(x); x = x.replace(/^[-−]/, "");
  let [ip, dp] = x.split(".");
  if (ip.replace(/^0+(?=\d)/, "").length > 16) return null;
  let s = integer(ip);
  if (dp) s += "点" + [...dp].map((d) => D[+d]).join("");
  if (neg && /[1-9]/.test(x)) s = "负" + s;
  const shown = (neg ? "−" : "") + Number(ip).toLocaleString("en-US") + (dp ? "." + dp : "");
  const r: NumberReading = { n: shown, s, t: trad(s), py: pinyin(s) };
  if (/两百/.test(s) && !/两千|两万|两亿/.test(s)) { const a = s.replace("两百", "二百"); r.alt = { s: a, py: pinyin(a) }; }
  if (!neg && !dp && /^[12]\d{3}$/.test(q.normalize("NFKC").trim())) { const y = [...ip].map((d) => (d === "0" ? "〇" : D[+d])).join("") + "年"; r.year = { s: y, t: y, py: pinyin(y) }; }
  return r;
}
