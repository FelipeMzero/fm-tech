// Supabase Edge Function: Webhook Mercado Pago (OS + Renovação Automática IPTV + OpenWA)
// Deploy via: npx supabase functions deploy mercadopago-webhook --no-verify-jwt
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

function formatPhone(raw?: string | null): string {
  const digits = (raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length >= 10 && digits.length <= 11 && !digits.startsWith("55")) return `55${digits}`;
  return digits;
}

function renderTpl(body: string, vars: Record<string, string>): string {
  let out = body;
  for (const [k, v] of Object.entries(vars)) {
    out = out.replace(new RegExp(`\\{${k}\\}`, "gi"), v);
  }
  return out;
}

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

      const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
      const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
      let mpToken = Deno.env.get("MP_ACCESS_TOKEN") || "";
      let webhookSecret = Deno.env.get("MP_WEBHOOK_SECRET") || "";

      if ((!mpToken || !webhookSecret) && supabaseUrl && serviceRoleKey) {
        const sbPre = createClient(supabaseUrl, serviceRoleKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data: mpCreds } = await sbPre.rpc("get_mercadopago_credentials_internal");
        if (!mpToken && mpCreds?.access_token) mpToken = String(mpCreds.access_token).trim();
        if (!webhookSecret && mpCreds?.webhook_secret) webhookSecret = String(mpCreds.webhook_secret).trim();
      }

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

      if (paymentId && mpToken && supabaseUrl && serviceRoleKey && (topic === "payment" || String(topic).startsWith("payment."))) {
        const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`, {
          headers: { Authorization: `Bearer ${mpToken}` },
        });
        if (mpRes.ok) {
          const paymentData = await mpRes.json();
          const extRef = String(paymentData.external_reference || "");
          const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
            auth: { persistSession: false, autoRefreshToken: false },
          });

          // 1. Pagamento de Ordem de Serviço (OS)
          const osMatch = extRef.match(/fmt_os_([a-zA-Z0-9_-]+)_num_/);
          if (osMatch?.[1] && paymentData.status) {
            const updatePatch: Record<string, unknown> = {
              mp_payment_id: String(paymentData.id),
              mp_payment_status: paymentData.status,
              updated_at: new Date().toISOString(),
            };
            if (paymentData.status === "approved") {
              updatePatch.status = "finalizado";
              updatePatch.invoiced = true;
            }
            await supabaseAdmin.from("service_orders").update(updatePatch).eq("id", osMatch[1]);
          }

          // 2. Pagamento de Renovação IPTV (iptv_{uuid}_months_{m}_ext_{extId})
          const iptvMatch = extRef.match(/^iptv_([0-9a-fA-F-]+)_months_(\d+)_ext_(\d+)$/);
          if (iptvMatch && paymentData.status === "approved") {
            const clientId = iptvMatch[1];
            const months = Math.max(1, Number(iptvMatch[2] || 1));
            const extId = Number(iptvMatch[3] || 0);

            const { data: client } = await supabaseAdmin.rpc("get_iptv_client_internal", { p_client_id: clientId });
            if (client) {
              let newExpDate: string | null = null;
              if (extId > 0) {
                const { data: wmKey } = await supabaseAdmin.rpc("get_wmanage_api_key_internal");
                const apiKey = Deno.env.get("WMANAGE_API_KEY") || wmKey;
                if (apiKey) {
                  const extRes = await fetch(`https://mcapi.knewcms.com:2087/lines/v2/extend/${extId}`, {
                    method: "PATCH",
                    headers: {
                      Authorization: `Bearer ${apiKey}`,
                      "x-api-key": apiKey,
                      "Content-Type": "application/json",
                    },
                    body: JSON.stringify({ months }),
                  });
                  if (extRes.ok) {
                    const extData = await extRes.json().catch(() => ({}));
                    newExpDate = extData?.exp_date || extData?.expDate || null;
                  }
                }
              }

              if (!newExpDate) {
                const base = client.exp_date && new Date(client.exp_date).getTime() > Date.now()
                  ? new Date(client.exp_date)
                  : new Date();
                base.setMonth(base.getMonth() + months);
                newExpDate = base.toISOString();
              }

              await supabaseAdmin
                .from("iptv_clients")
                .update({
                  exp_date: newExpDate,
                  last_renewal_at: new Date().toISOString().slice(0, 10),
                  renewal_day: new Date(newExpDate).getDate(),
                  status: "ativo",
                })
                .eq("id", clientId);

              // Envia confirmação via OpenWA para cliente + administrador
              const { data: waCreds } = await supabaseAdmin.rpc("get_openwa_credentials_internal");
              if (waCreds?.openwa_base_url && waCreds?.session_id) {
                const cleanBase = String(waCreds.openwa_base_url).replace(/\/api\/?$/, "").replace(/\/$/, "");
                const expStr = new Date(newExpDate).toLocaleDateString("pt-BR");
                const periodLabel = `${String(months).padStart(2, "0")} ${months === 1 ? "mês" : "meses"}`;
                const clientName = client.notes || client.username;

                const { data: tpls } = await supabaseAdmin
                  .from("whatsapp_templates")
                  .select("*")
                  .in("template_key", ["acesso_renovado", "notificacao_admin_pagamento"]);

                const sendOpenWA = async (phone: string, text: string, img?: string | null) => {
                  const headers: Record<string, string> = { "Content-Type": "application/json" };
                  if (waCreds.api_key) headers["X-API-Key"] = waCreds.api_key;
                  const endpoint = img ? "send-image" : "send-text";
                  const body = img
                    ? { chatId: `${phone}@c.us`, image: img, url: img, caption: text }
                    : { chatId: `${phone}@c.us`, text };
                  return fetch(`${cleanBase}/api/sessions/${waCreds.session_id}/messages/${endpoint}`, {
                    method: "POST",
                    headers,
                    body: JSON.stringify(body),
                  });
                };

                const clientPhone = formatPhone(client.whatsapp);
                if (clientPhone) {
                  const tpl = (tpls || []).find((t: any) => t.template_key === "acesso_renovado" && t.active);
                  const msg = tpl
                    ? renderTpl(tpl.body, {
                        nome: clientName,
                        usuario: client.username,
                        senha: client.password,
                        plano: client.plan_name || "IPTV/P2P",
                        vencimento: expStr,
                        periodo: periodLabel,
                      })
                    : `Olá ${clientName}! Seu acesso (${client.username} / senha ${client.password}) foi renovado até ${expStr}.`;
                  const r = await sendOpenWA(clientPhone, msg, tpl?.image_url);
                  await supabaseAdmin.from("whatsapp_logs").insert({
                    iptv_client_id: clientId,
                    client_name: clientName,
                    phone: clientPhone,
                    template_key: "acesso_renovado",
                    message_text: msg,
                    image_url: tpl?.image_url || null,
                    status: r.ok ? "sent" : "failed",
                    sent_at: r.ok ? new Date().toISOString() : null,
                  });
                }

                const adminPhone = formatPhone(waCreds.admin_whatsapp);
                if (adminPhone) {
                  const adminTpl = (tpls || []).find((t: any) => t.template_key === "notificacao_admin_pagamento" && t.active);
                  const adminMsg = adminTpl
                    ? renderTpl(adminTpl.body, {
                        nome: clientName,
                        usuario: client.username,
                        senha: client.password,
                        plano: client.plan_name || "IPTV/P2P",
                        vencimento: expStr,
                        periodo: periodLabel,
                      })
                    : `💰 Pagamento confirmado: ${clientName} (${client.username}) pagou ${periodLabel}. Novo vencimento: ${expStr}`;
                  const r2 = await sendOpenWA(adminPhone, adminMsg, adminTpl?.image_url);
                  await supabaseAdmin.from("whatsapp_logs").insert({
                    iptv_client_id: clientId,
                    client_name: `[ADMIN] ${clientName}`,
                    phone: adminPhone,
                    template_key: "notificacao_admin_pagamento",
                    message_text: adminMsg,
                    status: r2.ok ? "sent" : "failed",
                    sent_at: r2.ok ? new Date().toISOString() : null,
                  });
                }
              }
            }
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
