// Supabase Edge Function: Proxy Seguro para OpenWA (rmyndharis/OpenWA)
// Deploy via: npx supabase functions deploy openwa-proxy
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const ALLOWED_METHODS = new Set(["GET", "POST", "DELETE"]);
const ALLOWED_PATH_REGEX =
  /^\/api\/sessions(\/([a-zA-Z0-9_-]+(\/(start|stop|force-kill|qr|status|pairing-code|contacts\/check\/[0-9]+|messages\/send-text|messages\/send-image|messages\/send-media))?)?)?$/;

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const supabaseAnon = Deno.env.get("SUPABASE_ANON_KEY") || "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

    if (!authHeader || !supabaseUrl || !supabaseAnon) {
      return new Response(JSON.stringify({ error: "Não autorizado." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const sbUser = createClient(supabaseUrl, supabaseAnon, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await sbUser.auth.getUser();
    if (userErr || !userData?.user) {
      return new Response(JSON.stringify({ error: "Sessão Supabase inválida." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const reqBody = await req.json();
    const method = String(reqBody?.method || "GET").toUpperCase();
    const path = String(reqBody?.path || "");
    const payload = reqBody?.body;

    if (!ALLOWED_METHODS.has(method) || !ALLOWED_PATH_REGEX.test(path)) {
      return new Response(JSON.stringify({ error: "Endpoint OpenWA não permitido." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let baseUrl = Deno.env.get("OPENWA_BASE_URL")?.trim() || "";
    let apiKey = Deno.env.get("OPENWA_API_KEY")?.trim() || "";

    if (serviceRoleKey) {
      const sbAdmin = createClient(supabaseUrl, serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: creds } = await sbAdmin.rpc("get_openwa_credentials_internal");
      if (creds?.openwa_base_url) baseUrl = String(creds.openwa_base_url).trim();
      if (creds?.api_key) apiKey = String(creds.api_key).trim();
    }

    if (!baseUrl) {
      return new Response(
        JSON.stringify({ error: "URL do servidor OpenWA não configurada nas Configurações do WhatsApp." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const cleanBase = baseUrl.replace(/\/api\/?$/, "").replace(/\/$/, "");
    const targetUrl = `${cleanBase}${path}`;

    const headers: Record<string, string> = {};
    if (apiKey) headers["X-API-Key"] = apiKey;
    if (method === "POST") headers["Content-Type"] = "application/json";

    const upstreamRes = await fetch(targetUrl, {
      method,
      headers,
      body: method === "POST" ? JSON.stringify(payload ?? {}) : undefined,
    });

    const text = await upstreamRes.text();
    let parsed: unknown = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { raw: text };
    }

    return new Response(JSON.stringify(parsed), {
      status: upstreamRes.status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Erro interno no proxy OpenWA";
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
