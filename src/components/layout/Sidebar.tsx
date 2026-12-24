import React, { useState } from 'react';
import { useAppStore } from '../../lib/store';
import {
  LayoutDashboard,
  Wrench,
  ExternalLink,
  ShoppingCart,
  Users,
  Package,
  ClipboardList,
  DollarSign,
  BarChart3,
  ShieldCheck,
  UserCheck,
  Database,
  AlertTriangle,
  UserCog,
  FileClock,
  Settings,
  LogOut,
  KeyRound,
  CreditCard,
  Tv,
  MessageSquare,
  X,
  PanelLeftClose,
  PanelLeftOpen
} from 'lucide-react';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  isOpenMobile?: boolean;
  onCloseMobile?: () => void;
}

interface MenuItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  sub?: string;
  badge?: number | null;
  badgeColor?: string;
  alertIcon?: boolean;
  highlight?: boolean;
}

interface MenuGroup {
  title: string;
  items: MenuItem[];
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  isOpenMobile = false,
  onCloseMobile
}) => {
  const { products, serviceOrders, licenses, logout, issuer, currentUser } = useAppStore();

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    return localStorage.getItem('fmtech_sidebar_collapsed') === 'true';
  });

  const toggleCollapse = () => {
    const next = !collapsed;
    setCollapsed(next);
    localStorage.setItem('fmtech_sidebar_collapsed', String(next));
  };

  // Quantidade de produtos com estoque baixo
  const lowStockCount = products.filter(p => p.current_stock <= p.min_stock).length;
  // Quantidade de licenças digitais disponíveis
  const availableLicensesCount = licenses ? licenses.filter(l => l.status === 'disponivel').length : 0;
  // Quantidade de OS abertas/em andamento
  const openOSCount = serviceOrders.filter(o => !['finalizado', 'entregue', 'cancelado'].includes(o.status)).length;

  const isAdmin = !currentUser || currentUser.role?.toLowerCase() === 'admin' || currentUser.role?.toLowerCase() === 'administrador';
  const adminOnlyTabs = new Set(['users', 'audit', 'issuer', 'database', 'setup', 'mercadopago']);

  const menuGroups: MenuGroup[] = [
    {
      title: 'Operação',
      items: [
        { id: 'dashboard', label: 'Painel Geral', icon: LayoutDashboard },
        { id: 'os', label: 'Ordens de Serviço', icon: Wrench, badge: openOSCount > 0 ? openOSCount : null, badgeColor: 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/20' },
        { id: 'pos', label: 'Venda Rápida (PDV)', icon: ShoppingCart },
        { id: 'portal', label: 'Portal do Cliente', icon: ExternalLink, sub: 'Consulta Pública' },
      ]
    },
    {
      title: 'Cadastros & Estoque',
      items: [
        { id: 'clients', label: 'Clientes & Fornec.', icon: Users },
        { id: 'products', label: 'Peças & Estoque', icon: Package, badge: lowStockCount > 0 ? lowStockCount : null, badgeColor: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/20', alertIcon: lowStockCount > 0 },
        { id: 'licenses', label: 'Licenças Digitais', icon: KeyRound, badge: availableLicensesCount > 0 ? availableLicensesCount : null, badgeColor: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20' },
        { id: 'services', label: 'Catálogo de Serviços', icon: ClipboardList },
      ]
    },
    {
      title: 'Financeiro & Canais',
      items: [
        { id: 'financial', label: 'Financeiro & Recibos', icon: DollarSign },
        { id: 'reports', label: 'Relatórios & Lucro', icon: BarChart3 },
        { id: 'mercadopago', label: 'Mercado Pago', icon: CreditCard, sub: 'Checkout Pro & Pix' },
        { id: 'iptv', label: 'Painel IPTV / P2P', icon: Tv, sub: 'WManage / WWPanel' },
        { id: 'whatsapp', label: 'WhatsApp (OpenWA)', icon: MessageSquare, sub: 'Disparos & QR Code' },
      ]
    },
    {
      title: 'Sistema & Segurança',
      items: [
        { id: 'warranty', label: 'Termos de Garantia', icon: ShieldCheck },
        { id: 'users', label: 'Usuários & Técnicos', icon: UserCog, sub: 'Equipe Map-OS' },
        { id: 'audit', label: 'Auditoria & Logs', icon: FileClock, sub: 'Segurança' },
        { id: 'issuer', label: 'Emitente (CPF)', icon: UserCheck, highlight: true },
        { id: 'database', label: 'SQL Supabase & API', icon: Database },
        { id: 'setup', label: 'Instalação / Setup', icon: Settings, sub: 'Supabase & Admin' },
      ]
    }
  ];

  const renderContent = (isMobile: boolean = false) => {
    const isRail = !isMobile && collapsed;

    return (
      <>
        <div className={`p-2.5 space-y-4 overflow-y-auto flex-1 ${isRail ? 'px-2' : ''}`}>
          {isMobile && (
            <div className="flex items-center justify-between pb-3 px-2 border-b border-slate-200 dark:border-slate-800 mb-2">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-orange-500 to-amber-600 flex items-center justify-center text-white font-bold text-xs shadow-sm">
                  FM
                </div>
                <span className="font-bold text-slate-900 dark:text-white text-sm tracking-tight">
                  {issuer.trade_name || 'FM Tech'}
                </span>
              </div>
              <button
                onClick={onCloseMobile}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {!isMobile && (
            <div className={`flex items-center ${isRail ? 'justify-center' : 'justify-between px-2'} pt-0.5`}>
              {!isRail && (
                <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 dark:text-slate-500">
                  Navegação
                </span>
              )}
              <button
                onClick={toggleCollapse}
                title={isRail ? 'Expandir menu lateral' : 'Recolher menu lateral'}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors"
              >
                {isRail ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
              </button>
            </div>
          )}

          {menuGroups.map((group) => {
            const visibleItems = group.items.filter(item => isAdmin || !adminOnlyTabs.has(item.id));
            if (visibleItems.length === 0) return null;

            return (
              <div key={group.title} className="space-y-0.5">
                {!isRail ? (
                  <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    {group.title}
                  </div>
                ) : (
                  <div className="mx-2 my-1.5 border-t border-slate-200/70 dark:border-slate-800/80" />
                )}

                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;

                  return (
                    <button
                      key={item.id}
                      title={isRail ? item.label : undefined}
                      onClick={() => {
                        setActiveTab(item.id);
                        if (isMobile) onCloseMobile?.();
                      }}
                      className={`relative w-full flex items-center ${isRail ? 'justify-center px-2 py-2.5' : 'justify-between px-2.5 py-2'} rounded-lg text-[13px] transition-colors group ${
                        isActive
                          ? 'bg-orange-500/10 dark:bg-orange-500/15 text-orange-700 dark:text-orange-300 font-semibold'
                          : 'text-slate-600 dark:text-slate-400 font-medium hover:bg-slate-100/80 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {isActive && !isRail && (
                        <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-orange-500" />
                      )}

                      <div className={`flex items-center ${isRail ? '' : 'gap-2.5 min-w-0'}`}>
                        <Icon
                          className={`w-4 h-4 shrink-0 transition-colors ${
                            isActive
                              ? 'text-orange-600 dark:text-orange-400'
                              : 'text-slate-400 dark:text-slate-500 group-hover:text-slate-600 dark:group-hover:text-slate-300'
                          }`}
                        />
                        {!isRail && (
                          <div className="text-left min-w-0">
                            <span className="block truncate leading-snug">{item.label}</span>
                            {item.sub && (
                              <p className="text-[10px] text-slate-400 dark:text-slate-500 font-normal leading-tight truncate">
                                {item.sub}
                              </p>
                            )}
                          </div>
                        )}
                      </div>

                      {!isRail && (
                        <div className="flex items-center gap-1 shrink-0">
                          {item.alertIcon && (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                          )}
                          {item.badge !== null && item.badge !== undefined && (
                            <span className={`tabular-nums text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${item.badgeColor || 'bg-slate-200 text-slate-700'}`}>
                              {item.badge}
                            </span>
                          )}
                          {item.highlight && !isActive && (
                            <span className="text-[9px] bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20 px-1.5 py-0.5 rounded font-semibold uppercase">
                              PF
                            </span>
                          )}
                        </div>
                      )}

                      {isRail && item.badge !== null && item.badge !== undefined && (
                        <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-orange-500" />
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>

        <div className="p-2.5 border-t border-slate-200/80 dark:border-slate-800/80 text-[11px] text-slate-500 dark:text-slate-400 space-y-2">
          {currentUser && !isRail && (
            <div className="bg-slate-50 dark:bg-slate-800/40 p-2.5 rounded-lg border border-slate-200/80 dark:border-slate-800 space-y-0.5">
              <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center justify-between gap-2">
                <span className="truncate text-xs">{currentUser.name}</span>
                <span className="text-[9px] uppercase font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 rounded shrink-0">
                  {currentUser.role}
                </span>
              </div>
              <p className="text-[10px] text-slate-400 truncate">{currentUser.email}</p>
            </div>
          )}

          <button
            onClick={logout}
            title={isRail ? 'Sair da Conta' : undefined}
            className={`w-full flex items-center justify-center gap-1.5 py-2 ${isRail ? 'px-2' : 'px-3'} rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 border border-slate-200/80 dark:border-slate-800 hover:border-rose-200 dark:hover:border-rose-900/50 transition-colors`}
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            {!isRail && <span>Sair da Conta</span>}
          </button>
        </div>
      </>
    );
  };

  return (
    <>
      {/* Versão Desktop: Barra Fixa Lateral */}
      <aside
        className={`${
          collapsed ? 'w-[68px]' : 'w-64'
        } flex-shrink-0 border-r border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900 hidden md:flex flex-col justify-between no-print select-none transition-[width] duration-200 ease-out`}
      >
        {renderContent(false)}
      </aside>

      {/* Versão Mobile: Drawer / Gaveta Deslizante com Backdrop */}
      {isOpenMobile && (
        <div className="fixed inset-0 z-50 md:hidden flex no-print">
          <div
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
          />
          <div className="relative w-72 max-w-[85vw] bg-white dark:bg-slate-900 shadow-2xl flex flex-col justify-between z-10 animate-in slide-in-from-left duration-200">
            {renderContent(true)}
          </div>
        </div>
      )}
    </>
  );
};
