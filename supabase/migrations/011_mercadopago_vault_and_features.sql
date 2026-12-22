-- ============================================================================
-- MIGRAÇÃO 011: CREDENCIAIS MERCADO PAGO NO SUPABASE VAULT
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.mercadopago_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    public_key TEXT,
    sandbox_mode BOOLEAN NOT NULL DEFAULT false,
    statement_descriptor TEXT NOT NULL DEFAULT 'FM TECH',
    notification_url TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.mercadopago_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff ativo em mercadopago_settings" ON public.mercadopago_settings;
CREATE POLICY "Staff ativo em mercadopago_settings" ON public.mercadopago_settings
  FOR ALL USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());

CREATE OR REPLACE FUNCTION public.upsert_vault_secret_internal(
  p_name TEXT,
  p_secret TEXT,
  p_description TEXT DEFAULT ''
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
BEGIN
  IF p_secret IS NULL OR btrim(p_secret) = '' THEN
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM vault.secrets WHERE name = p_name) THEN
    UPDATE vault.secrets
    SET secret = btrim(p_secret), updated_at = NOW()
    WHERE name = p_name;
  ELSE
    PERFORM vault.create_secret(btrim(p_secret), p_name, p_description);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_vault_secret_internal(TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.save_mercadopago_settings_secure(
  p_access_token TEXT DEFAULT NULL,
  p_public_key TEXT DEFAULT NULL,
  p_webhook_secret TEXT DEFAULT NULL,
  p_sandbox_mode BOOLEAN DEFAULT false,
  p_statement_descriptor TEXT DEFAULT 'FM TECH',
  p_notification_url TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
DECLARE
  v_id UUID;
  v_has_token BOOLEAN := false;
  v_has_webhook BOOLEAN := false;
BEGIN
  IF NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'Acesso negado.' USING ERRCODE = '42501';
  END IF;

  PERFORM public.upsert_vault_secret_internal('mp_access_token', p_access_token, 'Mercado Pago Access Token');
  PERFORM public.upsert_vault_secret_internal('mp_webhook_secret', p_webhook_secret, 'Mercado Pago Webhook Secret');

  SELECT id INTO v_id FROM public.mercadopago_settings ORDER BY created_at ASC LIMIT 1;
  IF v_id IS NULL THEN
    INSERT INTO public.mercadopago_settings (
      public_key, sandbox_mode, statement_descriptor, notification_url
    ) VALUES (
      NULLIF(btrim(COALESCE(p_public_key, '')), ''),
      COALESCE(p_sandbox_mode, false),
      COALESCE(NULLIF(btrim(COALESCE(p_statement_descriptor, '')), ''), 'FM TECH'),
      NULLIF(btrim(COALESCE(p_notification_url, '')), '')
    ) RETURNING id INTO v_id;
  ELSE
    UPDATE public.mercadopago_settings
    SET
      public_key = COALESCE(NULLIF(btrim(COALESCE(p_public_key, '')), ''), public_key),
      sandbox_mode = COALESCE(p_sandbox_mode, sandbox_mode),
      statement_descriptor = COALESCE(NULLIF(btrim(COALESCE(p_statement_descriptor, '')), ''), statement_descriptor),
      notification_url = COALESCE(NULLIF(btrim(COALESCE(p_notification_url, '')), ''), notification_url),
      updated_at = NOW()
    WHERE id = v_id;
  END IF;

  SELECT EXISTS(SELECT 1 FROM vault.secrets WHERE name = 'mp_access_token') INTO v_has_token;
  SELECT EXISTS(SELECT 1 FROM vault.secrets WHERE name = 'mp_webhook_secret') INTO v_has_webhook;

  RETURN jsonb_build_object(
    'id', v_id,
    'has_access_token', v_has_token,
    'has_webhook_secret', v_has_webhook
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_mercadopago_settings_secure()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
DECLARE
  v_row RECORD;
  v_has_token BOOLEAN := false;
  v_has_webhook BOOLEAN := false;
BEGIN
  IF NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'Acesso negado.' USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS(SELECT 1 FROM vault.secrets WHERE name = 'mp_access_token') INTO v_has_token;
  SELECT EXISTS(SELECT 1 FROM vault.secrets WHERE name = 'mp_webhook_secret') INTO v_has_webhook;
  SELECT * INTO v_row FROM public.mercadopago_settings ORDER BY created_at ASC LIMIT 1;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'public_key', v_row.public_key,
    'sandbox_mode', COALESCE(v_row.sandbox_mode, false),
    'statement_descriptor', COALESCE(v_row.statement_descriptor, 'FM TECH'),
    'notification_url', v_row.notification_url,
    'has_access_token', v_has_token,
    'has_webhook_secret', v_has_webhook,
    'updated_at', v_row.updated_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_mercadopago_credentials_internal()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
DECLARE
  v_row RECORD;
  v_token TEXT;
  v_webhook TEXT;
BEGIN
  SELECT decrypted_secret INTO v_token FROM vault.decrypted_secrets WHERE name = 'mp_access_token' LIMIT 1;
  SELECT decrypted_secret INTO v_webhook FROM vault.decrypted_secrets WHERE name = 'mp_webhook_secret' LIMIT 1;
  SELECT * INTO v_row FROM public.mercadopago_settings ORDER BY created_at ASC LIMIT 1;

  RETURN jsonb_build_object(
    'access_token', v_token,
    'webhook_secret', v_webhook,
    'sandbox_mode', COALESCE(v_row.sandbox_mode, false),
    'statement_descriptor', COALESCE(v_row.statement_descriptor, 'FM TECH'),
    'notification_url', v_row.notification_url
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_mercadopago_settings_secure(TEXT, TEXT, TEXT, BOOLEAN, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_mercadopago_settings_secure(TEXT, TEXT, TEXT, BOOLEAN, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.get_mercadopago_settings_secure() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_mercadopago_settings_secure() TO authenticated;

REVOKE ALL ON FUNCTION public.get_mercadopago_credentials_internal() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_mercadopago_credentials_internal() TO service_role;
