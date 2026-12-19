// Supabase Edge Function: Proxy Seguro para API WManage / WWPanel (IPTV / P2P)
// Deploy via: npx supabase functions deploy wmanage-proxy
// Secrets necessários no Supabase:
//   WMANAGE_API_KEY (opcional se usar username/password)
//   WMANAGE_USERNAME e WMANAGE_PASSWORD (para gerar token automaticamente via /auth/static-token)
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const WMANAGE_BASE_URL = "https://mcapi.knewcms.com:2087";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Cache em memória do isolate Deno para evitar chamadas repetidas a /auth/static-token
let cachedToken: string | null = null;

async function getWManageToken(forceRefresh = false): Promise<string> {
  const staticApiKey = Deno.env.get("WMANAGE_API_KEY")?.trim();
  if (staticApiKey) return staticApiKey;

  if (cachedToken && !forceRefresh) return cachedToken;

  // Tenta buscar 'wmanage_api_key' armazenada com segurança no Supabase Vault
  const supabaseUrl = Deno.env.get("SUPABASE_URL")?.trim();
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim();
  if (supabaseUrl && serviceRoleKey) {
    try {
      const sbAdmin = createClient(supabaseUrl, serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: vaultKey } = await sbAdmin.rpc("get_wmanage_api_key_internal");
      if (typeof vaultKey === "string" && vaultKey.trim().length > 0) {
        cachedToken = vaultKey.trim();
        return cachedToken;
      }
    } catch {
      // Segue para fallback com username/password
    }
  }

  const username = Deno.env.get("WMANAGE_USERNAME")?.trim();
  const password = Deno.env.get("WMANAGE_PASSWORD")?.trim();
  if (!username || !password) {
    throw new Error(
      "Credenciais WManage não configuradas. Defina WMANAGE_API_KEY ou WMANAGE_USERNAME/WMANAGE_PASSWORD nos Secrets do Supabase."
    );
  }

  const authRes = await fetch(`${WMANAGE_BASE_URL}/auth/static-token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });

  const authData = await authRes.json().catch(() => ({}));
  if (!authRes.ok || !authData?.token) {
    throw new Error(authData?.message || `Falha ao autenticar na WManage (${authRes.status})`);
  }

  cachedToken = authData.token;
  return cachedToken!;
}

const ALLOWED_METHODS = new Set(["GET", "POST", "PATCH", "DELETE"]);
const ALLOWED_PATH_REGEX = /^\/(lines(\/[a-zA-Z0-9_-]+)*|app-activations\/apps|migrations\/v2(\/[a-zA-Z0-9_-]+)*)$/;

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
    // 1. Verifica sessão autenticada no Supabase
    const authHeader = req.headers.get("Authorization");
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const supabaseAnon = Deno.env.get("SUPABASE_ANON_KEY") || "";
    if (!authHeader || !supabaseUrl || !supabaseAnon) {
      return new Response(JSON.stringify({ error: "Não autorizado." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const sb = createClient(supabaseUrl, supabaseAnon, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await sb.auth.getUser();
    if (userErr || !userData?.user) {
      return new Response(JSON.stringify({ error: "Sessão Supabase inválida." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 2. Valida método e rota permitida
    const reqBody = await req.json();
    const method = String(reqBody?.method || "GET").toUpperCase();
    const path = String(reqBody?.path || "");
    const query = reqBody?.query as Record<string, string | number | boolean | undefined> | undefined;
    const payload = reqBody?.body;

    if (!ALLOWED_METHODS.has(method) || !ALLOWED_PATH_REGEX.test(path)) {
      return new Response(JSON.stringify({ error: "Operação ou endpoint WManage não permitido." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const targetUrl = new URL(`${WMANAGE_BASE_URL}${path}`);
    if (query && typeof query === "object") {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && v !== "") {
          targetUrl.searchParams.set(k, String(v));
        }
      }
    }

    const callUpstream = async (token: string) => {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
      };
      if (token.startsWith("wz_")) {
        headers["x-api-key"] = token;
      }
      if (method === "POST" || method === "PATCH") {
        headers["Content-Type"] = "application/json";
      }
      return fetch(targetUrl.toString(), {
        method,
        headers,
        body: method === "POST" || method === "PATCH" ? JSON.stringify(payload ?? {}) : undefined,
      });
    };

    let token = await getWManageToken(false);
    let upstreamRes = await callUpstream(token);

    // Se o token em cache expirou, renova uma vez e tenta novamente
    if (upstreamRes.status === 401 && !Deno.env.get("WMANAGE_API_KEY")) {
      token = await getWManageToken(true);
      upstreamRes = await callUpstream(token);
    }

    const text = await upstreamRes.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { raw: text };
    }

    return new Response(JSON.stringify(parsed), {
      status: upstreamRes.status,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
        ...(upstreamRes.headers.get("Retry-After")
          ? { "Retry-After": upstreamRes.headers.get("Retry-After")! }
          : {}),
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Erro interno no proxy WManage";
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
