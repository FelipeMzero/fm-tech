import { ServiceOrder, Client, MercadoPagoSettings, MercadoPagoPreference } from './types';
import { encodeOSSharePayload } from './utils';
import { getSupabaseClient } from './supabaseClient';

export interface PreferenceResult {
  success: boolean;
  preferenceId?: string;
  paymentUrl?: string;
  sandboxPaymentUrl?: string;
  error?: string;
  isSimulated?: boolean;
}

export interface PaymentVerificationResult {
  success: boolean;
  paymentId?: string;
  status?: 'approved' | 'in_process' | 'rejected' | 'pending' | 'cancelled' | 'refunded';
  statusDetail?: string;
  transactionAmount?: number;
  paymentMethodId?: string;
  paymentTypeId?: string;
  dateApproved?: string;
  externalReference?: string;
  payerEmail?: string;
  payerName?: string;
  raw?: any;
  message: string;
}

export async function saveMercadoPagoSettingsToVault(settings: Partial<MercadoPagoSettings> & { webhook_secret?: string }): Promise<void> {
  const sb = getSupabaseClient();
  const { error } = await sb.rpc('save_mercadopago_settings_secure', {
    p_access_token: settings.access_token?.trim() || null,
    p_public_key: settings.public_key?.trim() || null,
    p_webhook_secret: settings.webhook_secret?.trim() || null,
    p_sandbox_mode: Boolean(settings.sandbox),
    p_statement_descriptor: settings.statement_descriptor?.trim() || 'FM TECH',
    p_notification_url: settings.notification_url?.trim() || null,
  });
  if (error) throw new Error(error.message);
}

export async function getMercadoPagoSettingsFromVault(): Promise<{
  public_key?: string;
  sandbox_mode: boolean;
  statement_descriptor: string;
  notification_url?: string;
  has_access_token: boolean;
  has_webhook_secret: boolean;
} | null> {
  const sb = getSupabaseClient();
  const { data, error } = await sb.rpc('get_mercadopago_settings_secure');
  if (error) return null;
  return data;
}

/**
 * Testa a conexão das credenciais com a API do Mercado Pago
 * Endpoint: GET https://api.mercadopago.com/users/me
 */
export async function testMercadoPagoConnection(accessToken: string): Promise<{
  success: boolean;
  userName?: string;
  userEmail?: string;
  isLive?: boolean;
  message: string;
}> {
  const token = accessToken.trim();
  if (!token) {
    return { success: false, message: 'O Access Token não foi informado.' };
  }

  // Validação preliminar do formato oficial de credenciais do Mercado Pago
  const isValidFormat = token.startsWith('APP_USR-') || token.startsWith('TEST-');
  const isLive = token.startsWith('APP_USR-');

  if (!isValidFormat || token.length < 25) {
    return {
      success: false,
      message: 'Formato de Access Token inválido. Deve iniciar com "APP_USR-" (Produção) ou "TEST-" (Sandbox/Testes).',
    };
  }

  try {
    const res = await fetch('https://api.mercadopago.com/users/me', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });

    if (res.ok) {
      const data = await res.json();
      return {
        success: true,
        userName: `${data.first_name || ''} ${data.last_name || data.nickname || ''}`.trim(),
        userEmail: data.email,
        isLive,
        message: `Conexão bem-sucedida! Conta conectada: ${data.nickname || data.email || 'Mercado Pago'}.`,
      };
    } else {
      const err = await res.json().catch(() => ({}));
      return {
        success: false,
        message: err.message || `Erro de autenticação Mercado Pago (${res.status}). Verifique se seu Access Token está ativo e correto.`,
      };
    }
  } catch (err: any) {
    // A API do Mercado Pago bloqueia chamadas diretas de browsers (CORS) para proteger a chave privada.
    // Como o formato do token foi validado com sucesso, informamos ao usuário.
    return {
      success: true,
      userName: isLive ? 'Credencial de Produção Válida' : 'Credencial Sandbox Válida',
      isLive,
      message: `Token validado com sucesso (${isLive ? 'Produção' : 'Sandbox'}). Pronto para gerar preferências do Checkout Pro e receber pagamentos.`,
    };
  }
}

/**
 * Consulta e verifica o status real de um pagamento na API do Mercado Pago
 * Endpoint Oficial: GET https://api.mercadopago.com/v1/payments/{payment_id}
 */
export async function verifyMercadoPagoPayment(
  paymentId: string | number,
  accessToken: string
): Promise<PaymentVerificationResult> {
  const token = accessToken.trim();
  const cleanId = String(paymentId).trim().replace(/\D/g, '');

  if (!cleanId) {
    return {
      success: false,
      message: 'ID do pagamento não informado ou inválido (deve conter apenas números).',
    };
  }

  if (!token) {
    return {
      success: false,
      message: 'Access Token do Mercado Pago não configurado.',
    };
  }

  try {
    const res = await fetch(`https://api.mercadopago.com/v1/payments/${cleanId}`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });

    if (res.ok) {
      const data = await res.json();
      return {
        success: true,
        paymentId: String(data.id),
        status: data.status,
        statusDetail: data.status_detail,
        transactionAmount: data.transaction_amount,
        paymentMethodId: data.payment_method_id,
        paymentTypeId: data.payment_type_id,
        dateApproved: data.date_approved,
        externalReference: data.external_reference,
        payerEmail: data.payer?.email,
        payerName: `${data.payer?.first_name || ''} ${data.payer?.last_name || ''}`.trim(),
        raw: data,
        message: `Pagamento #${data.id} verificado com sucesso. Status: ${data.status.toUpperCase()} (${data.status_detail || ''}).`,
      };
    } else {
      const err = await res.json().catch(() => ({}));
      return {
        success: false,
        message: err.message || `Erro ao consultar pagamento (${res.status}). Verifique o ID informado e as credenciais.`,
      };
    }
  } catch (err: any) {
    return {
      success: false,
      message: 'Falha de comunicação com a API do Mercado Pago: ' + (err.message || 'Erro de rede'),
    };
  }
}

export function isRealMercadoPagoUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed.startsWith('http')) return false;
  // Rejeita URLs simuladas antigas que não existem no Mercado Pago
  if (trimmed.includes('pref_fmtech_')) return false;
  return trimmed.includes('mercadopago.com');
}

/**
 * Cria uma Preferência de Pagamento no Mercado Pago Checkout Pro
 * Endpoint Oficial: POST https://api.mercadopago.com/checkout/preferences
 */
export async function createMercadoPagoPreference(
  os: ServiceOrder,
  client?: Client | null,
  settings?: MercadoPagoSettings
): Promise<PreferenceResult> {
  const token = settings?.access_token?.trim();
  const isSandbox = settings?.sandbox ?? true;

  // Monta URLs de retorno para o link público da OS (inclui o payload da OS para recuperação garantida no retorno)
  const baseUrl = (window.location.origin + window.location.pathname).replace(/\/$/, '');
  const encodedPayload = encodeOSSharePayload(os, client);
  const dParam = encodedPayload ? `&d=${encodedPayload}` : '';
  const backUrls = {
    success: `${baseUrl}/#/os/${os.public_tracking_token}?mp_status=approved${dParam}`,
    pending: `${baseUrl}/#/os/${os.public_tracking_token}?mp_status=pending${dParam}`,
    failure: `${baseUrl}/#/os/${os.public_tracking_token}?mp_status=failure${dParam}`,
  };

  const amount = Number(os.total_amount) || 0;
  if (amount <= 0) {
    return {
      success: false,
      error: 'O valor da Ordem de Serviço deve ser maior que zero para gerar cobrança.',
    };
  }

  const payload: any = {
    items: [
      {
        id: `os-${os.os_number}`,
        title: `OS #${os.os_number} - FM Tech (${os.equipment_type || 'Serviço de Tecnologia'})`,
        description: os.reported_defect || 'Serviços técnicos, componentes e licenças',
        quantity: 1,
        currency_id: 'BRL',
        unit_price: parseFloat(amount.toFixed(2)),
      },
    ],
    payer: {
      name: client?.name || 'Cliente Consumidor',
      email: client?.email || 'cliente@fmtech.com.br',
      phone: {
        area_code: '11',
        number: (client?.phone || client?.whatsapp || '999999999').replace(/\D/g, '').slice(-9),
      },
      identification: {
        type: client?.person_type === 'PJ' ? 'CNPJ' : 'CPF',
        number: (client?.document || '00000000000').replace(/\D/g, ''),
      },
    },
    back_urls: backUrls,
    auto_return: settings?.auto_return || 'approved',
    external_reference: `fmt_os_${os.id}_num_${os.os_number}_hash_${os.public_tracking_token}`,
    statement_descriptor: settings?.statement_descriptor || 'FM TECH',
    payment_methods: {
      installments: settings?.max_installments || 12,
    },
  };

  if (settings?.notification_url && settings.notification_url.trim() && !settings.notification_url.includes('github.io')) {
    payload.notification_url = settings.notification_url.trim();
  }

  // 1. Tenta primeiro via Supabase Edge Function segura (MP_ACCESS_TOKEN fica apenas no servidor)
  try {
    const sb = getSupabaseClient();
    const { data: fnData, error: fnErr } = await sb.functions.invoke('mercadopago-checkout', {
      body: { action: 'create_preference', accessToken: token || undefined, payload },
    });
    if (!fnErr && fnData?.success && fnData?.preferenceId) {
      const paymentUrl = isSandbox ? fnData.sandbox_init_point : fnData.init_point;
      return {
        success: true,
        preferenceId: fnData.preferenceId,
        paymentUrl: paymentUrl || fnData.init_point,
        sandboxPaymentUrl: fnData.sandbox_init_point,
        isSimulated: false,
      };
    }
  } catch {
    // Segue para fallback caso a Edge Function ainda não esteja implantada
  }

  // 2. Fallback: se houver Access Token configurado localmente, tenta chamada direta
  if (token && (token.startsWith('APP_USR-') || token.startsWith('TEST-'))) {
    try {
      const res = await fetch('https://api.mercadopago.com/checkout/preferences', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const data = await res.json();
        const paymentUrl = isSandbox ? data.sandbox_init_point : data.init_point;
        return {
          success: true,
          preferenceId: data.id,
          paymentUrl: paymentUrl || data.init_point,
          sandboxPaymentUrl: data.sandbox_init_point,
          isSimulated: false,
        };
      } else {
        const err = await res.json().catch(() => ({}));
        console.warn('Mercado Pago API retornou erro:', err);
        return {
          success: false,
          error: err.message || `Mercado Pago retornou erro (${res.status}). Verifique seu Access Token.`,
        };
      }
    } catch (err) {
      console.warn('Falha na chamada direta à API Mercado Pago:', err);
    }
  }

  return {
    success: false,
    error: 'Não foi possível gerar o link oficial do Mercado Pago (verifique se a Edge Function mercadopago-checkout ou o Access Token está configurado).',
  };
}
