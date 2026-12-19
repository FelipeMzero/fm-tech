-- ============================================================================
-- MIGRAÇÃO 008: AUTOMAÇÃO DE RENOVAÇÃO MERCADO PAGO + DISPARO DIÁRIO OPENWA
-- ============================================================================

-- 1. RPC interna para ler um cliente IPTV decifrado (uso exclusivo de Edge Functions service_role)
CREATE OR REPLACE FUNCTION public.get_iptv_client_internal(p_client_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
DECLARE
  v_c RECORD;
BEGIN
  SELECT * INTO v_c FROM public.iptv_clients WHERE id = p_client_id LIMIT 1;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'id', v_c.id,
    'external_id', v_c.external_id,
    'username', v_c.username,
    'password', COALESCE(public.decrypt_sensitive(v_c.password_enc), v_c.password),
    'plan_id', v_c.plan_id,
    'plan_name', v_c.plan_name,
    'exp_date', v_c.exp_date,
    'status', v_c.status,
    'is_trial', v_c.is_trial,
    'whatsapp', COALESCE(public.decrypt_sensitive(v_c.whatsapp_enc), v_c.whatsapp),
    'notes', COALESCE(public.decrypt_sensitive(v_c.notes_enc), v_c.notes)
  );
END;
$$;

-- 2. RPC interna para listar elegíveis do dia (APENAS 3 dias antes ou vencendo hoje; NUNCA vencidos)
CREATE OR REPLACE FUNCTION public.get_daily_whatsapp_candidates_internal()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
DECLARE
  v_today DATE := (NOW() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  RETURN COALESCE(
    (
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'external_id', c.external_id,
          'username', c.username,
          'password', COALESCE(public.decrypt_sensitive(c.password_enc), c.password),
          'plan_id', c.plan_id,
          'plan_name', c.plan_name,
          'exp_date', c.exp_date,
          'days_remaining', ((c.exp_date AT TIME ZONE 'America/Sao_Paulo')::date - v_today),
          'whatsapp', COALESCE(public.decrypt_sensitive(c.whatsapp_enc), c.whatsapp),
          'notes', COALESCE(public.decrypt_sensitive(c.notes_enc), c.notes)
        )
      )
      FROM public.iptv_clients c
      WHERE c.is_trial = false
        AND c.status NOT IN ('bloqueado', 'expirado')
        AND c.exp_date IS NOT NULL
        AND ((c.exp_date AT TIME ZONE 'America/Sao_Paulo')::date - v_today) IN (0, 3)
        AND NOT EXISTS (
          SELECT 1
          FROM public.whatsapp_logs l
          WHERE l.iptv_client_id = c.id
            AND l.status = 'sent'
            AND (l.created_at AT TIME ZONE 'America/Sao_Paulo')::date = v_today
            AND l.template_key = CASE
              WHEN ((c.exp_date AT TIME ZONE 'America/Sao_Paulo')::date - v_today) = 3 THEN 'aviso_3_dias'
              ELSE 'aviso_dia_vencimento'
            END
        )
    ),
    '[]'::jsonb
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_iptv_client_internal(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_iptv_client_internal(UUID) TO service_role;

REVOKE ALL ON FUNCTION public.get_daily_whatsapp_candidates_internal() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_daily_whatsapp_candidates_internal() TO service_role;

-- 3. Atualiza get_openwa_credentials_internal() para incluir admin_whatsapp e regras anti-ban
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
    'admin_whatsapp', v_row.admin_whatsapp,
    'api_key', public.decrypt_sensitive(v_row.api_key_enc),
    'min_delay_sec', v_row.min_delay_sec,
    'max_delay_sec', v_row.max_delay_sec,
    'batch_size', v_row.batch_size,
    'batch_pause_sec', v_row.batch_pause_sec,
    'daily_limit', v_row.daily_limit,
    'plan_prices', v_row.plan_prices
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_openwa_credentials_internal() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_openwa_credentials_internal() TO service_role;
