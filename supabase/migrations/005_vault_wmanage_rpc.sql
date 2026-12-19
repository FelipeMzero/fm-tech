-- ============================================================================
-- MIGRAÇÃO 005: RPC INTERNA PARA LER WMANAGE_API_KEY DO SUPABASE VAULT
-- Somente service_role (Edge Functions) pode executar esta função.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_wmanage_api_key_internal()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
DECLARE
  v_key TEXT;
BEGIN
  SELECT decrypted_secret INTO v_key
  FROM vault.decrypted_secrets
  WHERE name = 'wmanage_api_key'
  LIMIT 1;

  RETURN v_key;
END;
$$;

REVOKE ALL ON FUNCTION public.get_wmanage_api_key_internal() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_wmanage_api_key_internal() TO service_role;
