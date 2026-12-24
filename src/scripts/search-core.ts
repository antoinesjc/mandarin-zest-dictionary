// Dictionary search, in the browser: the index (/search-index.json, built with the site) loads on first use,
// then every keystroke is answered locally, so results appear instantly even on a phone.
import { toZhuyin } from "../lib/zhuyin.js";
import { readNumber } from "../lib/numbers";

export type Entry = { y: "c" | "w" | "r" | "n"; k: string; t: string; p: string; e: string; h: number; u: string };
type Row = Entry & { p0: string; pn: string; e0: string; z?: string };

let rows: Row[] | null = null, loading: Promise<Row[]> | null = null;
const TONES: Record<string, [string, number]> = {};
"āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ".split("").forEach((ch, i) => { TONES[ch] = ["aeiouü"[Math.floor(i / 4)], (i % 4) + 1]; });

/** "hǎo rén" → "hao3ren2"; tone-less syllables stay as they are */
export function numbered(py: string) {
  return py.toLowerCase().split(/[\s'’·-]+/).filter(Boolean).map((s) => {
    let tone = 0, out = "";
    for (const ch of s) { const t = TONES[ch]; if (t) { out += t[0]; tone = t[1]; } else out += ch; }
    return out.replace(/ü/g, "v") + (tone || "");
  }).join("");
}
export const toneless = (py: string) => py.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ü/g, "v").toLowerCase().replace(/[\s'’·-]+/g, "");
const isHan = (s: string) => /\p{Script=Han}/u.test(s);
const isZhuyin = (s: string) => /[ㄅ-ㄯ]/.test(s);

export function loadIndex() {
  if (rows) return Promise.resolve(rows);
  return (loading ??= fetch("/search-index.json").then((r) => r.json()).then((list: Entry[]) =>
    (rows = list.map((x) => ({ ...x, p0: toneless(x.p), pn: numbered(x.p), e0: " " + x.e.toLowerCase() + " " })))));
}

// English with nothing found: try the other number ("instant noodle" → "instant noodles", "dumplings" → "dumpling")
export function search(q: string, all: Row[], limit = 12): Row[] {
  // a number (0, 15, 2026, 3.5…): how to say it first, then the dictionary entries for those characters
  const num = readNumber(q);
  if (num) {
    const hit = all.find((r) => r.y !== "r" && r.k === num.s);
    const extra = [num.alt && `also ${num.alt.s} ${num.alt.py}`, num.year && `as a year: ${num.year.s} ${num.year.py}`].filter(Boolean).join(" · ");
    const card = { y: "n", k: num.s, t: num.t, p: num.py, e: `the number ${num.n}${extra ? " · " + extra : ""}`, h: 0, u: hit ? hit.u : `/search/?q=${encodeURIComponent(num.s)}`, p0: "", pn: "", e0: "" } as Row;
    return [card, ...searchOnce(num.s, all, limit)].slice(0, limit);
  }
  const res = searchOnce(q, all, limit), t = q.trim().toLowerCase();
  if (res.length || !/^[a-z][a-z \-']*[a-z]$/.test(t) || t.length < 3) return res;
  for (const alt of [t + "s", t + "es", t.replace(/es$/, ""), t.replace(/s$/, "")]) if (alt !== t && alt.length >= 2) { const r = searchOnce(alt, all, limit); if (r.length) return r; }
  return res;
}
function searchOnce(q: string, all: Row[], limit = 12): Row[] {
  const raw = q.trim();
  if (!raw) return [];
  const score = new Map<Row, number>();
  const add = (r: Row, s: number) => { if ((score.get(r) ?? -1) < s) score.set(r, s); };
  const lvl = (r: Row) => (r.h ? 10 - r.h : 0);              // HSK words first

  if (isHan(raw)) {
    const han = [...raw].filter(isHan).join("");
    for (const r of all) {
      if (r.k === han || r.t === han) add(r, 1000 + (r.y === "c" ? 5 : 0) + (r.k === han ? 10 : 0));
      else if (r.y === "w" && (r.k.startsWith(han) || r.t.startsWith(han))) add(r, 600 + lvl(r) - r.k.length);
      else if (r.y === "w" && han.length > 1 && (r.k.includes(han) || r.t.includes(han))) add(r, 400 + lvl(r) - r.k.length);
      else if (r.y === "r" && (r.k === han || r.t.includes(han))) add(r, 900);
    }
    // a phrase with no entry of its own (e.g. a new slang word): the words inside it, longest first, in reading order
    if (han.length > 1 && ![...score.values()].some((v) => v >= 1000)) {
      const words = new Map<string, Row>(); for (const r of all) if (r.y !== "r") { if (!words.has(r.k) || r.y === "w") words.set(r.k, r); if (!words.has(r.t)) words.set(r.t, r); }
      const chars = [...han]; let i = 0, n = 0;
      while (i < chars.length) { let L = Math.min(8, chars.length - i); while (L > 1 && !words.has(chars.slice(i, i + L).join(""))) L--;
        const r = words.get(chars.slice(i, i + L).join("")); if (r) add(r, 980 - n++); i += L; }
    }
    if (han.length > 1) for (const ch of han) for (const r of all) if (r.y === "c" && (r.k === ch || r.t === ch)) add(r, 500);
  } else if (isZhuyin(raw)) {
    const zq = raw.replace(/\s+/g, "").replace(/ˉ/g, "");
    for (const r of all) {
      if (r.y === "r") continue;
      r.z ??= toZhuyin(r.p).replace(/\s+/g, "");
      if (r.z === zq) add(r, 900 + lvl(r) + (r.y === "c" ? 3 : 0));
      else if (r.z.startsWith(zq)) add(r, 500 + lvl(r) - r.k.length);
    }
  } else {
    const ql = raw.toLowerCase(), q0 = toneless(raw), toned = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]|\d/.test(ql), qn = /\d/.test(ql) ? ql.replace(/[\s'’]+/g, "").replace(/ü/g, "v") : numbered(ql);
    for (const r of all) {
      // pinyin
      if (q0.length && /^[a-zv0-9]+$/.test(toned ? qn : q0)) {
        const exact = toned ? r.pn === qn : r.p0 === q0;
        const pre = toned ? r.pn.startsWith(qn) : r.p0.startsWith(q0);
        if (exact) add(r, 800 + lvl(r) + (r.y === "c" ? 4 : 0) - r.k.length);
        else if (pre && q0.length >= 2) add(r, 450 + lvl(r) - r.k.length * 2);
      }
      // English
      if (ql.length >= 2 && r.y !== "r") {
        // meanings, best first: "good" as the first meaning beats "good" as the 3rd, which beats "good-looking"
        // each meaning without notes in brackets: "Taiwan (abbr.)" → "taiwan"; "Taipei, capital of Taiwan" also counts as "taipei"
        const clean = r.e.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/\b(tw|taiwan|hk) pr\.?/g, " ");
        const means = clean.split(/;\s*/).map((m) => m.replace(/^to /, "").replace(/\s+/g, " ").trim());
        const heads = means.map((m) => m.split(",")[0].trim());
        const bound = /^\(bound form\)/.test(r.e) ? 60 : 0;
        const qm = ql.replace(/^to /, "");
        let i = means.indexOf(qm); if (i < 0) { const j = heads.indexOf(qm); if (j >= 0) i = j; }
        const abbr = i >= 0 && /\babbr\b/.test(r.e.toLowerCase().split(/;\s*/)[i] || "") ? 30 : 0;   // "Taiwan (abbr.)" after the full name 台湾
        if (i === 0) add(r, 900 + lvl(r) - r.k.length * 3 - bound - abbr);
        else if (i > 0) add(r, 700 + lvl(r) - i * 5 - r.k.length * 3 - bound - abbr);
        else { const m = new RegExp("(^|[ ;,])" + ql.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b").exec(clean);
          if (m) add(r, 300 + lvl(r) - r.k.length - bound - Math.min(60, Math.round(m.index / 4))); }   // an early mention beats one deep in a long definition
      }
      if (r.y === "r" && (r.e0.includes(" " + ql + " ") || r.e0.includes(" " + ql))) add(r, 650);
    }
  }
  return [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([r]) => r);
}

export function logSearch(q: string) {
  const w = window as any;
  if (!w.MZD?.sbUrl || !q.trim()) return;
  fetch(`${w.MZD.sbUrl}/rest/v1/rpc/dict_log_search`, { method: "POST", keepalive: true,
    headers: { apikey: w.MZD.sbKey, "Content-Type": "application/json" }, body: JSON.stringify({ p_q: q.trim() }) }).catch(() => {});
  w.mzTrack?.("search", { search_term: q.trim() });
}
