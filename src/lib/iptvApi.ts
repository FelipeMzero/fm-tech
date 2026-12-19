import { getSupabaseClient, getCleanSupabaseUrl, getSupabaseAnonKey } from './supabaseClient';

export interface IptvLineItem {
  id: number;
  username: string;
  password: string;
  status: number; // 1 = ativo, 0 = bloqueado
  is_trial: number; // 1 = teste, 0 = cliente
  trash?: number;
  exp_date?: string;
  expDate?: string;
  whatsapp?: string | null;
  notes?: string | null;
  country?: string;
  planId?: number;
  plan?: { id: number; name: string };
  addons?: number[];
  package_iptv?: number;
  package_p2p?: string;
  krator_package?: string;
  max_connections?: number;
  access_code?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface ListIptvLinesResponse {
  items: IptvLineItem[];
  total: number;
  actualPage: number;
  pagesQuantity: number;
}

export interface ListIptvLinesParams {
  page?: number;
  quantityPerPage?: number;
  generalSearch?: string;
  status?: 0 | 1;
  is_trial?: 0 | 1;
  trash?: 0 | 1;
  expired?: 0 | 1;
  closeToExpire?: boolean;
  closeToExpire48h?: boolean;
  plan?: number;
  orderBy?: string;
}

export interface IptvAppOption {
  code: string;
  name?: string;
  activationRequiresKey?: boolean;
}

export interface IptvAppActivation {
  id: number;
  app_name: string;
  mac: string;
  playlist_name: string;
  status: 'pending' | 'processing' | 'success' | 'failed' | string;
  attempts: number;
  failed_step?: string | null;
  error_message?: string | null;
  created_at: string;
  processed_at?: string | null;
}

async function invokeWManage<T = any>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  options?: { query?: Record<string, any>; body?: any }
): Promise<T> {
  const sb = getSupabaseClient();
  const { data: sess } = await sb.auth.getSession();
  const accessToken = sess?.session?.access_token;
  if (!accessToken) {
    throw new Error('Sessão Supabase expirada. Faça login novamente.');
  }

  const res = await fetch(`${getCleanSupabaseUrl()}/functions/v1/wmanage-proxy`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      apikey: getSupabaseAnonKey(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      method,
      path,
      query: options?.query,
      body: options?.body,
    }),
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
      `[WManage HTTP ${res.status}] ${data?.error || data?.message || data?.raw || 'Erro na Edge Function wmanage-proxy'}`
    );
  }

  if (data && typeof data === 'object' && 'error' in data && !('items' in data) && !('id' in data) && !('success' in data)) {
    throw new Error(String(data.message || data.error || 'Erro na API WManage'));
  }

  return data as T;
}

export async function listIptvLines(params: ListIptvLinesParams = {}): Promise<ListIptvLinesResponse> {
  return invokeWManage<ListIptvLinesResponse>('GET', '/lines', {
    query: {
      page: params.page ?? 1,
      quantityPerPage: params.quantityPerPage ?? 50,
      ...params,
    },
  });
}

export async function createIptvLine(payload: {
  isTrial: 0 | 1;
  whatsapp?: string;
  country: string;
  days?: number;
  months?: number;
  planId: number;
  package_p2p: string;
  package_iptv: number;
  access_iptv: number;
  access_nexus: number;
}): Promise<IptvLineItem> {
  return invokeWManage<IptvLineItem>('POST', '/lines/v2', { body: payload });
}

export async function createIptvTest(
  type: 'standard' | 'krator' | 'nexus',
  payload: {
    testDuration: number;
    package_iptv: number;
    package_p2p: string;
    krator_package?: string;
    serviceId?: string;
    notes?: string;
  }
): Promise<IptvLineItem> {
  const path =
    type === 'krator'
      ? '/lines/krator/test'
      : type === 'nexus'
      ? '/lines/nexus/test'
      : '/lines/test';
  return invokeWManage<IptvLineItem>('POST', path, { body: payload });
}

export async function activateIptvTrial(
  id: number | string,
  payload: {
    months?: number;
    days?: number;
    planId: number;
    whatsapp?: string;
    country: string;
    package_iptv: number;
    package_p2p: string;
    access_iptv: number;
    access_nexus: number;
  }
): Promise<IptvLineItem> {
  return invokeWManage<IptvLineItem>('PATCH', `/lines/v2/active/${id}`, { body: payload });
}

export async function extendIptvLine(
  id: number | string,
  payload: { days?: number; months?: number }
): Promise<IptvLineItem> {
  return invokeWManage<IptvLineItem>('PATCH', `/lines/v2/extend/${id}`, { body: payload });
}

export async function add48HoursIptvLine(id: number | string): Promise<IptvLineItem> {
  return invokeWManage<IptvLineItem>('PATCH', `/lines/48-add/${id}`);
}

export async function setIptvLineStatus(id: number | string, status: 0 | 1): Promise<IptvLineItem> {
  return invokeWManage<IptvLineItem>('PATCH', `/lines/${id}`, { body: { status } });
}

export async function updateIptvLine(
  id: number | string,
  payload: {
    password: string;
    whatsapp: string;
    country: string;
    notes?: string;
    sale_value?: number;
  }
): Promise<IptvLineItem> {
  return invokeWManage<IptvLineItem>('PATCH', `/lines/${id}`, { body: payload });
}

export async function manageIptvPlan(
  id: number | string,
  payload: {
    planId?: number;
    access?: number;
    access_nexus?: number;
    package_p2p?: string;
    package_iptv?: number;
    krator_package?: string;
    addons?: number[]; // Array puro de números
  }
): Promise<any> {
  return invokeWManage('PATCH', `/lines/manage-plan/${id}`, { body: payload });
}

export async function recreateIptvLine(id: number | string, password: string): Promise<any> {
  return invokeWManage('PATCH', `/lines/recreate/${id}`, { body: { password } });
}

export async function deleteIptvLine(id: number | string): Promise<any> {
  return invokeWManage('DELETE', `/lines/${id}`);
}

export async function getIptvApps(): Promise<IptvAppOption[]> {
  return invokeWManage<IptvAppOption[]>('GET', '/app-activations/apps');
}

export async function activateIptvApp(payload: {
  nameApp: string;
  mac: string;
  namePlaylist: string;
  id_user: number;
  deviceKey?: string;
}): Promise<{ success: boolean; status: string; activation_id: number }> {
  return invokeWManage('POST', '/lines/active/app/xstream', { body: payload });
}

export async function getIptvAppActivations(idUser: number): Promise<IptvAppActivation[]> {
  return invokeWManage<IptvAppActivation[]>('GET', `/lines/app-activations/${idUser}`);
}

/**
 * Consulta o saldo atual de créditos da conta WManage usando /migrations/v2/validate
 * com item malformado (sem efeitos colaterais e sem consulta externa).
 */
export async function getIptvCreditsBalance(): Promise<number | null> {
  try {
    const res = await invokeWManage<{ balance?: { current?: number } }>('POST', '/migrations/v2/validate', {
      body: { items: [{ link: 'check-balance' }] },
    });
    if (typeof res?.balance?.current === 'number') {
      return res.balance.current;
    }
    return null;
  } catch {
    return null;
  }
}

// ============================================================================
// PERSISTÊNCIA CRIPTOGRAFADA NO SUPABASE (public.iptv_clients)
// ============================================================================

export interface SupabaseIptvClient {
  id: string; // UUID no Supabase
  external_id: number | null;
  username: string;
  password: string;
  plan_id?: number;
  plan_name?: string;
  renewal_day?: number | null;
  registered_at?: string | null;
  exp_date?: string | null;
  last_renewal_at?: string | null;
  status: 'ativo' | 'expirado' | 'bloqueado' | 'teste';
  is_trial: boolean;
  whatsapp?: string | null;
  notes?: string | null;
  created_at?: string;
  updated_at?: string;
}

export async function listIptvClientsFromSupabase(): Promise<SupabaseIptvClient[]> {
  const sb = getSupabaseClient();
  const { data, error } = await sb.rpc('get_iptv_clients_secure');
  if (error) {
    throw new Error(error.message || 'Erro ao carregar clientes IPTV do Supabase.');
  }
  return Array.isArray(data) ? (data as SupabaseIptvClient[]) : [];
}

export async function upsertIptvClientToSupabase(
  client: Partial<SupabaseIptvClient> & { username: string; password: string }
): Promise<void> {
  const sb = getSupabaseClient();
  const payload: Record<string, any> = {
    external_id: client.external_id ?? null,
    username: client.username,
    password: client.password,
    plan_id: client.plan_id ?? 2,
    plan_name: client.plan_name ?? 'Essencial 2 IPTV + 1 P2P',
    renewal_day: client.renewal_day ?? null,
    registered_at: client.registered_at ?? null,
    exp_date: client.exp_date ?? null,
    last_renewal_at: client.last_renewal_at ?? null,
    status: client.status ?? 'ativo',
    is_trial: Boolean(client.is_trial),
    whatsapp: client.whatsapp ?? null,
    notes: client.notes ?? null,
  };

  if (client.id) {
    const { error } = await sb.from('iptv_clients').update(payload).eq('id', client.id);
    if (error) throw new Error(error.message);
  } else if (client.external_id) {
    const { error } = await sb
      .from('iptv_clients')
      .upsert(payload, { onConflict: 'external_id' });
    if (error) throw new Error(error.message);
  } else {
    const { error } = await sb.from('iptv_clients').insert(payload);
    if (error) throw new Error(error.message);
  }
}

export async function deleteIptvClientFromSupabase(idOrExternalId: string | number): Promise<void> {
  const sb = getSupabaseClient();
  if (typeof idOrExternalId === 'number') {
    const { error } = await sb.from('iptv_clients').delete().eq('external_id', idOrExternalId);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await sb.from('iptv_clients').delete().eq('id', idOrExternalId);
    if (error) throw new Error(error.message);
  }
}

export async function syncWManageLinesToSupabase(items: IptvLineItem[]): Promise<number> {
  if (!items || items.length === 0) return 0;
  const sb = getSupabaseClient();
  const rows = items.map((item) => {
    const expRaw = item.exp_date || item.expDate || null;
    const isExp = expRaw ? new Date(expRaw).getTime() < Date.now() : false;
    const derivedStatus: SupabaseIptvClient['status'] =
      item.is_trial === 1
        ? 'teste'
        : item.status === 0
        ? 'bloqueado'
        : isExp
        ? 'expirado'
        : 'ativo';

    const expDay = expRaw ? new Date(expRaw).getDate() : null;

    return {
      external_id: item.id,
      username: item.username,
      password: item.password,
      plan_id: item.planId || item.plan?.id || 2,
      plan_name: item.plan?.name || 'Essencial 2 IPTV + 1 P2P',
      renewal_day: expDay,
      registered_at: item.createdAt ? item.createdAt.slice(0, 10) : null,
      exp_date: expRaw,
      status: derivedStatus,
      is_trial: item.is_trial === 1,
      whatsapp: item.whatsapp || null,
      notes: item.notes || null,
    };
  });

  const { error } = await sb
    .from('iptv_clients')
    .upsert(rows, { onConflict: 'external_id' });
  if (error) throw new Error(error.message);
  return rows.length;
}
