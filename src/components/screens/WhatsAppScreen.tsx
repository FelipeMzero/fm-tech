import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  MessageSquare,
  QrCode,
  Send,
  FileText,
  History,
  Settings,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Loader2,
  Play,
  Square,
  RotateCcw,
  Image as ImageIcon,
  Save,
  ShieldCheck,
  DollarSign,
  Power,
  Trash2,
} from 'lucide-react';
import { listIptvClientsFromSupabase, SupabaseIptvClient } from '../../lib/iptvApi';
import { uploadImageToSupabaseStorage } from '../../lib/supabaseClient';
import { generateQRCodeDataUrl } from '../../lib/utils';
import {
  WhatsAppSettings,
  WhatsAppTemplate,
  WhatsAppLog,
  QueueCandidate,
  getWhatsAppSettings,
  saveWhatsAppSettings,
  getWhatsAppTemplates,
  saveWhatsAppTemplate,
  getWhatsAppLogs,
  createWhatsAppLog,
  updateWhatsAppLog,
  getEligibleWhatsAppQueue,
  renderWhatsAppTemplate,
  generateIptvPaymentLink,
  ensureOpenWASession,
  listOpenWASessions,
  startOpenWASession,
  getOpenWASessionStatus,
  getOpenWAQrCode,
  requestOpenWAPairingCode,
  deleteOpenWASession,
  forceKillOpenWASession,
  sendOpenWAMessage,
} from '../../lib/openwaApi';

type TabId = 'queue' | 'connection' | 'templates' | 'logs';

export const WhatsAppScreen: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabId>('queue');
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');

  // Dados do Supabase
  const [settings, setSettings] = useState<WhatsAppSettings>({
    openwa_base_url: '',
    session_id: null,
    session_name: 'fmtech-wa',
    admin_whatsapp: '5592994116856',
    has_api_key: false,
    min_delay_sec: 20,
    max_delay_sec: 45,
    batch_size: 10,
    batch_pause_sec: 180,
    daily_limit: 80,
    plan_prices: { '1m': 35, '3m': 95, '6m': 180, '12m': 320 },
  });
  const [apiKeyInput, setApiKeyInput] = useState<string>('');
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);
  const [logs, setLogs] = useState<WhatsAppLog[]>([]);
  const [iptvClients, setIptvClients] = useState<SupabaseIptvClient[]>([]);

  // Estado Conexão OpenWA & QR
  const [sessionStatus, setSessionStatus] = useState<string>('desconhecido');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrPollingMsg, setQrPollingMsg] = useState<string>('');
  const [pairingPhone, setPairingPhone] = useState<string>('5592994116856');
  const [pairingCode, setPairingCode] = useState<string>('');
  const [requestingPairing, setRequestingPairing] = useState<boolean>(false);
  const [connectingWa, setConnectingWa] = useState<boolean>(false);
  const [testPhone, setTestPhone] = useState<string>('5592994116856');
  const [sendingTestMsg, setSendingTestMsg] = useState<boolean>(false);
  const [dockerSessions, setDockerSessions] = useState<Array<{ id?: string; sessionId?: string; name?: string; status?: string; phone?: string }>>([]);
  const [loadingSessions, setLoadingSessions] = useState<boolean>(false);

  // Estado Motor Anti-Ban
  const [isDispatching, setIsDispatching] = useState<boolean>(false);
  const [dispatchProgress, setDispatchProgress] = useState<{
    current: number;
    total: number;
    currentName: string;
    countdownSec: number;
    phase: string;
  }>({ current: 0, total: 0, currentName: '', countdownSec: 0, phase: '' });
  const stopDispatchRef = useRef<boolean>(false);

  // Estado Edição de Template
  const [savingTplId, setSavingTplId] = useState<string | null>(null);
  const [uploadingTplId, setUploadingTplId] = useState<string | null>(null);

  // Estado Logs
  const [logFilter, setLogFilter] = useState<'all' | 'sent' | 'failed'>('all');
  const [logSearch, setLogSearch] = useState<string>('');
  const [resendingLogId, setResendingLogId] = useState<string | null>(null);

  const notifySuccess = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(''), 4500);
  };

  const loadAllData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [st, tpls, lgs, clients] = await Promise.all([
        getWhatsAppSettings().catch(() => null),
        getWhatsAppTemplates().catch(() => []),
        getWhatsAppLogs(200).catch(() => []),
        listIptvClientsFromSupabase().catch(() => []),
      ]);
      if (st) {
        setSettings(st);
        if (st.admin_whatsapp) setTestPhone(st.admin_whatsapp);
        if (st.openwa_base_url && st.session_id) {
          getOpenWASessionStatus(st.session_id)
            .then((res) => {
              const statusVal = String(res?.status || res?.state || '');
              if (statusVal) setSessionStatus(statusVal);
            })
            .catch(() => {});
        }
      }
      setTemplates(tpls);
      setLogs(lgs);
      setIptvClients(clients);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao carregar dados do módulo WhatsApp.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  // Fila elegível (APENAS 3 dias antes ou no dia do vencimento; NUNCA vencidos)
  const queueCandidates = useMemo(
    () => getEligibleWhatsAppQueue(iptvClients, logs),
    [iptvClients, logs]
  );

  const sentTodayCount = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return logs.filter((l) => l.status === 'sent' && l.created_at?.slice(0, 10) === today).length;
  }, [logs]);

  const count3Days = queueCandidates.filter((c) => c.daysRemaining === 3).length;
  const countToday = queueCandidates.filter((c) => c.daysRemaining === 0).length;

  // ============================================================================
  // CONEXÃO OPENWA & QR CODE
  // ============================================================================

  const handleSaveSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLoading(true);
    setErrorMsg('');
    try {
      await saveWhatsAppSettings({
        ...settings,
        ...(apiKeyInput.trim() ? { api_key: apiKeyInput.trim() } : {}),
      });
      setApiKeyInput('');
      notifySuccess('Configurações OpenWA, Anti-Ban e Preços dos Planos salvas!');
      await loadAllData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao salvar configurações.');
    } finally {
      setLoading(false);
    }
  };

  const renderQrFromResponse = async (qrRes: any) => {
    const raw = qrRes?.qr || qrRes?.qrCode || qrRes?.base64 || qrRes?.data?.qr;
    if (!raw) {
      setQrDataUrl('');
      return;
    }
    if (String(raw).startsWith('data:image')) {
      setQrDataUrl(String(raw));
    } else if (/^[A-Za-z0-9+/=]{100,}$/.test(String(raw))) {
      setQrDataUrl(`data:image/png;base64,${raw}`);
    } else {
      const generated = await generateQRCodeDataUrl(String(raw));
      setQrDataUrl(generated);
    }
  };

  const pollQrUntilReady = async (sid: string) => {
    setQrPollingMsg('Iniciando sessão no servidor OpenWA...');
    let qrShown = false;
    for (let attempt = 1; attempt <= 24; attempt++) {
      const statusRes = await getOpenWASessionStatus(sid).catch(() => ({}));
      const st = String(statusRes?.status || statusRes?.state || 'starting');
      setSessionStatus(st);

      if (st.toLowerCase() === 'ready' || st.toLowerCase() === 'connected') {
        setQrDataUrl('');
        setQrPollingMsg('');
        setPairingCode('');
        notifySuccess('WhatsApp conectado e pronto para disparos!');
        return;
      }

      const qrRes: any = await getOpenWAQrCode(sid).catch(() => ({}));
      const raw = qrRes?.qrCode || qrRes?.qr || qrRes?.base64 || qrRes?.data?.qrCode || qrRes?.data?.qr;
      if (raw) {
        await renderQrFromResponse(qrRes);
        qrShown = true;
        setQrPollingMsg('QR Code pronto! Escaneie no WhatsApp (atualizando status automaticamente...)');
      } else if (!qrShown) {
        setQrPollingMsg(`Aguardando Chromium/OpenWA gerar o QR Code (${attempt}/24)...`);
      }

      await new Promise((r) => setTimeout(r, 2500));
    }
    if (!qrShown) {
      setQrPollingMsg('Demorou além do esperado. Clique em "Atualizar Status/QR" ou tente "Gerar Código".');
    } else {
      setQrPollingMsg('QR Code exibido. Após escanear no celular, clique em "Atualizar Status/QR".');
    }
  };

  const handleFetchDockerSessions = async () => {
    setLoadingSessions(true);
    setErrorMsg('');
    try {
      await saveWhatsAppSettings({
        ...settings,
        ...(apiKeyInput.trim() ? { api_key: apiKeyInput.trim() } : {}),
      });
      setApiKeyInput('');
      const list = await listOpenWASessions();
      setDockerSessions(list as any[]);
      if (list.length === 0) {
        notifySuccess('Nenhuma instância encontrada no Docker OpenWA.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao listar instâncias do OpenWA.');
    } finally {
      setLoadingSessions(false);
    }
  };

  const handleSelectDockerSession = async (sess: { id?: string; sessionId?: string; name?: string; status?: string }) => {
    const sid = sess.id || sess.sessionId || '';
    const sname = sess.name || settings.session_name || 'fmtech-wa';
    if (!sid) return;
    setConnectingWa(true);
    setErrorMsg('');
    try {
      const updated = { ...settings, session_id: sid, session_name: sname };
      await saveWhatsAppSettings(updated);
      setSettings(updated);
      setSessionStatus(String(sess.status || 'ready'));
      setQrDataUrl('');
      setQrPollingMsg('');
      notifySuccess(`Instância "${sname}" selecionada e vinculada para disparos!`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao vincular instância.');
    } finally {
      setConnectingWa(false);
    }
  };

  const handleConnectOpenWA = async () => {
    setConnectingWa(true);
    setErrorMsg('');
    setPairingCode('');
    try {
      await saveWhatsAppSettings({
        ...settings,
        ...(apiKeyInput.trim() ? { api_key: apiKeyInput.trim() } : {}),
      });
      setApiKeyInput('');

      const { sessionId: sid } = await ensureOpenWASession(settings);
      setSettings((prev) => ({ ...prev, session_id: sid }));

      await startOpenWASession(sid).catch(() => {});
      await pollQrUntilReady(sid);
    } catch (err: any) {
      setQrPollingMsg('');
      setErrorMsg(err?.message || 'Erro ao conectar com o servidor OpenWA.');
    } finally {
      setConnectingWa(false);
    }
  };

  const handleRequestPairingCode = async () => {
    setRequestingPairing(true);
    setErrorMsg('');
    setPairingCode('');
    try {
      await saveWhatsAppSettings({
        ...settings,
        ...(apiKeyInput.trim() ? { api_key: apiKeyInput.trim() } : {}),
      });
      setApiKeyInput('');

      const { sessionId: sid } = await ensureOpenWASession(settings);
      setSettings((prev) => ({ ...prev, session_id: sid }));

      await startOpenWASession(sid).catch(() => {});
      setQrPollingMsg('Preparando engine para pareamento por número...');

      // Aguarda até o OpenWA ficar pronto para pareamento (qr_ready)
      for (let i = 0; i < 15; i++) {
        const stRes = await getOpenWASessionStatus(sid).catch(() => ({}));
        const st = String(stRes?.status || stRes?.state || '');
        setSessionStatus(st || 'starting');
        if (st.toLowerCase() === 'qr_ready') break;
        if (st.toLowerCase() === 'ready' || st.toLowerCase() === 'connected') {
          setQrPollingMsg('');
          notifySuccess('Este WhatsApp já está conectado!');
          return;
        }
        await new Promise((r) => setTimeout(r, 2000));
      }
      setQrPollingMsg('');

      const res = await requestOpenWAPairingCode(sid, pairingPhone);
      const code = res?.code || res?.pairingCode || res?.data?.code;
      if (!code) throw new Error('Servidor não retornou código de pareamento.');
      setPairingCode(String(code));
      notifySuccess('Código de pareamento gerado! Digite-o no seu WhatsApp.');
    } catch (err: any) {
      setQrPollingMsg('');
      setErrorMsg(err?.message || 'Erro ao gerar código de pareamento por número.');
    } finally {
      setRequestingPairing(false);
    }
  };

  const handleRefreshQrAndStatus = async () => {
    setConnectingWa(true);
    setErrorMsg('');
    try {
      const { sessionId: sid } = await ensureOpenWASession(settings);
      setSettings((prev) => ({ ...prev, session_id: sid }));

      const statusRes = await getOpenWASessionStatus(sid);
      const st = statusRes?.status || statusRes?.state || 'desconhecido';
      setSessionStatus(String(st));
      if (String(st).toLowerCase() === 'ready' || String(st).toLowerCase() === 'connected') {
        setQrDataUrl('');
        setQrPollingMsg('');
        notifySuccess('WhatsApp conectado e pronto para disparos!');
      } else {
        if (String(st).toLowerCase() === 'stopped' || String(st).toLowerCase() === 'disconnected') {
          await startOpenWASession(sid).catch(() => {});
        }
        const qrRes = await getOpenWAQrCode(sid).catch(() => ({}));
        await renderQrFromResponse(qrRes);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao consultar status do OpenWA.');
    } finally {
      setConnectingWa(false);
    }
  };

  const handleDisconnectOpenWA = async () => {
    if (!settings.session_id) return;
    if (!window.confirm('Desconectar e remover esta sessão OpenWA?')) return;
    setConnectingWa(true);
    try {
      await forceKillOpenWASession(settings.session_id).catch(() => {});
      await deleteOpenWASession(settings.session_id).catch(() => {});
      await saveWhatsAppSettings({ ...settings, session_id: null });
      setSettings((prev) => ({ ...prev, session_id: null }));
      setSessionStatus('desconectado');
      setQrDataUrl('');
      setQrPollingMsg('');
      notifySuccess('Sessão OpenWA removida.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao desconectar sessão.');
    } finally {
      setConnectingWa(false);
    }
  };

  /**
   * Encerra qualquer sessão travada no Render e cria uma sessão limpa com novo QR Code.
   */
  const handleForceNewQR = async () => {
    setConnectingWa(true);
    setErrorMsg('');
    setQrDataUrl('');
    setPairingCode('');
    setQrPollingMsg('Reiniciando sessão para gerar um QR Code limpo...');
    try {
      await saveWhatsAppSettings({
        ...settings,
        ...(apiKeyInput.trim() ? { api_key: apiKeyInput.trim() } : {}),
      });
      setApiKeyInput('');

      if (settings.session_id) {
        await forceKillOpenWASession(settings.session_id).catch(() => {});
        await deleteOpenWASession(settings.session_id).catch(() => {});
        await saveWhatsAppSettings({ ...settings, session_id: null });
        setSettings((prev) => ({ ...prev, session_id: null }));
      }

      const { sessionId: newSid } = await ensureOpenWASession({ ...settings, session_id: null });
      setSettings((prev) => ({ ...prev, session_id: newSid }));

      await startOpenWASession(newSid).catch(() => {});
      await pollQrUntilReady(newSid);
    } catch (err: any) {
      setQrPollingMsg('');
      setErrorMsg(err?.message || 'Erro ao gerar novo QR Code.');
    } finally {
      setConnectingWa(false);
    }
  };

  const handleSendTestMessage = async () => {
    if (!settings.session_id) {
      setErrorMsg('Conecte sua sessão OpenWA e escaneie o QR Code antes de testar o envio.');
      return;
    }
    const target = (testPhone || settings.admin_whatsapp || '5592994116856').replace(/\D/g, '');
    if (target.length < 10) {
      setErrorMsg('Informe um número de WhatsApp válido com DDI + DDD.');
      return;
    }
    setSendingTestMsg(true);
    setErrorMsg('');
    const testText = `✅ *Teste FM Tech + OpenWA*\n\nConexão ativa com sucesso em ${new Date().toLocaleString('pt-BR')}!\nSite: https://felipemzero.github.io/fm-tech/`;
    try {
      const log = await createWhatsAppLog({
        iptv_client_id: null,
        client_name: '[TESTE DE CONEXÃO]',
        phone: target,
        template_key: 'teste_conexao',
        message_text: testText,
        status: 'queued',
        attempt_count: 1,
      });
      await sendOpenWAMessage(settings.session_id, target, testText);
      await updateWhatsAppLog(log.id, {
        status: 'sent',
        sent_at: new Date().toISOString(),
        error_message: null,
      });
      notifySuccess(`Mensagem de teste enviada para ${target}!`);
      await loadAllData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Falha ao enviar mensagem de teste via OpenWA.');
    } finally {
      setSendingTestMsg(false);
    }
  };

  // ============================================================================
  // MOTOR DE DISPARO ANTI-BAN
  // ============================================================================

  const sleepWithCountdown = async (seconds: number, phase: string, current: number, total: number, currentName: string) => {
    for (let s = seconds; s > 0; s--) {
      if (stopDispatchRef.current) return;
      setDispatchProgress({ current, total, currentName, countdownSec: s, phase });
      await new Promise((r) => setTimeout(r, 1000));
    }
  };

  const handleStartAntiBanDispatch = async () => {
    if (!settings.session_id) {
      setErrorMsg('Conecte seu número na aba "Conexão & QR Code" antes de disparar.');
      return;
    }
    if (queueCandidates.length === 0) {
      notifySuccess('Não há clientes pendentes para disparo hoje (3 dias antes ou vencendo hoje).');
      return;
    }

    const remainingLimit = Math.max(0, settings.daily_limit - sentTodayCount);
    if (remainingLimit === 0) {
      setErrorMsg(`Limite diário de ${settings.daily_limit} mensagens atingido para proteger o número.`);
      return;
    }

    const batch = queueCandidates.slice(0, remainingLimit);
    stopDispatchRef.current = false;
    setIsDispatching(true);
    setErrorMsg('');

    let sentInRun = 0;

    for (let i = 0; i < batch.length; i++) {
      if (stopDispatchRef.current) break;

      const item: QueueCandidate = batch[i];
      const tpl = templates.find((t) => t.template_key === item.templateKey && t.active);
      if (!tpl) continue;

      const clientLabel = item.client.notes || item.client.username;
      setDispatchProgress({
        current: i + 1,
        total: batch.length,
        currentName: clientLabel,
        countdownSec: 0,
        phase: 'Gerando link de pagamento Mercado Pago e enviando...',
      });

      const paymentUrl = await generateIptvPaymentLink(item.client, settings.plan_prices);
      const expStr = item.client.exp_date
        ? new Date(item.client.exp_date).toLocaleDateString('pt-BR')
        : '-';

      const messageText = renderWhatsAppTemplate(tpl.body, {
        nome: clientLabel,
        usuario: item.client.username,
        senha: item.client.password,
        plano: item.client.plan_name || 'Essencial 2 IPTV + 1 P2P',
        vencimento: expStr,
        dias_restantes: item.daysRemaining,
        link_pagamento: paymentUrl,
      });

      const logEntry = await createWhatsAppLog({
        iptv_client_id: item.client.id,
        client_name: clientLabel,
        phone: item.phone,
        template_key: item.templateKey,
        message_text: messageText,
        image_url: tpl.image_url || null,
        payment_url: paymentUrl,
        status: 'queued',
        attempt_count: 1,
      });

      try {
        await sendOpenWAMessage(settings.session_id, item.phone, messageText, tpl.image_url);
        await updateWhatsAppLog(logEntry.id, {
          status: 'sent',
          sent_at: new Date().toISOString(),
          error_message: null,
        });
        sentInRun++;
      } catch (err: any) {
        await updateWhatsAppLog(logEntry.id, {
          status: 'failed',
          error_message: err?.message || 'Falha no envio OpenWA',
        });
      }

      // Pausa Anti-Ban antes do próximo envio
      if (i < batch.length - 1 && !stopDispatchRef.current) {
        const isBatchPause = settings.batch_size > 0 && (i + 1) % settings.batch_size === 0;
        if (isBatchPause) {
          await sleepWithCountdown(
            settings.batch_pause_sec,
            `Pausa Anti-Ban de lote (${settings.batch_size} envios)`,
            i + 1,
            batch.length,
            clientLabel
          );
        } else {
          const minD = Math.min(settings.min_delay_sec, settings.max_delay_sec);
          const maxD = Math.max(settings.min_delay_sec, settings.max_delay_sec);
          const randomDelay = Math.floor(Math.random() * (maxD - minD + 1)) + minD;
          await sleepWithCountdown(
            randomDelay,
            'Intervalo humanizado Anti-Ban',
            i + 1,
            batch.length,
            clientLabel
          );
        }
      }
    }

    setIsDispatching(false);
    setDispatchProgress({ current: 0, total: 0, currentName: '', countdownSec: 0, phase: '' });
    notifySuccess(`Disparo finalizado! ${sentInRun} mensagem(ns) enviada(s) com segurança.`);
    await loadAllData();
  };

  const handleStopDispatch = () => {
    stopDispatchRef.current = true;
  };

  // ============================================================================
  // TEMPLATES & LOGS (REENVIO)
  // ============================================================================

  const handleTemplateChange = (id: string, field: keyof WhatsAppTemplate, value: any) => {
    setTemplates((prev) => prev.map((t) => (t.id === id ? { ...t, [field]: value } : t)));
  };

  const handleUploadTemplateImage = async (tplId: string, file: File) => {
    setUploadingTplId(tplId);
    try {
      const { publicUrl } = await uploadImageToSupabaseStorage(file, 'os-photos');
      handleTemplateChange(tplId, 'image_url', publicUrl);
      notifySuccess('Imagem carregada! Clique em "Salvar Template" para confirmar.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao enviar imagem.');
    } finally {
      setUploadingTplId(null);
    }
  };

  const handleSaveTemplate = async (tpl: WhatsAppTemplate) => {
    setSavingTplId(tpl.id);
    try {
      await saveWhatsAppTemplate(tpl.id, {
        title: tpl.title,
        body: tpl.body,
        image_url: tpl.image_url || null,
        active: tpl.active,
      });
      notifySuccess(`Template "${tpl.title}" salvo!`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao salvar template.');
    } finally {
      setSavingTplId(null);
    }
  };

  const handleResendLog = async (log: WhatsAppLog) => {
    if (!settings.session_id) {
      setErrorMsg('Conecte seu número na aba "Conexão & QR Code" antes de reenviar.');
      return;
    }
    setResendingLogId(log.id);
    setErrorMsg('');
    try {
      await sendOpenWAMessage(settings.session_id, log.phone, log.message_text, log.image_url);
      await updateWhatsAppLog(log.id, {
        status: 'sent',
        attempt_count: (log.attempt_count || 1) + 1,
        sent_at: new Date().toISOString(),
        error_message: null,
      });
      notifySuccess(`Mensagem reenviada para ${log.client_name || log.phone}!`);
      await loadAllData();
    } catch (err: any) {
      await updateWhatsAppLog(log.id, {
        status: 'failed',
        attempt_count: (log.attempt_count || 1) + 1,
        error_message: err?.message || 'Erro no reenvio',
      });
      setErrorMsg(err?.message || 'Falha ao reenviar mensagem.');
    } finally {
      setResendingLogId(null);
    }
  };

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return logs.filter((l) => {
      if (logFilter !== 'all' && l.status !== logFilter) return false;
      if (q) {
        return (
          (l.client_name || '').toLowerCase().includes(q) ||
          l.phone.toLowerCase().includes(q) ||
          l.template_key.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [logs, logFilter, logSearch]);

  return (
    <div className="p-3 sm:p-6 space-y-5 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <MessageSquare className="w-6 h-6 text-emerald-600" />
            WhatsApp & Disparos (OpenWA)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Conexão via QR Code, Templates com foto, Motor Anti-Ban (3 dias antes e no vencimento) e Logs
          </p>
        </div>

        <button
          onClick={loadAllData}
          disabled={loading}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center gap-1.5 self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Atualizar
        </button>
      </div>

      {/* Avisos */}
      {successMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="font-semibold">{errorMsg}</span>
        </div>
      )}

      {/* Abas */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'queue', label: `Fila de Disparos (${queueCandidates.length})`, icon: Send },
          { id: 'connection', label: 'Conexão QR, Anti-Ban & Planos', icon: QrCode },
          { id: 'templates', label: 'Templates (Texto + Foto)', icon: FileText },
          { id: 'logs', label: `Logs de Envio (${logs.length})`, icon: History },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as TabId)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                active
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ABA 1: FILA DE DISPAROS */}
      {activeTab === 'queue' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-2xl p-3">
              <span className="text-[11px] font-bold uppercase text-amber-700 dark:text-amber-300">Faltando 3 Dias</span>
              <p className="text-2xl font-black text-amber-900 dark:text-amber-100 mt-1">{count3Days}</p>
            </div>
            <div className="bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-800/60 rounded-2xl p-3">
              <span className="text-[11px] font-bold uppercase text-orange-700 dark:text-orange-300">Vencendo Hoje</span>
              <p className="text-2xl font-black text-orange-900 dark:text-orange-100 mt-1">{countToday}</p>
            </div>
            <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 rounded-2xl p-3">
              <span className="text-[11px] font-bold uppercase text-emerald-700 dark:text-emerald-300">Enviados Hoje</span>
              <p className="text-2xl font-black text-emerald-900 dark:text-emerald-100 mt-1">{sentTodayCount} / {settings.daily_limit}</p>
            </div>
            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-3">
              <span className="text-[11px] font-bold uppercase text-slate-500">Regra Anti-Ban</span>
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 mt-1.5">
                {settings.min_delay_sec}s–{settings.max_delay_sec}s • Não envia p/ vencidos
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
              <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                Disparo Seguro com Link de Pagamento Mercado Pago
              </p>
              <p>
                Apenas clientes faltando <strong>3 dias</strong> ou <strong>vencendo hoje</strong> entram na fila. Clientes já vencidos são ignorados automaticamente.
              </p>
            </div>

            {isDispatching ? (
              <button
                onClick={handleStopDispatch}
                className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-2 shrink-0"
              >
                <Square className="w-4 h-4" />
                Parar Disparo
              </button>
            ) : (
              <button
                onClick={handleStartAntiBanDispatch}
                disabled={queueCandidates.length === 0}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2 shrink-0"
              >
                <Play className="w-4 h-4" />
                Disparar Fila de Hoje ({queueCandidates.length})
              </button>
            )}
          </div>

          {isDispatching && (
            <div className="bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 rounded-2xl p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between font-bold text-indigo-900 dark:text-indigo-200">
                <span>
                  Enviando {dispatchProgress.current} de {dispatchProgress.total}: {dispatchProgress.currentName}
                </span>
                {dispatchProgress.countdownSec > 0 && (
                  <span className="px-2 py-0.5 rounded-lg bg-indigo-600 text-white">
                    {dispatchProgress.countdownSec}s
                  </span>
                )}
              </div>
              <p className="text-indigo-700 dark:text-indigo-300">{dispatchProgress.phase}</p>
              <div className="w-full h-2 bg-indigo-200 dark:bg-indigo-900 rounded-full overflow-hidden">
                <div
                  className="h-full bg-indigo-600 transition-all"
                  style={{ width: `${dispatchProgress.total ? (dispatchProgress.current / dispatchProgress.total) * 100 : 0}%` }}
                />
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            {queueCandidates.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Nenhum cliente faltando 3 dias ou vencendo hoje pendente de envio.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase text-slate-500 border-b dark:border-slate-800">
                      <th className="p-3">Cliente</th>
                      <th className="p-3">Usuário</th>
                      <th className="p-3">WhatsApp</th>
                      <th className="p-3">Regra / Template</th>
                      <th className="p-3">Valor MP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {queueCandidates.map((item) => {
                      const price = settings.plan_prices['1m'] ?? 35;
                      return (
                        <tr key={item.client.id}>
                          <td className="p-3 font-semibold text-slate-900 dark:text-white">
                            {item.client.notes || item.client.username}
                          </td>
                          <td className="p-3 font-mono">{item.client.username}</td>
                          <td className="p-3 font-mono">{item.phone}</td>
                          <td className="p-3">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              item.daysRemaining === 0
                                ? 'bg-orange-100 text-orange-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}>
                              {item.daysRemaining === 0 ? 'Vence HOJE (aviso_dia_vencimento)' : 'Faltam 3 dias (aviso_3_dias)'}
                            </span>
                          </td>
                          <td className="p-3 font-semibold text-emerald-700 dark:text-emerald-400">
                            R$ {Number(price).toFixed(2)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ABA 2: CONEXÃO QR CODE, ANTI-BAN & PREÇOS DOS PLANOS */}
      {activeTab === 'connection' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Card QR Code & OpenWA */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <QrCode className="w-4 h-4 text-emerald-600" />
                Gerenciar Número WhatsApp (OpenWA)
              </h2>
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 uppercase">
                Status: {sessionStatus}
              </span>
            </div>

            <div className="space-y-3">
              <div>
                <label className="font-semibold block mb-1">URL do Servidor OpenWA (HTTPS)</label>
                <input
                  type="url"
                  value={settings.openwa_base_url}
                  onChange={(e) => setSettings({ ...settings, openwa_base_url: e.target.value })}
                  placeholder="https://openwa.seudominio.com"
                  className="w-full p-2.5 rounded-xl border dark:bg-slate-800 dark:border-slate-700"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Nome da Sessão</label>
                  <input
                    type="text"
                    value={settings.session_name}
                    onChange={(e) => setSettings({ ...settings, session_name: e.target.value })}
                    className="w-full p-2.5 rounded-xl border dark:bg-slate-800 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">
                    X-API-Key (opcional) {settings.has_api_key ? '— Salva' : ''}
                  </label>
                  <input
                    type="password"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder={settings.has_api_key ? '•••••••• (manter atual)' : 'Opcional (deixe vazio se não usar)'}
                    className="w-full p-2.5 rounded-xl border dark:bg-slate-800 dark:border-slate-700"
                  />
                </div>
              </div>
              <div>
                <label className="font-semibold block mb-1">
                  WhatsApp do Administrador (recebe aviso quando um cliente pagar/renovar)
                </label>
                <input
                  type="text"
                  value={settings.admin_whatsapp || ''}
                  onChange={(e) => setSettings({ ...settings, admin_whatsapp: e.target.value })}
                  placeholder="Ex: 5593999999999"
                  className="w-full p-2.5 rounded-xl border dark:bg-slate-800 dark:border-slate-700"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleFetchDockerSessions}
                disabled={loadingSessions || connectingWa}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white font-semibold flex items-center gap-1.5"
              >
                {loadingSessions ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                Listar Instâncias (Docker)
              </button>
              <button
                type="button"
                onClick={handleConnectOpenWA}
                disabled={connectingWa}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1.5"
              >
                {connectingWa ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Power className="w-3.5 h-3.5" />}
                Conectar / Gerar QR
              </button>
              {settings.session_id && (
                <>
                  <button
                    type="button"
                    onClick={handleRefreshQrAndStatus}
                    disabled={connectingWa}
                    className="px-3 py-2 rounded-xl border dark:border-slate-700 font-semibold flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Atualizar Status/QR
                  </button>
                  <button
                    type="button"
                    onClick={handleForceNewQR}
                    disabled={connectingWa}
                    className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-semibold flex items-center gap-1.5"
                    title="Encerra sessão travada e gera um novo QR Code limpo"
                  >
                    <QrCode className="w-3.5 h-3.5" /> Gerar Novo QR
                  </button>
                  <button
                    type="button"
                    onClick={handleDisconnectOpenWA}
                    disabled={connectingWa}
                    className="px-3 py-2 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 font-semibold flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Desconectar
                  </button>
                </>
              )}
            </div>

            {dockerSessions.length > 0 && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
                <p className="font-semibold text-slate-700 dark:text-slate-200">
                  Selecione a instância ativa do Docker OpenWA:
                </p>
                <div className="flex flex-col gap-1.5">
                  {dockerSessions.map((s) => {
                    const sid = s.id || s.sessionId || '';
                    const isSelected = settings.session_id === sid;
                    return (
                      <button
                        key={sid || s.name}
                        type="button"
                        onClick={() => handleSelectDockerSession(s)}
                        className={`w-full text-left px-3 py-2 rounded-lg border flex items-center justify-between transition-colors ${
                          isSelected
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400 text-emerald-900 dark:text-emerald-100'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span>
                          <strong>{s.name || sid}</strong>
                          {s.phone ? ` (${s.phone})` : ''}
                        </span>
                        <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700">
                          {s.status || 'desconhecido'}{isSelected ? ' • ATIVA' : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {qrPollingMsg && (
              <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-200 flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>{qrPollingMsg}</span>
              </div>
            )}

            {qrDataUrl && (
              <div className="p-4 rounded-xl bg-white border border-slate-200 flex flex-col items-center gap-2">
                <p className="text-slate-700 font-semibold">Escaneie no WhatsApp → Dispositivos Conectados:</p>
                <img src={qrDataUrl} alt="QR Code OpenWA" className="w-56 h-56 object-contain" />
              </div>
            )}

            {/* Conectar com Número + Código de Pareamento (8 dígitos) */}
            <div className="border-t dark:border-slate-800 pt-4 space-y-2">
              <label className="font-semibold block text-slate-700 dark:text-slate-300">
                Ou conectar usando Número + Código (sem precisar ler QR Code)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={pairingPhone}
                  onChange={(e) => setPairingPhone(e.target.value)}
                  placeholder="5592994116856"
                  className="flex-1 p-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700 font-mono"
                />
                <button
                  type="button"
                  onClick={handleRequestPairingCode}
                  disabled={requestingPairing}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold flex items-center gap-1.5 shrink-0"
                >
                  {requestingPairing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <QrCode className="w-3.5 h-3.5" />}
                  Gerar Código
                </button>
              </div>
              {pairingCode && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center space-y-1">
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                    No celular: WhatsApp → Aparelhos conectados → Conectar aparelho → Conectar com número de telefone:
                  </p>
                  <p className="text-2xl font-black tracking-widest font-mono text-emerald-900 dark:text-emerald-100">
                    {pairingCode}
                  </p>
                </div>
              )}
            </div>

            {/* Teste rápido de envio */}
            <div className="border-t dark:border-slate-800 pt-4 space-y-2">
              <label className="font-semibold block text-slate-700 dark:text-slate-300">
                Enviar Mensagem de Teste (validar conexão após ler o QR Code)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  placeholder="5592994116856"
                  className="flex-1 p-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700 font-mono"
                />
                <button
                  type="button"
                  onClick={handleSendTestMessage}
                  disabled={sendingTestMsg}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-semibold flex items-center gap-1.5 shrink-0"
                >
                  {sendingTestMsg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  Enviar Teste
                </button>
              </div>
            </div>
          </div>

          {/* Card Anti-Ban & Preços dos Planos */}
          <form onSubmit={handleSaveSettings} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-5 text-xs">
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Settings className="w-4 h-4 text-indigo-600" />
                Parâmetros Anti-Ban
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Delay Mínimo (s)</label>
                  <input
                    type="number"
                    min={5}
                    value={settings.min_delay_sec}
                    onChange={(e) => setSettings({ ...settings, min_delay_sec: Number(e.target.value) })}
                    className="w-full p-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Delay Máximo (s)</label>
                  <input
                    type="number"
                    min={10}
                    value={settings.max_delay_sec}
                    onChange={(e) => setSettings({ ...settings, max_delay_sec: Number(e.target.value) })}
                    className="w-full p-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Limite Diário</label>
                  <input
                    type="number"
                    min={1}
                    value={settings.daily_limit}
                    onChange={(e) => setSettings({ ...settings, daily_limit: Number(e.target.value) })}
                    className="w-full p-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Pausa a cada (msgs)</label>
                  <input
                    type="number"
                    min={1}
                    value={settings.batch_size}
                    onChange={(e) => setSettings({ ...settings, batch_size: Number(e.target.value) })}
                    className="w-full p-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700"
                  />
                </div>
                <div className="col-span-2">
                  <label className="font-semibold block mb-1">Duração da Pausa de Lote (s)</label>
                  <input
                    type="number"
                    min={30}
                    value={settings.batch_pause_sec}
                    onChange={(e) => setSettings({ ...settings, batch_pause_sec: Number(e.target.value) })}
                    className="w-full p-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700"
                  />
                </div>
              </div>
            </div>

            <div className="border-t dark:border-slate-800 pt-4 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-emerald-600" />
                Preços dos Planos por Período (Link Mercado Pago)
              </h2>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { key: '1m', label: '1 Mês (R$)', defaultVal: 35 },
                  { key: '3m', label: '3 Meses (R$)', defaultVal: 95 },
                  { key: '6m', label: '6 Meses (R$)', defaultVal: 180 },
                  { key: '12m', label: '12 Meses (R$)', defaultVal: 320 },
                ].map((period) => (
                  <div key={period.key}>
                    <label className="font-semibold block mb-1">{period.label}</label>
                    <input
                      type="number"
                      step="0.01"
                      min={1}
                      value={settings.plan_prices[period.key] ?? period.defaultVal}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          plan_prices: {
                            ...settings.plan_prices,
                            [period.key]: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full p-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={loading}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold flex items-center gap-1.5"
              >
                <Save className="w-4 h-4" />
                Salvar Configurações
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ABA 3: TEMPLATES */}
      {activeTab === 'templates' && (
        <div className="space-y-4">
          <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800/70 text-xs text-slate-600 dark:text-slate-300">
            Variáveis disponíveis: <code>{'{nome}'}</code>, <code>{'{usuario}'}</code>, <code>{'{senha}'}</code>, <code>{'{plano}'}</code>, <code>{'{vencimento}'}</code>, <code>{'{periodo}'}</code>, <code>{'{link_pagamento}'}</code>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {templates.map((tpl) => (
              <div key={tpl.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-mono uppercase text-indigo-600 font-bold">{tpl.template_key}</span>
                    <input
                      type="text"
                      value={tpl.title}
                      onChange={(e) => handleTemplateChange(tpl.id, 'title', e.target.value)}
                      className="block font-bold text-sm text-slate-900 dark:text-white bg-transparent border-b border-transparent focus:border-indigo-500 outline-none"
                    />
                  </div>
                  <label className="inline-flex items-center gap-1.5 font-semibold">
                    <input
                      type="checkbox"
                      checked={tpl.active}
                      onChange={(e) => handleTemplateChange(tpl.id, 'active', e.target.checked)}
                    />
                    Ativo
                  </label>
                </div>

                <textarea
                  rows={5}
                  value={tpl.body}
                  onChange={(e) => handleTemplateChange(tpl.id, 'body', e.target.value)}
                  className="w-full p-2.5 rounded-xl border dark:bg-slate-800 dark:border-slate-700 font-sans"
                />

                <div className="space-y-2">
                  <label className="font-semibold block">Foto / Imagem anexa (opcional — ideal para Teste Gerado)</label>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={tpl.image_url || ''}
                      onChange={(e) => handleTemplateChange(tpl.id, 'image_url', e.target.value)}
                      placeholder="https://... ou faça upload"
                      className="flex-1 p-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700"
                    />
                    <label className="px-3 py-2 rounded-xl border dark:border-slate-700 cursor-pointer font-semibold flex items-center gap-1 hover:bg-slate-50">
                      {uploadingTplId === tpl.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImageIcon className="w-3.5 h-3.5" />}
                      Foto
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleUploadTemplateImage(tpl.id, file);
                        }}
                      />
                    </label>
                  </div>
                  {tpl.image_url && (
                    <img src={tpl.image_url} alt="Preview" className="h-24 rounded-lg object-cover border" />
                  )}
                </div>

                <div className="flex justify-end">
                  <button
                    onClick={() => handleSaveTemplate(tpl)}
                    disabled={savingTplId === tpl.id}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingTplId === tpl.id ? 'Salvando...' : 'Salvar Template'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ABA 4: LOGS DE ENVIO */}
      {activeTab === 'logs' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2 justify-between">
            <div className="flex gap-1.5">
              {[
                { id: 'all', label: 'Todos' },
                { id: 'sent', label: 'Enviados' },
                { id: 'failed', label: 'Com Erro' },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setLogFilter(f.id as any)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    logFilter === f.id ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-900 border dark:border-slate-800'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="Buscar nos logs..."
              className="px-3 py-1.5 text-xs rounded-xl border dark:bg-slate-900 dark:border-slate-800"
            />
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            {filteredLogs.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">Nenhum log registrado ainda.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase text-slate-500 border-b dark:border-slate-800">
                      <th className="p-3">Data</th>
                      <th className="p-3">Cliente / Telefone</th>
                      <th className="p-3">Template</th>
                      <th className="p-3">Status</th>
                      <th className="p-3">Mensagem</th>
                      <th className="p-3 text-right">Reenviar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="p-3 whitespace-nowrap text-slate-500">
                          {new Date(log.created_at).toLocaleString('pt-BR')}
                        </td>
                        <td className="p-3">
                          <p className="font-semibold text-slate-900 dark:text-white">{log.client_name || '-'}</p>
                          <p className="font-mono text-[11px] text-slate-500">{log.phone}</p>
                        </td>
                        <td className="p-3 font-mono text-[11px]">{log.template_key}</td>
                        <td className="p-3">
                          {log.status === 'sent' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              <CheckCircle2 className="w-3 h-3" /> Enviado ({log.attempt_count}x)
                            </span>
                          ) : log.status === 'failed' ? (
                            <div>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-800">
                                <XCircle className="w-3 h-3" /> Falhou
                              </span>
                              {log.error_message && <p className="text-[10px] text-red-500 mt-0.5 max-w-xs truncate">{log.error_message}</p>}
                            </div>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">Na Fila</span>
                          )}
                        </td>
                        <td className="p-3 max-w-xs">
                          <p className="truncate text-slate-600 dark:text-slate-300" title={log.message_text}>
                            {log.message_text}
                          </p>
                        </td>
                        <td className="p-3 text-right">
                          <button
                            onClick={() => handleResendLog(log)}
                            disabled={resendingLogId === log.id}
                            className="px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 font-semibold inline-flex items-center gap-1"
                          >
                            {resendingLogId === log.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3" />}
                            Reenviar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
