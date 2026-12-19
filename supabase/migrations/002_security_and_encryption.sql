-- ============================================================================
-- MIGRAÇÃO 002: BLINDAGEM DE RLS + CRIPTOGRAFIA AES-256 (pgcrypto + Vault)
-- Projeto: FM Tech (Supabase PostgreSQL)
-- ============================================================================
-- IMPORTANTE:
-- 1. Execute este script no SQL Editor do Supabase.
-- 2. Ele cria automaticamente a chave mestra 'fmtech_master_key' no Supabase
--    Vault caso ainda não exista, cifra os dados existentes em repouso,
--    remove as políticas anônimas vulneráveis e expõe RPCs seguras.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Garante chave mestra no Supabase Vault (nunca exposta ao frontend)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'fmtech_master_key') THEN
    PERFORM vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'fmtech_master_key',
      'Chave mestra AES-256 para criptografia de dados sensiveis FM Tech'
    );
  END IF;
END $$;

-- ============================================================================
-- 2. FUNÇÕES INTERNAS DE CRIPTOGRAFIA E AUTORIZAÇÃO
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_fmtech_encryption_key()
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
  WHERE name = 'fmtech_master_key'
  LIMIT 1;

  IF v_key IS NULL OR v_key = '' THEN
    RAISE EXCEPTION 'Chave mestra fmtech_master_key nao encontrada no Supabase Vault.';
  END IF;

  RETURN v_key;
END;
$$;

CREATE OR REPLACE FUNCTION public.encrypt_sensitive(p_plain TEXT)
RETURNS BYTEA
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
BEGIN
  IF p_plain IS NULL OR btrim(p_plain) = '' OR p_plain = '***' THEN
    RETURN NULL;
  END IF;

  RETURN extensions.pgp_sym_encrypt(
    p_plain,
    public.get_fmtech_encryption_key(),
    'cipher-algo=aes256'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.decrypt_sensitive(p_cipher BYTEA)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
BEGIN
  IF p_cipher IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN extensions.pgp_sym_decrypt(
    p_cipher,
    public.get_fmtech_encryption_key()
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.hash_sensitive(p_plain TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
BEGIN
  IF p_plain IS NULL OR btrim(p_plain) = '' OR p_plain = '***' THEN
    RETURN NULL;
  END IF;

  RETURN encode(
    extensions.hmac(
      convert_to(lower(btrim(p_plain)), 'UTF8'),
      convert_to(public.get_fmtech_encryption_key(), 'UTF8'),
      'sha256'
    ),
    'hex'
  );
END;
$$;

-- Impede chamada direta dessas funções por clientes (anon/authenticated)
REVOKE ALL ON FUNCTION public.get_fmtech_encryption_key() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.encrypt_sensitive(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.decrypt_sensitive(BYTEA) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.hash_sensitive(TEXT) FROM PUBLIC, anon, authenticated;

-- Função de verificação de operador ativo
CREATE OR REPLACE FUNCTION public.is_active_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles
    WHERE id = auth.uid()
      AND active = true
  );
$$;

REVOKE ALL ON FUNCTION public.is_active_staff() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_active_staff() TO authenticated, anon;

-- ============================================================================
-- 3. COLUNAS CIFRADAS (BYTEA) + BLIND INDEXES
-- ============================================================================

-- 3.1 issuer_settings
ALTER TABLE public.issuer_settings
  DROP CONSTRAINT IF EXISTS issuer_settings_cpf_key;

ALTER TABLE public.issuer_settings
  ADD COLUMN IF NOT EXISTS cpf_enc BYTEA,
  ADD COLUMN IF NOT EXISTS cpf_hash TEXT,
  ADD COLUMN IF NOT EXISTS rg_enc BYTEA,
  ADD COLUMN IF NOT EXISTS pix_key_enc BYTEA,
  ADD COLUMN IF NOT EXISTS email_enc BYTEA,
  ADD COLUMN IF NOT EXISTS phone_enc BYTEA,
  ADD COLUMN IF NOT EXISTS whatsapp_enc BYTEA;

-- 3.2 clients
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS document_enc BYTEA,
  ADD COLUMN IF NOT EXISTS document_hash TEXT,
  ADD COLUMN IF NOT EXISTS rg_ie_enc BYTEA,
  ADD COLUMN IF NOT EXISTS phone_enc BYTEA,
  ADD COLUMN IF NOT EXISTS whatsapp_enc BYTEA,
  ADD COLUMN IF NOT EXISTS email_enc BYTEA,
  ADD COLUMN IF NOT EXISTS notes_enc BYTEA;

CREATE INDEX IF NOT EXISTS idx_clients_document_hash ON public.clients (document_hash);

-- 3.3 service_orders
ALTER TABLE public.service_orders
  ADD COLUMN IF NOT EXISTS os_type TEXT DEFAULT 'manutencao',
  ADD COLUMN IF NOT EXISTS digital_service_details JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS licenses_total NUMERIC(12,2) DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS mp_preference_id TEXT,
  ADD COLUMN IF NOT EXISTS unlock_password_enc BYTEA,
  ADD COLUMN IF NOT EXISTS internal_observations_enc BYTEA,
  ADD COLUMN IF NOT EXISTS licenses_enc BYTEA,
  ADD COLUMN IF NOT EXISTS digital_service_details_enc BYTEA;

-- 3.4 digital_licenses
ALTER TABLE public.digital_licenses
  ADD COLUMN IF NOT EXISTS license_key_enc BYTEA,
  ADD COLUMN IF NOT EXISTS notes_enc BYTEA;

-- ============================================================================
-- 4. MIGRAÇÃO DOS DADOS EXISTENTES (BACKFILL IDEMPOTENTE)
-- ============================================================================

UPDATE public.issuer_settings
SET
  cpf_enc = COALESCE(cpf_enc, public.encrypt_sensitive(cpf)),
  cpf_hash = COALESCE(cpf_hash, public.hash_sensitive(regexp_replace(COALESCE(cpf, ''), '\D', '', 'g'))),
  rg_enc = COALESCE(rg_enc, public.encrypt_sensitive(rg)),
  pix_key_enc = COALESCE(pix_key_enc, public.encrypt_sensitive(pix_key)),
  email_enc = COALESCE(email_enc, public.encrypt_sensitive(email)),
  phone_enc = COALESCE(phone_enc, public.encrypt_sensitive(phone)),
  whatsapp_enc = COALESCE(whatsapp_enc, public.encrypt_sensitive(whatsapp)),
  cpf = '***',
  rg = NULL,
  pix_key = NULL,
  email = NULL,
  phone = NULL,
  whatsapp = NULL
WHERE cpf IS DISTINCT FROM '***'
   OR rg IS NOT NULL
   OR pix_key IS NOT NULL
   OR email IS NOT NULL
   OR phone IS NOT NULL
   OR whatsapp IS NOT NULL;

UPDATE public.clients
SET
  document_enc = COALESCE(document_enc, public.encrypt_sensitive(document)),
  document_hash = COALESCE(document_hash, public.hash_sensitive(regexp_replace(COALESCE(document, ''), '\D', '', 'g'))),
  rg_ie_enc = COALESCE(rg_ie_enc, public.encrypt_sensitive(rg_ie)),
  phone_enc = COALESCE(phone_enc, public.encrypt_sensitive(phone)),
  whatsapp_enc = COALESCE(whatsapp_enc, public.encrypt_sensitive(whatsapp)),
  email_enc = COALESCE(email_enc, public.encrypt_sensitive(email)),
  notes_enc = COALESCE(notes_enc, public.encrypt_sensitive(notes)),
  document = '***',
  rg_ie = NULL,
  phone = NULL,
  whatsapp = NULL,
  email = NULL,
  notes = NULL
WHERE document IS DISTINCT FROM '***'
   OR rg_ie IS NOT NULL
   OR phone IS NOT NULL
   OR whatsapp IS NOT NULL
   OR email IS NOT NULL
   OR notes IS NOT NULL;

UPDATE public.service_orders
SET
  unlock_password_enc = COALESCE(unlock_password_enc, public.encrypt_sensitive(unlock_password)),
  internal_observations_enc = COALESCE(internal_observations_enc, public.encrypt_sensitive(internal_observations)),
  licenses_enc = COALESCE(
    licenses_enc,
    CASE WHEN licenses IS NOT NULL AND licenses <> '[]'::jsonb THEN public.encrypt_sensitive(licenses::text) ELSE NULL END
  ),
  digital_service_details_enc = COALESCE(
    digital_service_details_enc,
    CASE WHEN digital_service_details IS NOT NULL AND digital_service_details <> '{}'::jsonb THEN public.encrypt_sensitive(digital_service_details::text) ELSE NULL END
  ),
  unlock_password = NULL,
  internal_observations = NULL,
  licenses = '[]'::jsonb,
  digital_service_details = '{}'::jsonb
WHERE unlock_password IS NOT NULL
   OR internal_observations IS NOT NULL
   OR (licenses IS NOT NULL AND licenses <> '[]'::jsonb)
   OR (digital_service_details IS NOT NULL AND digital_service_details <> '{}'::jsonb);

UPDATE public.digital_licenses
SET
  license_key_enc = COALESCE(license_key_enc, public.encrypt_sensitive(license_key)),
  notes_enc = COALESCE(notes_enc, public.encrypt_sensitive(notes)),
  license_key = '***',
  notes = NULL
WHERE license_key IS DISTINCT FROM '***'
   OR notes IS NOT NULL;

-- ============================================================================
-- 5. TRIGGERS DE CRIPTOGRAFIA AUTOMÁTICA NA ESCRITA
-- ============================================================================

CREATE OR REPLACE FUNCTION public.tg_encrypt_issuer_settings()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
BEGIN
  IF NEW.cpf IS NOT NULL AND NEW.cpf <> '***' THEN
    NEW.cpf_enc := public.encrypt_sensitive(NEW.cpf);
    NEW.cpf_hash := public.hash_sensitive(regexp_replace(NEW.cpf, '\D', '', 'g'));
    NEW.cpf := '***';
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.cpf_enc := COALESCE(NEW.cpf_enc, OLD.cpf_enc);
    NEW.cpf_hash := COALESCE(NEW.cpf_hash, OLD.cpf_hash);
    NEW.cpf := '***';
  END IF;

  IF NEW.rg IS NOT NULL AND NEW.rg <> '***' THEN
    NEW.rg_enc := public.encrypt_sensitive(NEW.rg);
    NEW.rg := NULL;
  ELSIF TG_OP = 'UPDATE' AND NEW.rg IS NULL THEN
    NEW.rg_enc := COALESCE(NEW.rg_enc, OLD.rg_enc);
  END IF;

  IF NEW.pix_key IS NOT NULL AND NEW.pix_key <> '***' THEN
    NEW.pix_key_enc := public.encrypt_sensitive(NEW.pix_key);
    NEW.pix_key := NULL;
  ELSIF TG_OP = 'UPDATE' AND NEW.pix_key IS NULL THEN
    NEW.pix_key_enc := COALESCE(NEW.pix_key_enc, OLD.pix_key_enc);
  END IF;

  IF NEW.email IS NOT NULL AND NEW.email <> '***' THEN
    NEW.email_enc := public.encrypt_sensitive(NEW.email);
    NEW.email := NULL;
  ELSIF TG_OP = 'UPDATE' AND NEW.email IS NULL THEN
    NEW.email_enc := COALESCE(NEW.email_enc, OLD.email_enc);
  END IF;

  IF NEW.phone IS NOT NULL AND NEW.phone <> '***' THEN
    NEW.phone_enc := public.encrypt_sensitive(NEW.phone);
    NEW.phone := NULL;
  ELSIF TG_OP = 'UPDATE' AND NEW.phone IS NULL THEN
    NEW.phone_enc := COALESCE(NEW.phone_enc, OLD.phone_enc);
  END IF;

  IF NEW.whatsapp IS NOT NULL AND NEW.whatsapp <> '***' THEN
    NEW.whatsapp_enc := public.encrypt_sensitive(NEW.whatsapp);
    NEW.whatsapp := NULL;
  ELSIF TG_OP = 'UPDATE' AND NEW.whatsapp IS NULL THEN
    NEW.whatsapp_enc := COALESCE(NEW.whatsapp_enc, OLD.whatsapp_enc);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_encrypt_issuer_settings ON public.issuer_settings;
CREATE TRIGGER trigger_encrypt_issuer_settings
BEFORE INSERT OR UPDATE ON public.issuer_settings
FOR EACH ROW EXECUTE FUNCTION public.tg_encrypt_issuer_settings();

CREATE OR REPLACE FUNCTION public.tg_encrypt_clients()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
BEGIN
  IF NEW.document IS NOT NULL AND NEW.document <> '***' THEN
    NEW.document_enc := public.encrypt_sensitive(NEW.document);
    NEW.document_hash := public.hash_sensitive(regexp_replace(NEW.document, '\D', '', 'g'));
    NEW.document := '***';
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.document_enc := COALESCE(NEW.document_enc, OLD.document_enc);
    NEW.document_hash := COALESCE(NEW.document_hash, OLD.document_hash);
    NEW.document := '***';
  END IF;

  IF NEW.rg_ie IS NOT NULL AND NEW.rg_ie <> '***' THEN
    NEW.rg_ie_enc := public.encrypt_sensitive(NEW.rg_ie);
    NEW.rg_ie := NULL;
  ELSIF TG_OP = 'UPDATE' AND NEW.rg_ie IS NULL THEN
    NEW.rg_ie_enc := COALESCE(NEW.rg_ie_enc, OLD.rg_ie_enc);
  END IF;

  IF NEW.phone IS NOT NULL AND NEW.phone <> '***' THEN
    NEW.phone_enc := public.encrypt_sensitive(NEW.phone);
    NEW.phone := NULL;
  ELSIF TG_OP = 'UPDATE' AND NEW.phone IS NULL THEN
    NEW.phone_enc := COALESCE(NEW.phone_enc, OLD.phone_enc);
  END IF;

  IF NEW.whatsapp IS NOT NULL AND NEW.whatsapp <> '***' THEN
    NEW.whatsapp_enc := public.encrypt_sensitive(NEW.whatsapp);
    NEW.whatsapp := NULL;
  ELSIF TG_OP = 'UPDATE' AND NEW.whatsapp IS NULL THEN
    NEW.whatsapp_enc := COALESCE(NEW.whatsapp_enc, OLD.whatsapp_enc);
  END IF;

  IF NEW.email IS NOT NULL AND NEW.email <> '***' THEN
    NEW.email_enc := public.encrypt_sensitive(NEW.email);
    NEW.email := NULL;
  ELSIF TG_OP = 'UPDATE' AND NEW.email IS NULL THEN
    NEW.email_enc := COALESCE(NEW.email_enc, OLD.email_enc);
  END IF;

  IF NEW.notes IS NOT NULL AND NEW.notes <> '***' THEN
    NEW.notes_enc := public.encrypt_sensitive(NEW.notes);
    NEW.notes := NULL;
  ELSIF TG_OP = 'UPDATE' AND NEW.notes IS NULL THEN
    NEW.notes_enc := COALESCE(NEW.notes_enc, OLD.notes_enc);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_encrypt_clients ON public.clients;
CREATE TRIGGER trigger_encrypt_clients
BEFORE INSERT OR UPDATE ON public.clients
FOR EACH ROW EXECUTE FUNCTION public.tg_encrypt_clients();

CREATE OR REPLACE FUNCTION public.tg_encrypt_service_orders()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
BEGIN
  IF NEW.unlock_password IS NOT NULL AND NEW.unlock_password <> '***' THEN
    NEW.unlock_password_enc := public.encrypt_sensitive(NEW.unlock_password);
    NEW.unlock_password := NULL;
  ELSIF TG_OP = 'UPDATE' AND NEW.unlock_password IS NULL THEN
    NEW.unlock_password_enc := COALESCE(NEW.unlock_password_enc, OLD.unlock_password_enc);
  END IF;

  IF NEW.internal_observations IS NOT NULL AND NEW.internal_observations <> '***' THEN
    NEW.internal_observations_enc := public.encrypt_sensitive(NEW.internal_observations);
    NEW.internal_observations := NULL;
  ELSIF TG_OP = 'UPDATE' AND NEW.internal_observations IS NULL THEN
    NEW.internal_observations_enc := COALESCE(NEW.internal_observations_enc, OLD.internal_observations_enc);
  END IF;

  IF NEW.licenses IS NOT NULL AND NEW.licenses <> '[]'::jsonb THEN
    NEW.licenses_enc := public.encrypt_sensitive(NEW.licenses::text);
    NEW.licenses := '[]'::jsonb;
  ELSIF TG_OP = 'UPDATE' AND (NEW.licenses IS NULL OR NEW.licenses = '[]'::jsonb) THEN
    NEW.licenses_enc := COALESCE(NEW.licenses_enc, OLD.licenses_enc);
    NEW.licenses := '[]'::jsonb;
  END IF;

  IF NEW.digital_service_details IS NOT NULL AND NEW.digital_service_details <> '{}'::jsonb THEN
    NEW.digital_service_details_enc := public.encrypt_sensitive(NEW.digital_service_details::text);
    NEW.digital_service_details := '{}'::jsonb;
  ELSIF TG_OP = 'UPDATE' AND (NEW.digital_service_details IS NULL OR NEW.digital_service_details = '{}'::jsonb) THEN
    NEW.digital_service_details_enc := COALESCE(NEW.digital_service_details_enc, OLD.digital_service_details_enc);
    NEW.digital_service_details := '{}'::jsonb;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_encrypt_service_orders ON public.service_orders;
CREATE TRIGGER trigger_encrypt_service_orders
BEFORE INSERT OR UPDATE ON public.service_orders
FOR EACH ROW EXECUTE FUNCTION public.tg_encrypt_service_orders();

CREATE OR REPLACE FUNCTION public.tg_encrypt_digital_licenses()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
BEGIN
  IF NEW.license_key IS NOT NULL AND NEW.license_key <> '***' THEN
    NEW.license_key_enc := public.encrypt_sensitive(NEW.license_key);
    NEW.license_key := '***';
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.license_key_enc := COALESCE(NEW.license_key_enc, OLD.license_key_enc);
    NEW.license_key := '***';
  END IF;

  IF NEW.notes IS NOT NULL AND NEW.notes <> '***' THEN
    NEW.notes_enc := public.encrypt_sensitive(NEW.notes);
    NEW.notes := NULL;
  ELSIF TG_OP = 'UPDATE' AND NEW.notes IS NULL THEN
    NEW.notes_enc := COALESCE(NEW.notes_enc, OLD.notes_enc);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_encrypt_digital_licenses ON public.digital_licenses;
CREATE TRIGGER trigger_encrypt_digital_licenses
BEFORE INSERT OR UPDATE ON public.digital_licenses
FOR EACH ROW EXECUTE FUNCTION public.tg_encrypt_digital_licenses();

-- ============================================================================
-- 6. BLINDAGEM DE ROW LEVEL SECURITY (RLS)
-- ============================================================================

-- Remove políticas anônimas permissivas
DROP POLICY IF EXISTS "Consulta pública por token em service_orders" ON public.service_orders;
DROP POLICY IF EXISTS "Consulta pública de serviços da OS" ON public.os_services;
DROP POLICY IF EXISTS "Consulta pública de produtos da OS" ON public.os_products;
DROP POLICY IF EXISTS "Consulta pública de anexos da OS" ON public.os_attachments;
DROP POLICY IF EXISTS "Consulta pública de dados do emitente" ON public.issuer_settings;

-- Remove políticas autenticadas permissivas demais
DROP POLICY IF EXISTS "Acesso total autenticados em issuer_settings" ON public.issuer_settings;
DROP POLICY IF EXISTS "Acesso total autenticados em roles" ON public.roles;
DROP POLICY IF EXISTS "Acesso total autenticados em user_profiles" ON public.user_profiles;
DROP POLICY IF EXISTS "Acesso total autenticados em clients" ON public.clients;
DROP POLICY IF EXISTS "Acesso total autenticados em products" ON public.products;
DROP POLICY IF EXISTS "Acesso total autenticados em stock_movements" ON public.stock_movements;
DROP POLICY IF EXISTS "Acesso total autenticados em services" ON public.services;
DROP POLICY IF EXISTS "Acesso total autenticados em warranty_terms" ON public.warranty_terms;
DROP POLICY IF EXISTS "Acesso total autenticados em service_orders" ON public.service_orders;
DROP POLICY IF EXISTS "Acesso total autenticados em os_services" ON public.os_services;
DROP POLICY IF EXISTS "Acesso total autenticados em os_products" ON public.os_products;
DROP POLICY IF EXISTS "Acesso total autenticados em os_attachments" ON public.os_attachments;
DROP POLICY IF EXISTS "Acesso total autenticados em os_timeline_notes" ON public.os_timeline_notes;
DROP POLICY IF EXISTS "Acesso total autenticados em sales" ON public.sales;
DROP POLICY IF EXISTS "Acesso total autenticados em sale_items" ON public.sale_items;
DROP POLICY IF EXISTS "Acesso total autenticados em financial_transactions" ON public.financial_transactions;
DROP POLICY IF EXISTS "Acesso total autenticados em audit_logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Acesso total autenticados em digital_licenses" ON public.digital_licenses;

-- Políticas estritas para operadores ativos (is_active_staff())
DROP POLICY IF EXISTS "Staff ativo em issuer_settings" ON public.issuer_settings;
CREATE POLICY "Staff ativo em issuer_settings" ON public.issuer_settings FOR ALL TO authenticated USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());
DROP POLICY IF EXISTS "Staff ativo em roles" ON public.roles;
CREATE POLICY "Staff ativo em roles" ON public.roles FOR ALL TO authenticated USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());
DROP POLICY IF EXISTS "Staff ativo em clients" ON public.clients;
CREATE POLICY "Staff ativo em clients" ON public.clients FOR ALL TO authenticated USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());
DROP POLICY IF EXISTS "Staff ativo em products" ON public.products;
CREATE POLICY "Staff ativo em products" ON public.products FOR ALL TO authenticated USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());
DROP POLICY IF EXISTS "Staff ativo em stock_movements" ON public.stock_movements;
CREATE POLICY "Staff ativo em stock_movements" ON public.stock_movements FOR ALL TO authenticated USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());
DROP POLICY IF EXISTS "Staff ativo em services" ON public.services;
CREATE POLICY "Staff ativo em services" ON public.services FOR ALL TO authenticated USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());
DROP POLICY IF EXISTS "Staff ativo em warranty_terms" ON public.warranty_terms;
CREATE POLICY "Staff ativo em warranty_terms" ON public.warranty_terms FOR ALL TO authenticated USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());
DROP POLICY IF EXISTS "Staff ativo em service_orders" ON public.service_orders;
CREATE POLICY "Staff ativo em service_orders" ON public.service_orders FOR ALL TO authenticated USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());
DROP POLICY IF EXISTS "Staff ativo em os_services" ON public.os_services;
CREATE POLICY "Staff ativo em os_services" ON public.os_services FOR ALL TO authenticated USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());
DROP POLICY IF EXISTS "Staff ativo em os_products" ON public.os_products;
CREATE POLICY "Staff ativo em os_products" ON public.os_products FOR ALL TO authenticated USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());
DROP POLICY IF EXISTS "Staff ativo em os_attachments" ON public.os_attachments;
CREATE POLICY "Staff ativo em os_attachments" ON public.os_attachments FOR ALL TO authenticated USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());
DROP POLICY IF EXISTS "Staff ativo em os_timeline_notes" ON public.os_timeline_notes;
CREATE POLICY "Staff ativo em os_timeline_notes" ON public.os_timeline_notes FOR ALL TO authenticated USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());
DROP POLICY IF EXISTS "Staff ativo em sales" ON public.sales;
CREATE POLICY "Staff ativo em sales" ON public.sales FOR ALL TO authenticated USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());
DROP POLICY IF EXISTS "Staff ativo em sale_items" ON public.sale_items;
CREATE POLICY "Staff ativo em sale_items" ON public.sale_items FOR ALL TO authenticated USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());
DROP POLICY IF EXISTS "Staff ativo em financial_transactions" ON public.financial_transactions;
CREATE POLICY "Staff ativo em financial_transactions" ON public.financial_transactions FOR ALL TO authenticated USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());
DROP POLICY IF EXISTS "Staff ativo em audit_logs" ON public.audit_logs;
CREATE POLICY "Staff ativo em audit_logs" ON public.audit_logs FOR ALL TO authenticated USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());
DROP POLICY IF EXISTS "Staff ativo em digital_licenses" ON public.digital_licenses;
CREATE POLICY "Staff ativo em digital_licenses" ON public.digital_licenses FOR ALL TO authenticated USING (public.is_active_staff()) WITH CHECK (public.is_active_staff());

-- user_profiles: usuário lê seu próprio perfil; staff ativo gerencia todos; primeiro cadastro permitido apenas se não houver nenhum staff
DROP POLICY IF EXISTS "Ler proprio perfil ou staff ativo" ON public.user_profiles;
CREATE POLICY "Ler proprio perfil ou staff ativo" ON public.user_profiles
FOR SELECT TO authenticated
USING (id = auth.uid() OR public.is_active_staff());

DROP POLICY IF EXISTS "Inserir perfil inicial ou por staff ativo" ON public.user_profiles;
CREATE POLICY "Inserir perfil inicial ou por staff ativo" ON public.user_profiles
FOR INSERT TO authenticated
WITH CHECK (
  public.is_active_staff()
  OR (id = auth.uid() AND NOT EXISTS (SELECT 1 FROM public.user_profiles))
);

DROP POLICY IF EXISTS "Atualizar perfil por staff ativo" ON public.user_profiles;
CREATE POLICY "Atualizar perfil por staff ativo" ON public.user_profiles
FOR UPDATE TO authenticated
USING (public.is_active_staff())
WITH CHECK (public.is_active_staff());

DROP POLICY IF EXISTS "Deletar perfil por staff ativo" ON public.user_profiles;
CREATE POLICY "Deletar perfil por staff ativo" ON public.user_profiles
FOR DELETE TO authenticated
USING (public.is_active_staff());

-- ============================================================================
-- 7. RPCs SEGURAS DE LEITURA DECIFRADA (APENAS STAFF ATIVO)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_issuer_settings_secure()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
DECLARE
  v_row RECORD;
BEGIN
  IF NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'Acesso negado: operador nao autenticado ou inativo.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_row FROM public.issuer_settings ORDER BY created_at ASC LIMIT 1;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'full_name', v_row.full_name,
    'trade_name', v_row.trade_name,
    'cpf', COALESCE(public.decrypt_sensitive(v_row.cpf_enc), v_row.cpf),
    'rg', COALESCE(public.decrypt_sensitive(v_row.rg_enc), v_row.rg),
    'municipal_registration', v_row.municipal_registration,
    'phone', COALESCE(public.decrypt_sensitive(v_row.phone_enc), v_row.phone),
    'whatsapp', COALESCE(public.decrypt_sensitive(v_row.whatsapp_enc), v_row.whatsapp),
    'email', COALESCE(public.decrypt_sensitive(v_row.email_enc), v_row.email),
    'zip_code', v_row.zip_code,
    'street', v_row.street,
    'number', v_row.number,
    'complement', v_row.complement,
    'neighborhood', v_row.neighborhood,
    'city', v_row.city,
    'state', v_row.state,
    'logo_url', v_row.logo_url,
    'signature_url', v_row.signature_url,
    'pix_key_type', v_row.pix_key_type,
    'pix_key', COALESCE(public.decrypt_sensitive(v_row.pix_key_enc), v_row.pix_key),
    'default_warranty_days', v_row.default_warranty_days,
    'os_footer_notes', v_row.os_footer_notes,
    'created_at', v_row.created_at,
    'updated_at', v_row.updated_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_clients_secure()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
BEGIN
  IF NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'Acesso negado: operador nao autenticado ou inativo.' USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE(
    (
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'person_type', c.person_type,
          'name', c.name,
          'document', COALESCE(public.decrypt_sensitive(c.document_enc), c.document),
          'rg_ie', COALESCE(public.decrypt_sensitive(c.rg_ie_enc), c.rg_ie),
          'phone', COALESCE(public.decrypt_sensitive(c.phone_enc), c.phone),
          'whatsapp', COALESCE(public.decrypt_sensitive(c.whatsapp_enc), c.whatsapp),
          'email', COALESCE(public.decrypt_sensitive(c.email_enc), c.email),
          'zip_code', c.zip_code,
          'street', c.street,
          'number', c.number,
          'complement', c.complement,
          'neighborhood', c.neighborhood,
          'city', c.city,
          'state', c.state,
          'is_supplier', c.is_supplier,
          'notes', COALESCE(public.decrypt_sensitive(c.notes_enc), c.notes),
          'created_at', c.created_at,
          'updated_at', c.updated_at
        )
        ORDER BY c.created_at DESC
      )
      FROM public.clients c
    ),
    '[]'::jsonb
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_digital_licenses_secure()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
BEGIN
  IF NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'Acesso negado: operador nao autenticado ou inativo.' USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE(
    (
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', l.id,
          'name', l.name,
          'category', l.category,
          'license_key', COALESCE(public.decrypt_sensitive(l.license_key_enc), l.license_key),
          'status', l.status,
          'cost_price', l.cost_price,
          'sale_price', l.sale_price,
          'supplier', l.supplier,
          'duration', l.duration,
          'notes', COALESCE(public.decrypt_sensitive(l.notes_enc), l.notes),
          'service_order_id', l.service_order_id,
          'os_number', l.os_number,
          'client_id', l.client_id,
          'client_name', l.client_name,
          'assigned_at', l.assigned_at,
          'created_at', l.created_at
        )
        ORDER BY l.created_at DESC
      )
      FROM public.digital_licenses l
    ),
    '[]'::jsonb
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_service_orders_secure()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
BEGIN
  IF NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'Acesso negado: operador nao autenticado ou inativo.' USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE(
    (
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', o.id,
          'os_number', o.os_number,
          'os_type', COALESCE(o.os_type, 'manutencao'),
          'public_tracking_token', o.public_tracking_token,
          'client_id', o.client_id,
          'technician_id', o.technician_id,
          'warranty_term_id', o.warranty_term_id,
          'status', o.status,
          'entry_date', o.entry_date,
          'estimated_delivery_date', o.estimated_delivery_date,
          'completion_date', o.completion_date,
          'warranty_until_date', o.warranty_until_date,
          'equipment_type', o.equipment_type,
          'brand', o.brand,
          'model', o.model,
          'serial_imei', o.serial_imei,
          'unlock_password', COALESCE(public.decrypt_sensitive(o.unlock_password_enc), o.unlock_password),
          'accessories_left', o.accessories_left,
          'physical_condition_checklist', o.physical_condition_checklist,
          'reported_defect', o.reported_defect,
          'technical_report', o.technical_report,
          'solution_applied', o.solution_applied,
          'internal_observations', COALESCE(public.decrypt_sensitive(o.internal_observations_enc), o.internal_observations),
          'services_total', o.services_total,
          'products_total', o.products_total,
          'licenses_total', COALESCE(o.licenses_total, 0),
          'discount_type', o.discount_type,
          'discount_value', o.discount_value,
          'total_amount', o.total_amount,
          'invoiced', o.invoiced,
          'licenses', COALESCE(
            CASE WHEN o.licenses_enc IS NOT NULL THEN public.decrypt_sensitive(o.licenses_enc)::jsonb ELSE o.licenses END,
            '[]'::jsonb
          ),
          'digital_service_details', COALESCE(
            CASE WHEN o.digital_service_details_enc IS NOT NULL THEN public.decrypt_sensitive(o.digital_service_details_enc)::jsonb ELSE o.digital_service_details END,
            '{}'::jsonb
          ),
          'nfse_number', o.nfse_number,
          'mp_preference_id', o.mp_preference_id,
          'mp_payment_id', o.mp_payment_id,
          'mp_payment_status', o.mp_payment_status,
          'mp_payment_url', o.mp_payment_url,
          'created_at', o.created_at,
          'updated_at', o.updated_at
        )
        ORDER BY o.created_at DESC
      )
      FROM public.service_orders o
    ),
    '[]'::jsonb
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_issuer_settings_secure() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_clients_secure() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_digital_licenses_secure() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_service_orders_secure() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_issuer_settings_secure() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_clients_secure() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_digital_licenses_secure() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_service_orders_secure() TO authenticated;

-- ============================================================================
-- 8. PORTAL PÚBLICO SEGURO (EXIGE TOKEN COMPLETO, SEM VAZAMENTO DE SEGREDOS)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_public_os_by_token(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
DECLARE
  v_token TEXT;
  v_os RECORD;
  v_client_name TEXT;
  v_issuer RECORD;
  v_services JSONB;
  v_products JSONB;
  v_attachments JSONB;
  v_licenses JSONB;
BEGIN
  v_token := btrim(COALESCE(p_token, ''));

  -- Bloqueia buscas vazias ou curtas (impede enumeração por os_number)
  IF length(v_token) < 12 THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_os
  FROM public.service_orders
  WHERE public_tracking_token = v_token
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT name INTO v_client_name FROM public.clients WHERE id = v_os.client_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', s.id,
    'service_order_id', s.service_order_id,
    'name', s.name,
    'quantity', s.quantity,
    'unit_price', s.unit_price,
    'subtotal', s.subtotal
  )), '[]'::jsonb) INTO v_services
  FROM public.os_services s
  WHERE s.service_order_id = v_os.id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'service_order_id', p.service_order_id,
    'name', p.name,
    'quantity', p.quantity,
    'unit_price', p.unit_price,
    'subtotal', p.subtotal
  )), '[]'::jsonb) INTO v_products
  FROM public.os_products p
  WHERE p.service_order_id = v_os.id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', a.id,
    'service_order_id', a.service_order_id,
    'file_url', a.file_url,
    'file_name', a.file_name,
    'file_type', a.file_type,
    'caption', a.caption,
    'created_at', a.created_at
  )), '[]'::jsonb) INTO v_attachments
  FROM public.os_attachments a
  WHERE a.service_order_id = v_os.id;

  -- Licenças digitais só são exibidas no portal após pagamento aprovado
  IF v_os.invoiced = true OR v_os.mp_payment_status = 'approved' THEN
    v_licenses := COALESCE(
      CASE WHEN v_os.licenses_enc IS NOT NULL THEN public.decrypt_sensitive(v_os.licenses_enc)::jsonb ELSE v_os.licenses END,
      '[]'::jsonb
    );
  ELSE
    v_licenses := '[]'::jsonb;
  END IF;

  SELECT
    trade_name,
    full_name,
    COALESCE(public.decrypt_sensitive(phone_enc), phone) AS dec_phone,
    COALESCE(public.decrypt_sensitive(whatsapp_enc), whatsapp) AS dec_whatsapp,
    pix_key_type,
    COALESCE(public.decrypt_sensitive(pix_key_enc), pix_key) AS dec_pix_key,
    city,
    state,
    logo_url,
    os_footer_notes
  INTO v_issuer
  FROM public.issuer_settings
  ORDER BY created_at ASC
  LIMIT 1;

  RETURN jsonb_build_object(
    'os', jsonb_build_object(
      'id', v_os.id,
      'os_number', v_os.os_number,
      'os_type', COALESCE(v_os.os_type, 'manutencao'),
      'public_tracking_token', v_os.public_tracking_token,
      'client_id', v_os.client_id,
      'status', v_os.status,
      'entry_date', v_os.entry_date,
      'estimated_delivery_date', v_os.estimated_delivery_date,
      'completion_date', v_os.completion_date,
      'warranty_until_date', v_os.warranty_until_date,
      'equipment_type', v_os.equipment_type,
      'brand', v_os.brand,
      'model', v_os.model,
      'serial_imei', v_os.serial_imei,
      'accessories_left', v_os.accessories_left,
      'physical_condition_checklist', v_os.physical_condition_checklist,
      'reported_defect', v_os.reported_defect,
      'technical_report', v_os.technical_report,
      'solution_applied', v_os.solution_applied,
      'services_total', v_os.services_total,
      'products_total', v_os.products_total,
      'licenses_total', COALESCE(v_os.licenses_total, 0),
      'discount_type', v_os.discount_type,
      'discount_value', v_os.discount_value,
      'total_amount', v_os.total_amount,
      'invoiced', v_os.invoiced,
      'licenses', v_licenses,
      'nfse_number', v_os.nfse_number,
      'mp_payment_id', v_os.mp_payment_id,
      'mp_payment_status', v_os.mp_payment_status,
      'mp_payment_url', v_os.mp_payment_url,
      'created_at', v_os.created_at,
      'updated_at', v_os.updated_at,
      'client', jsonb_build_object('id', v_os.client_id, 'name', COALESCE(v_client_name, 'Cliente')),
      'services', v_services,
      'products', v_products,
      'attachments', v_attachments
    ),
    'issuer', CASE WHEN v_issuer IS NOT NULL THEN jsonb_build_object(
      'trade_name', v_issuer.trade_name,
      'full_name', v_issuer.full_name,
      'phone', v_issuer.dec_phone,
      'whatsapp', v_issuer.dec_whatsapp,
      'pix_key_type', v_issuer.pix_key_type,
      'pix_key', v_issuer.dec_pix_key,
      'city', v_issuer.city,
      'state', v_issuer.state,
      'logo_url', v_issuer.logo_url,
      'os_footer_notes', v_issuer.os_footer_notes
    ) ELSE NULL END
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_public_os_by_token(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token TEXT;
  v_os_id UUID;
BEGIN
  v_token := btrim(COALESCE(p_token, ''));
  IF length(v_token) < 12 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Token invalido.');
  END IF;

  UPDATE public.service_orders
  SET status = 'aprovado', updated_at = NOW()
  WHERE public_tracking_token = v_token
    AND status IN ('orcamento', 'aguardando_aprovacao')
  RETURNING id INTO v_os_id;

  IF v_os_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'OS nao encontrada ou ja aprovada.');
  END IF;

  INSERT INTO public.os_timeline_notes (service_order_id, author_name, action, note)
  VALUES (v_os_id, 'Cliente (Portal Publico)', 'Aprovacao de Orcamento', 'Orcamento aprovado pelo cliente via Portal Publico.');

  RETURN jsonb_build_object('success', true, 'id', v_os_id);
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_os_by_token(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.approve_public_os_by_token(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_os_by_token(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_public_os_by_token(TEXT) TO anon, authenticated;

-- Branding público mínimo para tela de login (sem CPF, RG, PIX, endereço ou contatos)
CREATE OR REPLACE FUNCTION public.get_public_branding()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'trade_name', trade_name,
    'logo_url', logo_url
  )
  FROM public.issuer_settings
  ORDER BY created_at ASC
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_branding() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_branding() TO anon, authenticated;
