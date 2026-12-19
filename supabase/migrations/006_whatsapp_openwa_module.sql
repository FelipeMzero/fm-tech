-- ============================================================================
-- MIGRAÇÃO 006: MÓDULO WHATSAPP (OpenWA), TEMPLATES, LOGS E PREÇOS DE PLANOS
-- ============================================================================

-- 1. Configurações OpenWA, Anti-Ban e Preços dos Planos IPTV
CREATE TABLE IF NOT EXISTS public.whatsapp_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    openwa_base_url TEXT NOT NULL DEFAULT '',
    session_id TEXT,
    session_name TEXT NOT NULL DEFAULT 'fmtech-wa',
    api_key TEXT DEFAULT '***',
    api_key_enc BYTEA,
    min_delay_sec INTEGER NOT NULL DEFAULT 20,
    max_delay_sec INTEGER NOT NULL DEFAULT 45,
    batch_size INTEGER NOT NULL DEFAULT 10,
    batch_pause_sec INTEGER NOT NULL DEFAULT 180,
    daily_limit INTEGER NOT NULL DEFAULT 80,
    plan_prices JSONB NOT NULL DEFAULT '{"1m": 35.00, "3m": 95.00, "6m": 180.00, "12m": 320.00}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION public.tg_encrypt_whatsapp_settings()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
BEGIN
  IF NEW.api_key IS NOT NULL AND NEW.api_key <> '***' AND btrim(NEW.api_key) <> '' THEN
    NEW.api_key_enc := public.encrypt_sensitive(NEW.api_key);
    NEW.api_key := '***';
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.api_key_enc := COALESCE(NEW.api_key_enc, OLD.api_key_enc);
    NEW.api_key := '***';
  END IF;

  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_encrypt_whatsapp_settings ON public.whatsapp_settings;
CREATE TRIGGER trigger_encrypt_whatsapp_settings
BEFORE INSERT OR UPDATE ON public.whatsapp_settings
FOR EACH ROW EXECUTE FUNCTION public.tg_encrypt_whatsapp_settings();

-- 2. Templates de Mensagens (Texto + Foto opcional)
CREATE TABLE IF NOT EXISTS public.whatsapp_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    template_key TEXT NOT NULL UNIQUE CHECK (
        template_key IN (
            'teste_gerado',
            'acesso_renovado',
            'acesso_vencido',
            'aviso_3_dias',
            'aviso_dia_vencimento'
        )
    ),
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    image_url TEXT,
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Seed inicial dos 5 templates solicitados
INSERT INTO public.whatsapp_templates (template_key, title, body, image_url, active) VALUES
(
    'teste_gerado',
    'Teste Gerado com Sucesso',
    E'Olá {nome}! 🎉\n\nSeu *teste gratuito* foi gerado com sucesso!\n\n👤 *Usuário:* {usuario}\n🔑 *Senha:* {senha}\n📅 *Válido até:* {vencimento}\n\nQualquer dúvida para configurar na sua TV ou celular, é só chamar por aqui!',
    NULL,
    true
),
(
    'acesso_renovado',
    'Acesso Renovado com Sucesso',
    E'Olá {nome}! ✅\n\nSeu acesso *{plano}* foi *renovado com sucesso*!\n\n👤 *Usuário:* {usuario}\n🔑 *Senha:* {senha}\n📅 *Novo vencimento:* {vencimento}\n\nObrigado pela confiança e bom entretenimento!',
    NULL,
    true
),
(
    'acesso_vencido',
    'Acesso Vencido',
    E'Olá {nome}!\n\nNotamos que seu acesso *{plano}* (usuário `{usuario}`) venceu em *{vencimento}*.\n\nCaso deseje reativar seu sinal, basta efetuar o pagamento pelo link abaixo:\n{link_pagamento}',
    NULL,
    true
),
(
    'aviso_3_dias',
    'Aviso de 3 Dias para Renovar',
    E'Olá {nome}! ⏳\n\nPassando para lembrar que seu acesso *{plano}* (usuário `{usuario}`) vence em *3 dias* (*{vencimento}*).\n\n💳 *Renove agora mesmo pelo Mercado Pago (PIX/Cartão) sem perder o sinal:*\n{link_pagamento}\n\nQualquer dúvida estamos à disposição!',
    NULL,
    true
),
(
    'aviso_dia_vencimento',
    'Aviso no Dia do Vencimento',
    E'Olá {nome}! 🔔\n\nSeu acesso *{plano}* (usuário `{usuario}`) *vence hoje* (*{vencimento}*).\n\n💳 *Faça sua renovação rápida pelo Mercado Pago (PIX/Cartão):*\n{link_pagamento}\n\nAssim que o pagamento for confirmado, seu acesso é renovado!',
    NULL,
    true
)
ON CONFLICT (template_key) DO NOTHING;

-- 3. Logs de Envio WhatsApp
CREATE TABLE IF NOT EXISTS public.whatsapp_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    iptv_client_id UUID REFERENCES public.iptv_clients(id) ON DELETE SET NULL,
    client_name TEXT,
    phone TEXT NOT NULL,
    template_key TEXT NOT NULL,
    message_text TEXT NOT NULL,
    image_url TEXT,
    payment_url TEXT,
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed')),
    error_message TEXT,
    attempt_count INTEGER NOT NULL DEFAULT 1,
    sent_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_logs_created ON public.whatsapp_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_whatsapp_logs_client_tpl ON public.whatsapp_logs (iptv_client_id, template_key, status);

-- 4. RLS Estrito
ALTER TABLE public.whatsapp_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff ativo em whatsapp_settings" ON public.whatsapp_settings;
CREATE POLICY "Staff ativo em whatsapp_settings" ON public.whatsapp_settings
FOR ALL TO authenticated USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());

DROP POLICY IF EXISTS "Staff ativo em whatsapp_templates" ON public.whatsapp_templates;
CREATE POLICY "Staff ativo em whatsapp_templates" ON public.whatsapp_templates
FOR ALL TO authenticated USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());

DROP POLICY IF EXISTS "Staff ativo em whatsapp_logs" ON public.whatsapp_logs;
CREATE POLICY "Staff ativo em whatsapp_logs" ON public.whatsapp_logs
FOR ALL TO authenticated USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());

-- 5. RPCs Seguras
CREATE OR REPLACE FUNCTION public.get_whatsapp_settings_secure()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
DECLARE
  v_row RECORD;
BEGIN
  IF NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'Acesso negado.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_row FROM public.whatsapp_settings ORDER BY created_at ASC LIMIT 1;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'openwa_base_url', v_row.openwa_base_url,
    'session_id', v_row.session_id,
    'session_name', v_row.session_name,
    'has_api_key', (v_row.api_key_enc IS NOT NULL),
    'min_delay_sec', v_row.min_delay_sec,
    'max_delay_sec', v_row.max_delay_sec,
    'batch_size', v_row.batch_size,
    'batch_pause_sec', v_row.batch_pause_sec,
    'daily_limit', v_row.daily_limit,
    'plan_prices', v_row.plan_prices,
    'updated_at', v_row.updated_at
  );
END;
$$;

-- RPC interna para a Edge Function openwa-proxy ler URL e API Key sem expor ao frontend
CREATE OR REPLACE FUNCTION public.get_openwa_credentials_internal()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
DECLARE
  v_row RECORD;
BEGIN
  SELECT * INTO v_row FROM public.whatsapp_settings ORDER BY created_at ASC LIMIT 1;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'openwa_base_url', v_row.openwa_base_url,
    'session_id', v_row.session_id,
    'api_key', public.decrypt_sensitive(v_row.api_key_enc)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_whatsapp_settings_secure() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_whatsapp_settings_secure() TO authenticated;

REVOKE ALL ON FUNCTION public.get_openwa_credentials_internal() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_openwa_credentials_internal() TO service_role;
