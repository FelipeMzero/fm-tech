-- ============================================================================
-- MIGRAÇÃO 003: PERMISSÕES POR CARGO (RLS), ASSINATURA DIGITAL DO CLIENTE
--               E MELHORIAS NO PORTAL PÚBLICO
-- ============================================================================

-- 1. Colunas de Assinatura Digital do Cliente na OS
ALTER TABLE public.service_orders
  ADD COLUMN IF NOT EXISTS client_signature_url TEXT,
  ADD COLUMN IF NOT EXISTS client_signed_at TIMESTAMPTZ;

-- 2. Função de Permissão Granular baseada em roles.permissions
CREATE OR REPLACE FUNCTION public.has_permission(p_module TEXT, p_action TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_active BOOLEAN;
  v_role_name TEXT;
  v_perms JSONB;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  SELECT up.active, r.name, r.permissions
  INTO v_active, v_role_name, v_perms
  FROM public.user_profiles up
  LEFT JOIN public.roles r ON r.id = up.role_id
  WHERE up.id = auth.uid()
  LIMIT 1;

  IF v_active IS DISTINCT FROM true THEN
    RETURN false;
  END IF;

  -- Administrador (ou perfil inicial sem cargo vinculado) tem acesso total
  IF v_role_name IS NULL OR lower(v_role_name) = 'administrador' THEN
    RETURN true;
  END IF;

  RETURN COALESCE((v_perms -> p_module ->> p_action)::boolean, false);
END;
$$;

REVOKE ALL ON FUNCTION public.has_permission(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_permission(TEXT, TEXT) TO authenticated;

-- 3. Políticas RLS Granulares por Cargo
-- service_orders
DROP POLICY IF EXISTS "Staff ativo em service_orders" ON public.service_orders;
DROP POLICY IF EXISTS "OS select por permissao" ON public.service_orders;
DROP POLICY IF EXISTS "OS insert por permissao" ON public.service_orders;
DROP POLICY IF EXISTS "OS update por permissao" ON public.service_orders;
DROP POLICY IF EXISTS "OS delete por permissao" ON public.service_orders;
CREATE POLICY "OS select por permissao" ON public.service_orders FOR SELECT TO authenticated USING (public.has_permission('os', 'view'));
CREATE POLICY "OS insert por permissao" ON public.service_orders FOR INSERT TO authenticated WITH CHECK (public.has_permission('os', 'create'));
CREATE POLICY "OS update por permissao" ON public.service_orders FOR UPDATE TO authenticated USING (public.has_permission('os', 'edit')) WITH CHECK (public.has_permission('os', 'edit'));
CREATE POLICY "OS delete por permissao" ON public.service_orders FOR DELETE TO authenticated USING (public.has_permission('os', 'delete'));

-- clients
DROP POLICY IF EXISTS "Staff ativo em clients" ON public.clients;
DROP POLICY IF EXISTS "Clients select por permissao" ON public.clients;
DROP POLICY IF EXISTS "Clients insert por permissao" ON public.clients;
DROP POLICY IF EXISTS "Clients update por permissao" ON public.clients;
DROP POLICY IF EXISTS "Clients delete por permissao" ON public.clients;
CREATE POLICY "Clients select por permissao" ON public.clients FOR SELECT TO authenticated USING (public.has_permission('clients', 'view'));
CREATE POLICY "Clients insert por permissao" ON public.clients FOR INSERT TO authenticated WITH CHECK (public.has_permission('clients', 'create'));
CREATE POLICY "Clients update por permissao" ON public.clients FOR UPDATE TO authenticated USING (public.has_permission('clients', 'edit')) WITH CHECK (public.has_permission('clients', 'edit'));
CREATE POLICY "Clients delete por permissao" ON public.clients FOR DELETE TO authenticated USING (public.has_permission('clients', 'delete'));

-- products
DROP POLICY IF EXISTS "Staff ativo em products" ON public.products;
DROP POLICY IF EXISTS "Products select por permissao" ON public.products;
DROP POLICY IF EXISTS "Products insert por permissao" ON public.products;
DROP POLICY IF EXISTS "Products update por permissao" ON public.products;
DROP POLICY IF EXISTS "Products delete por permissao" ON public.products;
CREATE POLICY "Products select por permissao" ON public.products FOR SELECT TO authenticated USING (public.has_permission('products', 'view'));
CREATE POLICY "Products insert por permissao" ON public.products FOR INSERT TO authenticated WITH CHECK (public.has_permission('products', 'create'));
CREATE POLICY "Products update por permissao" ON public.products FOR UPDATE TO authenticated USING (public.has_permission('products', 'edit')) WITH CHECK (public.has_permission('products', 'edit'));
CREATE POLICY "Products delete por permissao" ON public.products FOR DELETE TO authenticated USING (public.has_permission('products', 'delete'));

-- services
DROP POLICY IF EXISTS "Staff ativo em services" ON public.services;
DROP POLICY IF EXISTS "Services select por permissao" ON public.services;
DROP POLICY IF EXISTS "Services insert por permissao" ON public.services;
DROP POLICY IF EXISTS "Services update por permissao" ON public.services;
DROP POLICY IF EXISTS "Services delete por permissao" ON public.services;
CREATE POLICY "Services select por permissao" ON public.services FOR SELECT TO authenticated USING (public.has_permission('services', 'view'));
CREATE POLICY "Services insert por permissao" ON public.services FOR INSERT TO authenticated WITH CHECK (public.has_permission('services', 'create'));
CREATE POLICY "Services update por permissao" ON public.services FOR UPDATE TO authenticated USING (public.has_permission('services', 'edit')) WITH CHECK (public.has_permission('services', 'edit'));
CREATE POLICY "Services delete por permissao" ON public.services FOR DELETE TO authenticated USING (public.has_permission('services', 'delete'));

-- sales
DROP POLICY IF EXISTS "Staff ativo em sales" ON public.sales;
DROP POLICY IF EXISTS "Sales select por permissao" ON public.sales;
DROP POLICY IF EXISTS "Sales insert por permissao" ON public.sales;
DROP POLICY IF EXISTS "Sales update por permissao" ON public.sales;
DROP POLICY IF EXISTS "Sales delete por permissao" ON public.sales;
CREATE POLICY "Sales select por permissao" ON public.sales FOR SELECT TO authenticated USING (public.has_permission('sales', 'view'));
CREATE POLICY "Sales insert por permissao" ON public.sales FOR INSERT TO authenticated WITH CHECK (public.has_permission('sales', 'create'));
CREATE POLICY "Sales update por permissao" ON public.sales FOR UPDATE TO authenticated USING (public.has_permission('sales', 'edit')) WITH CHECK (public.has_permission('sales', 'edit'));
CREATE POLICY "Sales delete por permissao" ON public.sales FOR DELETE TO authenticated USING (public.has_permission('sales', 'delete'));

-- financial_transactions
DROP POLICY IF EXISTS "Staff ativo em financial_transactions" ON public.financial_transactions;
DROP POLICY IF EXISTS "Finance select por permissao" ON public.financial_transactions;
DROP POLICY IF EXISTS "Finance insert por permissao" ON public.financial_transactions;
DROP POLICY IF EXISTS "Finance update por permissao" ON public.financial_transactions;
DROP POLICY IF EXISTS "Finance delete por permissao" ON public.financial_transactions;
CREATE POLICY "Finance select por permissao" ON public.financial_transactions FOR SELECT TO authenticated USING (public.has_permission('financial', 'view'));
CREATE POLICY "Finance insert por permissao" ON public.financial_transactions FOR INSERT TO authenticated WITH CHECK (public.has_permission('financial', 'create'));
CREATE POLICY "Finance update por permissao" ON public.financial_transactions FOR UPDATE TO authenticated USING (public.has_permission('financial', 'edit')) WITH CHECK (public.has_permission('financial', 'edit'));
CREATE POLICY "Finance delete por permissao" ON public.financial_transactions FOR DELETE TO authenticated USING (public.has_permission('financial', 'delete'));

-- issuer_settings & roles (somente settings.view / settings.edit)
DROP POLICY IF EXISTS "Staff ativo em issuer_settings" ON public.issuer_settings;
DROP POLICY IF EXISTS "Issuer select por permissao" ON public.issuer_settings;
DROP POLICY IF EXISTS "Issuer write por permissao" ON public.issuer_settings;
CREATE POLICY "Issuer select por permissao" ON public.issuer_settings FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY "Issuer write por permissao" ON public.issuer_settings FOR ALL TO authenticated USING (public.has_permission('settings', 'edit')) WITH CHECK (public.has_permission('settings', 'edit'));

DROP POLICY IF EXISTS "Staff ativo em roles" ON public.roles;
DROP POLICY IF EXISTS "Roles select staff" ON public.roles;
DROP POLICY IF EXISTS "Roles write settings" ON public.roles;
CREATE POLICY "Roles select staff" ON public.roles FOR SELECT TO authenticated USING (public.is_active_staff());
CREATE POLICY "Roles write settings" ON public.roles FOR ALL TO authenticated USING (public.has_permission('settings', 'edit')) WITH CHECK (public.has_permission('settings', 'edit'));

-- 4. Atualiza get_service_orders_secure() para incluir client_signature_url e client_signed_at
CREATE OR REPLACE FUNCTION public.get_service_orders_secure()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
BEGIN
  IF NOT public.has_permission('os', 'view') THEN
    RAISE EXCEPTION 'Acesso negado: sem permissao para visualizar Ordens de Servico.' USING ERRCODE = '42501';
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
          'client_signature_url', o.client_signature_url,
          'client_signed_at', o.client_signed_at,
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

-- 5. Atualiza get_public_os_by_token() para retornar client_signature_url e client_signed_at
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
      'client_signature_url', v_os.client_signature_url,
      'client_signed_at', v_os.client_signed_at,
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

-- 6. RPC Pública para Salvar Assinatura Digital do Cliente (sem abrir UPDATE para anon)
CREATE OR REPLACE FUNCTION public.save_public_os_signature(p_token TEXT, p_signature_data_url TEXT)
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

  IF p_signature_data_url IS NULL
     OR (p_signature_data_url NOT LIKE 'data:image/png;base64,%' AND p_signature_data_url NOT LIKE 'data:image/jpeg;base64,%')
     OR length(p_signature_data_url) > 350000 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Formato ou tamanho de assinatura invalido.');
  END IF;

  UPDATE public.service_orders
  SET
    client_signature_url = p_signature_data_url,
    client_signed_at = NOW(),
    updated_at = NOW()
  WHERE public_tracking_token = v_token
  RETURNING id INTO v_os_id;

  IF v_os_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Ordem de Servico nao encontrada.');
  END IF;

  INSERT INTO public.os_timeline_notes (service_order_id, author_name, action, note)
  VALUES (v_os_id, 'Cliente (Portal Publico)', 'Assinatura Digital', 'Cliente registrou assinatura digital pelo Portal Publico.');

  RETURN jsonb_build_object('success', true, 'id', v_os_id);
END;
$$;

REVOKE ALL ON FUNCTION public.save_public_os_signature(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_public_os_signature(TEXT, TEXT) TO anon, authenticated;
