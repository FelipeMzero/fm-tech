import { getSupabaseClient, getCleanSupabaseUrl, getSupabaseAnonKey } from './supabaseClient';
import { SupabaseIptvClient } from './iptvApi';

export type WhatsAppTemplateKey =
  | 'teste_gerado'
  | 'acesso_renovado'
  | 'acesso_vencido'
  | 'aviso_3_dias'
  | 'aviso_dia_vencimento'
  | 'notificacao_admin_pagamento'
  | 'solicitacao_renovacao';

export interface WhatsAppSettings {
  id?: string;
  openwa_base_url: string;
  session_id?: string | null;
  session_name: string;
  admin_whatsapp?: string | null;
  has_api_key?: boolean;
  min_delay_sec: number;
  max_delay_sec: number;
  batch_size: number;
  batch_pause_sec: number;
  daily_limit: number;
  plan_prices: Record<string, number>;
  updated_at?: string;
}

export interface WhatsAppTemplate {
  id: string;
  template_key: WhatsAppTemplateKey;
  title: string;
  body: string;
  image_url?: string | null;
  active: boolean;
  updated_at?: string;
}

export interface WhatsAppLog {
  id: string;
  iptv_client_id?: string | null;
  client_name?: string | null;
  phone: string;
  template_key: WhatsAppTemplateKey | string;
  message_text: string;
  image_url?: string | null;
  payment_url?: string | null;
  status: 'queued' | 'sent' | 'failed';
  error_message?: string | null;
  attempt_count: number;
  sent_at?: string | null;
  created_at: string;
}

export interface QueueCandidate {
  client: SupabaseIptvClient;
  templateKey: 'aviso_3_dias' | 'aviso_dia_vencimento';
  daysRemaining: number;
  phone: string;
}

export function formatWhatsAppPhone(rawPhone?: string | null): string {
  const digits = (rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length >= 10 && digits.length <= 11 && !digits.startsWith('55')) {
    return `55${digits}`;
  }
  return digits;
}

export function toOpenWAChatId(rawPhone?: string | null): string {
  const phone = formatWhatsAppPhone(rawPhone);
  return phone ? `${phone}@c.us` : '';
}

export function getCalendarDaysUntil(expDate?: string | null): number | null {
  if (!expDate) return null;
  const target = new Date(expDate);
  if (Number.isNaN(target.getTime())) return null;

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  return Math.round((startOfTarget - startOfToday) / (1000 * 60 * 60 * 24));
}

export function renderWhatsAppTemplate(
  body: string,
  vars: {
    nome?: string;
    usuario?: string;
    senha?: string;
    plano?: string;
    vencimento?: string;
    dias_restantes?: string | number;
    link_pagamento?: string;
    periodo?: string;
  }
): string {
  return body
    .replace(/\{nome\}/gi, vars.nome || 'Cliente')
    .replace(/\{usuario\}/gi, vars.usuario || '-')
    .replace(/\{senha\}/gi, vars.senha || '-')
    .replace(/\{plano\}/gi, vars.plano || 'IPTV/P2P')
    .replace(/\{vencimento\}/gi, vars.vencimento || '-')
    .replace(/\{dias_restantes\}/gi, String(vars.dias_restantes ?? ''))
    .replace(/\{link_pagamento\}/gi, vars.link_pagamento || '')
    .replace(/\{periodo\}/gi, vars.periodo || '01 mês');
}

/**
 * Filtra clientes elegíveis para disparo automático/fila:
 * - APENAS 3 dias antes do vencimento (days === 3) ou no dia do vencimento (days === 0)
 * - NUNCA envia na fila automática para clientes já vencidos (days < 0) ou bloqueados
 * - Ignora clientes que já receberam com sucesso hoje o mesmo template
 */
export function getEligibleWhatsAppQueue(
  clients: SupabaseIptvClient[],
  logs: WhatsAppLog[]
): QueueCandidate[] {
  const todayStr = new Date().toISOString().slice(0, 10);
  const sentTodaySet = new Set(
    logs
      .filter((l) => l.status === 'sent' && l.created_at?.slice(0, 10) === todayStr)
      .map((l) => `${l.iptv_client_id || l.phone}::${l.template_key}`)
  );

  const candidates: QueueCandidate[] = [];

  for (const client of clients) {
    if (client.is_trial || client.status === 'bloqueado' || client.status === 'expirado') continue;
    const phone = formatWhatsAppPhone(client.whatsapp);
    if (!phone || phone.length < 12) continue;

    const days = getCalendarDaysUntil(client.exp_date);
    if (days !== 3 && days !== 0) continue; // Regra estrita: apenas 3 dias antes ou no dia; nunca vencidos

    const templateKey: 'aviso_3_dias' | 'aviso_dia_vencimento' =
      days === 3 ? 'aviso_3_dias' : 'aviso_dia_vencimento';

    if (
      sentTodaySet.has(`${client.id}::${templateKey}`) ||
      sentTodaySet.has(`${phone}::${templateKey}`)
    ) {
      continue;
    }

    candidates.push({
      client,
      templateKey,
      daysRemaining: days,
      phone,
    });
  }

  // Prioriza quem vence hoje (0) e depois 3 dias
  return candidates.sort((a, b) => a.daysRemaining - b.daysRemaining);
}

// ============================================================================
// SUPABASE CRUD (Settings, Templates, Logs)
// ============================================================================

export async function getWhatsAppSettings(): Promise<WhatsAppSettings> {
  const sb = getSupabaseClient();
  const { data, error } = await sb.rpc('get_whatsapp_settings_secure');
  if (error) throw new Error(error.message);
  if (data) return data as WhatsAppSettings;
  return {
    openwa_base_url: '',
    session_id: null,
    session_name: 'fmtech-wa',
    has_api_key: false,
    min_delay_sec: 20,
    max_delay_sec: 45,
    batch_size: 10,
    batch_pause_sec: 180,
    daily_limit: 80,
    plan_prices: { '1m': 35, '3m': 95, '6m': 180, '12m': 320 },
  };
}

export async function saveWhatsAppSettings(
  settings: Partial<WhatsAppSettings> & { api_key?: string }
): Promise<void> {
  const sb = getSupabaseClient();
  const payload: Record<string, any> = {
    openwa_base_url: settings.openwa_base_url ?? '',
    session_id: settings.session_id ?? null,
    session_name: settings.session_name || 'fmtech-wa',
    admin_whatsapp: settings.admin_whatsapp ?? null,
    min_delay_sec: settings.min_delay_sec ?? 20,
    max_delay_sec: settings.max_delay_sec ?? 45,
    batch_size: settings.batch_size ?? 10,
    batch_pause_sec: settings.batch_pause_sec ?? 180,
    daily_limit: settings.daily_limit ?? 80,
    plan_prices: settings.plan_prices ?? { '1m': 35, '3m': 95, '6m': 180, '12m': 320 },
  };
  if (settings.api_key && settings.api_key.trim()) {
    payload.api_key = settings.api_key.trim();
  }

  let targetId = settings.id;
  if (!targetId) {
    const { data: existing } = await sb
      .from('whatsapp_settings')
      .select('id')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    targetId = existing?.id;
  }

  if (targetId) {
    const { error } = await sb.from('whatsapp_settings').update(payload).eq('id', targetId);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await sb.from('whatsapp_settings').insert(payload);
    if (error) throw new Error(error.message);
  }
}

export async function getWhatsAppTemplates(): Promise<WhatsAppTemplate[]> {
  const sb = getSupabaseClient();
  const { data, error } = await sb
    .from('whatsapp_templates')
    .select('*')
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data || []) as WhatsAppTemplate[];
}

export async function saveWhatsAppTemplate(
  id: string,
  patch: Partial<Pick<WhatsAppTemplate, 'title' | 'body' | 'image_url' | 'active'>>
): Promise<void> {
  const sb = getSupabaseClient();
  const { error } = await sb
    .from('whatsapp_templates')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function getWhatsAppLogs(limit = 150): Promise<WhatsAppLog[]> {
  const sb = getSupabaseClient();
  const { data, error } = await sb
    .from('whatsapp_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data || []) as WhatsAppLog[];
}

export async function createWhatsAppLog(entry: Omit<WhatsAppLog, 'id' | 'created_at'>): Promise<WhatsAppLog> {
  const sb = getSupabaseClient();
  const { data, error } = await sb
    .from('whatsapp_logs')
    .insert(entry)
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as WhatsAppLog;
}

export async function updateWhatsAppLog(id: string, patch: Partial<WhatsAppLog>): Promise<void> {
  const sb = getSupabaseClient();
  const { error } = await sb.from('whatsapp_logs').update(patch).eq('id', id);
  if (error) throw new Error(error.message);
}

// ============================================================================
// PROXY OPENWA VIA SUPABASE EDGE FUNCTION
// ============================================================================

async function invokeOpenWA<T = any>(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  body?: any
): Promise<T> {
  const sb = getSupabaseClient();
  const { data: sess } = await sb.auth.getSession();
  const accessToken = sess?.session?.access_token;
  if (!accessToken) {
    throw new Error('Sessão Supabase expirada. Faça login novamente.');
  }

  const res = await fetch(`${getCleanSupabaseUrl()}/functions/v1/openwa-proxy`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      apikey: getSupabaseAnonKey(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ method, path, body }),
  });

  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    throw new Error(
      `[OpenWA HTTP ${res.status}] ${data?.error || data?.message || data?.raw || 'Erro na Edge Function openwa-proxy'}`
    );
  }

  if (data && typeof data === 'object' && 'error' in data && !('id' in data) && !('sessionId' in data)) {
    throw new Error(String(data.message || data.error || 'Erro no servidor OpenWA'));
  }
  return data as T;
}

export async function listOpenWASessions(): Promise<Array<{ id?: string; sessionId?: string; name?: string; status?: string }>> {
  const res = await invokeOpenWA('GET', '/api/sessions');
  return Array.isArray(res) ? res : Array.isArray(res?.items) ? res.items : [];
}

export async function createOpenWASession(name: string): Promise<{ sessionId: string; [k: string]: any }> {
  const res = await invokeOpenWA('POST', '/api/sessions', { name });
  return { sessionId: res.sessionId || res.id || res.data?.sessionId, ...res };
}

/**
 * Garante que o sessionId salvo exista de fato no servidor OpenWA.
 * Se o servidor reiniciou (ex: Render Free) e apagou a sessão antiga, recria automaticamente.
 */
export async function ensureOpenWASession(
  settings: WhatsAppSettings
): Promise<{ sessionId: string; created: boolean }> {
  const sessions = await listOpenWASessions();
  const currentId = settings.session_id;
  if (currentId) {
    const found = sessions.find((s) => s.id === currentId || s.sessionId === currentId);
    if (found) {
      return { sessionId: currentId, created: false };
    }
  }

  const byName = sessions.find((s) => s.name === (settings.session_name || 'fmtech-wa'));
  const existingId = byName?.id || byName?.sessionId;
  if (existingId) {
    await saveWhatsAppSettings({ ...settings, session_id: existingId });
    return { sessionId: existingId, created: false };
  }

  const created = await createOpenWASession(settings.session_name || 'fmtech-wa');
  if (!created.sessionId) {
    throw new Error('Servidor OpenWA não retornou sessionId ao criar sessão.');
  }
  await saveWhatsAppSettings({ ...settings, session_id: created.sessionId });
  return { sessionId: created.sessionId, created: true };
}

export async function startOpenWASession(sessionId: string): Promise<any> {
  return invokeOpenWA('POST', `/api/sessions/${sessionId}/start`, {});
}

export async function getOpenWASessionStatus(sessionId: string): Promise<any> {
  return invokeOpenWA('GET', `/api/sessions/${sessionId}`);
}

export async function getOpenWAQrCode(sessionId: string): Promise<{ qr?: string; qrCode?: string; base64?: string; [k: string]: any }> {
  return invokeOpenWA('GET', `/api/sessions/${sessionId}/qr`);
}

export async function requestOpenWAPairingCode(
  sessionId: string,
  phoneNumber: string
): Promise<{ code?: string; pairingCode?: string; [k: string]: any }> {
  const cleanPhone = formatWhatsAppPhone(phoneNumber);
  if (!cleanPhone || cleanPhone.length < 10) {
    throw new Error('Informe um número de WhatsApp válido com DDI + DDD (ex: 5592994116856).');
  }
  return invokeOpenWA('POST', `/api/sessions/${sessionId}/pairing-code`, {
    phoneNumber: cleanPhone,
  });
}

export async function deleteOpenWASession(sessionId: string): Promise<any> {
  return invokeOpenWA('DELETE', `/api/sessions/${sessionId}`);
}

export async function forceKillOpenWASession(sessionId: string): Promise<any> {
  return invokeOpenWA('POST', `/api/sessions/${sessionId}/force-kill`, {});
}

export async function checkOpenWANumber(
  sessionId: string,
  phone: string
): Promise<{ exists: boolean; whatsappId: string | null } | null> {
  const digits = formatWhatsAppPhone(phone);
  if (!digits) return null;
  try {
    const res = await invokeOpenWA<{ exists?: boolean; whatsappId?: string | null }>(
      'GET',
      `/api/sessions/${sessionId}/contacts/check/${digits}`
    );
    if (typeof res?.exists === 'boolean') {
      return { exists: res.exists, whatsappId: res.whatsappId || null };
    }
  } catch {
    // Proxy antigo sem rota contacts/check: ignora e usa fallback
  }
  return null;
}

export async function sendOpenWAMessage(
  sessionId: string,
  phone: string,
  text: string,
  imageUrl?: string | null
): Promise<any> {
  const digits = formatWhatsAppPhone(phone);
  let chatId = toOpenWAChatId(digits);
  if (!chatId) throw new Error('Número de WhatsApp inválido.');

  // Resolve o JID real no WhatsApp (ex.: 12 vs 13 dígitos no Brasil)
  const checked = await checkOpenWANumber(sessionId, digits);
  if (checked) {
    if (!checked.exists || !checked.whatsappId) {
      throw new Error(`O número ${digits} não possui WhatsApp ativo (não registrado).`);
    }
    chatId = checked.whatsappId;
  }

  const sendToChat = async (targetChatId: string) => {
    if (imageUrl && imageUrl.trim()) {
      return invokeOpenWA('POST', `/api/sessions/${sessionId}/messages/send-image`, {
        chatId: targetChatId,
        image: imageUrl.trim(),
        url: imageUrl.trim(),
        caption: text,
      });
    }
    return invokeOpenWA('POST', `/api/sessions/${sessionId}/messages/send-text`, {
      chatId: targetChatId,
      text,
    });
  };

  try {
    return await sendToChat(chatId);
  } catch (err: any) {
    // Fallback para números brasileiros com 9º dígito caso o check não tenha rodado
    const isBr13 = /^55\d{2}9\d{8}$/.test(digits);
    if (!checked && isBr13 && String(err?.message || '').includes('400')) {
      const br12 = `${digits.slice(0, 4)}${digits.slice(5)}@c.us`;
      try {
        return await sendToChat(br12);
      } catch {
        throw new Error(`Não foi possível enviar para ${digits} (verifique se o número possui WhatsApp ativo).`);
      }
    }
    throw err;
  }
}

// ============================================================================
// GERADOR DE LINK MERCADO PAGO PARA RENOVAÇÃO IPTV
// ============================================================================

export async function generateIptvPaymentLink(
  client: SupabaseIptvClient,
  planPrices: Record<string, number>,
  months: 1 | 3 | 6 | 12 = 1
): Promise<string> {
  const periodKey = `${months}m`;
  const amount = Number(planPrices[periodKey] ?? planPrices['1m'] ?? 35);
  const periodLabel = months === 1 ? '1 Mês' : `${months} Meses`;
  const baseUrl = (window.location.origin + window.location.pathname).replace(/\/$/, '');

  // Lê as configurações do gateway Mercado Pago conectado no painel
  let mpConfig: {
    access_token?: string;
    accessToken?: string;
    sandbox?: boolean;
    sandboxMode?: boolean;
    statement_descriptor?: string;
    notification_url?: string;
  } = {};
  try {
    const saved = localStorage.getItem('fmtech_mercadopago_config');
    if (saved) mpConfig = JSON.parse(saved);
  } catch {
    // Ignora falha ao ler localStorage
  }

  const rawToken = (mpConfig.access_token || mpConfig.accessToken || '').trim();
  const isSandbox = Boolean(mpConfig.sandbox ?? mpConfig.sandboxMode ?? rawToken.startsWith('TEST-'));
  const payload: Record<string, any> = {
    items: [
      {
        id: `iptv-${client.username}-${periodKey}`,
        title: `Renovação ${periodLabel} IPTV/P2P - ${client.username}`,
        description: `Renovação ${periodLabel} (${client.notes || client.username})`,
        quantity: 1,
        currency_id: 'BRL',
        unit_price: parseFloat(amount.toFixed(2)),
      },
    ],
    external_reference: `iptv_${client.id}_months_${months}_ext_${client.external_id || 0}`,
    statement_descriptor: mpConfig.statement_descriptor || 'FM TECH IPTV',
    back_urls: {
      success: `${baseUrl}/#/`,
      pending: `${baseUrl}/#/`,
      failure: `${baseUrl}/#/`,
    },
    auto_return: 'approved',
  };

  if (mpConfig.notification_url?.trim() && !mpConfig.notification_url.includes('github.io')) {
    payload.notification_url = mpConfig.notification_url.trim();
  }

  // 1. Tenta via Edge Function mercadopago-checkout (usa MP_ACCESS_TOKEN do servidor ou token do gateway)
  try {
    const sb = getSupabaseClient();
    const { data, error } = await sb.functions.invoke('mercadopago-checkout', {
      body: {
        action: 'create_preference',
        accessToken: rawToken || undefined,
        payload,
      },
    });
    if (!error && data?.success) {
      const url = isSandbox ? (data.sandbox_init_point || data.init_point) : data.init_point;
      if (url) return url;
    }
  } catch {
    // Segue para fallback direto
  }

  // 2. Fallback direto na API do Mercado Pago usando o Access Token conectado no gateway
  if (rawToken && (rawToken.startsWith('APP_USR-') || rawToken.startsWith('TEST-'))) {
    try {
      const res = await fetch('https://api.mercadopago.com/checkout/preferences', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${rawToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json();
        const url = isSandbox ? (data.sandbox_init_point || data.init_point) : data.init_point;
        if (url) return url;
      }
    } catch {
      // Ignora erro de CORS/rede no fallback
    }
  }

  return `${baseUrl}/#/pagar-iptv?u=${encodeURIComponent(client.username)}&v=${amount.toFixed(2)}`;
}

/**
 * Dispara automaticamente a mensagem de renovação (template 'acesso_renovado')
 * via OpenWA contendo usuário, senha e nova data de vencimento, registrando em whatsapp_logs.
 * Se 'admin_whatsapp' estiver configurado, também notifica o administrador.
 */
export async function sendManualRenewalWhatsApp(
  client: SupabaseIptvClient,
  newExpDateIso: string,
  periodLabel = '01 mês'
): Promise<{ sent: boolean; adminSent?: boolean; reason?: string }> {
  const phone = formatWhatsAppPhone(client.whatsapp);
  const [settings, templates] = await Promise.all([
    getWhatsAppSettings().catch(() => null),
    getWhatsAppTemplates().catch(() => []),
  ]);

  if (!settings?.session_id) {
    return { sent: false, reason: 'Sessão OpenWA não conectada nas configurações do WhatsApp.' };
  }

  const expFormatted = new Date(newExpDateIso).toLocaleDateString('pt-BR');
  const clientName = client.notes?.trim() || client.username;

  let clientSent = false;
  let clientFailReason: string | undefined;

  if (phone && phone.length >= 10) {
    const tpl = templates.find((t) => t.template_key === 'acesso_renovado' && t.active);
    const defaultBody =
      `Olá ${clientName}! ✅\n\n` +
      `Seu acesso *${client.plan_name || 'IPTV/P2P'}* foi *renovado com sucesso*!\n\n` +
      `👤 *Usuário:* ${client.username}\n` +
      `🔑 *Senha:* ${client.password}\n` +
      `📅 *Novo vencimento:* ${expFormatted}\n\n` +
      `Obrigado pela confiança e bom entretenimento!`;

    let messageText = tpl
      ? renderWhatsAppTemplate(tpl.body, {
          nome: clientName,
          usuario: client.username,
          senha: client.password,
          plano: client.plan_name || 'Essencial 2 IPTV + 1 P2P',
          vencimento: expFormatted,
          periodo: periodLabel,
        })
      : defaultBody;

    if (tpl && !tpl.body.toLowerCase().includes('{senha}') && client.password) {
      messageText += `\n🔑 *Senha:* ${client.password}`;
    }

    const logEntry = await createWhatsAppLog({
      iptv_client_id: client.id,
      client_name: clientName,
      phone,
      template_key: 'acesso_renovado',
      message_text: messageText,
      image_url: tpl?.image_url || null,
      status: 'queued',
      attempt_count: 1,
    });

    try {
      await sendOpenWAMessage(settings.session_id, phone, messageText, tpl?.image_url);
      await updateWhatsAppLog(logEntry.id, {
        status: 'sent',
        sent_at: new Date().toISOString(),
        error_message: null,
      });
      clientSent = true;
    } catch (err: any) {
      clientFailReason = err?.message || 'Erro ao enviar via OpenWA';
      await updateWhatsAppLog(logEntry.id, {
        status: 'failed',
        error_message: clientFailReason,
      });
    }
  } else {
    clientFailReason = 'Cliente sem WhatsApp válido cadastrado.';
  }

  // Notificação ao Administrador (se admin_whatsapp estiver configurado)
  let adminSent = false;
  const adminPhone = formatWhatsAppPhone(settings.admin_whatsapp);
  if (adminPhone && adminPhone.length >= 10) {
    const adminTpl = templates.find((t) => t.template_key === 'notificacao_admin_pagamento' && t.active);
    const adminText = adminTpl
      ? renderWhatsAppTemplate(adminTpl.body, {
          nome: clientName,
          usuario: client.username,
          senha: client.password,
          plano: client.plan_name || 'Essencial 2 IPTV + 1 P2P',
          vencimento: expFormatted,
          periodo: periodLabel,
        })
      : `💰 *Pagamento / Renovação Confirmada!*\n\nO cliente *${clientName}* (\`${client.username}\`) pagou *${periodLabel}* no plano *${client.plan_name || 'IPTV/P2P'}*.\n📅 *Novo vencimento:* ${expFormatted}`;

    const adminLog = await createWhatsAppLog({
      iptv_client_id: client.id,
      client_name: `[ADMIN] ${clientName}`,
      phone: adminPhone,
      template_key: 'notificacao_admin_pagamento',
      message_text: adminText,
      image_url: adminTpl?.image_url || null,
      status: 'queued',
      attempt_count: 1,
    });

    try {
      await sendOpenWAMessage(settings.session_id, adminPhone, adminText, adminTpl?.image_url);
      await updateWhatsAppLog(adminLog.id, {
        status: 'sent',
        sent_at: new Date().toISOString(),
        error_message: null,
      });
      adminSent = true;
    } catch (err: any) {
      await updateWhatsAppLog(adminLog.id, {
        status: 'failed',
        error_message: err?.message || 'Erro ao notificar administrador',
      });
    }
  }

  return { sent: clientSent, adminSent, reason: clientFailReason };
}

/**
 * Dispara uma solicitação de renovação (template 'solicitacao_renovacao')
 * via OpenWA diretamente do Painel IPTV / P2P (Fila de Renovação),
 * gerando o link de pagamento Mercado Pago e registrando em whatsapp_logs.
 */
export async function sendRenewalRequestWhatsApp(
  client: SupabaseIptvClient,
  options?: {
    months?: 1 | 3 | 6 | 12;
    newPlanName?: string;
    pendingPanelAdjustment?: boolean;
  }
): Promise<{ sent: boolean; paymentUrl?: string; reason?: string }> {
  const phone = formatWhatsAppPhone(client.whatsapp);
  if (!phone || phone.length < 10) {
    return { sent: false, reason: 'Cliente sem WhatsApp válido cadastrado.' };
  }

  const [settings, templates] = await Promise.all([
    getWhatsAppSettings().catch(() => null),
    getWhatsAppTemplates().catch(() => []),
  ]);

  if (!settings?.session_id) {
    return { sent: false, reason: 'Sessão OpenWA não conectada. Vincule uma instância na aba WhatsApp.' };
  }

  const months = options?.months || 1;
  const periodLabel = months === 1 ? '1 Mês' : `${months} Meses`;
  const planName = options?.newPlanName?.trim() || client.plan_name || 'Essencial 2 IPTV + 1 P2P';

  const paymentUrl = await generateIptvPaymentLink(client, settings.plan_prices || {}, months);
  const expFormatted = client.exp_date
    ? new Date(client.exp_date).toLocaleDateString('pt-BR')
    : '-';
  const clientName = client.notes?.trim() || client.username;
  const days = getCalendarDaysUntil(client.exp_date);

  const tpl = templates.find((t) => t.template_key === 'solicitacao_renovacao' && t.active);
  const defaultBody =
    `Olá ${clientName}! 👋\n\n` +
    `Passando para lembrar da renovação do seu acesso *${planName}* (usuário \`${client.username}\`), com vencimento em *${expFormatted}*.\n\n` +
    `💳 *Para renovar agora (${periodLabel}) de forma rápida (PIX/Cartão), acesse o link abaixo:*\n${paymentUrl}\n\n` +
    `Assim que o pagamento for confirmado, seu acesso é renovado automaticamente. Qualquer dúvida estamos à disposição!`;

  let messageText = tpl
    ? renderWhatsAppTemplate(tpl.body, {
        nome: clientName,
        usuario: client.username,
        senha: client.password,
        plano: planName,
        vencimento: expFormatted,
        dias_restantes: days ?? '',
        link_pagamento: paymentUrl,
        periodo: periodLabel,
      })
    : defaultBody;

  if (options?.pendingPanelAdjustment) {
    messageText += `\n\n⚙️ *Obs.:* Vamos ajustar seu acesso para o plano *${planName}* (${periodLabel}) no painel e, assim que realizar o pagamento pelo link acima, já liberamos a atualização.`;
  }

  const logEntry = await createWhatsAppLog({
    iptv_client_id: client.id,
    client_name: clientName,
    phone,
    template_key: 'solicitacao_renovacao',
    message_text: messageText,
    image_url: tpl?.image_url || null,
    payment_url: paymentUrl,
    status: 'queued',
    attempt_count: 1,
  });

  try {
    await sendOpenWAMessage(settings.session_id, phone, messageText, tpl?.image_url);
    await updateWhatsAppLog(logEntry.id, {
      status: 'sent',
      sent_at: new Date().toISOString(),
      error_message: null,
    });
    return { sent: true, paymentUrl };
  } catch (err: any) {
    const reason = err?.message || 'Erro ao enviar solicitação via OpenWA';
    await updateWhatsAppLog(logEntry.id, {
      status: 'failed',
      error_message: reason,
    });
    return { sent: false, paymentUrl, reason };
  }
}

/**
 * Envia mensagem de Ordem de Serviço / Orçamento / PIX diretamente via OpenWA,
 * com registro em whatsapp_logs.
 */
export async function sendOSWhatsAppViaOpenWA(
  phoneRaw: string,
  clientName: string,
  messageText: string
): Promise<{ sent: boolean; reason?: string }> {
  const phone = formatWhatsAppPhone(phoneRaw);
  if (!phone || phone.length < 10) {
    return { sent: false, reason: 'Cliente sem WhatsApp/telefone válido cadastrado.' };
  }

  const settings = await getWhatsAppSettings().catch(() => null);
  if (!settings?.session_id) {
    return { sent: false, reason: 'Sessão OpenWA não conectada.' };
  }

  const logEntry = await createWhatsAppLog({
    iptv_client_id: null,
    client_name: `[OS] ${clientName}`,
    phone,
    template_key: 'os_notificacao',
    message_text: messageText,
    status: 'queued',
    attempt_count: 1,
  });

  try {
    await sendOpenWAMessage(settings.session_id, phone, messageText);
    await updateWhatsAppLog(logEntry.id, {
      status: 'sent',
      sent_at: new Date().toISOString(),
      error_message: null,
    });
    return { sent: true };
  } catch (err: any) {
    const reason = err?.message || 'Erro ao enviar OS via OpenWA';
    await updateWhatsAppLog(logEntry.id, {
      status: 'failed',
      error_message: reason,
    });
    return { sent: false, reason };
  }
}
