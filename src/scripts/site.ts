// Runs on every page: search boxes, display settings, mobile menu, cookie choice, speech buttons, click tracking.
import { loadIndex, search, logSearch, type Entry } from "./search-core";
import { toZhuyin } from "../lib/zhuyin.js";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const root = document.documentElement;
const script = () => (root.dataset.script === "t" ? "t" : "s");
const zy = () => root.dataset.pron === "zy";
const TYPE = { c: "Character", w: "Word", r: "Radical", n: "Number" } as const;

function itemHtml(r: Entry, i: number) {
  const head = script() === "t" && r.t ? r.t : r.k;
  const pron = r.p ? (zy() ? toZhuyin(r.p) : r.p) : "";
  return `<li role="option" id="opt-${i}" aria-selected="false"><a href="${r.u}" class="flex items-center gap-3 rounded-xl px-3 py-2 hover:bg-gll">
    <span class="zh ${r.y === "n" ? "max-w-[55%] break-all text-[20px]" : "shrink-0 text-[24px]"} leading-none">${esc(head)}</span>
    <span class="min-w-0 flex-1"><span class="block truncate text-[14px]"><b class="text-green">${esc(pron)}</b> <span class="text-mut">${esc(r.e)}</span></span></span>
    <span class="shrink-0 text-[11px] font-extrabold uppercase tracking-wider text-mut">${r.h ? (r.h === 7 ? "HSK 7–9" : "HSK " + r.h) : TYPE[r.y]}</span></a></li>`;
}

document.querySelectorAll<HTMLFormElement>("[data-search]").forEach((form) => {
  const input = form.querySelector("input")!, list = form.querySelector("ul")!;
  let results: Entry[] = [], active = -1, t = 0;
  const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; };
  const render = () => {
    if (!results.length) { list.innerHTML = input.value.trim() ? `<li class="px-3 py-3 text-[14px] text-mut">No match yet. Try pinyin without tones, or an English word.</li>` : ""; list.hidden = !input.value.trim(); return; }
    list.innerHTML = results.map(itemHtml).join("") + `<li><a href="/search/?q=${encodeURIComponent(input.value.trim())}" class="block rounded-xl px-3 py-2 text-[13px] font-bold text-green hover:bg-gll">See all results →</a></li>`;
    list.hidden = false; input.setAttribute("aria-expanded", "true");
  };
  const run = async () => { const all = await loadIndex(); results = search(input.value, all as any, 8); active = -1; render(); };
  input.addEventListener("focus", () => { loadIndex(); if (input.value.trim()) run(); });
  input.addEventListener("input", () => { clearTimeout(t); t = window.setTimeout(run, 60); });
  input.addEventListener("keydown", (e) => {
    const opts = list.querySelectorAll<HTMLElement>("[role=option]");
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault(); if (!opts.length) return;
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + opts.length) % opts.length;
      opts.forEach((o, i) => o.setAttribute("aria-selected", String(i === active)));
      opts[active].querySelector("a")!.classList.add("bg-gll"); opts.forEach((o, i) => i !== active && o.querySelector("a")!.classList.remove("bg-gll"));
      input.setAttribute("aria-activedescendant", opts[active].id);
    } else if (e.key === "Escape") close();
  });
  form.addEventListener("submit", async (e) => {
    const q = input.value.trim(); if (!q) { e.preventDefault(); return; }
    logSearch(q);
    const all = await loadIndex(); const r = search(q, all as any, 2);
    const pick = active >= 0 ? results[active] : r.length && (r.length === 1 || q === r[0].k || q === r[0].t) ? r[0] : null;
    if (pick) { e.preventDefault(); location.href = pick.u; }
  });
  list.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest("a")) logSearch(input.value); });
  document.addEventListener("click", (e) => { if (!form.contains(e.target as Node)) close(); });
});

/* display settings */
const settings = document.getElementById("settings"), sBtn = document.getElementById("settingsBtn");
const mark = () => settings?.querySelectorAll<HTMLButtonElement>("[data-set]").forEach((b) => {
  const on = (b.dataset.set === "script" ? (root.dataset.script || "s") : (root.dataset.pron || "py")) === b.dataset.v;
  b.classList.toggle("!border-green", on); b.classList.toggle("!bg-gl", on); b.setAttribute("aria-checked", String(on));
});
sBtn?.addEventListener("click", (e) => { e.stopPropagation(); settings!.hidden = !settings!.hidden; mark(); });
settings?.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-set]"); if (!b) return;
  const key = b.dataset.set === "script" ? "script" : "pron";
  root.dataset[key] = b.dataset.v!; try { localStorage.setItem("mzd-" + key, b.dataset.v!); } catch {}
  mark(); (window as any).mzTrack?.("display_setting", { setting: key, value: b.dataset.v });
});
document.addEventListener("click", (e) => { if (settings && !settings.hidden && !settings.contains(e.target as Node) && !sBtn?.contains(e.target as Node)) settings.hidden = true; });

/* mobile menu */
const mBtn = document.getElementById("menuBtn"), mNav = document.getElementById("mobileNav");
mBtn?.addEventListener("click", () => { mNav!.hidden = !mNav!.hidden; mBtn.setAttribute("aria-expanded", String(!mNav!.hidden)); });

/* cookie choice for analytics (Google Analytics loads in "denied" mode until "I agree") */
const consent = document.getElementById("consent");
let choice: string | null = null; try { choice = localStorage.getItem("mzd-consent"); } catch {}
if ((window as any).MZD?.ga && !choice && consent) consent.hidden = false;
consent?.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-c]"); if (!b) return;
  try { localStorage.setItem("mzd-consent", b.dataset.c!); } catch {}
  if (b.dataset.c === "yes") (window as any).gtag?.("consent", "update", { analytics_storage: "granted" });
  consent.hidden = true;
});

/* pronunciation buttons: the browser's own Chinese voice */
document.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-say]"); if (!b || !("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(b.dataset.say!);
  u.lang = script() === "t" ? "zh-TW" : "zh-CN"; u.rate = 0.85;
  const v = speechSynthesis.getVoices().find((x) => x.lang.replace("_", "-").startsWith(u.lang)) || speechSynthesis.getVoices().find((x) => /^zh/i.test(x.lang));
  if (v) u.voice = v;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
  (window as any).mzTrack?.("play_audio", { text: b.dataset.say });
});
if (!("speechSynthesis" in window)) document.querySelectorAll<HTMLElement>("[data-say]").forEach((b) => (b.hidden = true));

/* clicks to Mandarin Zest products: the app (free trial), the Club, materials, bootcamps */
document.addEventListener("click", (e) => {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a[data-product]"); if (!a) return;
  const ev = /app\.mandarinzest\.com|mandarin-zest-app/.test(a.href) ? "app_click" : /mandarin-zest-club/.test(a.href) ? "club_click" : "product_click";
  (window as any).mzTrack?.(ev, { product: a.dataset.product, page_kind: (window as any).MZD?.kind, link_url: a.href });
});
