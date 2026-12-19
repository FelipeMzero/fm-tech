-- ============================================================================
-- MIGRAÇÃO 009: GARANTIR LINHA ÚNICA EM whatsapp_settings E LEITURA DA MAIS RECENTE
-- ============================================================================

-- Remove linhas antigas duplicadas mantendo a mais recentemente atualizada
DELETE FROM public.whatsapp_settings
WHERE id NOT IN (
  SELECT id FROM public.whatsapp_settings
  ORDER BY updated_at DESC NULLS LAST, created_at DESC
  LIMIT 1
);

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

  SELECT * INTO v_row
  FROM public.whatsapp_settings
  ORDER BY updated_at DESC NULLS LAST, created_at DESC
  LIMIT 1;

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

CREATE OR REPLACE FUNCTION public.get_openwa_credentials_internal()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
DECLARE
  v_row RECORD;
BEGIN
  SELECT * INTO v_row
  FROM public.whatsapp_settings
  ORDER BY updated_at DESC NULLS LAST, created_at DESC
  LIMIT 1;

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

REVOKE ALL ON FUNCTION public.get_whatsapp_settings_secure() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_whatsapp_settings_secure() TO authenticated;

REVOKE ALL ON FUNCTION public.get_openwa_credentials_internal() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_openwa_credentials_internal() TO service_role;
