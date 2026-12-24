import React, { useEffect, useMemo, useState } from 'react';
import { useAppStore } from '../../lib/store';
import {
  Sun,
  Moon,
  PlusCircle,
  UserCheck,
  Search,
  LogOut,
  Menu,
  RefreshCw,
  Command,
  ArrowRight,
  Wrench,
  LayoutDashboard,
  ShoppingCart,
  Users,
  Package,
  DollarSign,
  BarChart3,
  KeyRound,
  MessageSquare,
  Tv,
  CreditCard,
  ShieldCheck,
  Database,
  Settings,
  X
} from 'lucide-react';

interface HeaderProps {
  onNewOS: () => void;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  searchTerm: string;
  setSearchTerm: (s: string) => void;
  onToggleMobileMenu?: () => void;
}

const QUICK_ROUTES = [
  { id: 'dashboard', label: 'Painel Geral', group: 'Operação', icon: LayoutDashboard },
  { id: 'os', label: 'Ordens de Serviço', group: 'Operação', icon: Wrench },
  { id: 'pos', label: 'Venda Rápida (PDV)', group: 'Operação', icon: ShoppingCart },
  { id: 'clients', label: 'Clientes & Fornecedores', group: 'Cadastros', icon: Users },
  { id: 'products', label: 'Peças & Estoque', group: 'Cadastros', icon: Package },
  { id: 'licenses', label: 'Licenças Digitais', group: 'Cadastros', icon: KeyRound },
  { id: 'financial', label: 'Financeiro & Recibos', group: 'Financeiro', icon: DollarSign },
  { id: 'reports', label: 'Relatórios & Lucro', group: 'Financeiro', icon: BarChart3 },
  { id: 'mercadopago', label: 'Mercado Pago', group: 'Canais', icon: CreditCard },
  { id: 'iptv', label: 'Painel IPTV / P2P', group: 'Canais', icon: Tv },
  { id: 'whatsapp', label: 'WhatsApp (OpenWA)', group: 'Canais', icon: MessageSquare },
  { id: 'warranty', label: 'Termos de Garantia', group: 'Sistema', icon: ShieldCheck },
  { id: 'issuer', label: 'Emitente (CPF)', group: 'Sistema', icon: UserCheck },
  { id: 'database', label: 'SQL Supabase & API', group: 'Sistema', icon: Database },
  { id: 'setup', label: 'Instalação / Setup', group: 'Sistema', icon: Settings },
];

export const Header: React.FC<HeaderProps> = ({
  onNewOS,
  setActiveTab,
  searchTerm,
  setSearchTerm,
  onToggleMobileMenu
}) => {
  const {
    darkMode,
    toggleDarkMode,
    issuer,
    currentUser,
    supabaseConfig,
    logout,
    isSyncing,
    lastSyncAt,
    syncError,
    supabaseSessionActive,
    syncFromSupabase,
    serviceOrders,
    clients
  } = useAppStore();

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const lastSyncLabel = lastSyncAt
    ? new Date(lastSyncAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : null;

  const isHealthySync = !syncError && supabaseSessionActive;

  const filteredRoutes = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    if (!q) return QUICK_ROUTES.slice(0, 8);
    return QUICK_ROUTES.filter(
      (r) => r.label.toLowerCase().includes(q) || r.group.toLowerCase().includes(q)
    );
  }, [paletteQuery]);

  const filteredOS = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    if (!q) return [];
    return serviceOrders
      .filter((os) => {
        const clientName = clients.find((c) => c.id === os.client_id)?.name?.toLowerCase() || '';
        return (
          String(os.os_number).toLowerCase().includes(q) ||
          clientName.includes(q) ||
          (os.equipment_type || '').toLowerCase().includes(q) ||
          (os.brand || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 5);
  }, [paletteQuery, serviceOrders, clients]);

  return (
    <>
      <header className="sticky top-0 z-30 h-14 flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md px-3 sm:px-5 transition-colors no-print">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            onClick={onToggleMobileMenu}
            className="p-1.5 -ml-1 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 md:hidden"
            title="Abrir Menu"
            aria-label="Abrir Menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-orange-500 to-amber-600 flex items-center justify-center text-white shadow-sm shadow-orange-500/20 font-bold text-xs tracking-tight shrink-0">
              FM
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="font-semibold text-slate-900 dark:text-white leading-none text-sm truncate max-w-[140px] sm:max-w-none">
                  {issuer.trade_name || 'FM Tech'}
                </h1>
                <span className="text-[9px] uppercase font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shrink-0">
                  PF
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 hidden sm:flex items-center gap-1.5 truncate">
                <span className="truncate font-medium text-slate-600 dark:text-slate-300">
                  {currentUser?.name || issuer.full_name}
                </span>
                <span className="text-slate-300 dark:text-slate-600">•</span>
                <span className="font-mono tabular-nums text-[10px]">{issuer.cpf}</span>
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Busca + Atalho Ctrl+K */}
          <div className="relative hidden md:flex items-center w-64 lg:w-72">
            <Search className="w-3.5 h-3.5 absolute left-3 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Buscar OS, cliente, serial..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-8 pr-14 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500 transition-all"
            />
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              title="Abrir navegação rápida (Ctrl+K)"
              className="absolute right-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-mono text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
            >
              <Command className="w-2.5 h-2.5" />
              <span>K</span>
            </button>
          </div>

          {/* Botão Nova OS */}
          <button
            onClick={onNewOS}
            className="flex items-center gap-1.5 bg-orange-600 hover:bg-orange-700 active:scale-[0.98] text-white px-3 py-1.5 rounded-lg text-xs font-semibold shadow-sm shadow-orange-600/20 transition-all"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Nova OS</span>
          </button>

          {/* Status Unificado Supabase & Sincronização */}
          <button
            onClick={() => syncFromSupabase()}
            disabled={isSyncing}
            title={
              syncError
                ? syncError
                : lastSyncLabel
                  ? `Supabase ${supabaseConfig.connected ? 'Conectado' : 'Pronto'} • Última sincronização às ${lastSyncLabel}`
                  : 'Sincronizar dados com o Supabase'
            }
            className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors disabled:opacity-60 ${
              isHealthySync
                ? 'border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                : 'border-amber-300/80 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100/80'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isSyncing
                  ? 'bg-blue-500 animate-ping'
                  : isHealthySync
                    ? 'bg-emerald-500'
                    : 'bg-amber-500'
              }`}
            />
            <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin text-blue-500' : 'text-slate-400'}`} />
            <span className="hidden lg:inline">
              {isSyncing ? 'Sincronizando' : isHealthySync ? 'Sincronizado' : 'Local'}
            </span>
            {lastSyncLabel && !isSyncing && isHealthySync && (
              <span className="hidden xl:inline text-[10px] text-slate-400 font-mono tabular-nums">
                {lastSyncLabel}
              </span>
            )}
          </button>

          {/* Emitente */}
          <button
            onClick={() => setActiveTab('issuer')}
            title="Configuração do Emitente PF (CPF)"
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <UserCheck className="w-4 h-4" />
          </button>

          {/* Toggle Dark Mode */}
          <button
            onClick={toggleDarkMode}
            title={darkMode ? 'Mudar para modo claro' : 'Mudar para modo escuro'}
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* Logout */}
          <button
            onClick={logout}
            title="Encerrar Sessão / Sair do FM Tech"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 border border-slate-200/80 dark:border-slate-800 hover:border-rose-200 dark:hover:border-rose-900/50 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sair</span>
          </button>
        </div>
      </header>

      {/* Paleta de Comandos Rápida (Ctrl+K) */}
      {paletteOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 no-print">
          <div
            onClick={() => setPaletteOpen(false)}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"
          />
          <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden z-10">
            <div className="flex items-center gap-2.5 px-3.5 py-3 border-b border-slate-200 dark:border-slate-800">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                autoFocus
                placeholder="Ir para módulo ou buscar OS por número / cliente..."
                value={paletteQuery}
                onChange={(e) => setPaletteQuery(e.target.value)}
                className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
              />
              <button
                onClick={() => setPaletteOpen(false)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto p-2 space-y-3">
              <div>
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Módulos
                </div>
                <div className="space-y-0.5">
                  {filteredRoutes.map((route) => {
                    const Icon = route.icon;
                    return (
                      <button
                        key={route.id}
                        onClick={() => {
                          setActiveTab(route.id);
                          setPaletteOpen(false);
                          setPaletteQuery('');
                        }}
                        className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs text-slate-700 dark:text-slate-200 hover:bg-orange-500/10 hover:text-orange-600 dark:hover:text-orange-300 transition-colors"
                      >
                        <div className="flex items-center gap-2.5">
                          <Icon className="w-4 h-4 text-slate-400" />
                          <span className="font-medium">{route.label}</span>
                        </div>
                        <span className="text-[10px] text-slate-400">{route.group}</span>
                      </button>
                    );
                  })}
                  {filteredRoutes.length === 0 && (
                    <p className="px-2.5 py-2 text-xs text-slate-400">Nenhum módulo encontrado.</p>
                  )}
                </div>
              </div>

              {filteredOS.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Ordens de Serviço
                  </div>
                  <div className="space-y-0.5">
                    {filteredOS.map((os) => {
                      const client = clients.find((c) => c.id === os.client_id);
                      return (
                        <button
                          key={os.id}
                          onClick={() => {
                            setSearchTerm(String(os.os_number));
                            setActiveTab('os');
                            setPaletteOpen(false);
                            setPaletteQuery('');
                          }}
                          className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono font-semibold text-orange-600 dark:text-orange-400">
                              #{os.os_number}
                            </span>
                            <span className="truncate">
                              {os.equipment_type} {os.brand} — {client?.name || 'Cliente'}
                            </span>
                          </div>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
