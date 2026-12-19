-- ============================================================================
-- MIGRAÇÃO 004: TABELA iptv_clients CRIPTOGRAFADA (pgcrypto + Vault) + SEED
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.iptv_clients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    external_id BIGINT UNIQUE,
    username TEXT NOT NULL,
    password TEXT NOT NULL DEFAULT '***',
    password_enc BYTEA,
    plan_id INTEGER DEFAULT 2,
    plan_name TEXT DEFAULT 'Essencial 2 IPTV + 1 P2P',
    renewal_day INTEGER,
    registered_at DATE,
    exp_date TIMESTAMPTZ,
    last_renewal_at DATE,
    status TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'expirado', 'bloqueado', 'teste')),
    is_trial BOOLEAN DEFAULT false,
    whatsapp TEXT,
    whatsapp_enc BYTEA,
    notes TEXT,
    notes_enc BYTEA,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_iptv_clients_exp_date ON public.iptv_clients (exp_date ASC);
CREATE INDEX IF NOT EXISTS idx_iptv_clients_status ON public.iptv_clients (status);
CREATE INDEX IF NOT EXISTS idx_iptv_clients_username ON public.iptv_clients (username);

-- Trigger de Criptografia Automática (AES-256 via Vault)
CREATE OR REPLACE FUNCTION public.tg_encrypt_iptv_clients()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
BEGIN
  IF NEW.password IS NOT NULL AND NEW.password <> '***' THEN
    NEW.password_enc := public.encrypt_sensitive(NEW.password);
    NEW.password := '***';
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.password_enc := COALESCE(NEW.password_enc, OLD.password_enc);
    NEW.password := '***';
  END IF;

  IF NEW.whatsapp IS NOT NULL AND NEW.whatsapp <> '***' THEN
    NEW.whatsapp_enc := public.encrypt_sensitive(NEW.whatsapp);
    NEW.whatsapp := NULL;
  ELSIF TG_OP = 'UPDATE' AND NEW.whatsapp IS NULL THEN
    NEW.whatsapp_enc := COALESCE(NEW.whatsapp_enc, OLD.whatsapp_enc);
  END IF;

  IF NEW.notes IS NOT NULL AND NEW.notes <> '***' THEN
    NEW.notes_enc := public.encrypt_sensitive(NEW.notes);
    NEW.notes := NULL;
  ELSIF TG_OP = 'UPDATE' AND NEW.notes IS NULL THEN
    NEW.notes_enc := COALESCE(NEW.notes_enc, OLD.notes_enc);
  END IF;

  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_encrypt_iptv_clients ON public.iptv_clients;
CREATE TRIGGER trigger_encrypt_iptv_clients
BEFORE INSERT OR UPDATE ON public.iptv_clients
FOR EACH ROW EXECUTE FUNCTION public.tg_encrypt_iptv_clients();

-- RLS Estrito
ALTER TABLE public.iptv_clients ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff ativo em iptv_clients" ON public.iptv_clients;
CREATE POLICY "Staff ativo em iptv_clients" ON public.iptv_clients
FOR ALL TO authenticated
USING (public.is_active_staff())
WITH CHECK (public.is_active_staff());

-- RPC Segura de Leitura Decifrada com Ordenação de Fila de Renovação
-- Ordem: 1º Prestes a vencer (0 a 3 dias), 2º Vencidos, 3º Demais ativos por exp_date ASC
CREATE OR REPLACE FUNCTION public.get_iptv_clients_secure()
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
          'external_id', c.external_id,
          'username', c.username,
          'password', COALESCE(public.decrypt_sensitive(c.password_enc), c.password),
          'plan_id', c.plan_id,
          'plan_name', c.plan_name,
          'renewal_day', c.renewal_day,
          'registered_at', c.registered_at,
          'exp_date', c.exp_date,
          'last_renewal_at', c.last_renewal_at,
          'status', c.status,
          'is_trial', c.is_trial,
          'whatsapp', COALESCE(public.decrypt_sensitive(c.whatsapp_enc), c.whatsapp),
          'notes', COALESCE(public.decrypt_sensitive(c.notes_enc), c.notes),
          'created_at', c.created_at,
          'updated_at', c.updated_at
        )
        ORDER BY
          CASE
            WHEN c.exp_date >= NOW() AND c.exp_date <= NOW() + INTERVAL '3 days' AND c.status <> 'bloqueado' THEN 1
            WHEN c.exp_date < NOW() AND c.status <> 'bloqueado' THEN 2
            WHEN c.status = 'ativo' THEN 3
            ELSE 4
          END ASC,
          c.exp_date ASC NULLS LAST
      )
      FROM public.iptv_clients c
    ),
    '[]'::jsonb
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_iptv_clients_secure() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_iptv_clients_secure() TO authenticated;

-- ============================================================================
-- CARGA INICIAL DOS 58 CLIENTES (AUTOMATICAMENTE CIFRADA PELO TRIGGER)
-- ============================================================================
INSERT INTO public.iptv_clients (
  external_id, username, password, plan_id, plan_name, renewal_day, registered_at, exp_date, last_renewal_at, status, is_trial, whatsapp, notes
) VALUES
  (104268975, '576xy77', 'ta49538', 2, 'Essencial 2 IPTV + 1 P2P', 22, '2026-03-14', '2026-10-22T23:59:59-03:00', '2026-09-22', 'expirado', false, '93992221510', 'Ana Beatriz Pimentel Diniz'),
  (351743, '8505342', '3558186', 2, 'Essencial 2 IPTV + 1 P2P', 3, '2024-06-30', '2026-11-03T23:59:59-03:00', '2026-10-03', 'expirado', false, '(93) 9 9182-3614', 'Evandi Souza Dos Santos'),
  (103070979, '8197v6j', '65a520w', 2, 'Essencial 2 IPTV + 1 P2P', 3, '2025-08-31', '2026-11-03T23:59:59-03:00', '2026-10-03', 'expirado', false, '48999293818', 'Ramon Gabriel Lima'),
  (103708689, '6283p5h', 'd76w245', 2, 'Essencial 2 IPTV + 1 P2P', 10, '2025-12-13', '2026-11-10T23:59:59-03:00', '2026-10-10', 'expirado', false, '+5593992439225', 'Adma Farias'),
  (100911531, '2v25f73', 'd22798n', 2, 'Essencial 2 IPTV + 1 P2P', 15, '2024-10-16', '2026-11-15T23:59:59-03:00', '2026-10-15', 'expirado', false, '+55(93) 9 9103-5620', 'Shaolin Oliveira de Oliveira'),
  (105247632, '3c898p8', 'g354g21', 2, 'Essencial 2 IPTV + 1 P2P', 16, '2026-08-15', '2026-11-16T23:59:59-03:00', '2026-10-16', 'expirado', false, '+5593984185314', 'Denilson Magalhaes'),
  (103943394, '6510z1h', 'k9z7435', 2, 'Essencial 2 IPTV + 1 P2P', 16, '2026-01-25', '2026-11-16T23:59:59-03:00', '2026-10-16', 'expirado', false, '93991817185', 'Lucilene Farias Tavares'),
  (102183731, '156kz35', 'j3e5765', 2, 'Essencial 2 IPTV + 1 P2P', 20, '2025-03-31', '2026-11-20T23:59:59-03:00', '2026-10-20', 'expirado', false, '+5593992293757', 'Misma Braga da Silva'),
  (105627437, '52q1s46', 'z682v35', 2, 'Essencial 2 IPTV + 1 P2P', 22, '2026-10-22', '2026-11-22T23:59:59-03:00', '2026-10-22', 'expirado', false, '559392019457', 'Jonaldo Sarmento Vinente'),
  (102492274, '42212012', '5766680', 2, 'Essencial 2 IPTV + 1 P2P', 28, '2025-05-25', '2026-11-28T23:59:59-03:00', '2026-08-24', 'expirado', false, '91993069865', 'Lorena Lúcia Rodrigues Coêlho'),
  (105101383, '153kv14', '62ds299', 2, 'Essencial 2 IPTV + 1 P2P', 29, '2026-07-21', '2026-11-29T23:59:59-03:00', '2026-10-29', 'expirado', false, '559391443744', 'Alan Junior Oliveira Barros'),
  (101342746, 'm6575t3', '49q4u38', 2, 'Essencial 2 IPTV + 1 P2P', 1, '2024-11-26', '2026-12-01T23:59:59-03:00', '2026-11-01', 'expirado', false, '+5595991162933', 'Marcus Matheus Diniz da Silva'),
  (62267847, '4dk7462', '2m15u94', 2, 'Essencial 2 IPTV + 1 P2P', 2, '2024-01-08', '2026-12-02T23:59:59-03:00', '2026-10-31', 'expirado', false, '+55(93) 9 9216-2534', 'Wanderson Pires Brandão'),
  (101971430, '56j92c5', '1t8q347', 2, 'Essencial 2 IPTV + 1 P2P', 4, '2025-02-22', '2026-12-04T23:59:59-03:00', '2026-11-04', 'expirado', false, '+5593991757581', 'Waldir Naelson da Silva'),
  (98372166, '23816874', '13702760', 2, 'Essencial 2 IPTV + 1 P2P', 6, '2024-03-31', '2026-12-06T23:59:59-03:00', '2026-11-06', 'expirado', false, '+55 (93) 99218-4944', 'Rogério Gomes'),
  (13464615, 'e14a641', '3f699n1', 2, 'Essencial 2 IPTV + 1 P2P', 9, '2024-01-02', '2026-12-09T23:59:59-03:00', '2026-11-09', 'expirado', false, '+55(93) 99194-0548', 'Jailson Batista Gato'),
  (104240473, '98162yv', '76361eu', 2, 'Essencial 2 IPTV + 1 P2P', 9, '2026-03-10', '2026-12-09T23:59:59-03:00', '2026-11-09', 'expirado', false, '93991009184', 'Andreiy Martins Paiva'),
  (93245648, '538js45', '139h1f7', 2, 'Essencial 2 IPTV + 1 P2P', 14, '2024-04-07', '2026-12-14T23:59:59-03:00', '2026-11-06', 'expirado', false, '+55 (93) 99123-6786', 'Ediego Batista'),
  (105340374, '5b17g77', 'p4k1736', 2, 'Essencial 2 IPTV + 1 P2P', 15, '2026-09-02', '2026-12-15T23:59:59-03:00', '2026-11-15', 'expirado', false, '5593991647753', 'Diandra Winny'),
  (101372233, '8297917', '7584140', 2, 'Essencial 2 IPTV + 1 P2P', 15, '2024-11-29', '2026-12-15T23:59:59-03:00', '2026-11-15', 'expirado', false, '(93) 9 9216-0826', 'Antônio Laurindo Farias Lopes'),
  (105592451, '8163b7h', '652h4s9', 2, 'Essencial 2 IPTV + 1 P2P', 15, '2026-10-16', '2026-12-15T23:59:59-03:00', '2026-11-15', 'expirado', false, '559392293082', 'ANDERSON BATISTA DA SILVA'),
  (20351441, 'k58m761', '9r1469f', 2, 'Essencial 2 IPTV + 1 P2P', 15, '2024-01-09', '2026-12-15T23:59:59-03:00', '2026-11-15', 'expirado', false, '+55 (93) 99231-5559', 'Taynara Gomes Vinente'),
  (102200078, 'wb87629', 'tg24456', 2, 'Essencial 2 IPTV + 1 P2P', 17, '2025-04-03', '2026-12-17T23:59:59-03:00', '2026-11-17', 'expirado', false, '+55(97) 9 9144-5734', 'Maria Regiane Cunha da Silva'),
  (103819546, 'g08840p', '82m395t', 2, 'Essencial 2 IPTV + 1 P2P', 18, '2026-01-05', '2026-12-18T23:59:59-03:00', '2026-11-18', 'expirado', false, '+5593991589800', 'Rogerio Luiz Melo Cardoso'),
  (103842440, '54109rt', '2350qk7', 2, 'Essencial 2 IPTV + 1 P2P', 18, '2026-01-09', '2026-12-18T23:59:59-03:00', '2026-11-18', 'expirado', false, '93991849618', 'Rayla Guimarães dos Anjos'),
  (104629223, 'z01w504', '4c9g842', 2, 'Essencial 2 IPTV + 1 P2P', 18, '2026-05-08', '2026-12-18T23:59:59-03:00', '2026-11-18', 'expirado', false, '93991573759', 'Julio Cezar Pires'),
  (105401039, 'h5436m5', 'k7672q8', 2, 'Essencial 2 IPTV + 1 P2P', 18, '2026-09-12', '2026-12-18T23:59:59-03:00', '2026-11-18', 'expirado', false, '559392391555', 'Eliel da Silva e Silva'),
  (62154401, '5458r8p', 'v21a281', 2, 'Essencial 2 IPTV + 1 P2P', 18, '2023-12-08', '2026-12-18T23:59:59-03:00', '2026-11-18', 'expirado', false, '+55 (93) 99118-3430', 'Lindomar'),
  (87231, '8027989', '7r7380y', 2, 'Essencial 2 IPTV + 1 P2P', 18, '2024-05-05', '2026-12-18T23:59:59-03:00', '2026-11-17', 'expirado', false, '(92) 9 9477-6899', 'Jose Luis Printes'),
  (102713307, 'ss55578', '051v6h5', 2, 'Essencial 2 IPTV + 1 P2P', 18, '2025-07-01', '2026-12-18T23:59:59-03:00', '2026-11-05', 'expirado', false, '(91) 9 8498-2784', 'Annieli Valério Rufino'),
  (104836585, '33e68q2', '38x7j10', 2, 'Essencial 2 IPTV + 1 P2P', 19, '2026-06-06', '2026-12-19T23:59:59-03:00', '2026-11-19', 'ativo', false, '5593991069628', 'Kario Garcia Miranda'),
  (105335229, '16d4q24', '9671k9b', 2, 'Essencial 2 IPTV + 1 P2P', 19, '2026-09-01', '2026-12-19T23:59:59-03:00', '2026-11-17', 'ativo', false, '+5593992040868', 'Jociane Cunha da SIlva'),
  (102818126, '5736y6w', '0xh0005', 2, 'Essencial 2 IPTV + 1 P2P', 19, '2025-07-19', '2026-12-19T23:59:59-03:00', '2026-11-19', 'ativo', false, '93991049341', 'Felipe Gato Carvalho'),
  (103047621, '0649n9p', '709v86v', 2, 'Essencial 2 IPTV + 1 P2P', 19, '2025-08-27', '2026-12-19T23:59:59-03:00', '2026-11-19', 'ativo', false, '(93) 9 9149-7859', 'Geane Farias Diniz'),
  (102586941, '1242587', '2390299', 2, 'Essencial 2 IPTV + 1 P2P', 20, '2025-06-11', '2026-12-20T23:59:59-03:00', '2026-11-20', 'ativo', false, '93991620786', 'Welliton Patrick Rocha'),
  (105791328, 'f4742k7', '925xq14', 2, 'Essencial 2 IPTV + 1 P2P', 20, '2026-11-20', '2026-12-20T23:59:59-03:00', '2026-11-20', 'ativo', false, '5593992074840', 'Janaina Pinto de Azevedo'),
  (105792525, 'a5z7619', '97w3m21', 2, 'Essencial 2 IPTV + 1 P2P', 20, '2026-11-21', '2026-12-20T23:59:59-03:00', '2026-11-20', 'ativo', false, '5593992549523', 'Isamara'),
  (29733140, '2t236k2', '1ab9624', 2, 'Essencial 2 IPTV + 1 P2P', 21, '2023-12-16', '2026-12-21T23:59:59-03:00', '2026-11-20', 'ativo', false, '+55(93) 99152-0332', 'Givanildo Alvarenga'),
  (100255192, '9w7345m', '51su853', 2, 'Essencial 2 IPTV + 1 P2P', 29, '2024-08-24', '2026-12-29T23:59:59-03:00', '2026-11-06', 'ativo', false, '+55(93) 9 9118-1605', 'Patricio Ramon Oliveira Figueiredo'),
  (103455718, '0188h5k', 'qe86985', 2, 'Essencial 2 IPTV + 1 P2P', 30, '2025-11-08', '2026-12-30T23:59:59-03:00', '2026-11-30', 'ativo', false, '93991740833', 'Carlos Alberto Figueiredo do Rosário'),
  (6154403, '3877612', '40530893', 2, 'Essencial 2 IPTV + 1 P2P', 30, '2023-12-09', '2026-12-30T23:59:59-03:00', '2026-11-30', 'ativo', false, '(93) 99156-5231', 'Celiene Xavier de Souza'),
  (100253663, '526zj14', '35j64r1', 2, 'Essencial 2 IPTV + 1 P2P', 30, '2024-08-23', '2026-12-30T23:59:59-03:00', '2026-11-30', 'ativo', false, '+55(93) 9 9218-2865', 'Gabriel de Oliveira Figueiredo'),
  (103873871, 'up48886', 'jg49849', 2, 'Essencial 2 IPTV + 1 P2P', 30, '2026-01-14', '2026-12-30T23:59:59-03:00', '2026-11-30', 'ativo', false, '+5593991403284', 'Rafael Tavares de Oliveira'),
  (104284964, '79n8j36', 'e59f860', 2, 'Essencial 2 IPTV + 1 P2P', 30, '2026-03-16', '2026-12-30T23:59:59-03:00', '2026-11-30', 'ativo', false, '93991893504', 'Renan Felipe de Oliveira Gomes'),
  (100615918, '6694q4z', '31k251g', 2, 'Essencial 2 IPTV + 1 P2P', 30, '2024-09-09', '2026-12-30T23:59:59-03:00', '2026-11-30', 'ativo', false, '+55(93) 9 9107-5854', 'Dailson Souza da Silva'),
  (79328013, '8519292', '9429159', 2, 'Essencial 2 IPTV + 1 P2P', 1, '2023-12-08', '2027-01-01T23:59:59-03:00', '2026-11-30', 'ativo', false, '(93) 99133-6128', 'Ray Santos'),
  (101865519, '9487580', '2036320', 2, 'Essencial 2 IPTV + 1 P2P', 1, '2025-02-01', '2027-01-01T23:59:59-03:00', '2026-12-01', 'ativo', false, '(93) 9 9216-4531', 'Janio Darlison Fernandes Aguiar'),
  (102017889, '39941xw', 'p335y51', 2, 'Essencial 2 IPTV + 1 P2P', 3, '2025-03-03', '2027-01-03T23:59:59-03:00', '2026-12-03', 'ativo', false, '+5593991564814', 'Rebeca Braga da Silva'),
  (65605227, '2286069', '7530213', 2, 'Essencial 2 IPTV + 1 P2P', 5, '2023-12-07', '2027-01-05T23:59:59-03:00', '2026-12-05', 'ativo', false, '(93) 99111-5991', 'Aude Adolfo Azevedo cardoso'),
  (103834074, 'p093n62', '9h5b300', 2, 'Essencial 2 IPTV + 1 P2P', 5, '2026-01-07', '2027-01-05T23:59:59-03:00', '2026-12-05', 'ativo', false, '93991109317', 'Agnaldo Lopes Araujo - Wplay'),
  (102889547, 'f2g9728', 'n039x49', 2, 'Essencial 2 IPTV + 1 P2P', 5, '2025-07-31', '2027-01-05T23:59:59-03:00', '2026-12-05', 'ativo', false, '93991646814', 'Izaque SIlva da Conceição'),
  (102879020, 't58m226', 'c91151g', 2, 'Essencial 2 IPTV + 1 P2P', 11, '2025-07-30', '2027-01-11T23:59:59-03:00', '2026-12-11', 'ativo', false, '+55(93) 9 8430-4140', 'Bruno Simões'),
  (103080703, '95g4t60', 'j6517r6', 2, 'Essencial 2 IPTV + 1 P2P', 12, '2025-09-02', '2027-01-12T23:59:59-03:00', '2026-12-12', 'ativo', false, '93991093823', 'Ludeilson Alves Pereira'),
  (74370235, '2x3h363', '3f1y558', 2, 'Essencial 2 IPTV + 1 P2P', 14, '2024-01-04', '2027-01-14T23:59:59-03:00', '2026-10-08', 'ativo', false, '+55(93) 9 9108-5208', 'Pablo da Silva Oliveira'),
  (101853598, '1017496', '3033305', 2, 'Essencial 2 IPTV + 1 P2P', 30, '2025-01-29', '2027-01-30T23:59:59-03:00', '2026-10-30', 'ativo', false, '(77) 9 9173-7660', 'João Harley Boa Sorte Neves'),
  (104760978, 'sr39811', '06s5v53', 2, 'Essencial 2 IPTV + 1 P2P', 30, '2026-05-25', '2027-02-28T23:59:59-03:00', '2026-11-30', 'ativo', false, '559392206007', 'Jorge Ferreira Malcher'),
  (101965507, '216j9p7', '4c1t145', 2, 'Essencial 2 IPTV + 1 P2P', 1, '2025-02-21', '2027-03-01T23:59:59-03:00', '2026-11-30', 'ativo', false, '+5593991294054', 'Manoel Franco da Silva'),
  (103046240, '12g2v93', '42f51p7', 2, 'Essencial 2 IPTV + 1 P2P', 23, '2025-08-27', '2027-08-23T23:59:59-03:00', '2026-08-23', 'ativo', false, '93991938585', 'Darlison Souza da Silva')
ON CONFLICT (external_id) DO NOTHING;
