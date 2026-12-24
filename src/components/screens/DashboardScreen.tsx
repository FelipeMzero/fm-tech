import React from 'react';
import { useAppStore } from '../../lib/store';
import {
  formatCurrency,
  formatDate,
  OS_STATUS_DETAILS
} from '../../lib/utils';
import {
  Wrench,
  AlertTriangle,
  Clock,
  TrendingUp,
  DollarSign,
  PlusCircle,
  ShoppingCart,
  Calendar,
  ArrowUpRight,
  CheckCircle2
} from 'lucide-react';

interface DashboardScreenProps {
  setActiveTab: (tab: string) => void;
  onNewOS: () => void;
  onOpenOS: (osId: string) => void;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  setActiveTab,
  onNewOS,
  onOpenOS
}) => {
  const { serviceOrders, transactions, products, clients } = useAppStore();

  // Métricas de OS
  const openOS = serviceOrders.filter(o => ['aberto', 'em_andamento', 'aguardando_pecas'].includes(o.status));
  const waitingApprovalOS = serviceOrders.filter(o => o.status === 'aguardando_aprovacao' || o.status === 'orcamento');
  const completedOS = serviceOrders.filter(o => o.status === 'finalizado' || o.status === 'entregue');

  // Métricas Financeiras
  const paidIncome = transactions
    .filter(t => t.type === 'receita' && t.status === 'pago')
    .reduce((acc, cur) => acc + (cur.paid_amount || cur.amount), 0);

  const paidExpenses = transactions
    .filter(t => t.type === 'despesa' && t.status === 'pago')
    .reduce((acc, cur) => acc + (cur.paid_amount || cur.amount), 0);

  const pendingIncome = transactions
    .filter(t => t.type === 'receita' && t.status === 'pendente')
    .reduce((acc, cur) => acc + cur.amount, 0);

  const netBalance = paidIncome - paidExpenses;

  // Alertas de estoque
  const lowStockProducts = products.filter(p => p.current_stock <= p.min_stock);

  // Status breakdown
  const statusCounts = serviceOrders.reduce((acc, os) => {
    acc[os.status] = (acc[os.status] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  // Entregas previstas nos próximos dias
  const upcomingDeliveries = serviceOrders
    .filter(o => o.estimated_delivery_date && !['entregue', 'cancelado'].includes(o.status))
    .slice(0, 6);

  const avgTicket = serviceOrders.length > 0
    ? serviceOrders.reduce((acc, o) => acc + (Number(o.total_amount) || 0), 0) / serviceOrders.length
    : 0;
  const completionRate = serviceOrders.length > 0
    ? Math.round((completedOS.length / serviceOrders.length) * 100)
    : 0;

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Cabeçalho do Dashboard */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Painel de Controle
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Visão consolidada de serviços técnicos, faturamento e estoque.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('pos')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-sm transition-colors"
          >
            <ShoppingCart className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <span>Venda Balcão (PDV)</span>
          </button>

          <button
            onClick={onNewOS}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-orange-600 hover:bg-orange-700 active:scale-[0.98] text-white shadow-sm shadow-orange-600/20 transition-all"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Abrir Nova OS</span>
          </button>
        </div>
      </div>

      {/* Alerta de Estoque Baixo se houver */}
      {lowStockProducts.length > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/25 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                {lowStockProducts.length} item(ns) com estoque no limite ou abaixo do mínimo
              </h2>
              <p className="text-[11px] text-amber-700/90 dark:text-amber-300/80">
                Reposição recomendada para evitar atrasos nas Ordens de Serviço em bancada.
              </p>
            </div>
          </div>
          <button
            onClick={() => setActiveTab('products')}
            className="self-start sm:self-auto px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white transition-colors shrink-0"
          >
            Ver Peças
          </button>
        </div>
      )}

      {/* Cards de Métricas Principais */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* OS em Aberto / Em Andamento */}
        <div
          onClick={() => setActiveTab('os')}
          className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 p-4 rounded-xl shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              OS em Bancada
            </span>
            <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center">
              <Wrench className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              {openOS.length}
            </span>
            <span className="text-[11px] text-slate-400">em andamento</span>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px]">
            <span className="text-slate-500 dark:text-slate-400">
              Concluídas: <strong className="tabular-nums text-slate-700 dark:text-slate-200">{completedOS.length}</strong>
            </span>
            <span className="text-orange-600 dark:text-orange-400 font-medium inline-flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform">
              Abrir <ArrowUpRight className="w-3 h-3" />
            </span>
          </div>
        </div>

        {/* Aguardando Aprovação */}
        <div
          onClick={() => setActiveTab('os')}
          className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 p-4 rounded-xl shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Aguardando Aprovação
            </span>
            <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center">
              <Clock className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              {waitingApprovalOS.length}
            </span>
            <span className="text-[11px] text-slate-400">orçamentos</span>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px]">
            <span className="text-slate-500 dark:text-slate-400">Envie via WhatsApp</span>
            <span className="text-orange-600 dark:text-orange-400 font-medium inline-flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform">
              Revisar <ArrowUpRight className="w-3 h-3" />
            </span>
          </div>
        </div>

        {/* Faturamento Realizado (Entradas) */}
        <div
          onClick={() => setActiveTab('financial')}
          className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 p-4 rounded-xl shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Receitas Recebidas
            </span>
            <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <TrendingUp className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-2.5">
            <span className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatCurrency(paidIncome)}
            </span>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>A receber:</span>
            <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
              {formatCurrency(pendingIncome)}
            </span>
          </div>
        </div>

        {/* Saldo Líquido do Prestador */}
        <div
          onClick={() => setActiveTab('financial')}
          className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 p-4 rounded-xl shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Saldo Líquido
            </span>
            <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center">
              <DollarSign className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-2.5">
            <span
              className={`text-xl font-bold font-mono tabular-nums ${
                netBalance >= 0 ? 'text-slate-900 dark:text-white' : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatCurrency(netBalance)}
            </span>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Despesas pagas:</span>
            <span className="font-mono tabular-nums text-rose-600 dark:text-rose-400 font-semibold">
              {formatCurrency(paidExpenses)}
            </span>
          </div>
        </div>
      </div>

      {/* Indicadores Operacionais Rápidos */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 px-4 py-3 rounded-xl flex items-center justify-between">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Ticket Médio por OS</span>
          <span className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-white">
            {formatCurrency(avgTicket)}
          </span>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 px-4 py-3 rounded-xl flex items-center justify-between">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Taxa de Conclusão</span>
          <span className="font-mono tabular-nums text-sm font-semibold text-emerald-600 dark:text-emerald-400">
            {completionRate}%
          </span>
        </div>
        <div
          onClick={() => setActiveTab('clients')}
          className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 px-4 py-3 rounded-xl flex items-center justify-between cursor-pointer hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
        >
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Clientes Cadastrados</span>
          <span className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-white">
            {clients.length}
          </span>
        </div>
      </div>

      {/* Seção Gráfica e Listagem de Entregas */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Distribuição de OS por Status */}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200/80 dark:border-slate-800/80 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Distribuição de OS
            </h2>
            <span className="text-[11px] font-mono tabular-nums font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              {serviceOrders.length} total
            </span>
          </div>

          <div className="space-y-3">
            {Object.entries(OS_STATUS_DETAILS).map(([statusKey, info]) => {
              const count = statusCounts[statusKey] || 0;
              const percentage = serviceOrders.length > 0 ? Math.round((count / serviceOrders.length) * 100) : 0;

              return (
                <div key={statusKey} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-600 dark:text-slate-300">{info.label}</span>
                    <div className="flex items-center gap-2 font-mono tabular-nums">
                      <span className="text-[10px] text-slate-400">{percentage}%</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-100 w-5 text-right">{count}</span>
                    </div>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${info.bg.replace('/10', '').replace('/20', '')}`}
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Previsão de Entregas e Equipamentos Prontos */}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200/80 dark:border-slate-800/80 shadow-sm space-y-4 lg:col-span-2">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-orange-500" />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Prazos & Previsões de Conclusão
              </h2>
            </div>
            <button
              onClick={() => setActiveTab('os')}
              className="text-xs text-orange-600 dark:text-orange-400 font-medium hover:underline inline-flex items-center gap-0.5"
            >
              Ver todas <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>

          {upcomingDeliveries.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Nenhuma entrega agendada no momento.
              </p>
              <p className="text-[11px] text-slate-400">
                Ordens com data de previsão aparecerão automaticamente aqui.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {upcomingDeliveries.map((os) => {
                const client = clients.find(c => c.id === os.client_id);
                return (
                  <div
                    key={os.id}
                    onClick={() => onOpenOS(os.id)}
                    className="py-3 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 px-2.5 -mx-2.5 rounded-lg cursor-pointer transition-colors group"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono tabular-nums font-semibold text-xs text-orange-600 dark:text-orange-400">
                          #{os.os_number}
                        </span>
                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {os.equipment_type} — {os.brand} {os.model}
                        </span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-md font-medium border ${OS_STATUS_DETAILS[os.status]?.bg} ${OS_STATUS_DETAILS[os.status]?.text} ${OS_STATUS_DETAILS[os.status]?.border}`}
                        >
                          {OS_STATUS_DETAILS[os.status]?.label}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        Cliente: <strong className="font-medium text-slate-700 dark:text-slate-300">{client?.name || 'Cliente'}</strong>
                        <span className="mx-1.5 text-slate-300 dark:text-slate-600">•</span>
                        Previsão: <strong className="font-medium tabular-nums text-slate-700 dark:text-slate-300">{formatDate(os.estimated_delivery_date)}</strong>
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="font-mono tabular-nums font-semibold text-xs text-slate-900 dark:text-slate-100">
                        {formatCurrency(os.total_amount)}
                      </span>
                      <span className="block text-[10px] text-slate-400 group-hover:text-orange-500 font-medium transition-colors">
                        Abrir &rarr;
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
