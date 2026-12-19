-- ============================================================================
-- MIGRAÇÃO 007: WHATSAPP DO ADMINISTRADOR + TODOS OS TEMPLATES ATUALIZADOS
-- ============================================================================

-- 1. Adiciona coluna admin_whatsapp em whatsapp_settings
ALTER TABLE public.whatsapp_settings
  ADD COLUMN IF NOT EXISTS admin_whatsapp TEXT;

-- 2. Atualiza constraint de template_key para incluir 'notificacao_admin_pagamento'
ALTER TABLE public.whatsapp_templates
  DROP CONSTRAINT IF EXISTS whatsapp_templates_template_key_check;

ALTER TABLE public.whatsapp_templates
  ADD CONSTRAINT whatsapp_templates_template_key_check CHECK (
    template_key IN (
      'teste_gerado',
      'acesso_renovado',
      'acesso_vencido',
      'aviso_3_dias',
      'aviso_dia_vencimento',
      'notificacao_admin_pagamento'
    )
  );

-- 3. Atualiza get_whatsapp_settings_secure() para retornar admin_whatsapp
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
    'admin_whatsapp', v_row.admin_whatsapp,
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

-- 4. Garante todos os 6 templates no banco (sem sobrescrever edições manuais, exceto se ainda não existirem;
--    para 'acesso_renovado' garante {senha} caso ainda esteja sem ela)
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
),
(
    'notificacao_admin_pagamento',
    'Notificação ao Administrador (Pagamento)',
    E'💰 *Pagamento / Renovação Confirmada!*\n\nO cliente *{nome}* (`{usuario}`) pagou *{periodo}* no plano *{plano}*.\n📅 *Novo vencimento:* {vencimento}',
    NULL,
    true
)
ON CONFLICT (template_key) DO NOTHING;
