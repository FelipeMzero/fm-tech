// Supabase Edge Function: Webhook Mercado Pago (com validação de assinatura e consulta server-side)
// Deploy via: npx supabase functions deploy mercadopago-webhook --no-verify-jwt
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

async function verifyMercadoPagoSignature(
  xSignature: string | null,
  xRequestId: string | null,
  dataId: string,
  secret: string
): Promise<boolean> {
  if (!xSignature || !xRequestId || !secret) return false;
  const parts = Object.fromEntries(
    xSignature.split(",").map((p) => {
      const [k, ...v] = p.trim().split("=");
      return [k, v.join("=")];
    })
  );
  const ts = parts["ts"];
  const v1 = parts["v1"];
  if (!ts || !v1) return false;

  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuffer = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(manifest));
  const expectedHex = Array.from(new Uint8Array(sigBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  return expectedHex === v1.toLowerCase();
}

serve(async (req) => {
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-signature, x-request-id",
  };

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method === "GET") {
    return new Response(
      JSON.stringify({
        status: "active",
        service: "FM Tech Mercado Pago Webhook",
        timestamp: new Date().toISOString(),
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
    );
  }

  if (req.method === "POST") {
    try {
      const url = new URL(req.url);
      const payload = await req.json().catch(() => ({}));
      const topic = url.searchParams.get("topic") || payload?.type || payload?.action;
      const paymentId = String(url.searchParams.get("id") || payload?.data?.id || payload?.id || "");

      const webhookSecret = Deno.env.get("MP_WEBHOOK_SECRET");
      if (webhookSecret && paymentId) {
        const valid = await verifyMercadoPagoSignature(
          req.headers.get("x-signature"),
          req.headers.get("x-request-id"),
          paymentId,
          webhookSecret
        );
        if (!valid) {
          return new Response(JSON.stringify({ error: "Assinatura inválida" }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 401,
          });
        }
      }

      const mpToken = Deno.env.get("MP_ACCESS_TOKEN");
      const supabaseUrl = Deno.env.get("SUPABASE_URL");
      const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

      if (paymentId && mpToken && supabaseUrl && serviceRoleKey && (topic === "payment" || String(topic).startsWith("payment."))) {
        const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`, {
          headers: { Authorization: `Bearer ${mpToken}` },
        });
        if (mpRes.ok) {
          const paymentData = await mpRes.json();
          const extRef = String(paymentData.external_reference || "");
          const match = extRef.match(/fmt_os_([a-zA-Z0-9_-]+)_num_/);
          const osId = match ? match[1] : null;

          if (osId && paymentData.status) {
            const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
              auth: { persistSession: false, autoRefreshToken: false },
            });
            const updatePatch: Record<string, unknown> = {
              mp_payment_id: String(paymentData.id),
              mp_payment_status: paymentData.status,
              updated_at: new Date().toISOString(),
            };
            if (paymentData.status === "approved") {
              updatePatch.status = "finalizado";
              updatePatch.invoiced = true;
            }
            await supabaseAdmin.from("service_orders").update(updatePatch).eq("id", osId);
          }
        }
      }

      return new Response(
        JSON.stringify({ received: true, status: "ok" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
      );
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Erro interno";
      return new Response(JSON.stringify({ received: true, note: msg }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      });
    }
  }

  return new Response("Method not allowed", { status: 405 });
});
