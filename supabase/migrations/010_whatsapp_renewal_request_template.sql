-- ============================================================================
-- MIGRAÇÃO 010: TEMPLATE DE SOLICITAÇÃO DE RENOVAÇÃO AO CLIENTE
-- ============================================================================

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
      'notificacao_admin_pagamento',
      'solicitacao_renovacao'
    )
  );

INSERT INTO public.whatsapp_templates (template_key, title, body, image_url, active) VALUES
(
    'solicitacao_renovacao',
    'Solicitação de Renovação ao Cliente',
    E'Olá {nome}! 👋\n\nPassando para lembrar da renovação do seu acesso *{plano}* (usuário `{usuario}`), com vencimento em *{vencimento}*.\n\n💳 *Para renovar agora de forma rápida (PIX/Cartão), acesse o link abaixo:*\n{link_pagamento}\n\nAssim que o pagamento for confirmado, seu acesso é renovado automaticamente. Qualquer dúvida estamos à disposição!',
    NULL,
    true
)
ON CONFLICT (template_key) DO NOTHING;
