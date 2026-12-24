import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  IssuerSettings,
  Client,
  Product,
  ServiceItem,
  WarrantyTerm,
  ServiceOrder,
  FinancialTransaction,
  Sale,
  StockMovement,
  PaymentMethod,
  UserProfile,
  AuditLog,
  DigitalLicense,
  MercadoPagoSettings
} from './types';
import {
  initialIssuerSettings,
  initialClients,
  initialProducts,
  initialServices,
  initialWarrantyTerms,
  initialServiceOrders,
  initialFinancialTransactions,
  initialSales,
  initialUsers,
  initialAuditLogs,
  initialDigitalLicenses,
  initialMercadoPagoSettings
} from './mockData';
import {
  createMercadoPagoPreference,
  testMercadoPagoConnection,
  getMercadoPagoSettingsFromVault
} from './mercadopago';
import { generateSecureOSHash } from './utils';
import { 
  getSupabaseClient, 
  DEFAULT_SUPABASE_URL, 
  DEFAULT_SUPABASE_KEY,
  clearLegacyLocalAuthStorage
} from './supabaseClient';

interface SupabaseConfig {
  url: string;
  anonKey: string;
  connected: boolean;
}

interface AppStoreContextType {
  // Configurações do Emitente (Pessoa Física / CPF)
  issuer: IssuerSettings;
  updateIssuer: (data: Partial<IssuerSettings>) => Promise<{ success: boolean; error?: string }>;

  // Clientes
  clients: Client[];
  addClient: (client: Omit<Client, 'id' | 'created_at'>) => Client;
  updateClient: (id: string, client: Partial<Client>) => void;
  deleteClient: (id: string) => void;

  // Produtos & Estoque
  products: Product[];
  addProduct: (product: Omit<Product, 'id' | 'created_at'>) => Product;
  updateProduct: (id: string, product: Partial<Product>) => void;
  deleteProduct: (id: string) => void;
  adjustStock: (productId: string, quantityChange: number, type: 'entrada' | 'saida' | 'ajuste', reason: string) => void;
  stockMovements: StockMovement[];

  // Licenças Digitais (Produtos Digitais & Keys)
  licenses: DigitalLicense[];
  addLicense: (license: Omit<DigitalLicense, 'id' | 'created_at'>) => DigitalLicense;
  updateLicense: (id: string, patch: Partial<DigitalLicense>) => void;
  deleteLicense: (id: string) => void;
  assignLicenseToOS: (licenseId: string, osId: string, osNumber: number, clientId?: string, clientName?: string) => void;
  releaseLicenseFromOS: (licenseId: string) => void;

  // Serviços
  services: ServiceItem[];
  addService: (service: Omit<ServiceItem, 'id' | 'created_at'>) => ServiceItem;
  updateService: (id: string, service: Partial<ServiceItem>) => void;
  deleteService: (id: string) => void;

  // Termos de Garantia
  warrantyTerms: WarrantyTerm[];
  addWarrantyTerm: (term: Omit<WarrantyTerm, 'id' | 'created_at'>) => WarrantyTerm;
  updateWarrantyTerm: (id: string, term: Partial<WarrantyTerm>) => void;

  // Ordens de Serviço (OS)
  serviceOrders: ServiceOrder[];
  addServiceOrder: (osData: Partial<ServiceOrder>) => ServiceOrder;
  updateServiceOrder: (id: string, osData: Partial<ServiceOrder>) => void;
  deleteServiceOrder: (id: string) => void;
  invoiceServiceOrder: (osId: string, paymentMethod: PaymentMethod, dueDate?: string) => void;
  importOSFromPublicLink: (os: ServiceOrder, clientData?: any) => void;

  // Vendas PDV
  sales: Sale[];
  createSale: (saleData: Omit<Sale, 'id' | 'sale_number' | 'created_at'>) => Sale;

  // Financeiro
  transactions: FinancialTransaction[];
  addTransaction: (tx: Omit<FinancialTransaction, 'id' | 'created_at'>) => FinancialTransaction;
  updateTransaction: (id: string, tx: Partial<FinancialTransaction>) => void;
  markTransactionAsPaid: (id: string, paymentDate?: string, paymentMethod?: PaymentMethod) => void;
  deleteTransaction: (id: string) => void;

  // Usuários e Técnicos (Módulo Map-OS)
  users: UserProfile[];
  addUser: (user: Omit<UserProfile, 'id' | 'created_at'>) => UserProfile;
  updateUser: (id: string, user: Partial<UserProfile>) => void;
  deleteUser: (id: string) => void;

  // Auditoria e Logs (Módulo Map-OS)
  auditLogs: AuditLog[];
  addAuditLog: (module: string, action: string, details: string, userName?: string) => void;

  // Setup Inicial FM Tech
  setupCompleted: boolean;
  setSetupCompleted: (val: boolean) => void;
  isInitializing: boolean;
  isSyncing: boolean;
  lastSyncAt: string | null;
  syncError: string | null;
  supabaseSessionActive: boolean;
  syncFromSupabase: () => Promise<void>;

  // Autenticação & Sessão (FM Tech)
  isAuthenticated: boolean;
  currentUser: UserProfile | null;
  sessionNotice: string | null;
  clearSessionNotice: () => void;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<{ success: boolean; error?: string }>;
  saveSetupToSupabase: (adminData: { name: string; email: string; password: string }) => Promise<{ success: boolean; error?: string }>;

  // Dark Mode & Supabase
  darkMode: boolean;
  toggleDarkMode: () => void;
  supabaseConfig: SupabaseConfig;
  updateSupabaseConfig: (config: Partial<SupabaseConfig>) => void;
  resetAllData: () => void;

  // Integração Mercado Pago Checkout Pro
  mercadoPago: MercadoPagoSettings;
  updateMercadoPagoSettings: (data: Partial<MercadoPagoSettings>) => void;
  generateOSMercadoPagoLink: (osId: string) => Promise<{ success: boolean; paymentUrl?: string; preferenceId?: string; isSimulated?: boolean; error?: string }>;
  confirmMercadoPagoPayment: (osId: string, paymentId?: string, paymentMethod?: PaymentMethod) => void;
}

const AppStoreContext = createContext<AppStoreContextType | null>(null);

const generateUUID = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

const isValidUUID = (val?: string): boolean =>
  Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

const STORAGE_KEYS = {
  ISSUER: 'mapos_pf_issuer',
  CLIENTS: 'mapos_pf_clients',
  PRODUCTS: 'mapos_pf_products',
  LICENSES: 'fmtech_digital_licenses',
  SERVICES: 'mapos_pf_services',
  WARRANTY: 'mapos_pf_warranty',
  OS: 'mapos_pf_orders',
  SALES: 'mapos_pf_sales',
  FINANCE: 'mapos_pf_finance',
  MOVEMENTS: 'mapos_pf_movements',
  USERS: 'mapos_pf_users',
  AUDIT: 'mapos_pf_audit_logs',
  SETUP_COMPLETED: 'fmtech_setup_completed',
  AUTH_USER: 'fmtech_auth_user',
  ADMIN_CREDS: 'fmtech_admin_credentials',
  THEME: 'mapos_pf_dark_mode',
  SUPABASE: 'mapos_pf_supabase_config',
  MERCADOPAGO: 'fmtech_mercadopago_config',
};

export const AppStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Theme state
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.THEME);
    if (saved !== null) return JSON.parse(saved);
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.THEME, JSON.stringify(darkMode));
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkMode]);

  const toggleDarkMode = () => setDarkMode(prev => !prev);

  // Supabase Config
  const [supabaseConfig, setSupabaseConfig] = useState<SupabaseConfig>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.SUPABASE);
    return saved ? JSON.parse(saved) : { 
      url: DEFAULT_SUPABASE_URL, 
      anonKey: DEFAULT_SUPABASE_KEY, 
      connected: true 
    };
  });

  const updateSupabaseConfig = (cfg: Partial<SupabaseConfig>) => {
    setSupabaseConfig(prev => {
      const updated = { ...prev, ...cfg };
      localStorage.setItem(STORAGE_KEYS.SUPABASE, JSON.stringify(updated));
      if (updated.url) localStorage.setItem('mapos_pf_supabase_url', updated.url);
      if (updated.anonKey) localStorage.setItem('mapos_pf_supabase_key', updated.anonKey);
      return updated;
    });
  };

  // Setup Inicial State (FM Tech)
  // Se o Supabase padrão já está configurado, não força o wizard de setup a cada novo acesso/navegador
  const [setupCompleted, setSetupCompletedState] = useState<boolean>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.SETUP_COMPLETED);
    if (saved !== null) return JSON.parse(saved);
    return Boolean(DEFAULT_SUPABASE_URL && DEFAULT_SUPABASE_KEY);
  });

  const [isInitializing, setIsInitializing] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [supabaseSessionActive, setSupabaseSessionActive] = useState<boolean>(false);

  const setSetupCompleted = (val: boolean) => {
    setSetupCompletedState(val);
    localStorage.setItem(STORAGE_KEYS.SETUP_COMPLETED, JSON.stringify(val));
  };

  // Autenticação & Sessão (FM Tech) — armazenada apenas em sessionStorage (encerra ao fechar)
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() => {
    clearLegacyLocalAuthStorage();
    try {
      const saved = sessionStorage.getItem(STORAGE_KEYS.AUTH_USER);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const clearSessionNotice = () => setSessionNotice(null);

  const isAuthenticated = currentUser !== null;

  const withSupabase = (fn: (client: ReturnType<typeof getSupabaseClient>) => PromiseLike<any> | void) => {
    try {
      const client = getSupabaseClient(supabaseConfig.url, supabaseConfig.anonKey);
      if (client) {
        Promise.resolve(fn(client)).catch((err) => {
          console.warn('Erro ao sincronizar com Supabase:', err);
        });
      }
    } catch (err) {
      console.warn('Supabase indisponível:', err);
    }
  };

  const syncFromSupabase = async (customClient?: ReturnType<typeof getSupabaseClient>) => {
    const client = customClient || getSupabaseClient(supabaseConfig.url, supabaseConfig.anonKey);
    if (!client) return;

    setIsSyncing(true);
    setSyncError(null);
    try {
      const { data: sess } = await client.auth.getSession();
      const hasSession = Boolean(sess?.session?.user);
      setSupabaseSessionActive(hasSession);
      if (!hasSession) {
        setSyncError('Sessão Supabase Auth inativa (login local). Saia e entre com seu e-mail/senha do Supabase para gravar no banco.');
      }
      const [
        issuerRes,
        clientsRes,
        productsRes,
        servicesRes,
        warrantyRes,
        licensesRes,
        osRes,
        osServicesRes,
        osProductsRes,
        osAttachmentsRes,
        osNotesRes,
        salesRes,
        financeRes,
        usersRes,
        auditRes,
      ] = await Promise.all([
        client.rpc('get_issuer_settings_secure'),
        client.rpc('get_clients_secure'),
        client.from('products').select('*').order('created_at', { ascending: false }),
        client.from('services').select('*').order('created_at', { ascending: false }),
        client.from('warranty_terms').select('*').order('created_at', { ascending: false }),
        client.rpc('get_digital_licenses_secure'),
        client.rpc('get_service_orders_secure'),
        client.from('os_services').select('*'),
        client.from('os_products').select('*'),
        client.from('os_attachments').select('*'),
        client.from('os_timeline_notes').select('*').order('created_at', { ascending: true }),
        client.from('sales').select('*').order('created_at', { ascending: false }),
        client.from('financial_transactions').select('*').order('created_at', { ascending: false }),
        client.from('user_profiles').select('*').order('created_at', { ascending: false }),
        client.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(200),
      ]);

      if (!issuerRes.error && issuerRes.data) {
        setIssuer(prev => {
          const merged: IssuerSettings = {
            ...prev,
            ...issuerRes.data,
            updated_at: issuerRes.data.updated_at || new Date().toISOString(),
          };
          localStorage.setItem(STORAGE_KEYS.ISSUER, JSON.stringify(merged));
          return merged;
        });
        setSetupCompleted(true);
      }

      if (!clientsRes.error && clientsRes.data && clientsRes.data.length > 0) {
        setClients(clientsRes.data as Client[]);
        localStorage.setItem(STORAGE_KEYS.CLIENTS, JSON.stringify(clientsRes.data));
      }

      if (!productsRes.error && productsRes.data && productsRes.data.length > 0) {
        setProducts(productsRes.data as Product[]);
        localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(productsRes.data));
      }

      if (!servicesRes.error && servicesRes.data && servicesRes.data.length > 0) {
        setServices(servicesRes.data as ServiceItem[]);
        localStorage.setItem(STORAGE_KEYS.SERVICES, JSON.stringify(servicesRes.data));
      }

      if (!warrantyRes.error && warrantyRes.data && warrantyRes.data.length > 0) {
        setWarrantyTerms(warrantyRes.data as WarrantyTerm[]);
        localStorage.setItem(STORAGE_KEYS.WARRANTY, JSON.stringify(warrantyRes.data));
      }

      if (!licensesRes.error && licensesRes.data && licensesRes.data.length > 0) {
        setLicenses(licensesRes.data as DigitalLicense[]);
        localStorage.setItem(STORAGE_KEYS.LICENSES, JSON.stringify(licensesRes.data));
      }

      if (!osRes.error && osRes.data && osRes.data.length > 0) {
        const servicesByOs = new Map<string, any[]>();
        (osServicesRes.data || []).forEach((s: any) => {
          const list = servicesByOs.get(s.service_order_id) || [];
          list.push(s);
          servicesByOs.set(s.service_order_id, list);
        });

        const productsByOs = new Map<string, any[]>();
        (osProductsRes.data || []).forEach((p: any) => {
          const list = productsByOs.get(p.service_order_id) || [];
          list.push(p);
          productsByOs.set(p.service_order_id, list);
        });

        const attachmentsByOs = new Map<string, any[]>();
        (osAttachmentsRes.data || []).forEach((a: any) => {
          const list = attachmentsByOs.get(a.service_order_id) || [];
          list.push(a);
          attachmentsByOs.set(a.service_order_id, list);
        });

        const notesByOs = new Map<string, any[]>();
        (osNotesRes.data || []).forEach((n: any) => {
          const list = notesByOs.get(n.service_order_id) || [];
          list.push(n);
          notesByOs.set(n.service_order_id, list);
        });

        const mappedOrders: ServiceOrder[] = osRes.data.map((o: any) => ({
          ...o,
          services: servicesByOs.get(o.id) || o.services || [],
          products: productsByOs.get(o.id) || o.products || [],
          licenses: o.licenses || [],
          attachments: attachmentsByOs.get(o.id) || o.attachments || [],
          timeline: notesByOs.get(o.id) || o.timeline || [],
          physical_condition_checklist: o.physical_condition_checklist || {
            riscos: false,
            trincos: false,
            parafusos_faltando: false,
            molhado: false,
            nao_liga: false,
          },
        }));

        // Envia automaticamente para o Supabase qualquer OS real que esteja apenas no localStorage
        const remoteTokens = new Set(mappedOrders.map(o => o.public_tracking_token));
        const localOnlyOrders = serviceOrders.filter(
          o => o.public_tracking_token && !remoteTokens.has(o.public_tracking_token) && !['os-1001', 'os-1002', 'os-1003'].includes(o.id)
        );
        for (const localOs of localOnlyOrders) {
          await syncOrderToSupabase(client, localOs, true);
        }

        const mergedAll = localOnlyOrders.length > 0 ? [...localOnlyOrders, ...mappedOrders] : mappedOrders;
        setServiceOrders(mergedAll);
        localStorage.setItem(STORAGE_KEYS.OS, JSON.stringify(mergedAll));
      } else if (!osRes.error && Array.isArray(osRes.data) && osRes.data.length === 0) {
        const localRealOrders = serviceOrders.filter(o => !['os-1001', 'os-1002', 'os-1003'].includes(o.id));
        if (localRealOrders.length > 0) {
          for (const localOs of localRealOrders) {
            await syncOrderToSupabase(client, localOs, true);
          }
          setServiceOrders(localRealOrders);
          localStorage.setItem(STORAGE_KEYS.OS, JSON.stringify(localRealOrders));
        } else {
          setServiceOrders([]);
        }
      }

      if (!salesRes.error && salesRes.data && salesRes.data.length > 0) {
        const mappedSales: Sale[] = salesRes.data.map((s: any) => ({
          ...s,
          items: s.items || [],
        }));
        setSales(mappedSales);
        localStorage.setItem(STORAGE_KEYS.SALES, JSON.stringify(mappedSales));
      }

      const remoteTxList: FinancialTransaction[] =
        !financeRes.error && Array.isArray(financeRes.data)
          ? (financeRes.data as FinancialTransaction[])
          : [];

      const loadedOrdersForFinance: ServiceOrder[] =
        !osRes.error && Array.isArray(osRes.data) ? (osRes.data as ServiceOrder[]) : [];

      const missingInvoicedTxs: FinancialTransaction[] = [];
      for (const osItem of loadedOrdersForFinance) {
        if (osItem.invoiced && !remoteTxList.some((t) => t.service_order_id === osItem.id)) {
          const clientObj = (clientsRes.data as Client[] | undefined)?.find((c) => c.id === osItem.client_id);
          const txDate = (osItem.created_at || new Date().toISOString()).split('T')[0];
          const backfillTx: FinancialTransaction = {
            id: generateUUID(),
            description: `Faturamento OS #${osItem.os_number} - ${osItem.equipment_type} ${osItem.brand || ''} ${osItem.model || ''} (${clientObj?.name || 'Cliente'})`.replace(/\s+/g, ' ').trim(),
            type: 'receita',
            category: 'Ordem de Serviço',
            client_id: osItem.client_id,
            client_name: clientObj?.name,
            service_order_id: osItem.id,
            os_number: osItem.os_number,
            amount: Number(osItem.total_amount || 0),
            discount: Number(osItem.discount_value || 0),
            paid_amount: Number(osItem.total_amount || 0),
            due_date: txDate,
            payment_date: txDate,
            status: 'pago',
            payment_method: 'pix',
            notes: `Sincronizado automaticamente da OS faturada #${osItem.os_number}.`,
            created_at: osItem.created_at || new Date().toISOString(),
          };
          missingInvoicedTxs.push(backfillTx);
          await client.from('financial_transactions').upsert(toSupabaseTransaction(backfillTx));
        }
      }

      const finalTxList = [...missingInvoicedTxs, ...remoteTxList];
      if (finalTxList.length > 0) {
        setTransactions(finalTxList);
        localStorage.setItem(STORAGE_KEYS.FINANCE, JSON.stringify(finalTxList));
      }

      if (!usersRes.error && usersRes.data && usersRes.data.length > 0) {
        const mappedUsers: UserProfile[] = usersRes.data.map((u: any) => ({
          id: u.id,
          name: u.name,
          email: u.email || '',
          cpf: u.cpf,
          phone: u.phone,
          role: u.role || 'admin',
          active: u.active ?? true,
          created_at: u.created_at || new Date().toISOString(),
        }));
        setUsers(mappedUsers);
        localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(mappedUsers));
      }

      if (!auditRes.error && auditRes.data && auditRes.data.length > 0) {
        const mappedLogs: AuditLog[] = auditRes.data.map((a: any) => ({
          id: a.id,
          user_id: a.user_id,
          user_name: a.user_name || 'Sistema',
          module: a.entity || 'Sistema',
          action: a.action,
          details: typeof a.details === 'string' ? a.details : JSON.stringify(a.details || ''),
          created_at: a.created_at || new Date().toISOString(),
        }));
        setAuditLogs(mappedLogs);
        localStorage.setItem(STORAGE_KEYS.AUDIT, JSON.stringify(mappedLogs));
      }
      // Hidrata configurações do Mercado Pago a partir do Vault/Supabase
      try {
        const mpVault = await getMercadoPagoSettingsFromVault();
        if (mpVault) {
          setMercadoPago(prev => {
            const merged: MercadoPagoSettings = {
              ...prev,
              ...(mpVault.public_key ? { public_key: mpVault.public_key } : {}),
              sandbox: typeof mpVault.sandbox_mode === 'boolean' ? mpVault.sandbox_mode : prev.sandbox,
              statement_descriptor: mpVault.statement_descriptor || prev.statement_descriptor,
              notification_url: mpVault.notification_url || prev.notification_url,
              enabled: prev.enabled || Boolean(mpVault.has_access_token),
            };
            localStorage.setItem(STORAGE_KEYS.MERCADOPAGO, JSON.stringify(merged));
            return merged;
          });
        }
      } catch {
        // Ignora se RPC ainda não existir
      }

      setLastSyncAt(new Date().toISOString());
    } catch (err) {
      console.warn('Erro ao carregar dados do Supabase:', err);
    } finally {
      setIsSyncing(false);
    }
  };

  const mapRoleName = (rawRole?: string): 'admin' | 'tecnico' | 'atendente' => {
    const normalized = (rawRole || '').toLowerCase();
    if (normalized.includes('tecnico') || normalized.includes('técnico')) return 'tecnico';
    if (normalized.includes('atendente') || normalized.includes('caixa')) return 'atendente';
    return 'admin';
  };

  const resolveDatabaseUserProfile = async (
    client: ReturnType<typeof getSupabaseClient>,
    authUser: any
  ): Promise<{ user?: UserProfile; blocked: boolean; error?: string }> => {
    let profile: any = null;
    try {
      const { data: joinedProfile, error: joinErr } = await client
        .from('user_profiles')
        .select('id, name, cpf, phone, active, created_at, role_id, roles(name)')
        .eq('id', authUser.id)
        .maybeSingle();

      if (!joinErr && joinedProfile) {
        profile = joinedProfile;
      } else {
        const { data: plainProfile } = await client
          .from('user_profiles')
          .select('*')
          .eq('id', authUser.id)
          .maybeSingle();
        profile = plainProfile;
      }
    } catch (err) {
      console.warn('Erro ao consultar user_profiles:', err);
    }

    if (profile && profile.active === false) {
      return {
        blocked: true,
        error: 'Este usuário está desativado no banco de dados. Contate o administrador.',
      };
    }

    const fallbackName =
      authUser.user_metadata?.name ||
      authUser.email?.split('@')[0] ||
      'Administrador';

    if (!profile) {
      try {
        await client.from('user_profiles').upsert({
          id: authUser.id,
          name: fallbackName,
          active: true,
        });
      } catch (err) {
        console.warn('Aviso ao vincular user_profiles:', err);
      }
    }

    const roleFromDb = Array.isArray(profile?.roles)
      ? profile.roles[0]?.name
      : profile?.roles?.name;

    const user: UserProfile = {
      id: authUser.id,
      name: profile?.name || fallbackName,
      email: authUser.email || '',
      phone: profile?.phone || undefined,
      role: mapRoleName(roleFromDb || profile?.role || authUser.user_metadata?.role),
      active: profile?.active ?? true,
      created_at: profile?.created_at || authUser.created_at || new Date().toISOString(),
    };

    return { user, blocked: false };
  };

  // Inicialização: verifica dados do emitente e sessão ativa (somente na aba/janela atual)
  useEffect(() => {
    let active = true;
    let authSubscription: { unsubscribe: () => void } | null = null;

    const bootstrapSupabase = async () => {
      try {
        clearLegacyLocalAuthStorage();
        const client = getSupabaseClient(supabaseConfig.url, supabaseConfig.anonKey);
        if (!client) return;

        // Ouve mudanças de estado da sessão (logout, expiração de token, etc.)
        const { data: listener } = client.auth.onAuthStateChange((event, session) => {
          if (!active) return;
          if (event === 'SIGNED_OUT' || !session?.user) {
            setCurrentUser(null);
            setSupabaseSessionActive(false);
            sessionStorage.removeItem(STORAGE_KEYS.AUTH_USER);
          }
        });
        authSubscription = listener.subscription;

        // Busca apenas branding público mínimo (trade_name e logo_url) para a tela de Login
        const { data: brandingRow } = await client.rpc('get_public_branding');

        if (active && brandingRow) {
          setIssuer(prev => {
            const merged: IssuerSettings = {
              ...prev,
              ...(brandingRow.trade_name ? { trade_name: brandingRow.trade_name } : {}),
              ...(brandingRow.logo_url ? { logo_url: brandingRow.logo_url } : {}),
            };
            return merged;
          });
          setSetupCompleted(true);
        }

        // Restaura sessão ativa apenas se existir no sessionStorage da aba atual
        const { data: sessionData } = await client.auth.getSession();
        if (active && sessionData?.session?.user) {
          const resolved = await resolveDatabaseUserProfile(client, sessionData.session.user);
          if (!active) return;

          if ('blocked' in resolved && resolved.blocked) {
            await client.auth.signOut();
            setCurrentUser(null);
            setSupabaseSessionActive(false);
            sessionStorage.removeItem(STORAGE_KEYS.AUTH_USER);
            setSessionNotice(resolved.error);
          } else if ('user' in resolved) {
            setCurrentUser(resolved.user);
            setSupabaseSessionActive(true);
            setSyncError(null);
            sessionStorage.setItem(STORAGE_KEYS.AUTH_USER, JSON.stringify(resolved.user));
            await syncFromSupabase(client);
          }
        } else if (active) {
          setCurrentUser(null);
          setSupabaseSessionActive(false);
          sessionStorage.removeItem(STORAGE_KEYS.AUTH_USER);
        }
      } catch (err) {
        console.warn('Bootstrap Supabase:', err);
      } finally {
        if (active) setIsInitializing(false);
      }
    };

    bootstrapSupabase();
    return () => {
      active = false;
      authSubscription?.unsubscribe();
    };
  }, [supabaseConfig.url, supabaseConfig.anonKey]);

  // Logout automático por inatividade (30 minutos sem interação)
  useEffect(() => {
    if (!isAuthenticated) return;
    const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
    let timeoutId: ReturnType<typeof setTimeout>;

    const resetTimer = () => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(async () => {
        setSessionNotice('Sessão encerrada automaticamente por inatividade (30 minutos).');
        await logout();
      }, IDLE_TIMEOUT_MS);
    };

    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    events.forEach((evt) => window.addEventListener(evt, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      clearTimeout(timeoutId);
      events.forEach((evt) => window.removeEventListener(evt, resetTimer));
    };
  }, [isAuthenticated]);

  // Keep-alive periódico enquanto o sistema estiver aberto (a cada 5 minutos)
  useEffect(() => {
    const interval = setInterval(() => {
      withSupabase((client) => client.from('issuer_settings').select('id').limit(1));
    }, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [supabaseConfig.url, supabaseConfig.anonKey]);

  // Supabase Realtime: atualiza OS automaticamente quando cliente aprovar ou pagar em outro dispositivo
  useEffect(() => {
    if (!isAuthenticated) return;
    let channel: any = null;
    try {
      const client = getSupabaseClient(supabaseConfig.url, supabaseConfig.anonKey);
      channel = client
        .channel('fmtech-os-realtime')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'service_orders' },
          () => {
            syncFromSupabase(client);
          }
        )
        .subscribe();
    } catch (err) {
      console.warn('Realtime subscription:', err);
    }

    return () => {
      if (channel) {
        try {
          const client = getSupabaseClient(supabaseConfig.url, supabaseConfig.anonKey);
          client.removeChannel(channel);
        } catch {}
      }
    };
  }, [isAuthenticated, supabaseConfig.url, supabaseConfig.anonKey]);

  const translateAuthError = (message?: string): string => {
    const msg = (message || '').toLowerCase();
    if (msg.includes('invalid login credentials')) {
      return 'E-mail ou senha incorretos no banco de dados.';
    }
    if (msg.includes('email not confirmed')) {
      return 'E-mail ainda não confirmado no Supabase Auth. Confirme o usuário no painel do Supabase.';
    }
    if (msg.includes('too many requests')) {
      return 'Muitas tentativas de login. Aguarde alguns instantes e tente novamente.';
    }
    if (msg.includes('network') || msg.includes('fetch')) {
      return 'Falha de conexão com o banco Supabase. Verifique sua internet ou configuração.';
    }
    return message || 'Não foi possível autenticar com o banco de dados.';
  };

  const login = async (email: string, pass: string): Promise<{ success: boolean; error?: string }> => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanPass = pass.trim();

    if (!cleanEmail || !cleanPass) {
      return { success: false, error: 'Informe o e-mail e a senha vinculados ao banco de dados.' };
    }

    try {
      const client = getSupabaseClient(supabaseConfig.url, supabaseConfig.anonKey);
      if (!client) {
        return { success: false, error: 'Cliente Supabase não configurado. Acesse Setup para configurar.' };
      }

      const { data, error } = await client.auth.signInWithPassword({
        email: cleanEmail,
        password: cleanPass,
      });

      if (error || !data?.user) {
        return { success: false, error: translateAuthError(error?.message) };
      }

      const resolved = await resolveDatabaseUserProfile(client, data.user);
      if (resolved.blocked || !resolved.user) {
        await client.auth.signOut();
        return { success: false, error: resolved.error || 'Usuário não autorizado no banco de dados.' };
      }

      const loggedUser = resolved.user;
      setSessionNotice(null);
      setCurrentUser(loggedUser);
      setSupabaseSessionActive(true);
      setSyncError(null);
      sessionStorage.setItem(STORAGE_KEYS.AUTH_USER, JSON.stringify(loggedUser));
      await syncFromSupabase(client);
      addAuditLog('Autenticação', 'LOGIN', `Login validado no banco Supabase: ${cleanEmail}`, loggedUser.name);
      return { success: true };
    } catch (err: any) {
      console.warn('Supabase Auth login attempt:', err);
      return { success: false, error: translateAuthError(err?.message) };
    }
  };

  const requestPasswordReset = async (email: string): Promise<{ success: boolean; error?: string }> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      return { success: false, error: 'Informe o e-mail cadastrado para recuperar a senha.' };
    }
    try {
      const client = getSupabaseClient(supabaseConfig.url, supabaseConfig.anonKey);
      const { error } = await client.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: window.location.origin + window.location.pathname,
      });
      if (error) {
        return { success: false, error: translateAuthError(error.message) };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: translateAuthError(err?.message) };
    }
  };

  const logout = async () => {
    const userName = currentUser?.name || 'Administrador';
    const userEmail = currentUser?.email || '';
    try {
      const client = getSupabaseClient(supabaseConfig.url, supabaseConfig.anonKey);
      if (client) {
        await client.auth.signOut();
      }
    } catch {}

    addAuditLog('Autenticação', 'LOGOUT', `Sessão encerrada pelo usuário: ${userEmail}`, userName);
    setCurrentUser(null);
    setSupabaseSessionActive(false);
    sessionStorage.removeItem(STORAGE_KEYS.AUTH_USER);
    clearLegacyLocalAuthStorage();
  };

  const saveSetupToSupabase = async (adminData: { name: string; email: string; password: string }): Promise<{ success: boolean; error?: string }> => {
    const client = getSupabaseClient(supabaseConfig.url, supabaseConfig.anonKey);

    if (client) {
      try {
        // 1. Atualizar ou inserir em issuer_settings no Supabase
        const { data: existingIssuer } = await client.from('issuer_settings').select('id').limit(1).maybeSingle();
        const issuerData = {
          full_name: issuer.full_name,
          trade_name: issuer.trade_name,
          cpf: issuer.cpf,
          phone: issuer.phone,
          whatsapp: issuer.whatsapp,
          email: adminData.email.trim(),
          pix_key_type: issuer.pix_key_type,
          pix_key: issuer.pix_key,
          city: issuer.city,
          state: issuer.state,
          updated_at: new Date().toISOString(),
        };

        if (existingIssuer?.id) {
          await client.from('issuer_settings').update(issuerData).eq('id', existingIssuer.id);
        } else {
          await client.from('issuer_settings').insert(issuerData);
        }

        // 2. Registrar usuário no Supabase Auth
        const { data: authData } = await client.auth.signUp({
          email: adminData.email.trim().toLowerCase(),
          password: adminData.password.trim(),
          options: {
            data: {
              name: adminData.name,
              role: 'admin',
            }
          }
        });

        // 3. Inserir em user_profiles se a tabela existir
        if (authData?.user?.id) {
          await client.from('user_profiles').upsert({
            id: authData.user.id,
            name: adminData.name,
            phone: issuer.phone,
            active: true,
          });
        }
      } catch (err: any) {
        console.warn('Aviso ao sincronizar com Supabase:', err);
      }
    }

    return { success: true };
  };

  // Issuer Settings
  const [issuer, setIssuer] = useState<IssuerSettings>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.ISSUER);
    return saved ? JSON.parse(saved) : initialIssuerSettings;
  });

  const updateIssuer = async (data: Partial<IssuerSettings>): Promise<{ success: boolean; error?: string }> => {
    const updated: IssuerSettings = {
      ...issuer,
      ...data,
      zip_code: (data.zip_code ?? issuer.zip_code ?? '').slice(0, 9),
      state: (data.state ?? issuer.state ?? '').slice(0, 2).toUpperCase(),
      updated_at: new Date().toISOString(),
    };
    setIssuer(updated);
    try {
      localStorage.setItem(STORAGE_KEYS.ISSUER, JSON.stringify(updated));
    } catch (e) {
      console.warn('Erro ao salvar emitente no localStorage:', e);
    }

    try {
      const client = getSupabaseClient(supabaseConfig.url, supabaseConfig.anonKey);
      if (client) {
        const { id, ...payload } = updated;
        if (isValidUUID(id)) {
          const { error } = await client.from('issuer_settings').upsert({ id, ...payload });
          if (error) return { success: false, error: error.message };
        } else {
          const { data: existing } = await client.from('issuer_settings').select('id').limit(1).maybeSingle();
          if (existing?.id) {
            const { error } = await client.from('issuer_settings').update(payload).eq('id', existing.id);
            if (error) return { success: false, error: error.message };
            const withId = { ...updated, id: existing.id };
            setIssuer(withId);
            try { localStorage.setItem(STORAGE_KEYS.ISSUER, JSON.stringify(withId)); } catch {}
          } else {
            const { data: inserted, error } = await client.from('issuer_settings').insert(payload).select('id').maybeSingle();
            if (error) return { success: false, error: error.message };
            if (inserted?.id) {
              const withId = { ...updated, id: inserted.id };
              setIssuer(withId);
              try { localStorage.setItem(STORAGE_KEYS.ISSUER, JSON.stringify(withId)); } catch {}
            }
          }
        }
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao sincronizar emitente com o Supabase.' };
    }
  };

  // Clients
  const [clients, setClients] = useState<Client[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.CLIENTS);
    return saved ? JSON.parse(saved) : initialClients;
  });

  const addClient = (clientData: Omit<Client, 'id' | 'created_at'>): Client => {
    const newClient: Client = {
      ...clientData,
      id: generateUUID(),
      created_at: new Date().toISOString(),
    };
    const updated = [newClient, ...clients];
    setClients(updated);
    localStorage.setItem(STORAGE_KEYS.CLIENTS, JSON.stringify(updated));
    withSupabase((client) => client.from('clients').upsert(newClient));
    return newClient;
  };

  const updateClient = (id: string, patch: Partial<Client>) => {
    const updated = clients.map(c => c.id === id ? { ...c, ...patch } : c);
    setClients(updated);
    localStorage.setItem(STORAGE_KEYS.CLIENTS, JSON.stringify(updated));
    if (isValidUUID(id)) {
      withSupabase((client) => client.from('clients').update(patch).eq('id', id));
    }
  };

  const deleteClient = (id: string) => {
    const updated = clients.filter(c => c.id !== id);
    setClients(updated);
    localStorage.setItem(STORAGE_KEYS.CLIENTS, JSON.stringify(updated));
    if (isValidUUID(id)) {
      withSupabase((client) => client.from('clients').delete().eq('id', id));
    }
  };

  // Products & Stock Movements
  const [products, setProducts] = useState<Product[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.PRODUCTS);
    return saved ? JSON.parse(saved) : initialProducts;
  });

  const [stockMovements, setStockMovements] = useState<StockMovement[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.MOVEMENTS);
    return saved ? JSON.parse(saved) : [];
  });

  const addProduct = (p: Omit<Product, 'id' | 'created_at'>): Product => {
    const newProd: Product = {
      ...p,
      id: generateUUID(),
      created_at: new Date().toISOString(),
    };
    const updated = [newProd, ...products];
    setProducts(updated);
    localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(updated));
    withSupabase((client) => client.from('products').upsert(newProd));
    return newProd;
  };

  const updateProduct = (id: string, patch: Partial<Product>) => {
    const updated = products.map(p => p.id === id ? { ...p, ...patch } : p);
    setProducts(updated);
    localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(updated));
    if (isValidUUID(id)) {
      withSupabase((client) => client.from('products').update(patch).eq('id', id));
    }
  };

  const deleteProduct = (id: string) => {
    const updated = products.filter(p => p.id !== id);
    setProducts(updated);
    localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(updated));
    if (isValidUUID(id)) {
      withSupabase((client) => client.from('products').delete().eq('id', id));
    }
  };

  const adjustStock = (productId: string, quantityChange: number, type: 'entrada' | 'saida' | 'ajuste', reason: string) => {
    const prod = products.find(p => p.id === productId);
    if (!prod) return;

    const previousStock = prod.current_stock;
    let newStock = previousStock;

    if (type === 'entrada') {
      newStock = previousStock + Math.abs(quantityChange);
    } else if (type === 'saida') {
      newStock = Math.max(0, previousStock - Math.abs(quantityChange));
    } else {
      newStock = quantityChange; // Ajuste direto
    }

    const updatedProd = { ...prod, current_stock: newStock };
    const updatedList = products.map(p => p.id === productId ? updatedProd : p);
    setProducts(updatedList);
    localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(updatedList));

    const mov: StockMovement = {
      id: 'mov-' + Date.now(),
      product_id: productId,
      product_name: prod.description,
      type,
      quantity: Math.abs(newStock - previousStock),
      previous_stock: previousStock,
      new_stock: newStock,
      reason,
      created_at: new Date().toISOString(),
    };
    const newMovements = [mov, ...stockMovements];
    setStockMovements(newMovements);
    localStorage.setItem(STORAGE_KEYS.MOVEMENTS, JSON.stringify(newMovements));
  };

  // Licenças Digitais (Produtos Digitais & Keys)
  const [licenses, setLicenses] = useState<DigitalLicense[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.LICENSES);
    return saved ? JSON.parse(saved) : initialDigitalLicenses;
  });

  const addLicense = (lic: Omit<DigitalLicense, 'id' | 'created_at'>): DigitalLicense => {
    const newLic: DigitalLicense = {
      ...lic,
      id: generateUUID(),
      created_at: new Date().toISOString(),
    };
    const updated = [newLic, ...licenses];
    setLicenses(updated);
    localStorage.setItem(STORAGE_KEYS.LICENSES, JSON.stringify(updated));
    withSupabase((client) => client.from('digital_licenses').upsert({
      ...newLic,
      service_order_id: isValidUUID(newLic.service_order_id) ? newLic.service_order_id : null,
      client_id: isValidUUID(newLic.client_id) ? newLic.client_id : null,
    }));
    return newLic;
  };

  const updateLicense = (id: string, patch: Partial<DigitalLicense>) => {
    const updated = licenses.map(l => l.id === id ? { ...l, ...patch } : l);
    setLicenses(updated);
    localStorage.setItem(STORAGE_KEYS.LICENSES, JSON.stringify(updated));
    if (isValidUUID(id)) {
      withSupabase((client) => client.from('digital_licenses').update(patch).eq('id', id));
    }
  };

  const deleteLicense = (id: string) => {
    const updated = licenses.filter(l => l.id !== id);
    setLicenses(updated);
    localStorage.setItem(STORAGE_KEYS.LICENSES, JSON.stringify(updated));
    if (isValidUUID(id)) {
      withSupabase((client) => client.from('digital_licenses').delete().eq('id', id));
    }
  };

  const assignLicenseToOS = (licenseId: string, osId: string, osNumber: number, clientId?: string, clientName?: string) => {
    const assignedAt = new Date().toISOString();
    setLicenses(prev => {
      const updated = prev.map(l => {
        if (l.id === licenseId) {
          return {
            ...l,
            status: 'em_uso' as const,
            service_order_id: osId,
            os_number: osNumber,
            client_id: clientId,
            client_name: clientName,
            assigned_at: assignedAt,
          };
        }
        return l;
      });
      localStorage.setItem(STORAGE_KEYS.LICENSES, JSON.stringify(updated));
      return updated;
    });
    if (isValidUUID(licenseId)) {
      withSupabase((client) => client.from('digital_licenses').update({
        status: 'em_uso',
        service_order_id: isValidUUID(osId) ? osId : null,
        os_number: osNumber,
        client_id: isValidUUID(clientId) ? clientId : null,
        client_name: clientName || null,
        assigned_at: assignedAt,
      }).eq('id', licenseId));
    }
  };

  const releaseLicenseFromOS = (licenseId: string) => {
    setLicenses(prev => {
      const updated = prev.map(l => {
        if (l.id === licenseId) {
          return {
            ...l,
            status: 'disponivel' as const,
            service_order_id: undefined,
            os_number: undefined,
            client_id: undefined,
            client_name: undefined,
            assigned_at: undefined,
          };
        }
        return l;
      });
      localStorage.setItem(STORAGE_KEYS.LICENSES, JSON.stringify(updated));
      return updated;
    });
    if (isValidUUID(licenseId)) {
      withSupabase((client) => client.from('digital_licenses').update({
        status: 'disponivel',
        service_order_id: null,
        os_number: null,
        client_id: null,
        client_name: null,
        assigned_at: null,
      }).eq('id', licenseId));
    }
  };

  // Services
  const [services, setServices] = useState<ServiceItem[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.SERVICES);
    return saved ? JSON.parse(saved) : initialServices;
  });

  const addService = (s: Omit<ServiceItem, 'id' | 'created_at'>): ServiceItem => {
    const newServ: ServiceItem = {
      ...s,
      id: generateUUID(),
      created_at: new Date().toISOString(),
    };
    const updated = [newServ, ...services];
    setServices(updated);
    localStorage.setItem(STORAGE_KEYS.SERVICES, JSON.stringify(updated));
    withSupabase((client) => client.from('services').upsert(newServ));
    return newServ;
  };

  const updateService = (id: string, patch: Partial<ServiceItem>) => {
    const updated = services.map(s => s.id === id ? { ...s, ...patch } : s);
    setServices(updated);
    localStorage.setItem(STORAGE_KEYS.SERVICES, JSON.stringify(updated));
    if (isValidUUID(id)) {
      withSupabase((client) => client.from('services').update(patch).eq('id', id));
    }
  };

  const deleteService = (id: string) => {
    const updated = services.filter(s => s.id !== id);
    setServices(updated);
    localStorage.setItem(STORAGE_KEYS.SERVICES, JSON.stringify(updated));
    if (isValidUUID(id)) {
      withSupabase((client) => client.from('services').delete().eq('id', id));
    }
  };

  // Warranty Terms
  const [warrantyTerms, setWarrantyTerms] = useState<WarrantyTerm[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.WARRANTY);
    return saved ? JSON.parse(saved) : initialWarrantyTerms;
  });

  const addWarrantyTerm = (t: Omit<WarrantyTerm, 'id' | 'created_at'>): WarrantyTerm => {
    const newTerm: WarrantyTerm = {
      ...t,
      id: 'war-' + Date.now(),
      created_at: new Date().toISOString(),
    };
    const updated = [newTerm, ...warrantyTerms];
    setWarrantyTerms(updated);
    localStorage.setItem(STORAGE_KEYS.WARRANTY, JSON.stringify(updated));
    return newTerm;
  };

  const updateWarrantyTerm = (id: string, patch: Partial<WarrantyTerm>) => {
    const updated = warrantyTerms.map(w => w.id === id ? { ...w, ...patch } : w);
    setWarrantyTerms(updated);
    localStorage.setItem(STORAGE_KEYS.WARRANTY, JSON.stringify(updated));
  };

  // Service Orders (OS) - inicia vazio se não houver cache local (evita exibir OS fictícias em links públicos)
  const [serviceOrders, setServiceOrders] = useState<ServiceOrder[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.OS);
    return saved ? JSON.parse(saved) : [];
  });

  const syncOrderToSupabase = async (clientSb: ReturnType<typeof getSupabaseClient>, osObj: ServiceOrder, syncItems = true) => {
    try {
      // Garante que o cliente exista no Supabase antes da OS (evita erro de FK)
      let dbClientId: string | null = isValidUUID(osObj.client_id) ? osObj.client_id : null;
      const localClient = clients.find(c => c.id === osObj.client_id);
      if (localClient) {
        if (!dbClientId) dbClientId = generateUUID();
        const { error: clientErr } = await clientSb.from('clients').upsert({
          id: dbClientId,
          person_type: localClient.person_type || 'PF',
          name: localClient.name,
          document: localClient.document || '000.000.000-00',
          phone: localClient.phone,
          whatsapp: localClient.whatsapp,
          email: localClient.email,
          city: localClient.city,
          state: localClient.state,
          created_at: localClient.created_at,
        });
        if (clientErr) {
          setSyncError(`Erro ao salvar cliente no Supabase: ${clientErr.message}`);
          return;
        }
      }

      if (!dbClientId) {
        setSyncError('OS sem cliente vinculado: selecione um cliente antes de salvar para sincronizar no Supabase.');
        return;
      }

      const orderPayload: any = {
        ...(isValidUUID(osObj.id) ? { id: osObj.id } : {}),
        os_number: osObj.os_number,
        public_tracking_token: osObj.public_tracking_token,
        client_id: dbClientId,
        warranty_term_id: isValidUUID(osObj.warranty_term_id) ? osObj.warranty_term_id : null,
        equipment_type: osObj.equipment_type,
        brand: osObj.brand,
        model: osObj.model,
        serial_imei: osObj.serial_imei,
        unlock_password: osObj.unlock_password,
        accessories_left: osObj.accessories_left,
        physical_condition_checklist: osObj.physical_condition_checklist,
        reported_defect: osObj.reported_defect,
        technical_report: osObj.technical_report,
        solution_applied: osObj.solution_applied,
        internal_observations: osObj.internal_observations,
        services_total: osObj.services_total,
        products_total: osObj.products_total,
        discount_type: osObj.discount_type,
        discount_value: osObj.discount_value,
        total_amount: osObj.total_amount,
        status: osObj.status,
        invoiced: osObj.invoiced,
        licenses: osObj.licenses || [],
        nfse_number: osObj.nfse_number || null,
        mp_payment_id: osObj.mp_payment_id,
        mp_payment_status: osObj.mp_payment_status,
        mp_payment_url: osObj.mp_payment_url,
        estimated_delivery_date: osObj.estimated_delivery_date || null,
        created_at: osObj.created_at,
        updated_at: new Date().toISOString(),
      };

      const { data: savedRow, error: osErr } = await clientSb
        .from('service_orders')
        .upsert(orderPayload, { onConflict: 'public_tracking_token' })
        .select('id')
        .maybeSingle();

      if (osErr) {
        setSyncError(`Erro ao salvar OS #${osObj.os_number} no Supabase: ${osErr.message}`);
        return;
      }

      const targetOsId = savedRow?.id || (isValidUUID(osObj.id) ? osObj.id : null);
      if (syncItems && targetOsId) {
        await clientSb.from('os_services').delete().eq('service_order_id', targetOsId);
        if (osObj.services && osObj.services.length > 0) {
          await clientSb.from('os_services').insert(
            osObj.services.map(s => ({
              service_order_id: targetOsId,
              service_id: isValidUUID(s.service_id) ? s.service_id : null,
              name: s.name,
              quantity: s.quantity,
              unit_price: s.unit_price,
              subtotal: s.subtotal,
            }))
          );
        }

        await clientSb.from('os_products').delete().eq('service_order_id', targetOsId);
        if (osObj.products && osObj.products.length > 0) {
          await clientSb.from('os_products').insert(
            osObj.products.filter(p => isValidUUID(p.product_id)).map(p => ({
              service_order_id: targetOsId,
              product_id: p.product_id,
              name: p.name,
              quantity: p.quantity,
              unit_price: p.unit_price,
              subtotal: p.subtotal,
              stock_deducted: p.stock_deducted,
            }))
          );
        }
      }
    } catch (err) {
      console.warn('Erro ao sincronizar OS no Supabase:', err);
    }
  };

  const addServiceOrder = (osData: Partial<ServiceOrder>): ServiceOrder => {
    const nextNumber = serviceOrders.length > 0 
      ? Math.max(...serviceOrders.map(o => o.os_number || 0)) + 1 
      : 1001;

    const newOrderId = generateUUID();
    const newOS: ServiceOrder = {
      id: newOrderId,
      os_number: nextNumber,
      os_type: osData.os_type || 'manutencao',
      digital_service_details: osData.digital_service_details,
      public_tracking_token: osData.public_tracking_token || generateSecureOSHash(),
      client_id: osData.client_id || '',
      technician_name: osData.technician_name || `${issuer.full_name} (CPF ${issuer.cpf})`,
      warranty_term_id: osData.warranty_term_id || warrantyTerms[0]?.id,
      status: osData.status || 'orcamento',
      entry_date: osData.entry_date || new Date().toISOString(),
      estimated_delivery_date: osData.estimated_delivery_date,
      equipment_type: osData.equipment_type || 'Notebook',
      brand: osData.brand || '',
      model: osData.model || '',
      serial_imei: osData.serial_imei || '',
      unlock_password: osData.unlock_password || '',
      accessories_left: osData.accessories_left || '',
      physical_condition_checklist: osData.physical_condition_checklist || {},
      reported_defect: osData.reported_defect || '',
      technical_report: osData.technical_report || '',
      solution_applied: osData.solution_applied || '',
      internal_observations: osData.internal_observations || '',
      services_total: osData.services_total || 0,
      products_total: osData.products_total || 0,
      licenses_total: osData.licenses_total || (osData.licenses ? osData.licenses.reduce((s, l) => s + l.unit_price, 0) : 0),
      discount_type: osData.discount_type || 'R$',
      discount_value: osData.discount_value || 0,
      total_amount: osData.total_amount || 0,
      invoiced: false,
      services: osData.services || [],
      products: osData.products || [],
      licenses: osData.licenses || [],
      attachments: osData.attachments || [],
      timeline: [
        {
          id: 'note-' + Date.now(),
          service_order_id: 'os-' + Date.now(),
          author_name: issuer.full_name,
          action: 'Abertura de OS',
          note: 'Ordem de Serviço criada com sucesso.',
          created_at: new Date().toISOString(),
        }
      ],
      created_at: new Date().toISOString(),
    };

    // Baixa de estoque automática se a OS for criada já em status aprovado/em_andamento/finalizado
    if (['aprovado', 'em_andamento', 'finalizado'].includes(newOS.status)) {
      newOS.products.forEach(prodItem => {
        adjustStock(prodItem.product_id, prodItem.quantity, 'saida', `Baixa de peça na OS #${newOS.os_number}`);
        prodItem.stock_deducted = true;
      });
    }

    // Vincula licenças digitais atribuídas a esta OS
    if (newOS.licenses && newOS.licenses.length > 0) {
      const client = clients.find(c => c.id === newOS.client_id);
      newOS.licenses.forEach(licItem => {
        if (licItem.license_id) {
          assignLicenseToOS(licItem.license_id, newOS.id, newOS.os_number, newOS.client_id, client?.name);
        }
      });
    }

    const updated = [newOS, ...serviceOrders];
    setServiceOrders(updated);
    localStorage.setItem(STORAGE_KEYS.OS, JSON.stringify(updated));

    // Sincroniza criação no Supabase se conectado
    withSupabase((clientSb) => syncOrderToSupabase(clientSb, newOS, true));

    return newOS;
  };

  const updateServiceOrder = (id: string, patch: Partial<ServiceOrder>) => {
    const existing = serviceOrders.find(o => o.id === id);
    if (!existing) return;

    // Regra de Estoque Automática:
    // Se cancelada, estorna peças que estavam deduzidas
    if (patch.status === 'cancelado' && existing.status !== 'cancelado') {
      existing.products.forEach(p => {
        if (p.stock_deducted) {
          adjustStock(p.product_id, p.quantity, 'entrada', `Estorno automático por cancelamento da OS #${existing.os_number}`);
          p.stock_deducted = false;
        }
      });
      // Libera licenças digitais vinculadas caso a OS seja cancelada
      (existing.licenses || []).forEach(l => {
        if (l.license_id) releaseLicenseFromOS(l.license_id);
      });
    }

    // Se as licenças da OS foram alteradas
    if (patch.licenses) {
      const newLicIds = new Set(patch.licenses.map(l => l.license_id).filter(Boolean));
      // Se alguma licença antiga foi removida da OS, libera de volta para o estoque
      (existing.licenses || []).forEach(oldLic => {
        if (oldLic.license_id && !newLicIds.has(oldLic.license_id)) {
          releaseLicenseFromOS(oldLic.license_id);
        }
      });
      // Vincula as novas licenças à OS
      const client = clients.find(c => c.id === (patch.client_id || existing.client_id));
      patch.licenses.forEach(newLic => {
        if (newLic.license_id) {
          assignLicenseToOS(newLic.license_id, existing.id, existing.os_number, existing.client_id, client?.name);
        }
      });
    }

    // Se mudou para status aprovado/em_andamento e tem peças não deduzidas
    if (patch.status && ['aprovado', 'em_andamento', 'finalizado'].includes(patch.status) && !['aprovado', 'em_andamento', 'finalizado'].includes(existing.status)) {
      existing.products.forEach(p => {
        if (!p.stock_deducted) {
          adjustStock(p.product_id, p.quantity, 'saida', `Baixa de peça na OS #${existing.os_number}`);
          p.stock_deducted = true;
        }
      });
    }

    // Atualiza timeline se houve mudança de status
    let newTimeline = patch.timeline || existing.timeline;
    if (patch.status && patch.status !== existing.status) {
      newTimeline = [
        ...newTimeline,
        {
          id: 'note-' + Date.now(),
          service_order_id: id,
          author_name: issuer.full_name,
          action: 'Mudança de Status',
          note: `Status alterado de "${existing.status}" para "${patch.status}".`,
          created_at: new Date().toISOString(),
        }
      ];
    }

    const updated = serviceOrders.map(o => o.id === id ? { ...o, ...patch, timeline: newTimeline } : o);
    setServiceOrders(updated);
    localStorage.setItem(STORAGE_KEYS.OS, JSON.stringify(updated));

    // Sincroniza atualização/upsert no Supabase se conectado
    withSupabase((clientSb) => {
      const mergedOS = { ...existing, ...patch, timeline: newTimeline };
      return syncOrderToSupabase(clientSb, mergedOS, Boolean(patch.services || patch.products));
    });
  };

  const deleteServiceOrder = (id: string) => {
    const existing = serviceOrders.find(o => o.id === id);
    if (existing) {
      existing.products.forEach(p => {
        if (p.stock_deducted) {
          adjustStock(p.product_id, p.quantity, 'entrada', `Estorno por exclusão da OS #${existing.os_number}`);
        }
      });
      // Libera licenças vinculadas à OS deletada
      if (existing.licenses && existing.licenses.length > 0) {
        existing.licenses.forEach(l => {
          if (l.license_id) releaseLicenseFromOS(l.license_id);
        });
      }
    }
    const updated = serviceOrders.filter(o => o.id !== id);
    setServiceOrders(updated);
    localStorage.setItem(STORAGE_KEYS.OS, JSON.stringify(updated));

    // Remove a OS também do Supabase para não voltar ao sincronizar
    withSupabase(async (clientSb) => {
      if (isValidUUID(id)) {
        await clientSb.from('service_orders').delete().eq('id', id);
      } else if (existing?.public_tracking_token) {
        await clientSb.from('service_orders').delete().eq('public_tracking_token', existing.public_tracking_token);
      } else if (existing?.os_number) {
        await clientSb.from('service_orders').delete().eq('os_number', existing.os_number);
      }
    });
  };

  // Faturamento em 1 Clique da OS
  const invoiceServiceOrder = (osId: string, paymentMethod: PaymentMethod, dueDate?: string) => {
    const os = serviceOrders.find(o => o.id === osId);
    if (!os) return;

    const client = clients.find(c => c.id === os.client_id);
    const today = new Date().toISOString().split('T')[0];

    // Cria lançamento financeiro como receita e persiste no Supabase + localStorage
    addTransaction({
      description: `Faturamento OS #${os.os_number} - ${os.equipment_type} ${os.brand} ${os.model} (${client?.name || 'Cliente'})`,
      type: 'receita',
      category: 'Ordem de Serviço',
      client_id: os.client_id,
      client_name: client?.name,
      service_order_id: os.id,
      os_number: os.os_number,
      amount: os.total_amount,
      discount: os.discount_value,
      paid_amount: os.total_amount,
      due_date: dueDate || today,
      payment_date: today,
      status: 'pago',
      payment_method: paymentMethod,
      notes: `Faturado automaticamente via OS #${os.os_number}. Emitente CPF: ${issuer.cpf}`,
    });

    // Marca OS como faturada
    updateServiceOrder(osId, { invoiced: true });
  };

  // Importa e hidrata OS vinda de um link público compartilhado em outro aparelho
  const importOSFromPublicLink = (os: ServiceOrder, clientData?: any) => {
    if (!os || !os.public_tracking_token) return;

    setServiceOrders(prev => {
      const exists = prev.some(
        o => o.public_tracking_token.toLowerCase() === os.public_tracking_token.toLowerCase() || o.id === os.id
      );
      if (exists) return prev;
      const updated = [os, ...prev];
      localStorage.setItem(STORAGE_KEYS.OS, JSON.stringify(updated));
      return updated;
    });

    if (clientData && clientData.id) {
      setClients(prev => {
        const clientExists = prev.some(c => c.id === clientData.id);
        if (clientExists) return prev;
        const updatedClients = [clientData, ...prev];
        localStorage.setItem(STORAGE_KEYS.CLIENTS, JSON.stringify(updatedClients));
        return updatedClients;
      });
    }
  };

  // Vendas PDV (Balcão)
  const [sales, setSales] = useState<Sale[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.SALES);
    return saved ? JSON.parse(saved) : initialSales;
  });

  const createSale = (saleData: Omit<Sale, 'id' | 'sale_number' | 'created_at'>): Sale => {
    const nextNumber = sales.length > 0
      ? Math.max(...sales.map(s => s.sale_number || 0)) + 1
      : 501;

    const newSale: Sale = {
      ...saleData,
      id: 'sale-' + Date.now(),
      sale_number: nextNumber,
      created_at: new Date().toISOString(),
    };

    // Baixa imediata de estoque para todos os itens da venda
    newSale.items.forEach(item => {
      adjustStock(item.product_id, item.quantity, 'saida', `Baixa automática por Venda Balcão #${newSale.sale_number}`);
    });

    // Cria lançamento financeiro automático
    const today = new Date().toISOString().split('T')[0];
    const newTx: FinancialTransaction = {
      id: 'fin-' + Date.now(),
      description: `Venda Balcão PDV #${newSale.sale_number} - ${newSale.client_name || 'Consumidor'}`,
      type: 'receita',
      category: 'Venda Balcão',
      client_id: newSale.client_id,
      client_name: newSale.client_name,
      sale_id: newSale.id,
      amount: newSale.total_amount,
      discount: newSale.discount,
      paid_amount: newSale.total_amount,
      due_date: today,
      payment_date: today,
      status: 'pago',
      payment_method: newSale.payment_method,
      notes: `Venda direta de peças/acessórios. Emitente CPF: ${issuer.cpf}`,
      created_at: new Date().toISOString(),
    };

    const newFinance = [newTx, ...transactions];
    setTransactions(newFinance);
    localStorage.setItem(STORAGE_KEYS.FINANCE, JSON.stringify(newFinance));

    const updatedSales = [newSale, ...sales];
    setSales(updatedSales);
    localStorage.setItem(STORAGE_KEYS.SALES, JSON.stringify(updatedSales));
    return newSale;
  };

  // Financeiro (Contas a Pagar e Receber)
  const [transactions, setTransactions] = useState<FinancialTransaction[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.FINANCE);
    return saved ? JSON.parse(saved) : initialFinancialTransactions;
  });

  const toSupabaseTransaction = (tx: FinancialTransaction) => {
    const { client_name, os_number, client_id, service_order_id, sale_id, ...rest } = tx;
    return {
      ...rest,
      client_id: isValidUUID(client_id) ? client_id : null,
      service_order_id: isValidUUID(service_order_id) ? service_order_id : null,
      sale_id: isValidUUID(sale_id) ? sale_id : null,
    };
  };

  const addTransaction = (tx: Omit<FinancialTransaction, 'id' | 'created_at'>): FinancialTransaction => {
    const newTx: FinancialTransaction = {
      ...tx,
      id: generateUUID(),
      created_at: new Date().toISOString(),
    };
    const updated = [newTx, ...transactions];
    setTransactions(updated);
    localStorage.setItem(STORAGE_KEYS.FINANCE, JSON.stringify(updated));
    withSupabase((client) => client.from('financial_transactions').upsert(toSupabaseTransaction(newTx)));
    return newTx;
  };

  const updateTransaction = (id: string, patch: Partial<FinancialTransaction>) => {
    const updated = transactions.map(t => t.id === id ? { ...t, ...patch } : t);
    setTransactions(updated);
    localStorage.setItem(STORAGE_KEYS.FINANCE, JSON.stringify(updated));
    if (isValidUUID(id)) {
      const { client_name, os_number, ...dbPatch } = patch;
      withSupabase((client) => client.from('financial_transactions').update(dbPatch).eq('id', id));
    }
  };

  const markTransactionAsPaid = (id: string, paymentDate?: string, paymentMethod?: PaymentMethod) => {
    const today = new Date().toISOString().split('T')[0];
    const tx = transactions.find(t => t.id === id);
    if (!tx) return;

    updateTransaction(id, {
      status: 'pago',
      paid_amount: tx.amount,
      payment_date: paymentDate || today,
      ...(paymentMethod ? { payment_method: paymentMethod } : {})
    });
  };

  const deleteTransaction = (id: string) => {
    const updated = transactions.filter(t => t.id !== id);
    setTransactions(updated);
    localStorage.setItem(STORAGE_KEYS.FINANCE, JSON.stringify(updated));
    if (isValidUUID(id)) {
      withSupabase((client) => client.from('financial_transactions').delete().eq('id', id));
    }
  };

  // 7. Usuários e Equipe Técnica (Módulo Map-OS)
  const [users, setUsers] = useState<UserProfile[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.USERS);
    return saved ? JSON.parse(saved) : initialUsers;
  });

  const addUser = (userData: Omit<UserProfile, 'id' | 'created_at'>): UserProfile => {
    const newUser: UserProfile = {
      ...userData,
      id: 'usr-' + Date.now(),
      created_at: new Date().toISOString(),
    };
    setUsers(prev => {
      const updated = [...prev, newUser];
      localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(updated));
      return updated;
    });
    addAuditLog('Usuários', 'CADASTRO', `Técnico/Usuário cadastrado: ${newUser.name} (${newUser.role})`);
    return newUser;
  };

  const updateUser = (id: string, userData: Partial<UserProfile>) => {
    setUsers(prev => {
      const updated = prev.map(u => u.id === id ? { ...u, ...userData } : u);
      localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(updated));
      return updated;
    });
    if (isValidUUID(id)) {
      withSupabase((client) =>
        client
          .from('user_profiles')
          .update({
            ...(userData.name !== undefined ? { name: userData.name } : {}),
            ...(userData.phone !== undefined ? { phone: userData.phone } : {}),
            ...(userData.active !== undefined ? { active: userData.active } : {}),
            updated_at: new Date().toISOString(),
          })
          .eq('id', id)
      );
    }
    addAuditLog('Usuários', 'EDIÇÃO', `Dados do técnico/usuário atualizados: ID ${id}`);
  };

  const deleteUser = (id: string) => {
    setUsers(prev => {
      const target = prev.find(u => u.id === id);
      const updated = prev.filter(u => u.id !== id);
      localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(updated));
      if (target) {
        addAuditLog('Usuários', 'EXCLUSÃO', `Usuário removido da equipe: ${target.name}`);
      }
      return updated;
    });
  };

  // 8. Auditoria e Logs do Sistema (Módulo Map-OS)
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.AUDIT);
    return saved ? JSON.parse(saved) : initialAuditLogs;
  });

  const addAuditLog = (module: string, action: string, details: string, userName?: string) => {
    const newLog: AuditLog = {
      id: 'log-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      user_name: userName || currentUser?.name || issuer.full_name,
      module,
      action,
      details,
      ip_address: '192.168.1.' + (100 + Math.floor(Math.random() * 50)),
      created_at: new Date().toISOString(),
    };
    setAuditLogs(prev => {
      const updated = [newLog, ...prev.slice(0, 199)];
      localStorage.setItem(STORAGE_KEYS.AUDIT, JSON.stringify(updated));
      return updated;
    });
  };

  // Configurações Mercado Pago Checkout Pro
  const [mercadoPago, setMercadoPago] = useState<MercadoPagoSettings>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.MERCADOPAGO);
    return saved ? JSON.parse(saved) : initialMercadoPagoSettings;
  });

  const updateMercadoPagoSettings = (data: Partial<MercadoPagoSettings>) => {
    setMercadoPago(prev => {
      const updated = { ...prev, ...data };
      localStorage.setItem(STORAGE_KEYS.MERCADOPAGO, JSON.stringify(updated));
      return updated;
    });
  };

  const generateOSMercadoPagoLink = async (osId: string) => {
    const os = serviceOrders.find(o => o.id === osId || o.public_tracking_token === osId);
    if (!os) return { success: false, error: 'Ordem de serviço não encontrada.' };
    const client = clients.find(c => c.id === os.client_id) || (os as any).client;

    const result = await createMercadoPagoPreference(os, client, mercadoPago);
    if (result.success && result.paymentUrl) {
      updateServiceOrder(os.id, {
        mp_preference_id: result.preferenceId,
        mp_payment_url: result.paymentUrl,
        mp_payment_status: 'pending',
      });
      addAuditLog('Mercado Pago', 'Gerar Link', `Link Checkout Pro gerado para OS #${os.os_number} (R$ ${os.total_amount.toFixed(2)})`);

      // Sincroniza silenciosamente com Supabase se conectado
      try {
        const clientSb = getSupabaseClient(supabaseConfig.url, supabaseConfig.anonKey);
        if (clientSb) {
          clientSb.from('service_orders')
            .update({
              mp_preference_id: result.preferenceId,
              mp_payment_url: result.paymentUrl,
              mp_payment_status: 'pending',
              updated_at: new Date().toISOString(),
            })
            .or(`id.eq.${os.id},public_tracking_token.eq.${os.public_tracking_token}`)
            .then(() => {}, () => {});
        }
      } catch (e) {}

      return {
        success: true,
        paymentUrl: result.paymentUrl,
        preferenceId: result.preferenceId,
        isSimulated: result.isSimulated,
      };
    }
    return { success: false, error: result.error || 'Erro ao gerar preferência no Mercado Pago.' };
  };

  const confirmMercadoPagoPayment = (osId: string, paymentId?: string, paymentMethod: PaymentMethod = 'pix') => {
    const os = serviceOrders.find(o => o.id === osId || o.public_tracking_token === osId);
    if (!os) return;

    const pid = paymentId || `mp_pay_${Date.now()}`;
    const client = clients.find(c => c.id === os.client_id) || (os as any).client;
    const today = new Date().toISOString().split('T')[0];

    // Atualiza status da OS para Finalizado, Faturada e Aprovada
    updateServiceOrder(os.id, {
      status: 'finalizado',
      invoiced: true,
      mp_payment_id: pid,
      mp_payment_status: 'approved',
    });

    // Se ainda não houver lançamento no financeiro para esta OS, cria lançamento como pago
    const existingTx = transactions.find(t => t.service_order_id === os.id);
    if (!existingTx) {
      const newTx: FinancialTransaction = {
        id: 'fin-mp-' + Date.now(),
        description: `Recebimento Fatura OS #${os.os_number} - ${client?.name || 'Cliente'} (ID MP: ${pid})`,
        type: 'receita',
        category: 'Mercado Pago Checkout Pro',
        client_id: os.client_id,
        client_name: client?.name,
        service_order_id: os.id,
        os_number: os.os_number,
        amount: os.total_amount,
        discount: os.discount_value,
        paid_amount: os.total_amount,
        due_date: today,
        payment_date: today,
        status: 'pago',
        payment_method: paymentMethod,
        notes: `Pagamento aprovado via Mercado Pago Checkout Pro. ID Transação: ${pid}`,
        created_at: new Date().toISOString(),
      };
      setTransactions(prev => {
        const next = [newTx, ...prev];
        localStorage.setItem(STORAGE_KEYS.FINANCE, JSON.stringify(next));
        return next;
      });
    } else {
      markTransactionAsPaid(existingTx.id, today, paymentMethod);
    }

    addAuditLog('Mercado Pago', 'Pagamento Aprovado', `Pagamento da OS #${os.os_number} aprovado via Mercado Pago (${paymentMethod.toUpperCase()}). Transação: ${pid}`);

    // Sincroniza silenciosamente com Supabase se conectado
    try {
      const clientSb = getSupabaseClient(supabaseConfig.url, supabaseConfig.anonKey);
      if (clientSb) {
        clientSb.from('service_orders')
          .update({
            status: 'finalizado',
            invoiced: true,
            mp_payment_id: pid,
            mp_payment_status: 'approved',
            updated_at: new Date().toISOString(),
          })
          .or(`id.eq.${os.id},public_tracking_token.eq.${os.public_tracking_token}`)
          .then(() => {}, () => {});
      }
    } catch (e) {}
  };

  const resetAllData = () => {
    localStorage.clear();
    setIssuer(initialIssuerSettings);
    setClients(initialClients);
    setProducts(initialProducts);
    setLicenses(initialDigitalLicenses);
    setServices(initialServices);
    setWarrantyTerms(initialWarrantyTerms);
    setServiceOrders(initialServiceOrders);
    setTransactions(initialFinancialTransactions);
    setSales(initialSales);
    setStockMovements([]);
    setMercadoPago(initialMercadoPagoSettings);
    window.location.reload();
  };

  return (
    <AppStoreContext.Provider
      value={{
        issuer,
        updateIssuer,
        clients,
        addClient,
        updateClient,
        deleteClient,
        products,
        addProduct,
        updateProduct,
        deleteProduct,
        adjustStock,
        stockMovements,
        licenses,
        addLicense,
        updateLicense,
        deleteLicense,
        assignLicenseToOS,
        releaseLicenseFromOS,
        services,
        addService,
        updateService,
        deleteService,
        warrantyTerms,
        addWarrantyTerm,
        updateWarrantyTerm,
        serviceOrders,
        addServiceOrder,
        updateServiceOrder,
        deleteServiceOrder,
        invoiceServiceOrder,
        importOSFromPublicLink,
        sales,
        createSale,
        transactions,
        addTransaction,
        updateTransaction,
        markTransactionAsPaid,
        deleteTransaction,
        users,
        addUser,
        updateUser,
        deleteUser,
        auditLogs,
        addAuditLog,
        darkMode,
        toggleDarkMode,
        supabaseConfig,
        updateSupabaseConfig,
        setupCompleted,
        setSetupCompleted,
        isInitializing,
        isSyncing,
        lastSyncAt,
        syncError,
        supabaseSessionActive,
        syncFromSupabase,
        isAuthenticated,
        currentUser,
        sessionNotice,
        clearSessionNotice,
        login,
        logout,
        requestPasswordReset,
        saveSetupToSupabase,
        resetAllData,
        mercadoPago,
        updateMercadoPagoSettings,
        generateOSMercadoPagoLink,
        confirmMercadoPagoPayment,
      }}
    >
      {children}
    </AppStoreContext.Provider>
  );
};

export const useAppStore = () => {
  const ctx = useContext(AppStoreContext);
  if (!ctx) throw new Error('useAppStore must be used within AppStoreProvider');
  return ctx;
};
