# Guia Completo de Deploy: Docker (OpenWA) + Banco de Dados (Supabase) + FM Tech

Este guia reúne tudo o que é necessário para subir o servidor **OpenWA** (Docker), configurar o **Banco de Dados Supabase** (com criptografia AES-256 e RLS) e conectar a aplicação **FM Tech**.

---

## 1. Subir o Servidor OpenWA via Docker

### Opção A — Docker Compose (VPS ou PC local)
Use o arquivo [docker-compose.openwa.yml](./docker-compose.openwa.yml) na raiz do repositório:

```bash
# Defina sua chave secreta fixa (ou edite diretamente no docker-compose.openwa.yml)
export OPENWA_API_MASTER_KEY="fmtech_openwa_2026"

# Suba o container em segundo plano com volume persistente
docker compose -f docker-compose.openwa.yml up -d

# Acompanhe os logs para confirmar que iniciou na porta 2785
docker logs -f fmtech-openwa
```

### Expor com HTTPS (obrigatório para o Supabase alcançar)
- **Se estiver em VPS com domínio + Nginx/Caddy:** faça proxy reverso HTTPS da porta `443` para `http://127.0.0.1:2785`.
- **Se estiver no PC local:** rode o Cloudflare Tunnel:
  ```bash
  cloudflared tunnel --url http://localhost:2785
  ```
  Copie a URL `https://xxxx.trycloudflare.com` gerada.

### Opção B — Render (via Docker no GitHub)
1. Faça fork de `rmyndharis/OpenWA` para a sua conta GitHub.
2. No Render (`dashboard.render.com`), crie um **Web Service** apontando para o fork com **Runtime: `Docker`**.
3. Em **Environment**, adicione:
   - `PORT` = `2785`
   - `API_MASTER_KEY` = `sua_chave_fixa`
   - `AUTO_START_SESSIONS` = `true`

---

## 2. Configurar o Banco de Dados no Supabase

Acesse o **SQL Editor** do seu projeto Supabase e execute os scripts **nesta ordem exata**:

1. `supabase/schema.sql` — Estrutura base (OS, Clientes, Produtos, Serviços, Financeiro, Auditoria, Licenças).
2. `supabase/migrations/002_security_and_encryption.sql` — Criptografia AES-256 (`pgcrypto` + Supabase Vault `fmtech_master_key`), RLS estrito e RPCs seguras.
3. `supabase/migrations/003_roles_permissions_and_features.sql` — Permissões por cargo (`has_permission`) e assinatura digital do cliente no Portal Público.
4. `supabase/migrations/004_iptv_clients_and_encryption.sql` — Tabela `iptv_clients` criptografada, fila de renovação (≤ 3 dias primeiro) e carga inicial dos clientes.
5. `supabase/migrations/005_vault_wmanage_rpc.sql` — RPC interna `get_wmanage_api_key_internal()` para ler a chave da API IPTV do Vault.
6. `supabase/migrations/006_whatsapp_openwa_module.sql` — Tabelas `whatsapp_settings`, `whatsapp_templates` e `whatsapp_logs` com criptografia da `X-API-Key`.
7. `supabase/migrations/007_whatsapp_admin_and_templates.sql` — Campo `admin_whatsapp` e template `notificacao_admin_pagamento`.
8. `supabase/migrations/008_whatsapp_automation_cron.sql` — RPCs internas para automação diária e renovação automática no webhook.
9. `supabase/migrations/009_fix_whatsapp_settings_single_row.sql` — Garante linha única em `whatsapp_settings`.

### Gravar a chave da API WManage (IPTV) no Supabase Vault
Execute no **SQL Editor** substituindo pelo seu token `wz_...`:

```sql
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'wmanage_api_key') THEN
    UPDATE vault.secrets
    SET secret = 'COLE_SUA_CHAVE_WZ_AQUI', updated_at = NOW()
    WHERE name = 'wmanage_api_key';
  ELSE
    PERFORM vault.create_secret(
      'COLE_SUA_CHAVE_WZ_AQUI',
      'wmanage_api_key',
      'API Key WManage / WWPanel IPTV'
    );
  END IF;
END $$;
```

### Storage Privado
- No painel **Storage** do Supabase, crie/configure o bucket `fmtech-assets` como **Private** (privado).

---

## 3. Publicar as Edge Functions e Secrets no Supabase

```bash
npx supabase login
npx supabase link --project-ref SEU_PROJECT_REF

# Secrets do Mercado Pago
npx supabase secrets set MP_ACCESS_TOKEN=SEU_TOKEN_MP MP_WEBHOOK_SECRET=SEU_SECRET_WEBHOOK

# Deploy das Edge Functions
npx supabase functions deploy wmanage-proxy
npx supabase functions deploy openwa-proxy
npx supabase functions deploy mercadopago-checkout
npx supabase functions deploy mercadopago-webhook --no-verify-jwt
npx supabase functions deploy whatsapp-cron
```

---

## 4. Configurar os Dados na Aplicação FM Tech

1. Acesse **WhatsApp (OpenWA) → Conexão QR, Anti-Ban & Planos**:
   - **URL do Servidor OpenWA (HTTPS):** URL HTTPS do Docker/Render (ex.: `https://openwa-xxxx.onrender.com`).
   - **Nome da Sessão:** `fmtech-wa`.
   - **X-API-Key:** a mesma `API_MASTER_KEY` configurada no container OpenWA.
   - **WhatsApp do Administrador:** número com DDI + DDD (ex.: `5592994116856`).
   - **Preços dos Planos por Período:** configure os valores R$ para `1 Mês`, `3 Meses`, `6 Meses` e `12 Meses`.
   - **Parâmetros Anti-Ban:** ajuste delay mínimo/máximo (ex.: `20s` a `45s`), pausa de lote e limite diário.
2. Clique em **Salvar Configurações**.
3. Clique em **Conectar / Gerar QR** (ou **Gerar Novo QR** / **Gerar Código** por número) e faça o pareamento no celular.
4. Use **Enviar Teste** para validar o recebimento da mensagem no WhatsApp do administrador.
