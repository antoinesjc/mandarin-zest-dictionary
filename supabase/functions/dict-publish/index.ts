// "Publish changes" in the dictionary admin: starts a new Cloudflare Pages build (which reads the latest data).
// Only Club admins can call it. The deploy hook URL is a secret (DICT_DEPLOY_HOOK), never sent to the browser.
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const auth = req.headers.get("Authorization") || "";
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/dict_is_admin`, { method: "POST",
    headers: { apikey: Deno.env.get("SUPABASE_ANON_KEY")!, Authorization: auth, "Content-Type": "application/json" }, body: "{}" });
  if (!r.ok || (await r.json()) !== true) return json({ ok: false, error: "Admins only." }, 403);
  const hook = Deno.env.get("DICT_DEPLOY_HOOK");
  if (!hook) return json({ ok: false, error: "The Cloudflare deploy hook isn't set up yet (secret DICT_DEPLOY_HOOK)." });
  const res = await fetch(hook, { method: "POST" });
  return json({ ok: res.ok, error: res.ok ? undefined : `Cloudflare answered ${res.status}` });
});
