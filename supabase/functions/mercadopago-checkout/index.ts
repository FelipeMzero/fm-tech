// Supabase Edge Function: Checkout Pro & Verificação Mercado Pago (Server-Side)
// Deploy via: npx supabase functions deploy mercadopago-checkout
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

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
    const body = await req.json();
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    let mpToken = Deno.env.get("MP_ACCESS_TOKEN") || String(body?.accessToken || "").trim();

    if (!mpToken && supabaseUrl && serviceRoleKey) {
      const sbAdmin = createClient(supabaseUrl, serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: mpCreds } = await sbAdmin.rpc("get_mercadopago_credentials_internal");
      if (mpCreds?.access_token) mpToken = String(mpCreds.access_token).trim();
    }

    if (!mpToken) {
      return new Response(
        JSON.stringify({ error: "MP_ACCESS_TOKEN não configurado nos Secrets do Supabase nem no Vault/Gateway." }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const action = body?.action;

    if (action === "create_preference") {
      // Exige usuário autenticado para gerar cobrança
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
        return new Response(JSON.stringify({ error: "Sessão inválida." }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const mpRes = await fetch("https://api.mercadopago.com/checkout/preferences", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${mpToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body.payload),
      });

      const data = await mpRes.json().catch(() => ({}));
      if (!mpRes.ok) {
        return new Response(JSON.stringify({ error: data.message || "Erro Mercado Pago", details: data }), {
          status: mpRes.status,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(
        JSON.stringify({
          success: true,
          preferenceId: data.id,
          init_point: data.init_point,
          sandbox_init_point: data.sandbox_init_point,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (action === "verify_payment") {
      const paymentId = String(body?.paymentId || "").replace(/\D/g, "");
      if (!paymentId) {
        return new Response(JSON.stringify({ error: "paymentId inválido." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
        headers: { Authorization: `Bearer ${mpToken}` },
      });
      const data = await mpRes.json().catch(() => ({}));
      if (!mpRes.ok) {
        return new Response(JSON.stringify({ error: data.message || "Pagamento não encontrado" }), {
          status: mpRes.status,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(
        JSON.stringify({
          success: true,
          paymentId: String(data.id),
          status: data.status,
          statusDetail: data.status_detail,
          transactionAmount: data.transaction_amount,
          paymentMethodId: data.payment_method_id,
          paymentTypeId: data.payment_type_id,
          dateApproved: data.date_approved,
          externalReference: data.external_reference,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(JSON.stringify({ error: "Ação inválida." }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Erro interno";
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
