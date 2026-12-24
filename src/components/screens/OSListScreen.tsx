import React, { useState } from 'react';
import { ServiceOrder, OSStatus, PaymentMethod } from '../../lib/types';
import { useAppStore } from '../../lib/store';
import { 
  formatCurrency, 
  formatDate, 
  formatDateTime, 
  formatPhone, 
  OS_STATUS_DETAILS,
  buildPublicOSUrl,
  extractOSToken
} from '../../lib/utils';
import { OSFormModal } from '../os/OSFormModal';
import { sendOSWhatsAppViaOpenWA } from '../../lib/openwaApi';
import { isRealMercadoPagoUrl } from '../../lib/mercadopago';
import { OSPrintA4Modal } from '../os/OSPrintA4Modal';
import { OSPrintThermalModal } from '../os/OSPrintThermalModal';
import { ISSNetModal } from '../os/ISSNetModal';
import { 
  Wrench, 
  PlusCircle, 
  Printer, 
  Receipt, 
  Share2, 
  DollarSign, 
  ExternalLink, 
  Search, 
  Trash2, 
  Edit3, 
  CheckCircle,
  AlertCircle,
  CreditCard,
  Copy,
  Check,
  Send,
  FileText,
  LayoutGrid,
  List
} from 'lucide-react';

interface OSListScreenProps {
  searchTerm: string;
  setSearchTerm: (s: string) => void;
  onOpenPortal: (token: string) => void;
}

export const OSListScreen: React.FC<OSListScreenProps> = ({ 
  searchTerm, 
  setSearchTerm,
  onOpenPortal 
}) => {
  const {
    serviceOrders,
    clients,
    deleteServiceOrder,
    updateServiceOrder,
    invoiceServiceOrder,
    issuer,
    mercadoPago,
    generateOSMercadoPagoLink,
    confirmMercadoPagoPayment
  } = useAppStore();

  const [statusFilter, setStatusFilter] = useState<string>('todos');
  const [viewMode, setViewMode] = useState<'list' | 'kanban'>(() => {
    return localStorage.getItem('fmtech_os_view_mode') === 'kanban' ? 'kanban' : 'list';
  });
  const [draggedOSId, setDraggedOSId] = useState<string | null>(null);
  const [editingOS, setEditingOS] = useState<ServiceOrder | null>(null);
  const [isNewOSOpen, setIsNewOSOpen] = useState<boolean>(false);
  const [printA4OS, setPrintA4OS] = useState<ServiceOrder | null>(null);
  const [printThermalOS, setPrintThermalOS] = useState<ServiceOrder | null>(null);
  const [issnetOS, setIssnetOS] = useState<ServiceOrder | null>(null);

  // Modal de Faturamento em 1 Clique
  const [invoicingOS, setInvoicingOS] = useState<ServiceOrder | null>(null);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<PaymentMethod>('pix');

  // Modal Mercado Pago Cobrança
  const [mpModalOS, setMpModalOS] = useState<ServiceOrder | null>(null);
  const [mpLoading, setMpLoading] = useState<boolean>(false);
  const [mpCopied, setMpCopied] = useState<boolean>(false);
  const [copiedOSId, setCopiedOSId] = useState<string | null>(null);
  const [copiedPublicOSId, setCopiedPublicOSId] = useState<string | null>(null);

  const handleCopyPaymentLink = (url: string, osId: string) => {
    navigator.clipboard.writeText(url);
    setCopiedOSId(osId);
    setTimeout(() => setCopiedOSId(null), 2500);
  };

  const handleCopyPublicLink = (token: string, osId: string) => {
    const os = serviceOrders.find(o => o.id === osId || o.public_tracking_token === token);
    const client = os ? clients.find(c => c.id === os.client_id) : null;
    const url = os
      ? buildPublicOSUrl(os, client)
      : `${(window.location.origin + window.location.pathname).replace(/\/$/, '')}/#/os/${token}`;
    navigator.clipboard.writeText(url);
    setCopiedPublicOSId(osId);
    setTimeout(() => setCopiedPublicOSId(null), 2500);
  };

  const handleOpenMPModal = async (os: ServiceOrder) => {
    setMpModalOS(os);
    if (!os.mp_payment_url) {
      setMpLoading(true);
      const res = await generateOSMercadoPagoLink(os.id);
      setMpLoading(false);
      if (res.success && os.status !== 'finalizado') {
        updateServiceOrder(os.id, { status: 'aguardando_pagamento' });
      }
    }
  };

  // Filtragem
  const filteredOrders = serviceOrders.filter((os) => {
    const client = clients.find(c => c.id === os.client_id);
    const matchesStatus = statusFilter === 'todos' || os.status === statusFilter;
    
    const query = searchTerm.trim().toLowerCase();
    const extractedQuery = extractOSToken(searchTerm).toLowerCase();
    const matchesSearch = 
      !query ||
      os.os_number.toString().includes(query) ||
      (os.public_tracking_token && (
        os.public_tracking_token.toLowerCase().includes(query) ||
        (extractedQuery && os.public_tracking_token.toLowerCase() === extractedQuery)
      )) ||
      os.id.toLowerCase().includes(query) ||
      (client?.name && client.name.toLowerCase().includes(query)) ||
      os.equipment_type.toLowerCase().includes(query) ||
      (os.brand && os.brand.toLowerCase().includes(query)) ||
      (os.model && os.model.toLowerCase().includes(query)) ||
      (os.serial_imei && os.serial_imei.toLowerCase().includes(query));

    return matchesStatus && matchesSearch;
  });

  // Geração de mensagem formatada para WhatsApp por status (envia via OpenWA se conectado, ou abre wa.me)
  const handleShareWhatsApp = async (os: ServiceOrder) => {
    const client = clients.find(c => c.id === os.client_id);
    const cleanPhone = (client?.whatsapp || client?.phone || '').replace(/\D/g, '');
    const trackingUrl = buildPublicOSUrl(os, client);
    const osCode = `#${os.os_number.toString().padStart(4, '0')}`;
    const equip = `${os.equipment_type} ${os.brand || ''} ${os.model || ''}`.trim();

    const statusTemplates: Record<string, string> = {
      orcamento: `O orçamento da sua OS *${osCode}* (${equip}) foi gerado no valor de *${formatCurrency(os.total_amount)}*.`,
      aguardando_aprovacao: `O diagnóstico da sua OS *${osCode}* (${equip}) está pronto! Valor: *${formatCurrency(os.total_amount)}*. Acesse o link abaixo para conferir e aprovar online:`,
      aguardando_pecas: `Sua OS *${osCode}* (${equip}) está *aguardando chegada de peças* para darmos continuidade ao reparo.`,
      em_andamento: `Seu equipamento (${equip}) da OS *${osCode}* já está *em bancada / em andamento* com nossa equipe técnica.`,
      aguardando_pagamento: `Sua OS *${osCode}* (${equip}) está pronta e *aguardando pagamento* de *${formatCurrency(os.total_amount)}*.`,
      finalizado: `Boa notícia! Sua OS *${osCode}* (${equip}) foi *finalizada* e está pronta para retirada.`,
      entregue: `Confirmamos a entrega da sua OS *${osCode}* (${equip}). Obrigado pela preferência!`,
    };

    const statusMsg =
      statusTemplates[os.status] ||
      `Sua Ordem de Serviço *${osCode}* (${equip}) está com o status: *${OS_STATUS_DETAILS[os.status]?.label.toUpperCase()}*. Valor Total: *${formatCurrency(os.total_amount)}*.`;

    const needsPayment = os.status === 'aguardando_pagamento' || (!os.invoiced && ['aprovado', 'finalizado'].includes(os.status));
    let validMpUrl = isRealMercadoPagoUrl(os.mp_payment_url) ? os.mp_payment_url : '';

    if (needsPayment && !validMpUrl) {
      const mpRes = await generateOSMercadoPagoLink(os.id).catch(() => ({ success: false, paymentUrl: undefined }));
      if (mpRes.success && isRealMercadoPagoUrl(mpRes.paymentUrl)) {
        validMpUrl = mpRes.paymentUrl!;
      }
    }

    const paymentLinkText = needsPayment
      ? validMpUrl
        ? `\n\n💳 *Pagar Online (Cartão / PIX Mercado Pago):*\n${validMpUrl}`
        : `\n\n💳 *Pagamento Online (PIX / Detalhes da OS):*\nAcesse o link acima para visualizar os dados de pagamento.`
      : '';

    const pixInfo = issuer.pix_key
      ? `\nChave PIX (${issuer.pix_key_type}): *${issuer.pix_key}*`
      : '';

    const plainText =
      `Olá ${client?.name || 'Cliente'}!\n` +
      `Aqui é da *${issuer.trade_name || issuer.full_name}*.\n\n` +
      `${statusMsg}\n\n` +
      `🔗 *Acompanhe fotos, laudo e assinatura pelo link seguro:*\n` +
      `${trackingUrl}${paymentLinkText}\n` +
      `${pixInfo}\n\n` +
      `Qualquer dúvida estamos à disposição!`;

    if (cleanPhone.length >= 10) {
      const openwaRes = await sendOSWhatsAppViaOpenWA(cleanPhone, client?.name || 'Cliente', plainText).catch(() => ({ sent: false }));
      if (openwaRes.sent) {
        alert(`Status da OS ${osCode} enviado via OpenWA para ${client?.name || cleanPhone}!`);
        return;
      }
    }

    const text = encodeURIComponent(plainText);
    const waUrl = cleanPhone
      ? `https://wa.me/55${cleanPhone}?text=${text}`
      : `https://wa.me/?text=${text}`;

    window.open(waUrl, '_blank');
  };

  const handleConfirmInvoice = () => {
    if (!invoicingOS) return;
    invoiceServiceOrder(invoicingOS.id, selectedPaymentMethod);
    setInvoicingOS(null);
  };

  return (
    <div className="p-3 sm:p-6 space-y-4 sm:space-y-6 max-w-7xl mx-auto">
      {/* Topo com Título e Ação */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Ordens de Serviço (OS)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Gestão completa de entradas de bancada, laudos, faturamento e impressão.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 shadow-sm">
            <button
              type="button"
              onClick={() => {
                setViewMode('list');
                localStorage.setItem('fmtech_os_view_mode', 'list');
              }}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                viewMode === 'list'
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Lista</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('kanban');
                localStorage.setItem('fmtech_os_view_mode', 'kanban');
              }}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                viewMode === 'kanban'
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Kanban</span>
            </button>
          </div>

          <button
            onClick={() => setIsNewOSOpen(true)}
            className="flex items-center gap-1.5 px-4 py-2 bg-orange-600 hover:bg-orange-700 active:scale-95 text-white rounded-lg text-xs font-semibold shadow-sm transition-all"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Abrir Nova OS</span>
          </button>
        </div>
      </div>

      {/* Barra de Filtros e Busca */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm">
        <div className="flex flex-col md:flex-row gap-3 items-center justify-between">
          {/* Busca */}
          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar por Nº OS, cliente, equipamento..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Abas Rápidas de Status */}
          <div className="flex gap-1 overflow-x-auto w-full md:w-auto pb-1 text-xs">
            {[
              { id: 'todos', label: 'Todos' },
              { id: 'orcamento', label: 'Orçamentos' },
              { id: 'em_andamento', label: 'Em Bancada' },
              { id: 'aguardando_aprovacao', label: 'Aguardando Aprovação' },
              { id: 'aguardando_pagamento', label: 'Aguardando Pagamento' },
              { id: 'finalizado', label: 'Prontos' },
              { id: 'entregue', label: 'Entregues' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg font-medium whitespace-nowrap transition-colors ${
                  statusFilter === tab.id
                    ? 'bg-blue-600 text-white font-semibold'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

          {viewMode === 'kanban' ? (
        <div className="flex gap-3 overflow-x-auto pb-4 -mx-1 px-1">
          {([
            { id: 'orcamento', label: 'Orçamento' },
            { id: 'aguardando_aprovacao', label: 'Aguard. Aprovação' },
            { id: 'aguardando_pecas', label: 'Aguard. Peças' },
            { id: 'em_andamento', label: 'Em Bancada' },
            { id: 'aguardando_pagamento', label: 'Aguard. Pagamento' },
            { id: 'finalizado', label: 'Finalizado / Pronto' },
          ] as { id: OSStatus; label: string }[]).map((col) => {
            const colOrders = filteredOrders.filter((o) => o.status === col.id);
            const colTotal = colOrders.reduce((acc, o) => acc + (Number(o.total_amount) || 0), 0);

            return (
              <div
                key={col.id}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggedOSId) {
                    updateServiceOrder(draggedOSId, { status: col.id });
                    setDraggedOSId(null);
                  }
                }}
                className="w-72 shrink-0 bg-slate-100/80 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 rounded-xl p-2.5 flex flex-col gap-2.5 min-h-[420px]"
              >
                <div className="flex items-center justify-between px-1 py-1 border-b border-slate-200/80 dark:border-slate-800">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">{col.label}</span>
                    <span className="text-[10px] font-mono tabular-nums font-bold px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                      {colOrders.length}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {formatCurrency(colTotal)}
                  </span>
                </div>

                <div className="space-y-2 flex-1">
                  {colOrders.map((os) => {
                    const client = clients.find((c) => c.id === os.client_id) || os.client;
                    return (
                      <div
                        key={os.id}
                        draggable
                        onDragStart={() => setDraggedOSId(os.id)}
                        onDragEnd={() => setDraggedOSId(null)}
                        className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-lg p-3 shadow-sm hover:border-orange-400/60 cursor-grab active:cursor-grabbing space-y-2 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono tabular-nums text-xs font-bold text-orange-600 dark:text-orange-400">
                            #{os.os_number.toString().padStart(4, '0')}
                          </span>
                          <span className="font-mono tabular-nums text-xs font-semibold text-slate-800 dark:text-slate-100">
                            {formatCurrency(os.total_amount)}
                          </span>
                        </div>

                        <div>
                          <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {os.equipment_type} {os.brand} {os.model}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {client?.name || 'Cliente'}
                          </p>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800/80">
                          <button
                            type="button"
                            onClick={() => handleShareWhatsApp(os)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
                            title="Enviar status / link de pagamento no WhatsApp"
                          >
                            <Send className="w-3 h-3" />
                            <span>WhatsApp</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setEditingOS(os)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-orange-600 dark:hover:text-orange-400"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Abrir</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {colOrders.length === 0 && (
                    <div className="h-24 border border-dashed border-slate-300/70 dark:border-slate-800 rounded-lg flex items-center justify-center text-[11px] text-slate-400">
                      Arraste uma OS aqui
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-800 rounded-xl p-12 text-center space-y-3">
          <Wrench className="w-10 h-10 text-slate-400 mx-auto" />
          <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300">Nenhuma Ordem de Serviço encontrada</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Abra uma nova Ordem de Serviço ou ajuste os termos de busca e filtros.
          </p>
          <button
            onClick={() => setIsNewOSOpen(true)}
            className="px-4 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700"
          >
            Abrir Primeira OS
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filteredOrders.map((os) => {
            const client = clients.find(c => c.id === os.client_id) || os.client;
            const statusInfo = OS_STATUS_DETAILS[os.status] || { label: os.status, bg: 'bg-slate-100', text: 'text-slate-800', border: 'border-slate-200' };

            return (
              <div
                key={os.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition-all space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleCopyPublicLink(os.public_tracking_token, os.id)}
                      className="font-mono text-base font-extrabold px-2.5 py-1 bg-slate-900 hover:bg-[#009ee3] text-white rounded-lg transition-colors flex items-center gap-1.5 group cursor-pointer shadow-sm active:scale-95"
                      title="Clique para copiar o link com o código desta OS para o cliente"
                    >
                      <span>#{os.os_number.toString().padStart(4, '0')}</span>
                      {copiedPublicOSId === os.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 opacity-70 group-hover:opacity-100" />
                      )}
                    </button>
                    <div>
                      <h3 className="font-bold text-slate-900 dark:text-white text-sm">
                        {os.equipment_type} - {os.brand} {os.model}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Cliente: <strong className="text-slate-800 dark:text-slate-200">{client?.name || 'Cliente'}</strong> 
                        {client?.whatsapp ? ` • WhatsApp: ${formatPhone(client.whatsapp)}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`text-xs px-2.5 py-1 rounded-full font-bold border ${statusInfo.bg} ${statusInfo.text} ${statusInfo.border}`}>
                      {statusInfo.label}
                    </span>

                    {/* Botão rápido para mudar status para Aguardando Pagamento */}
                    {os.status !== 'aguardando_pagamento' && os.status !== 'finalizado' && os.status !== 'cancelado' && (
                      <button
                        onClick={() => updateServiceOrder(os.id, { status: 'aguardando_pagamento' })}
                        className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 rounded-full border border-amber-300 dark:border-amber-800 hover:bg-amber-100 transition"
                        title="Marcar status como Aguardando Pagamento"
                      >
                        + Aguardar Pagamento
                      </button>
                    )}

                    {os.invoiced ? (
                      <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 rounded-full border border-emerald-200 dark:border-emerald-800">
                        <CheckCircle className="w-3.5 h-3.5" /> Faturada
                      </span>
                    ) : (
                      <button
                        onClick={() => setInvoicingOS(os)}
                        className="flex items-center gap-1 text-[11px] font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 px-2.5 py-1 rounded-full border border-blue-200 dark:border-blue-800 hover:bg-blue-100"
                        title="Faturar OS e gerar lançamento no financeiro"
                      >
                        <DollarSign className="w-3.5 h-3.5" /> Faturar OS
                      </button>
                    )}
                  </div>
                </div>

                {/* Banner Interativo: Aguardando Pagamento / Copiar Link e Confirmar */}
                {(os.status === 'aguardando_pagamento' || (os.mp_payment_url && !os.invoiced && os.status !== 'finalizado')) && (
                  <div className="bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 rounded-xl p-3.5 flex flex-col md:flex-row items-start md:items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-amber-500 text-white rounded-lg shadow-sm shrink-0">
                        <CreditCard className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-amber-950 dark:text-amber-200 text-xs">
                            Aguardando Pagamento
                          </span>
                          <span className="text-[10px] bg-amber-200 dark:bg-amber-900 text-amber-900 dark:text-amber-100 px-2 py-0.5 rounded font-mono font-bold">
                            {formatCurrency(os.total_amount)}
                          </span>
                        </div>
                        <span className="text-[11px] text-amber-800/90 dark:text-amber-300">
                          {os.mp_payment_url ? 'Cobrança Mercado Pago Checkout Pro gerada' : 'Gere a cobrança para enviar ao cliente'}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full md:w-auto">
                      {os.mp_payment_url ? (
                        <button
                          type="button"
                          onClick={() => handleCopyPaymentLink(os.mp_payment_url!, os.id)}
                          className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-xs font-bold hover:bg-amber-100 dark:hover:bg-slate-700 transition shadow-sm active:scale-95"
                          title="Copiar link de pagamento do Mercado Pago"
                        >
                          {copiedOSId === os.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedOSId === os.id ? 'Link Copiado!' : 'Copiar Link de Cobrança'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleOpenMPModal(os)}
                          className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#009ee3] hover:bg-sky-600 text-white text-xs font-bold shadow-sm transition active:scale-95"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          <span>Gerar Link Mercado Pago</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          confirmMercadoPagoPayment(os.id, undefined, 'pix');
                        }}
                        className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition active:scale-95"
                        title="Confirmar pagamento manualmente e faturar OS"
                      >
                        <CheckCircle className="w-3.5 h-3.5" />
                        <span>Confirmar Manualmente</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Detalhes do Defeito e Itens */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div className="space-y-1">
                    <span className="font-semibold text-slate-500 uppercase text-[10px]">Defeito Relatado:</span>
                    <p className="text-slate-800 dark:text-slate-200 line-clamp-2">
                      {os.reported_defect || 'Nenhum detalhe informado'}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <span className="font-semibold text-slate-500 uppercase text-[10px]">Prazos & Datas:</span>
                    <p className="text-slate-700 dark:text-slate-300">
                      Entrada: {formatDate(os.entry_date)}
                    </p>
                    {os.estimated_delivery_date && (
                      <p className="text-blue-600 dark:text-blue-400 font-medium">
                        Previsão: {formatDate(os.estimated_delivery_date)}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1 text-right md:border-l border-slate-100 dark:border-slate-800 md:pl-4">
                    <span className="font-semibold text-slate-500 uppercase text-[10px]">Valor Total:</span>
                    <div className="text-lg font-black font-mono text-slate-900 dark:text-white">
                      {formatCurrency(os.total_amount)}
                    </div>
                    <span className="text-[10px] text-slate-400 block">
                      {os.services.length} serviço(s) • {os.products.length} peça(s)
                      {os.licenses && os.licenses.length > 0 ? ` • ${os.licenses.length} licença(s)` : ''}
                    </span>
                  </div>
                </div>

                {/* Botões de Ação Responsivos (Otimizados para Telefones e Tablets) */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 w-full sm:w-auto">
                    <button
                      onClick={() => {
                        handleCopyPublicLink(os.public_tracking_token, os.id);
                        onOpenPortal(os.public_tracking_token);
                      }}
                      className="flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold"
                      title="Abrir página de rastreamento do cliente e já copiar link para a área de transferência"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-blue-500" />
                      <span>Abrir Portal</span>
                    </button>

                    <button
                      onClick={() => handleCopyPublicLink(os.public_tracking_token, os.id)}
                      className="flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold"
                      title="Copiar link público com hash seguro único para o cliente"
                    >
                      {copiedPublicOSId === os.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span className="text-emerald-600 font-bold">Link Copiado!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-blue-600" />
                          <span>Copiar Link OS</span>
                        </>
                      )}
                    </button>

                    <button
                      onClick={() => handleShareWhatsApp(os)}
                      className="flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 text-xs font-semibold"
                      title="Enviar status da OS formatado para o WhatsApp do cliente"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </button>

                    {mercadoPago.enabled && (
                      <button
                        onClick={() => handleOpenMPModal(os)}
                        className="flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 text-xs font-semibold"
                        title="Gerar e compartilhar link de pagamento Mercado Pago"
                      >
                        <CreditCard className="w-3.5 h-3.5 text-sky-600" />
                        <span>Mercado Pago</span>
                      </button>
                    )}

                    <button
                      onClick={() => setPrintA4OS(os)}
                      className="flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold"
                    >
                      <Printer className="w-3.5 h-3.5 text-indigo-500" />
                      <span>Imprimir A4</span>
                    </button>

                    <button
                      onClick={() => setPrintThermalOS(os)}
                      className="flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold"
                    >
                      <Receipt className="w-3.5 h-3.5 text-amber-500" />
                      <span>Térmica</span>
                    </button>

                    <button
                      onClick={() => setIssnetOS(os)}
                      className="flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 text-xs font-semibold"
                      title="Assistente para emitir NFS-e no ISSNet Oriximiná"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{os.nfse_number ? `NFS-e ${os.nfse_number}` : 'NFS-e'}</span>
                    </button>
                  </div>

                  <div className="flex items-center justify-end gap-1.5 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-slate-800">
                    <button
                      onClick={() => setEditingOS(os)}
                      className="flex-1 sm:flex-initial flex items-center justify-center gap-1 px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 font-semibold hover:bg-blue-100 text-xs"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Editar</span>
                    </button>

                    <button
                      onClick={() => {
                        if (confirm(`Deseja realmente excluir a OS #${os.os_number}? As peças serão estornadas se houver.`)) {
                          deleteServiceOrder(os.id);
                        }
                      }}
                      className="p-2 sm:p-1.5 rounded-xl sm:rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                      title="Excluir OS"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL EDITAR / NOVA OS */}
      {(isNewOSOpen || editingOS) && (
        <OSFormModal
          osToEdit={editingOS}
          onClose={() => {
            setIsNewOSOpen(false);
            setEditingOS(null);
          }}
          onSaved={() => {
            setIsNewOSOpen(false);
            setEditingOS(null);
          }}
        />
      )}

      {/* MODAL IMPRESSÃO A4 */}
      {printA4OS && (
        <OSPrintA4Modal
          os={printA4OS}
          onClose={() => setPrintA4OS(null)}
        />
      )}

      {/* MODAL ASSISTENTE NFS-E ISSNET */}
      {issnetOS && (
        <ISSNetModal
          os={issnetOS}
          client={clients.find(c => c.id === issnetOS.client_id)}
          onClose={() => setIssnetOS(null)}
        />
      )}

      {/* MODAL IMPRESSÃO TÉRMICA */}
      {printThermalOS && (
        <OSPrintThermalModal
          os={printThermalOS}
          onClose={() => setPrintThermalOS(null)}
        />
      )}

      {/* MODAL FATURAR EM 1 CLIQUE */}
      {invoicingOS && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 w-full max-w-md rounded-xl p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <DollarSign className="w-5 h-5 text-emerald-600" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Faturar Ordem de Serviço #{invoicingOS.os_number}
                </h3>
              </div>
              <button onClick={() => setInvoicingOS(null)} className="text-slate-400 hover:text-slate-600">
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-slate-50 dark:bg-slate-800 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                <div className="flex justify-between font-bold text-slate-800 dark:text-slate-200">
                  <span>Valor a Receber:</span>
                  <span className="text-sm font-mono text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(invoicingOS.total_amount)}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Emitente Pessoa Física: <strong>{issuer.full_name} (CPF {issuer.cpf})</strong>
                </p>
              </div>

              <div>
                <label className="font-semibold block mb-1">Forma de Pagamento *</label>
                <select
                  value={selectedPaymentMethod}
                  onChange={(e) => setSelectedPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full p-2.5 border rounded-lg bg-white dark:bg-slate-800 font-semibold"
                >
                  <option value="pix">PIX (Chave ou QR Code)</option>
                  <option value="dinheiro">Dinheiro em Espécie</option>
                  <option value="cartao_credito">Cartão de Crédito</option>
                  <option value="cartao_debito">Cartão de Débito</option>
                  <option value="transferencia">Transferência Bancária</option>
                  <option value="boleto">Boleto Bancário</option>
                </select>
              </div>

              <p className="text-[11px] text-slate-500">
                Ao confirmar, um lançamento de receita quitada será criado automaticamente no Módulo Financeiro e a OS será marcada como faturada.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setInvoicingOS(null)}
                className="px-4 py-2 border rounded-lg text-xs"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmInvoice}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg text-xs shadow-md"
              >
                Confirmar Faturamento
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL COBRANÇA MERCADO PAGO */}
      {mpModalOS && (() => {
        const osItem = serviceOrders.find(o => o.id === mpModalOS.id) || mpModalOS;
        const clientItem = clients.find(c => c.id === osItem.client_id);
        const paymentUrl = osItem.mp_payment_url;
        const isPaid = osItem.mp_payment_status === 'approved' || osItem.status === 'finalizado';

        return (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 w-full max-w-lg rounded-2xl p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-5 animate-in fade-in duration-200">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-[#009ee3] text-white rounded-xl shadow-md shadow-sky-500/20">
                    <CreditCard className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Cobrança Mercado Pago Checkout Pro
                    </h3>
                    <p className="text-xs text-slate-500">
                      Ordem de Serviço #{osItem.os_number} • {clientItem?.name || 'Cliente'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setMpModalOS(null)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-lg p-1"
                >
                  ✕
                </button>
              </div>

              {/* Card Resumo do Pagamento */}
              <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Equipamento / Serviço:</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{osItem.equipment_type} {osItem.brand}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Status da OS:</span>
                  <span className="font-semibold uppercase text-sky-600">{osItem.status}</span>
                </div>
                <div className="flex justify-between items-center border-t border-slate-200 dark:border-slate-700 pt-2 text-sm font-bold">
                  <span className="text-slate-700 dark:text-slate-300">Valor Total a Cobrar:</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-mono text-base">
                    {formatCurrency(osItem.total_amount)}
                  </span>
                </div>
              </div>

              {isPaid ? (
                <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs flex items-center gap-3">
                  <CheckCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div>
                    <p className="font-bold">Esta OS já consta como Paga / Finalizada!</p>
                    <p className="text-[11px] opacity-90">O recebimento já foi registrado no Financeiro e a OS está baixada.</p>
                  </div>
                </div>
              ) : mpLoading ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  <CreditCard className="w-8 h-8 mx-auto text-sky-500 animate-pulse mb-2" />
                  <p className="font-medium">Gerando preferência segura no Mercado Pago...</p>
                </div>
              ) : paymentUrl ? (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                      Link Seguro do Checkout Pro
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        readOnly
                        value={paymentUrl}
                        className="w-full px-3 py-2 pr-20 text-xs font-mono bg-white dark:bg-slate-900 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none"
                      />
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(paymentUrl);
                          setMpCopied(true);
                          setTimeout(() => setMpCopied(false), 2000);
                        }}
                        className="absolute right-1 top-1 bottom-1 px-3 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded font-semibold flex items-center gap-1 transition"
                      >
                        {mpCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        {mpCopied ? 'Copiado!' : 'Copiar'}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <a
                      href={paymentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#009ee3] hover:bg-[#0081bb] text-white rounded-lg text-xs font-semibold shadow-sm transition"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>Abrir Checkout Pro</span>
                      <ExternalLink className="w-3 h-3 opacity-80" />
                    </a>

                    {clientItem?.whatsapp && (
                      <a
                        href={`https://api.whatsapp.com/send?phone=55${clientItem.whatsapp.replace(/\D/g, '')}&text=${encodeURIComponent(
                          `Olá ${clientItem.name}, aqui é da FM Tech! Segue seu link seguro do Mercado Pago para pagamento da OS #${osItem.os_number} (${osItem.equipment_type}) no valor de ${formatCurrency(osItem.total_amount)}: ${paymentUrl}`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-sm transition"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Enviar no WhatsApp</span>
                      </a>
                    )}
                  </div>
                </div>
              ) : (
                <div className="text-center py-4">
                  <button
                    onClick={() => handleOpenMPModal(osItem)}
                    className="px-4 py-2 bg-[#009ee3] hover:bg-[#0081bb] text-white rounded-lg font-semibold text-xs shadow-sm"
                  >
                    Gerar Link Agora
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                <span className="text-[11px] text-slate-400">
                  PIX Instantâneo • Cartão 12x • Boleto
                </span>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setMpModalOS(null)}
                    className="px-4 py-2 border rounded-xl text-xs hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
                  >
                    Fechar
                  </button>

                  {!isPaid && (
                    <button
                      onClick={() => {
                        confirmMercadoPagoPayment(osItem.id, undefined, 'pix');
                        setMpModalOS(null);
                      }}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold shadow-sm transition"
                      title="Marca a OS como paga e cria lançamento no financeiro"
                    >
                      Confirmar Pagamento Manualmente
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
