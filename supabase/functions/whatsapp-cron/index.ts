// Supabase Edge Function: Disparo Diário Automático OpenWA (3 dias antes e no vencimento)
// Pode ser chamada via Supabase Cron (pg_cron + pg_net) ou manualmente pelo painel.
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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

serve(async (req) => {
  if (req.method !== "POST" && req.method !== "GET") {
    return new Response("Method not allowed", { status: 405 });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    let mpToken = Deno.env.get("MP_ACCESS_TOKEN") || "";

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ error: "Configuração Supabase ausente." }), { status: 500 });
    }

    const sbAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (!mpToken) {
      const { data: mpCreds } = await sbAdmin.rpc("get_mercadopago_credentials_internal");
      if (mpCreds?.access_token) mpToken = String(mpCreds.access_token).trim();
    }

    const { data: waCreds } = await sbAdmin.rpc("get_openwa_credentials_internal");
    if (!waCreds?.openwa_base_url || !waCreds?.session_id) {
      return new Response(JSON.stringify({ skipped: true, reason: "OpenWA não configurado." }), { status: 200 });
    }

    const { data: candidates } = await sbAdmin.rpc("get_daily_whatsapp_candidates_internal");
    const list = Array.isArray(candidates) ? candidates : [];
    if (list.length === 0) {
      return new Response(JSON.stringify({ sent: 0, message: "Nenhum cliente elegível hoje." }), { status: 200 });
    }

    const { data: tpls } = await sbAdmin
      .from("whatsapp_templates")
      .select("*")
      .in("template_key", ["aviso_3_dias", "aviso_dia_vencimento"]);

    const cleanBase = String(waCreds.openwa_base_url).replace(/\/api\/?$/, "").replace(/\/$/, "");
    const minDelay = Math.max(10, Number(waCreds.min_delay_sec || 20));
    const maxDelay = Math.max(minDelay, Number(waCreds.max_delay_sec || 45));
    const dailyLimit = Number(waCreds.daily_limit || 80);
    const planPrices = waCreds.plan_prices || { "1m": 35 };
    const amount1m = Number(planPrices["1m"] ?? 35);

    let sentCount = 0;
    const batch = list.slice(0, dailyLimit);

    for (let i = 0; i < batch.length; i++) {
      const c = batch[i];
      const phone = formatPhone(c.whatsapp);
      if (!phone || phone.length < 12) continue;

      const tplKey = c.days_remaining === 3 ? "aviso_3_dias" : "aviso_dia_vencimento";
      const tpl = (tpls || []).find((t: any) => t.template_key === tplKey && t.active);
      if (!tpl) continue;

      let paymentUrl = "";
      if (mpToken) {
        const mpRes = await fetch("https://api.mercadopago.com/checkout/preferences", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${mpToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            items: [
              {
                id: `iptv-${c.username}-1m`,
                title: `Renovação 1 Mês IPTV/P2P - ${c.username}`,
                quantity: 1,
                currency_id: "BRL",
                unit_price: parseFloat(amount1m.toFixed(2)),
              },
            ],
            external_reference: `iptv_${c.id}_months_1_ext_${c.external_id || 0}`,
            statement_descriptor: "FM TECH IPTV",
            auto_return: "approved",
          }),
        }).catch(() => null);
        if (mpRes && mpRes.ok) {
          const mpData = await mpRes.json().catch(() => ({}));
          paymentUrl = mpData.init_point || "";
        }
      }

      const clientName = c.notes || c.username;
      const expStr = c.exp_date ? new Date(c.exp_date).toLocaleDateString("pt-BR") : "-";
      const msg = renderTpl(tpl.body, {
        nome: clientName,
        usuario: c.username,
        senha: c.password,
        plano: c.plan_name || "Essencial 2 IPTV + 1 P2P",
        vencimento: expStr,
        dias_restantes: String(c.days_remaining),
        link_pagamento: paymentUrl,
      });

      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (waCreds.api_key) headers["X-API-Key"] = waCreds.api_key;
      const endpoint = tpl.image_url ? "send-image" : "send-text";
      const body = tpl.image_url
        ? { chatId: `${phone}@c.us`, image: tpl.image_url, url: tpl.image_url, caption: msg }
        : { chatId: `${phone}@c.us`, text: msg };

      const sendRes = await fetch(`${cleanBase}/api/sessions/${waCreds.session_id}/messages/${endpoint}`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      }).catch(() => null);

      const ok = Boolean(sendRes && sendRes.ok);
      await sbAdmin.from("whatsapp_logs").insert({
        iptv_client_id: c.id,
        client_name: clientName,
        phone,
        template_key: tplKey,
        message_text: msg,
        image_url: tpl.image_url || null,
        payment_url: paymentUrl || null,
        status: ok ? "sent" : "failed",
        sent_at: ok ? new Date().toISOString() : null,
        error_message: ok ? null : `HTTP ${sendRes?.status || "erro"}`,
      });
      if (ok) sentCount++;

      if (i < batch.length - 1) {
        const delaySec = Math.floor(Math.random() * (maxDelay - minDelay + 1)) + minDelay;
        await sleep(delaySec * 1000);
      }
    }

    return new Response(JSON.stringify({ success: true, sent: sentCount, total: batch.length }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Erro interno";
    return new Response(JSON.stringify({ error: msg }), { status: 500 });
  }
});
