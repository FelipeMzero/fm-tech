import React from 'react';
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
  X
} from 'lucide-react';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  isOpenMobile?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  isOpenMobile = false,
  onCloseMobile
}) => {
  const { products, serviceOrders, licenses, logout, issuer, currentUser } = useAppStore();

  // Quantidade de produtos com estoque baixo
  const lowStockCount = products.filter(p => p.current_stock <= p.min_stock).length;
  // Quantidade de licenças digitais disponíveis
  const availableLicensesCount = licenses ? licenses.filter(l => l.status === 'disponivel').length : 0;
  // Quantidade de OS abertas/em andamento
  const openOSCount = serviceOrders.filter(o => !['finalizado', 'entregue', 'cancelado'].includes(o.status)).length;

  const isAdmin = !currentUser || currentUser.role?.toLowerCase() === 'admin' || currentUser.role?.toLowerCase() === 'administrador';
  const adminOnlyTabs = new Set(['users', 'audit', 'issuer', 'database', 'setup', 'mercadopago']);

  const menuItems = [
    { id: 'dashboard', label: 'Painel Geral', icon: LayoutDashboard },
    { id: 'os', label: 'Ordens de Serviço', icon: Wrench, badge: openOSCount > 0 ? openOSCount : null, badgeColor: 'bg-blue-600 text-white' },
    { id: 'portal', label: 'Portal do Cliente', icon: ExternalLink, sub: 'Consulta Pública' },
    { id: 'pos', label: 'Venda Rápida (PDV)', icon: ShoppingCart },
    { id: 'clients', label: 'Clientes & Fornec.', icon: Users },
    { id: 'products', label: 'Peças & Estoque', icon: Package, badge: lowStockCount > 0 ? lowStockCount : null, badgeColor: 'bg-amber-500 text-white', alertIcon: lowStockCount > 0 },
    { id: 'licenses', label: 'Licenças Digitais', icon: KeyRound, badge: availableLicensesCount > 0 ? availableLicensesCount : null, badgeColor: 'bg-emerald-600 text-white' },
    { id: 'iptv', label: 'Painel IPTV / P2P', icon: Tv, sub: 'WManage / WWPanel' },
    { id: 'whatsapp', label: 'WhatsApp (OpenWA)', icon: MessageSquare, sub: 'Disparos & QR Code' },
    { id: 'services', label: 'Catálogo de Serviços', icon: ClipboardList },
    { id: 'financial', label: 'Financeiro & Recibos', icon: DollarSign },
    { id: 'mercadopago', label: 'Mercado Pago', icon: CreditCard, sub: 'Checkout Pro & Pix' },
    { id: 'reports', label: 'Relatórios & Lucro', icon: BarChart3 },
    { id: 'warranty', label: 'Termos de Garantia', icon: ShieldCheck },
    { id: 'users', label: 'Usuários & Técnicos', icon: UserCog, sub: 'Equipe Map-OS' },
    { id: 'audit', label: 'Auditoria & Logs', icon: FileClock, sub: 'Segurança' },
    { id: 'issuer', label: 'Emitente (CPF)', icon: UserCheck, highlight: true },
    { id: 'database', label: 'SQL Supabase & API', icon: Database, tech: true },
    { id: 'setup', label: 'Instalação / Setup', icon: Settings, sub: 'Supabase & Admin' },
  ].filter((item) => isAdmin || !adminOnlyTabs.has(item.id));

  const renderContent = (isMobile: boolean = false) => (
    <>
      <div className="p-3 space-y-1 overflow-y-auto flex-1">
        {isMobile && (
          <div className="flex items-center justify-between pb-3 px-2 border-b border-slate-200 dark:border-slate-800 mb-2">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-orange-600 flex items-center justify-center text-white font-bold text-xs">
                FM
              </div>
              <span className="font-bold text-slate-900 dark:text-white text-sm">
                {issuer.trade_name || 'FM Tech'}
              </span>
            </div>
            <button
              onClick={onCloseMobile}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}

        <div className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
          Módulos do Sistema
        </div>

        {menuItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;

          return (
            <button
              key={item.id}
              onClick={() => {
                setActiveTab(item.id);
                if (isMobile) onCloseMobile?.();
              }}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-all ${
                isActive
                  ? 'bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 font-semibold shadow-sm border border-orange-200/60 dark:border-orange-800/60'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Icon className={`w-4 h-4 ${isActive ? 'text-orange-600 dark:text-orange-400' : 'text-slate-400 dark:text-slate-500'}`} />
                <div className="text-left">
                  <span>{item.label}</span>
                  {item.sub && <p className="text-[10px] text-slate-400 font-normal leading-tight">{item.sub}</p>}
                </div>
              </div>

              <div className="flex items-center gap-1">
                {item.alertIcon && (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500 animate-pulse" />
                )}
                {item.badge !== null && item.badge !== undefined && (
                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${item.badgeColor || 'bg-slate-200 text-slate-700'}`}>
                    {item.badge}
                  </span>
                )}
                {item.highlight && !isActive && (
                  <span className="text-[9px] bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 px-1.5 py-0.2 rounded font-semibold uppercase">
                    PF
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      <div className="p-3 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 space-y-2">
        {currentUser && (
          <div className="bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700/60 space-y-1">
            <div className="font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between gap-2">
              <span className="truncate">{currentUser.name}</span>
              <span className="text-[9px] uppercase text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950 px-1.5 py-0.5 rounded shrink-0">
                {currentUser.role}
              </span>
            </div>
            <p className="text-[10px] text-slate-400 truncate">{currentUser.email}</p>
          </div>
        )}

        <button
          onClick={logout}
          className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 transition-colors active:scale-95"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sair da Conta</span>
        </button>
      </div>
    </>
  );

  return (
    <>
      {/* Versão Desktop: Barra Fixa Lateral */}
      <aside className="w-64 flex-shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hidden md:flex flex-col justify-between no-print select-none">
        {renderContent(false)}
      </aside>

      {/* Versão Mobile: Drawer / Gaveta Deslizante com Backdrop */}
      {isOpenMobile && (
        <div className="fixed inset-0 z-50 md:hidden flex no-print">
          {/* Backdrop */}
          <div
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
          />

          {/* Drawer Menu */}
          <div className="relative w-72 max-w-[85vw] bg-white dark:bg-slate-900 shadow-2xl flex flex-col justify-between z-10 animate-in slide-in-from-left duration-200">
            {renderContent(true)}
          </div>
        </div>
      )}
    </>
  );
};