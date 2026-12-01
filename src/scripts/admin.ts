// Dictionary admin: sign in with the Club app's email code, then edit, import, check and publish.
// The browser only holds the signed-in admin's session; the database refuses writes from anyone else.
import { createClient } from "@supabase/supabase-js";

const W = window as any;
if (!W.MZD?.sbUrl) { document.getElementById("admin")!.insertAdjacentHTML("beforeend", "<p class=\"mt-6 text-or\">The database isn't connected in this build (PUBLIC_SUPABASE_URL is missing).</p>"); throw new Error("no database"); }
const sb = createClient(W.MZD.sbUrl, W.MZD.sbKey, { auth: { storageKey: "mzd-admin-auth" } });
const $ = (id: string) => document.getElementById(id)!;
const esc = (s: any) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const view = $("view");
const say = (t: string, ok = true) => { $("msg").textContent = t; $("msg").className = "mt-3 min-h-6 text-[14px] font-bold " + (ok ? "text-green" : "text-or"); };
const input = "w-full rounded-xl border-2 border-line px-3 py-2 text-[15px] focus:border-or outline-none";
const lines = (v: string) => v.split("\n").map((x) => x.trim()).filter(Boolean);
const arr = (v: string) => v.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean);
const field = (label: string, name: string, value: any, opts: { area?: boolean; help?: string; rows?: number } = {}) => `
  <label class="block"><span class="text-[13px] font-bold text-mut">${label}</span>
  ${opts.area ? `<textarea name="${name}" rows="${opts.rows ?? 3}" class="${input}">${esc(value)}</textarea>` : `<input name="${name}" value="${esc(value)}" class="${input}" />`}
  ${opts.help ? `<span class="text-[12px] text-mut">${opts.help}</span>` : ""}</label>`;

/* ---------- sign in ---------- */
let email = "";
$("emailForm").addEventListener("submit", async (e) => {
  e.preventDefault(); email = String(new FormData(e.target as HTMLFormElement).get("email")).trim().toLowerCase();
  $("loginMsg").textContent = "Sending…";
  const r = await fetch(`${W.MZD.sbUrl}/functions/v1/send-code`, { method: "POST", headers: { "Content-Type": "application/json", apikey: W.MZD.sbKey }, body: JSON.stringify({ email }) });
  const b = await r.json().catch(() => ({}));
  if (b.ok || b.reason === "wait") { $("codeForm").hidden = false; $("loginMsg").textContent = "Check your inbox for the code."; }
  else $("loginMsg").textContent = b.reason === "not_member" ? "This email isn't on the Club list." : "Couldn't send the code. Try again in a minute.";
});
$("codeForm").addEventListener("submit", async (e) => {
  e.preventDefault(); const token = String(new FormData(e.target as HTMLFormElement).get("code")).trim();
  const { error } = await sb.auth.verifyOtp({ email, token, type: "email" });
  if (error) { $("loginMsg").textContent = "That code didn't work. Check it and try again."; return; }
  start();
});
$("logout").addEventListener("click", async () => { await sb.auth.signOut(); location.reload(); });

async function start() {
  const { data } = await sb.auth.getSession();
  if (!data.session) { $("login").hidden = false; $("app").hidden = true; return; }
  const { data: admin } = await sb.rpc("dict_is_admin");
  if (!admin) { $("login").hidden = false; $("loginMsg").textContent = "This account isn't a Club admin."; await sb.auth.signOut(); return; }
  $("login").hidden = true; $("app").hidden = false; $("who").textContent = data.session.user.email || "";
  show(location.hash.slice(1) || "overview");
}
$("tabs").addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-tab]"); if (b) { location.hash = b.dataset.tab!; show(b.dataset.tab!); } });
function show(tab: string) {
  document.querySelectorAll<HTMLElement>("[data-tab]").forEach((b) => b.classList.toggle("!bg-gl", b.dataset.tab === tab));
  say(""); (TABS[tab] || TABS.overview)();
}

/* ---------- publish: rebuilds the site with the latest data (Cloudflare Pages deploy hook, via an edge function) ---------- */
$("publish").addEventListener("click", async () => {
  say("Starting a new build…");
  const { data, error } = await sb.functions.invoke("dict-publish", { body: {} });
  if (error || !data?.ok) say(data?.error || "The build couldn't start. Is the deploy hook set up? (see DEPLOYMENT.md)", false);
  else say("Build started. The site updates in about 5–10 minutes.");
});

/* ---------- tabs ---------- */
const TABS: Record<string, () => void> = {
  async overview() {
    const count = async (t: string, f?: (q: any) => any) => { let q = sb.from(t).select("*", { count: "exact", head: true }); if (f) q = f(q); return (await q).count ?? 0; };
    const [c, w, wp, s, p] = await Promise.all([count("dict_characters"), count("dict_words"), count("dict_words", (q) => q.eq("published", true)), count("dict_sentences"), count("dict_products", (q) => q.eq("active", true))]);
    view.innerHTML = `<div class="grid gap-3 sm:grid-cols-5">${[["Characters", c], ["Words", w], ["Word pages", wp], ["Sentences", s], ["Active products", p]].map(([l, n]) =>
      `<div class="card p-4"><p class="text-[13px] font-bold text-mut">${l}</p><p class="font-head text-[26px] font-black text-gd">${Number(n).toLocaleString("en")}</p></div>`).join("")}</div>
      <div class="card mt-4 p-5 text-[15px] leading-relaxed"><b>How it works.</b> Edits are saved in the database straight away. The public site is rebuilt from the database when you press <b>Publish changes</b> (and automatically every night), so changes appear on the site 5–10 minutes after publishing.</div>`;
  },

  characters() {
    view.innerHTML = `<form id="find" class="flex max-w-md gap-2"><input name="q" placeholder="Character, e.g. 好" class="${input}" /><button class="btn">Open</button><button type="button" id="newC" class="btn-ghost">New</button></form><div id="ed" class="mt-4"></div>`;
    const open = async (ch: string, isNew = false) => {
      const { data } = isNew ? { data: { char: ch, readings: [], components: [], traditional: [], simplified: [], sentence_ids: [], published: true, script: "both" } } : await sb.from("dict_characters").select("*").eq("char", ch).maybeSingle();
      if (!data) { $("ed").innerHTML = `<p class="text-mut">${esc(ch)} isn't in the dictionary yet. Press New to add it.</p>`; return; }
      const r = (data.readings || []).map((x: any) => `${x.py} | ${(x.en || []).join("; ")}`).join("\n");
      $("ed").innerHTML = `<form id="cf" class="card grid gap-3 p-5 sm:grid-cols-2">
        <p class="sm:col-span-2 zh text-[48px] leading-none">${esc(data.char)} <a class="text-[14px] font-bold text-green underline" href="/${esc(data.char)}/" target="_blank">view page</a></p>
        <div class="sm:col-span-2">${field("Readings (one per line: pinyin | meaning; meaning)", "readings", r, { area: true, rows: 4, help: "The first line is the main reading." })}</div>
        <div class="sm:col-span-2">${field("Explanation (optional, replaces the automatic text; simple HTML allowed)", "explanation", data.explanation, { area: true, rows: 4 })}</div>
        ${field("Stroke count", "stroke_count", data.stroke_count)}${field("Radical (as written)", "radical", data.radical)}
        ${field("Radical number (1–214)", "radical_number", data.radical_number)}${field("Decomposition (IDS)", "decomposition", data.decomposition)}
        ${field("Components", "components", (data.components || []).join(" "), { help: "Separated by spaces" })}${field("Script (both / simplified / traditional)", "script", data.script)}
        ${field("Traditional form(s)", "traditional", (data.traditional || []).join(" "))}${field("Simplified form(s)", "simplified", (data.simplified || []).join(" "))}
        ${field("HSK 3.0 level (1–6, 7 = 7–9)", "hsk3_level", data.hsk3_level)}${field("HSK 2.0 level", "hsk2_level", data.hsk2_level)}
        ${field("Frequency rank (only from a reliable source)", "frequency_rank", data.frequency_rank)}${field("Sentence ids", "sentence_ids", (data.sentence_ids || []).join(" "))}
        <label class="flex items-center gap-2 font-bold"><input type="checkbox" name="published" ${data.published ? "checked" : ""}/> Published (has a page)</label>
        <div class="sm:col-span-2"><button class="btn">Save</button></div></form>`;
      $("cf").addEventListener("submit", async (e) => {
        e.preventDefault(); const f = new FormData(e.target as HTMLFormElement); const num = (k: string) => (String(f.get(k)).trim() ? +String(f.get(k)) : null);
        const row = { char: data.char, readings: lines(String(f.get("readings"))).map((l) => { const [py, en = ""] = l.split("|"); return { py: py.trim(), en: en.split(";").map((x) => x.trim()).filter(Boolean) }; }),
          explanation: String(f.get("explanation")).trim() || null, stroke_count: num("stroke_count"), radical: String(f.get("radical")).trim() || null, radical_number: num("radical_number"),
          decomposition: String(f.get("decomposition")).trim() || null, components: arr(String(f.get("components"))), script: String(f.get("script")).trim() || "both",
          traditional: arr(String(f.get("traditional"))), simplified: arr(String(f.get("simplified"))), hsk3_level: num("hsk3_level"), hsk2_level: num("hsk2_level"),
          frequency_rank: num("frequency_rank"), sentence_ids: arr(String(f.get("sentence_ids"))).map(Number), published: f.get("published") === "on", updated_at: new Date().toISOString() };
        if (!row.readings.length || !row.readings[0].py) return say("Add at least one reading with pinyin.", false);
        const { error } = await sb.from("dict_characters").upsert(row);
        say(error ? "Not saved: " + error.message : `Saved ${row.char}.`, !error);
      });
    };
    $("find").addEventListener("submit", (e) => { e.preventDefault(); const q = String(new FormData(e.target as HTMLFormElement).get("q")).trim(); if (q) open([...q][0]); });
    $("newC").addEventListener("click", () => { const q = (view.querySelector("input[name=q]") as HTMLInputElement).value.trim(); if (q) open([...q][0], true); else say("Type the new character first.", false); });
  },

  words() {
    view.innerHTML = `<form id="find" class="flex max-w-md gap-2"><input name="q" placeholder="Word, e.g. 学习" class="${input}" /><button class="btn">Find</button><button type="button" id="newW" class="btn-ghost">New</button></form><div id="ed" class="mt-4 space-y-4"></div>`;
    const form = (w: any) => `<form class="card grid gap-3 p-5 sm:grid-cols-2" data-id="${w.id ?? ""}">
      <p class="sm:col-span-2 zh text-[34px] leading-none">${esc(w.simplified)} ${w.id ? `<a class="text-[14px] font-bold text-green underline" href="/word/${esc(w.simplified)}/" target="_blank">view page</a>` : ""}</p>
      ${field("Simplified", "simplified", w.simplified)}${field("Traditional", "traditional", w.traditional)}
      ${field("Pinyin (tone marks)", "pinyin", w.pinyin)}${field("Word type", "pos", w.pos)}
      <div class="sm:col-span-2">${field("Meanings (one per line)", "english", (w.english || []).join("\n"), { area: true })}</div>
      <div class="sm:col-span-2">${field("Usage note (optional)", "usage_note", w.usage_note, { area: true })}</div>
      <div class="sm:col-span-2">${field("Taiwan vs mainland note (optional)", "taiwan_note", w.taiwan_note, { area: true })}</div>
      ${field("Sentence ids", "sentence_ids", (w.sentence_ids || []).join(" "))}
      <label class="flex items-center gap-2 font-bold"><input type="checkbox" name="published" ${w.published ? "checked" : ""}/> Has its own page</label>
      <div class="sm:col-span-2"><button class="btn">Save</button></div></form>`;
    const load = async (q: string) => {
      const { data } = await sb.from("dict_words").select("*").or(`simplified.eq.${q},traditional.eq.${q}`).limit(20);
      $("ed").innerHTML = data?.length ? data.map(form).join("") : `<p class="text-mut">No word ${esc(q)} yet. Press New to add it.</p>`;
    };
    $("ed").addEventListener("submit", async (e) => {
      e.preventDefault(); const el = e.target as HTMLFormElement, f = new FormData(el), id = el.dataset.id;
      const row: any = { simplified: String(f.get("simplified")).trim(), traditional: String(f.get("traditional")).trim() || String(f.get("simplified")).trim(), pinyin: String(f.get("pinyin")).trim(),
        pos: String(f.get("pos")).trim() || null, english: lines(String(f.get("english"))), usage_note: String(f.get("usage_note")).trim() || null, taiwan_note: String(f.get("taiwan_note")).trim() || null,
        sentence_ids: arr(String(f.get("sentence_ids"))).map(Number), published: f.get("published") === "on", updated_at: new Date().toISOString() };
      if (!row.simplified || !row.pinyin || !row.english.length) return say("A word needs its characters, pinyin and at least one meaning.", false);
      const { error } = id ? await sb.from("dict_words").update(row).eq("id", +id) : await sb.from("dict_words").insert({ ...row, source: "admin" });
      say(error ? "Not saved: " + error.message : `Saved ${row.simplified}.`, !error);
    });
    $("find").addEventListener("submit", (e) => { e.preventDefault(); const q = String(new FormData(e.target as HTMLFormElement).get("q")).trim(); if (q) load(q); });
    $("newW").addEventListener("click", () => { const q = (view.querySelector("input[name=q]") as HTMLInputElement).value.trim(); $("ed").innerHTML = form({ simplified: q, traditional: q, english: [], published: true }); });
  },

  sentences() {
    view.innerHTML = `<form id="find" class="flex max-w-md gap-2"><input name="q" placeholder="Sentence id, or words it contains" class="${input}" /><button class="btn">Find</button><button type="button" id="newS" class="btn-ghost">New</button></form><div id="ed" class="mt-4 space-y-3"></div>`;
    const form = (s: any) => `<form class="card grid gap-3 p-5" data-id="${s.id ?? ""}">
      <p class="text-[13px] font-bold text-mut">${s.id ? `#${s.id} · ${esc(s.source)}` : "New sentence (our own: id from 900000000)"}</p>
      ${s.id ? "" : field("Id", "id", s.next)}
      ${field("Chinese (simplified)", "zh_s", s.zh_s)}${field("Chinese (traditional)", "zh_t", s.zh_t)}${field("Pinyin", "pinyin", s.pinyin)}${field("English", "english", s.english)}
      <div><button class="btn">Save</button></div></form>`;
    $("find").addEventListener("submit", async (e) => {
      e.preventDefault(); const q = String(new FormData(e.target as HTMLFormElement).get("q")).trim(); if (!q) return;
      const { data } = /^\d+$/.test(q) ? await sb.from("dict_sentences").select("*").eq("id", +q) : await sb.from("dict_sentences").select("*").or(`zh_s.ilike.%${q}%,zh_t.ilike.%${q}%`).limit(20);
      $("ed").innerHTML = data?.length ? data.map(form).join("") : `<p class="text-mut">No sentence found.</p>`;
    });
    $("newS").addEventListener("click", async () => { const { data } = await sb.from("dict_sentences").select("id").gte("id", 900000000).order("id", { ascending: false }).limit(1); $("ed").innerHTML = form({ next: (data?.[0]?.id ?? 899999999) + 1 }); });
    $("ed").addEventListener("submit", async (e) => {
      e.preventDefault(); const el = e.target as HTMLFormElement, f = new FormData(el), id = +(el.dataset.id || String(f.get("id")));
      const row = { id, zh_s: String(f.get("zh_s")).trim(), zh_t: String(f.get("zh_t")).trim() || String(f.get("zh_s")).trim(), pinyin: String(f.get("pinyin")).trim() || null, english: String(f.get("english")).trim(), updated_at: new Date().toISOString(), ...(el.dataset.id ? {} : { source: "mandarin-zest" }) };
      if (!row.zh_s || !row.english) return say("A sentence needs Chinese and English.", false);
      const { error } = await sb.from("dict_sentences").upsert(row);
      say(error ? "Not saved: " + error.message : `Saved sentence #${id}. Add its id to a character or word to show it there.`, !error);
    });
  },

  async radicals() {
    const { data } = await sb.from("dict_radicals").select("*").order("number");
    view.innerHTML = `<div class="space-y-2">${(data || []).map((r: any) => `<details class="card p-4"><summary class="cursor-pointer font-bold"><span class="zh text-[22px]">${esc(r.radical)}</span> ${r.number} · ${esc(r.meaning)}</summary>
      <form class="mt-3 grid gap-3 sm:grid-cols-2" data-n="${r.number}">${field("Meaning", "meaning", r.meaning)}${field("Pinyin", "pinyin", r.pinyin)}${field("Variants", "variants", (r.variants || []).join(" "))}${field("Strokes", "stroke_count", r.stroke_count)}
      <div class="sm:col-span-2">${field("Explanation (optional, simple HTML)", "explanation", r.explanation, { area: true })}</div><div><button class="btn">Save</button></div></form></details>`).join("")}</div>`;
    view.addEventListener("submit", async (e) => {
      e.preventDefault(); const el = e.target as HTMLFormElement, f = new FormData(el);
      const { error } = await sb.from("dict_radicals").update({ meaning: String(f.get("meaning")).trim(), pinyin: String(f.get("pinyin")).trim() || null, variants: arr(String(f.get("variants"))),
        stroke_count: +String(f.get("stroke_count")) || null, explanation: String(f.get("explanation")).trim() || null, updated_at: new Date().toISOString() }).eq("number", +el.dataset.n!);
      say(error ? "Not saved: " + error.message : "Saved.", !error);
    }, { once: false });
  },

  hsk() {
    view.innerHTML = `<form id="find" class="flex max-w-md gap-2"><input name="q" placeholder="Word, e.g. 学习" class="${input}" /><button class="btn">Find</button></form><div id="ed" class="mt-4"></div>`;
    const render = async (q: string) => {
      const { data } = await sb.from("dict_hsk").select("*").eq("item", q);
      const row = (v: string) => { const h = (data || []).find((x: any) => x.version === v); return `<form class="card grid gap-3 p-4 sm:grid-cols-4" data-v="${v}"><p class="font-bold sm:col-span-4">HSK ${v}</p>
        ${field("Level (empty = not in this list)", "level", h?.level ?? "")}${field("Pinyin", "pinyin", h?.pinyin ?? "")}${field("Meaning", "meaning", h?.meaning ?? "")}${field("Word type", "pos", h?.pos ?? "")}<div><button class="btn">Save</button></div></form>`; };
      $("ed").innerHTML = `<p class="zh mb-3 text-[30px]">${esc(q)}</p><div class="space-y-3">${row("3.0")}${row("2.0")}</div>`;
      $("ed").querySelectorAll("form").forEach((fm) => fm.addEventListener("submit", async (e) => {
        e.preventDefault(); const f = new FormData(fm), v = fm.dataset.v!, lv = String(f.get("level")).trim();
        const { error } = lv ? await sb.from("dict_hsk").upsert({ item: q, kind: "word", version: v, level: +lv, pinyin: String(f.get("pinyin")) || null, meaning: String(f.get("meaning")) || null, pos: String(f.get("pos")) || null })
                             : await sb.from("dict_hsk").delete().match({ item: q, kind: "word", version: v });
        say(error ? "Not saved: " + error.message : `Saved HSK ${v} for ${q}.`, !error);
      }));
    };
    $("find").addEventListener("submit", (e) => { e.preventDefault(); const q = String(new FormData(e.target as HTMLFormElement).get("q")).trim(); if (q) render(q); });
  },

  async products() {
    const { data } = await sb.from("dict_products").select("*").order("priority", { ascending: false });
    const form = (p: any) => `<form class="card grid gap-3 p-5 sm:grid-cols-2" data-id="${p.id ?? ""}">
      ${field("Title", "title", p.title)}${field("Link", "url", p.url)}
      <div class="sm:col-span-2">${field("Short text", "blurb", p.blurb, { area: true, rows: 2 })}</div>
      ${field("Image link", "image", p.image)}${field("Button text", "cta", p.cta ?? "See it in the shop")}
      ${field("Pages (character, word, radical, hsk, home)", "page_kinds", (p.page_kinds || ["character", "word"]).join(", "))}${field("HSK levels (empty = any)", "hsk_levels", (p.hsk_levels || []).join(", "))}
      ${field("Script (any, simplified, traditional)", "script", p.script ?? "any")}${field("Priority (higher shows first)", "priority", p.priority ?? 0)}
      <label class="flex items-center gap-2 font-bold"><input type="checkbox" name="active" ${p.active !== false ? "checked" : ""}/> Active</label>
      <div class="flex gap-2"><button class="btn">Save</button>${p.id ? `<button type="button" data-del="${p.id}" class="btn-ghost">Delete</button>` : ""}</div></form>`;
    view.innerHTML = `<button type="button" id="newP" class="btn-ghost mb-4">Add a product</button><div id="list" class="space-y-4">${(data || []).map(form).join("")}</div>`;
    $("newP").addEventListener("click", () => $("list").insertAdjacentHTML("afterbegin", form({})));
    $("list").addEventListener("submit", async (e) => {
      e.preventDefault(); const el = e.target as HTMLFormElement, f = new FormData(el), id = el.dataset.id;
      const row = { title: String(f.get("title")).trim(), url: String(f.get("url")).trim(), blurb: String(f.get("blurb")).trim() || null, image: String(f.get("image")).trim() || null, cta: String(f.get("cta")).trim() || "See it in the shop",
        page_kinds: arr(String(f.get("page_kinds"))), hsk_levels: arr(String(f.get("hsk_levels"))).map(Number), script: String(f.get("script")).trim() || "any", priority: +String(f.get("priority")) || 0, active: f.get("active") === "on", updated_at: new Date().toISOString() };
      if (!row.title || !/^https:\/\//.test(row.url)) return say("A product needs a title and an https link.", false);
      const { error } = id ? await sb.from("dict_products").update(row).eq("id", +id) : await sb.from("dict_products").insert(row);
      say(error ? "Not saved: " + error.message : `Saved ${row.title}.`, !error);
    });
    $("list").addEventListener("click", async (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("[data-del]"); if (!b || !confirm("Delete this product?")) return;
      const { error } = await sb.from("dict_products").delete().eq("id", +b.dataset.del!); say(error ? error.message : "Deleted.", !error); if (!error) TABS.products();
    });
  },

  import() {
    view.innerHTML = `<div class="card max-w-3xl p-5">
      <p class="text-[15px]">Upload a <b>CSV</b> (first row = column names) or a <b>JSON</b> array. Rows are added or updated, never deleted. Fields you leave out keep their current value.</p>
      <ul class="mt-2 list-disc pl-5 text-[13.5px] text-mut">
        <li><b>characters</b>: char, readings (CSV: "hǎo|good;well/hào|to like"), stroke_count, radical, radical_number, components, traditional, simplified, script, hsk3_level, hsk2_level, explanation</li>
        <li><b>words</b>: simplified, traditional, pinyin, english (CSV: meanings separated by ";"), pos, usage_note, taiwan_note, published</li>
        <li><b>sentences</b>: id, zh_s, zh_t, pinyin, english, source</li>
        <li><b>hsk</b>: item, version (2.0 or 3.0), level, pinyin, meaning, pos</li>
        <li><b>radicals</b>: number, radical, variants, pinyin, meaning, stroke_count, explanation</li></ul>
      <div class="mt-4 flex flex-wrap gap-2"><select id="kind" class="${input} !w-auto">${["characters", "words", "sentences", "hsk", "radicals"].map((k) => `<option>${k}</option>`).join("")}</select><input id="file" type="file" accept=".csv,.json" class="${input} !w-auto" /></div>
      <div id="report" class="mt-4"></div></div>`;
    $("file").addEventListener("change", async () => {
      const file = ($("file") as HTMLInputElement).files?.[0]; if (!file) return;
      const kind = ($("kind") as HTMLSelectElement).value, text = await file.text();
      let rows: any[];
      try { rows = file.name.endsWith(".json") ? JSON.parse(text) : parseCsv(text).map((r) => shape(kind, r)); } catch (err: any) { return say("Couldn't read the file: " + err.message, false); }
      const problems = check(kind, rows);
      $("report").innerHTML = `<p class="font-bold">${rows.length} rows read.</p>
        ${problems.length ? `<div class="mt-2 rounded-xl bg-peach/60 p-3 text-[13.5px]"><b>${problems.length} problem${problems.length > 1 ? "s" : ""} found</b> (those rows will be skipped):<ul class="mt-1 list-disc pl-5">${problems.slice(0, 30).map((p) => `<li>${esc(p.msg)}</li>`).join("")}</ul></div>` : `<p class="mt-1 text-green">No problems found.</p>`}
        <pre class="mt-3 max-h-48 overflow-auto rounded-xl bg-gll p-3 text-[12px]">${esc(JSON.stringify(rows.slice(0, 3), null, 1))}</pre>
        <button id="go" class="btn mt-3">Import ${rows.length - new Set(problems.map((p) => p.i)).size} rows</button>`;
      $("go").addEventListener("click", async () => {
        const bad = new Set(problems.map((p) => p.i)), good = rows.filter((_, i) => !bad.has(i)); let done = 0;
        for (let i = 0; i < good.length; i += 1000) {
          const { data, error } = await sb.rpc("dict_import", { p_kind: kind, p_rows: good.slice(i, i + 1000) });
          if (error) return say(`Stopped after ${done} rows: ${error.message}`, false);
          done += data?.rows ?? 0; say(`Imported ${done} of ${good.length}…`);
        }
        say(`Done: ${done} rows imported. Press Publish changes to update the site.`);
      });
    });
  },

  async checks() {
    view.innerHTML = `<p class="text-mut">Checking…</p>`;
    const { data, error } = await sb.rpc("dict_validation");
    if (error) { view.innerHTML = `<p class="text-or">${esc(error.message)}</p>`; return; }
    view.innerHTML = `<p class="mb-3 text-[14px] text-mut">Up to 200 examples per check. Open a character or word in its tab to fix it.</p><div class="space-y-2">${Object.entries(data as Record<string, string[]>).map(([k, v]) =>
      `<details class="card p-4"${v.length ? "" : " "}><summary class="cursor-pointer font-bold">${esc(k)} <span class="${v.length ? "text-or" : "text-green"}">${v.length}${v.length === 200 ? "+" : ""}</span></summary><p class="zh mt-2 break-words text-[18px]">${v.map(esc).join(" ")}</p></details>`).join("")}</div>`;
  },

  async searches() {
    const { data } = await sb.rpc("dict_search_stats", { p_limit: 200 });
    view.innerHTML = `<div class="card overflow-hidden"><table class="w-full text-left text-[14px]"><thead class="bg-gll"><tr><th class="p-3">Search</th><th class="p-3">Times</th><th class="p-3">Last</th></tr></thead><tbody>${(data || []).map((r: any) =>
      `<tr class="border-t border-line"><td class="zh p-3">${esc(r.q)}</td><td class="p-3">${r.hits}</td><td class="p-3 text-mut">${new Date(r.last_at).toLocaleDateString()}</td></tr>`).join("") || `<tr><td class="p-3 text-mut">No searches yet.</td></tr>`}</tbody></table></div>`;
  },
};

/* ---------- CSV import helpers ---------- */
function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = []; let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true; else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift()!.map((h) => h.trim().toLowerCase());
  return rows.filter((r) => r.some((c) => c.trim())).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])));
}
function shape(kind: string, r: Record<string, string>) {
  const o: any = {}; for (const [k, v] of Object.entries(r)) if (v !== "") o[k] = v;
  const list = (v?: string) => (v ? v.split(/[\s,]+/).filter(Boolean) : undefined);
  if (kind === "characters") {
    if (o.readings) o.readings = o.readings.split("/").map((x: string) => { const [py, en = ""] = x.split("|"); return { py: py.trim(), en: en.split(";").map((e) => e.trim()).filter(Boolean) }; });
    for (const k of ["components", "traditional", "simplified"]) if (o[k]) o[k] = list(o[k]);
    if (o.sentence_ids) o.sentence_ids = list(o.sentence_ids);
  }
  if (kind === "words") { if (o.english) o.english = o.english.split(";").map((e: string) => e.trim()).filter(Boolean); if (o.sentence_ids) o.sentence_ids = list(o.sentence_ids); }
  if (kind === "radicals" && o.variants) o.variants = list(o.variants);
  return o;
}
function check(kind: string, rows: any[]) {
  const out: { i: number; msg: string }[] = [], seen = new Set<string>();
  const han = (s: string) => /^\p{Script=Han}+$/u.test(s || "");
  rows.forEach((r, i) => {
    const n = `Row ${i + 2}`;
    if (kind === "characters") {
      if (!r.char || [...r.char].length !== 1 || !han(r.char)) out.push({ i, msg: `${n}: "char" must be one Chinese character` });
      else if (seen.has(r.char)) out.push({ i, msg: `${n}: ${r.char} appears twice in the file` }); else seen.add(r.char);
      if (r.readings && r.readings.some((x: any) => !x.py)) out.push({ i, msg: `${n}: a reading has no pinyin` });
      if (r.radical_number && (r.radical_number < 1 || r.radical_number > 214)) out.push({ i, msg: `${n}: radical number must be 1–214` });
    }
    if (kind === "words") {
      if (!han(r.simplified)) out.push({ i, msg: `${n}: "simplified" must be Chinese characters` });
      if (!r.pinyin) out.push({ i, msg: `${n}: ${r.simplified || "?"} has no pinyin` });
      if (!r.english || !r.english.length) out.push({ i, msg: `${n}: ${r.simplified || "?"} has no meaning` });
      const k = r.simplified + "|" + r.pinyin; if (seen.has(k)) out.push({ i, msg: `${n}: ${r.simplified} (${r.pinyin}) appears twice` }); else seen.add(k);
    }
    if (kind === "sentences") { if (!r.id || !/^\d+$/.test(String(r.id))) out.push({ i, msg: `${n}: needs a numeric id` }); if (!r.zh_s || !r.english) out.push({ i, msg: `${n}: needs Chinese and English` }); }
    if (kind === "hsk") { if (!r.item) out.push({ i, msg: `${n}: needs an item` }); if (!["2.0", "3.0"].includes(String(r.version))) out.push({ i, msg: `${n}: version must be 2.0 or 3.0` }); if (!(+r.level >= 1 && +r.level <= 7)) out.push({ i, msg: `${n}: level must be 1–7` }); }
    if (kind === "radicals") { if (!(+r.number >= 1 && +r.number <= 214)) out.push({ i, msg: `${n}: number must be 1–214` }); }
  });
  return out;
}

start();
