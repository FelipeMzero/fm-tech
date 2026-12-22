import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Tv,
  Plus,
  RefreshCw,
  Search,
  CheckCircle2,
  Copy,
  Check,
  MessageSquare,
  CalendarPlus,
  Lock,
  Unlock,
  Trash2,
  Sliders,
  Smartphone,
  Loader2,
  Zap,
  AlertTriangle,
  CloudDownload,
  Coins,
  Send,
  ShieldCheck,
} from 'lucide-react';
import {
  ENUM_PLANS,
  ENUM_ADDONS,
  ENUM_P2P_PACKAGES,
  ENUM_IPTV_PACKAGES,
  ENUM_KRATOR_PACKAGES,
} from '../../lib/iptvCatalog';
import {
  IptvLineItem,
  IptvAppOption,
  IptvAppActivation,
  SupabaseIptvClient,
  listIptvLines,
  listIptvClientsFromSupabase,
  upsertIptvClientToSupabase,
  deleteIptvClientFromSupabase,
  syncWManageLinesToSupabase,
  createIptvLine,
  createIptvTest,
  activateIptvTrial,
  extendIptvLine,
  add48HoursIptvLine,
  setIptvLineStatus,
  manageIptvPlan,
  deleteIptvLine,
  getIptvApps,
  activateIptvApp,
  getIptvAppActivations,
  getIptvCreditsBalance,
} from '../../lib/iptvApi';
import {
  sendManualRenewalWhatsApp,
  sendRenewalRequestWhatsApp,
  checkOpenWANumber,
  getWhatsAppSettings,
} from '../../lib/openwaApi';

type FilterTab = 'queue' | 'expiring3d' | 'expired' | 'active' | 'all' | 'trials';

function getDaysUntilExpiration(expDate?: string | null): number | null {
  if (!expDate) return null;
  const target = new Date(expDate).getTime();
  if (Number.isNaN(target)) return null;
  return Math.ceil((target - Date.now()) / (1000 * 60 * 60 * 24));
}

function getQueuePriority(item: SupabaseIptvClient): number {
  if (item.status === 'bloqueado') return 4;
  const days = getDaysUntilExpiration(item.exp_date);
  if (days !== null && days >= 0 && days <= 3) return 1; // 1º Prestes a vencer (0 a 3 dias)
  if ((days !== null && days < 0) || item.status === 'expirado') return 2; // 2º Vencidos
  if (item.status === 'ativo') return 3; // 3º Demais ativos
  return 4;
}

export const IPTVScreen: React.FC = () => {
  const [clientsList, setClientsList] = useState<SupabaseIptvClient[]>([]);
  const [creditsBalance, setCreditsBalance] = useState<number | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [syncingWManage, setSyncingWManage] = useState<boolean>(false);
  const [requestingRenewalId, setRequestingRenewalId] = useState<string | null>(null);
  const [validatingWa, setValidatingWa] = useState<boolean>(false);
  const [waValidityMap, setWaValidityMap] = useState<Record<string, 'valid' | 'invalid'>>({});
  const [chargeTarget, setChargeTarget] = useState<SupabaseIptvClient | null>(null);
  const [chargeMonths, setChargeMonths] = useState<1 | 3 | 6 | 12>(1);
  const [chargeNewPlanId, setChargeNewPlanId] = useState<number | null>(null);
  const [planPrices, setPlanPrices] = useState<Record<string, number>>({ '1m': 35, '3m': 90, '6m': 170, '12m': 300 });
  const [chargingAction, setChargingAction] = useState<'send' | 'activate' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');
  const [filterTab, setFilterTab] = useState<FilterTab>('queue');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Modais
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [showTestModal, setShowTestModal] = useState<boolean>(false);
  const [extendTarget, setExtendTarget] = useState<SupabaseIptvClient | null>(null);
  const [activateTarget, setActivateTarget] = useState<SupabaseIptvClient | null>(null);
  const [planTarget, setPlanTarget] = useState<SupabaseIptvClient | null>(null);
  const [appTarget, setAppTarget] = useState<SupabaseIptvClient | null>(null);

  // Form Novo Cliente
  const [newWhatsapp, setNewWhatsapp] = useState<string>('55');
  const [newCountry, setNewCountry] = useState<string>('Brasil');
  const [newPeriodType, setNewPeriodType] = useState<'months' | 'days'>('months');
  const [newPeriodValue, setNewPeriodValue] = useState<number>(1);
  const [newPlanId, setNewPlanId] = useState<number>(2);
  const [newIptvPkg, setNewIptvPkg] = useState<number>(30);
  const [newP2pPkg, setNewP2pPkg] = useState<string>('64399dca5ea59e8a1de2b083');
  const [newAccessIptv, setNewAccessIptv] = useState<number>(2);
  const [newAccessNexus, setNewAccessNexus] = useState<number>(0);
  const [newNotes, setNewNotes] = useState<string>('');

  // Form Teste Rápido
  const [testType, setTestType] = useState<'standard' | 'krator' | 'nexus'>('standard');
  const [testDuration, setTestDuration] = useState<number>(1);
  const [testIptvPkg, setTestIptvPkg] = useState<number>(30);
  const [testP2pPkg, setTestP2pPkg] = useState<string>('64399dca5ea59e8a1de2b083');
  const [testKratorPkg, setTestKratorPkg] = useState<string>('1');
  const [testServiceId, setTestServiceId] = useState<string>('1');
  const [testNotes, setTestNotes] = useState<string>('');
  const [generatedTrial, setGeneratedTrial] = useState<IptvLineItem | null>(null);

  // Form Estender
  const [extendMode, setExtendMode] = useState<'months' | 'days'>('months');
  const [extendValue, setExtendValue] = useState<number>(1);

  // Form Gerenciar Plano
  const [editPlanId, setEditPlanId] = useState<number>(2);
  const [editIptvPkg, setEditIptvPkg] = useState<number>(30);
  const [editP2pPkg, setEditP2pPkg] = useState<string>('64399dca5ea59e8a1de2b083');
  const [editAccessIptv, setEditAccessIptv] = useState<number>(2);
  const [editAccessNexus, setEditAccessNexus] = useState<number>(0);
  const [editAddons, setEditAddons] = useState<number[]>([]);

  // Form Ativar App
  const [appsList, setAppsList] = useState<IptvAppOption[]>([]);
  const [appCode, setAppCode] = useState<string>('BrasilIPTV');
  const [appMac, setAppMac] = useState<string>('');
  const [appPlaylist, setAppPlaylist] = useState<string>('FMTech_TV');
  const [appDeviceKey, setAppDeviceKey] = useState<string>('');
  const [appActivations, setAppActivations] = useState<IptvAppActivation[]>([]);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const notifySuccess = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(''), 4500);
  };

  const fetchFromSupabase = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [data, balance] = await Promise.all([
        listIptvClientsFromSupabase(),
        getIptvCreditsBalance(),
      ]);
      setClientsList(data);
      if (balance !== null) setCreditsBalance(balance);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao carregar clientes IPTV do Supabase.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFromSupabase();
  }, [fetchFromSupabase]);

  const handleSyncWManage = async () => {
    setSyncingWManage(true);
    setErrorMsg('');
    try {
      const [activeRes, trialRes] = await Promise.all([
        listIptvLines({ page: 1, quantityPerPage: 100, trash: 0, is_trial: 0 }),
        listIptvLines({ page: 1, quantityPerPage: 50, trash: 0, is_trial: 1 }).catch(() => ({ items: [] })),
      ]);
      const allItems = [...(activeRes?.items || []), ...(trialRes?.items || [])];
      const count = await syncWManageLinesToSupabase(allItems);
      notifySuccess(`${count} registro(s) sincronizado(s) com o WManage e criptografados no Supabase!`);
      await fetchFromSupabase();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao sincronizar com a API WManage.');
    } finally {
      setSyncingWManage(false);
    }
  };

  // Contadores para as abas e alertas
  const stats = useMemo(() => {
    let expiring3d = 0;
    let expired = 0;
    let active = 0;
    let trials = 0;

    for (const c of clientsList) {
      if (c.is_trial) {
        trials++;
        continue;
      }
      const days = getDaysUntilExpiration(c.exp_date);
      if (c.status !== 'bloqueado' && days !== null && days >= 0 && days <= 3) {
        expiring3d++;
      }
      if ((days !== null && days < 0) || c.status === 'expirado') {
        expired++;
      } else if (c.status === 'ativo') {
        active++;
      }
    }
    return { total: clientsList.length, expiring3d, expired, active, trials };
  }, [clientsList]);

  // Lista filtrada e ordenada na Fila de Renovação
  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = clientsList.filter((c) => {
      if (q) {
        const match =
          c.username.toLowerCase().includes(q) ||
          (c.notes || '').toLowerCase().includes(q) ||
          (c.whatsapp || '').toLowerCase().includes(q) ||
          String(c.external_id || '').includes(q);
        if (!match) return false;
      }

      const days = getDaysUntilExpiration(c.exp_date);
      const isExp = (days !== null && days < 0) || c.status === 'expirado';
      const isExp3d = c.status !== 'bloqueado' && days !== null && days >= 0 && days <= 3;

      if (filterTab === 'expiring3d') return isExp3d;
      if (filterTab === 'expired') return isExp;
      if (filterTab === 'active') return c.status === 'ativo' && !isExp && !c.is_trial;
      if (filterTab === 'trials') return Boolean(c.is_trial);
      if (filterTab === 'queue') return !c.is_trial && c.status !== 'bloqueado';
      return true; // 'all'
    });

    return [...list].sort((a, b) => {
      const pa = getQueuePriority(a);
      const pb = getQueuePriority(b);
      if (pa !== pb) return pa - pb;
      const ta = a.exp_date ? new Date(a.exp_date).getTime() : Number.MAX_SAFE_INTEGER;
      const tb = b.exp_date ? new Date(b.exp_date).getTime() : Number.MAX_SAFE_INTEGER;
      return ta - tb;
    });
  }, [clientsList, filterTab, searchQuery]);

  const formatDate = (raw?: string | null) => {
    if (!raw) return '-';
    try {
      return new Date(raw).toLocaleDateString('pt-BR');
    } catch {
      return raw;
    }
  };

  const copyCredentials = (item: { id: string | number; username: string; password: string; exp_date?: string | null; expDate?: string | null }) => {
    const exp = formatDate(item.exp_date || item.expDate);
    const text = `Usuário: ${item.username}\nSenha: ${item.password}\nVencimento: ${exp}`;
    navigator.clipboard.writeText(text);
    setCopiedId(String(item.id));
    setTimeout(() => setCopiedId(null), 2000);
  };

  const sendWhatsAppReminder = (item: {
    username: string;
    password: string;
    exp_date?: string | null;
    expDate?: string | null;
    whatsapp?: string | null;
    notes?: string | null;
    status?: string | number;
  }) => {
    const digits = (item.whatsapp || '').replace(/\D/g, '');
    const phone = digits.length >= 10 && !digits.startsWith('55') ? `55${digits}` : digits;
    const expStr = formatDate(item.exp_date || item.expDate);
    const days = getDaysUntilExpiration(item.exp_date || item.expDate);
    const clientName = item.notes?.trim() || 'Cliente';

    let headerMsg = `Seguem os dados do seu acesso IPTV/P2P:`;
    if (days !== null && days < 0) {
      headerMsg = `Seu acesso IPTV/P2P venceu em *${expStr}*. Gostaria de renovar para reativar seu sinal?`;
    } else if (days !== null && days <= 3) {
      headerMsg = `Lembrete: seu acesso IPTV/P2P vence em breve (*${expStr}*). Deseja garantir a renovação?`;
    }

    const text = encodeURIComponent(
      `Olá ${clientName}!\n\n` +
        `${headerMsg}\n\n` +
        `👤 *Usuário:* ${item.username}\n` +
        `🔑 *Senha:* ${item.password}\n` +
        `📅 *Vencimento:* ${expStr}\n\n` +
        `Qualquer dúvida estamos à disposição!`
    );
    const url = phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
    window.open(url, '_blank');
  };

  const openChargeModal = async (item: SupabaseIptvClient) => {
    setChargeTarget(item);
    setChargeMonths(1);
    setChargeNewPlanId(null);
    setErrorMsg('');
    const waSettings = await getWhatsAppSettings().catch(() => null);
    if (waSettings?.plan_prices) {
      setPlanPrices(waSettings.plan_prices);
    }
  };

  const handleValidateWhatsApps = async () => {
    setValidatingWa(true);
    setErrorMsg('');
    try {
      const waSettings = await getWhatsAppSettings().catch(() => null);
      if (!waSettings?.session_id) {
        setErrorMsg('Conecte uma instância OpenWA na aba WhatsApp antes de validar os números.');
        return;
      }
      const nextMap: Record<string, 'valid' | 'invalid'> = { ...waValidityMap };
      let validCount = 0;
      let invalidCount = 0;
      for (const item of clientsList) {
        const digits = (item.whatsapp || '').replace(/\D/g, '');
        if (digits.length < 10) {
          nextMap[item.id] = 'invalid';
          invalidCount++;
          continue;
        }
        const checked = await checkOpenWANumber(waSettings.session_id, digits);
        if (checked) {
          nextMap[item.id] = checked.exists ? 'valid' : 'invalid';
          if (checked.exists) validCount++;
          else invalidCount++;
        }
      }
      setWaValidityMap(nextMap);
      notifySuccess(`Validação concluída: ${validCount} com WhatsApp ativo, ${invalidCount} inválido(s)/sem WhatsApp.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao validar WhatsApps.');
    } finally {
      setValidatingWa(false);
    }
  };

  const handleChargeSendLink = async () => {
    if (!chargeTarget) return;
    setChargingAction('send');
    setErrorMsg('');
    try {
      const chosenPlan = chargeNewPlanId !== null ? ENUM_PLANS.find((p) => p.id === chargeNewPlanId) : null;
      const insufficientCredits = creditsBalance !== null && creditsBalance < chargeMonths;
      const res = await sendRenewalRequestWhatsApp(chargeTarget, {
        months: chargeMonths,
        newPlanName: chosenPlan?.name,
        pendingPanelAdjustment: insufficientCredits,
      });
      if (res.sent) {
        notifySuccess(
          `Cobrança (${chargeMonths}m${chosenPlan ? ` • ${chosenPlan.name}` : ''}) enviada via OpenWA para ${chargeTarget.notes?.trim() || chargeTarget.username}!`
        );
        setChargeTarget(null);
      } else {
        setErrorMsg(res.reason || 'Não foi possível enviar a cobrança.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao enviar cobrança.');
    } finally {
      setChargingAction(null);
    }
  };

  const handleChargeDirectActivate = async () => {
    if (!chargeTarget) return;
    setChargingAction('activate');
    setErrorMsg('');
    try {
      const chosenPlan = chargeNewPlanId !== null ? ENUM_PLANS.find((p) => p.id === chargeNewPlanId) : null;
      if (chosenPlan && chargeTarget.external_id) {
        await manageIptvPlan(chargeTarget.external_id, {
          planId: chosenPlan.id,
          access: 2,
          access_nexus: 0,
        });
      }

      let newExpIso = chargeTarget.exp_date || new Date().toISOString();
      if (chargeTarget.external_id) {
        if (chargeTarget.is_trial) {
          const actRes = await activateIptvTrial(chargeTarget.external_id, {
            planId: chosenPlan?.id ?? chargeTarget.plan_id ?? 2,
            months: chargeMonths,
            whatsapp: chargeTarget.whatsapp || undefined,
            country: 'Brasil',
            package_iptv: 30,
            package_p2p: '64399dca5ea59e8a1de2b083',
            access_iptv: 2,
            access_nexus: 0,
          });
          if (actRes?.expDate) newExpIso = actRes.expDate;
        } else {
          const extRes = await extendIptvLine(chargeTarget.external_id, { months: chargeMonths });
          if (extRes?.expDate) newExpIso = extRes.expDate;
        }
      } else {
        const baseTime = chargeTarget.exp_date ? Math.max(Date.now(), new Date(chargeTarget.exp_date).getTime()) : Date.now();
        const d = new Date(baseTime);
        d.setMonth(d.getMonth() + chargeMonths);
        newExpIso = d.toISOString();
      }

      const updatedClient: SupabaseIptvClient = {
        ...chargeTarget,
        is_trial: false,
        status: 'ativo',
        exp_date: newExpIso,
        plan_id: chosenPlan?.id ?? chargeTarget.plan_id,
        plan_name: chosenPlan?.name ?? chargeTarget.plan_name,
      };
      await upsertIptvClientToSupabase(updatedClient);

      const periodLabel = chargeMonths === 1 ? '01 mês' : `${String(chargeMonths).padStart(2, '0')} meses`;
      const waRes = await sendManualRenewalWhatsApp(updatedClient, newExpIso, periodLabel).catch((e) => ({
        sent: false,
        reason: e?.message,
      }));

      notifySuccess(
        waRes.sent
          ? `Acesso de ${updatedClient.username} ativado/renovado (${periodLabel}) e confirmação enviada no WhatsApp!`
          : `Acesso de ${updatedClient.username} ativado/renovado! (WhatsApp: ${waRes.reason || 'não enviado'})`
      );
      setChargeTarget(null);
      await fetchFromSupabase();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao ativar/renovar acesso no painel.');
    } finally {
      setChargingAction(null);
    }
  };

  const handleSendRenewalRequest = async (item: SupabaseIptvClient) => {
    await openChargeModal(item);
  };

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');
    try {
      const payload: any = {
        isTrial: 0,
        whatsapp: newWhatsapp.trim() || undefined,
        country: newCountry.trim() || 'Brasil',
        planId: newPlanId,
        package_p2p: newP2pPkg,
        package_iptv: newIptvPkg,
        access_iptv: newAccessIptv,
        access_nexus: newAccessNexus,
      };
      if (newPeriodType === 'months') payload.months = newPeriodValue;
      else payload.days = newPeriodValue;

      const created = await createIptvLine(payload);
      await upsertIptvClientToSupabase({
        external_id: created.id,
        username: created.username,
        password: created.password,
        plan_id: newPlanId,
        plan_name: ENUM_PLANS.find((p) => p.id === newPlanId)?.name || 'Essencial 2 IPTV + 1 P2P',
        exp_date: created.expDate || created.exp_date || null,
        renewal_day: created.expDate ? new Date(created.expDate).getDate() : null,
        registered_at: new Date().toISOString().slice(0, 10),
        last_renewal_at: new Date().toISOString().slice(0, 10),
        status: 'ativo',
        is_trial: false,
        whatsapp: newWhatsapp.trim() || null,
        notes: newNotes.trim() || null,
      });
      setShowCreateModal(false);
      notifySuccess(`Cliente ${created.username} criado e salvo no Supabase!`);
      await fetchFromSupabase();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao criar cliente.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');
    try {
      const created = await createIptvTest(testType, {
        testDuration,
        package_iptv: testIptvPkg,
        package_p2p: testP2pPkg,
        krator_package: testKratorPkg,
        ...(testType === 'krator' ? { serviceId: testServiceId } : {}),
        notes: testNotes.trim() || undefined,
      });
      await upsertIptvClientToSupabase({
        external_id: created.id,
        username: created.username,
        password: created.password,
        exp_date: created.expDate || created.exp_date || null,
        registered_at: new Date().toISOString().slice(0, 10),
        status: 'teste',
        is_trial: true,
        notes: testNotes.trim() || null,
      });
      setGeneratedTrial(created);
      notifySuccess(`Teste ${created.username} gerado e salvo!`);
      await fetchFromSupabase();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao gerar teste.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExtendSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extendTarget) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      let newExpDate: string | null = null;
      if (extendTarget.external_id) {
        const res = await extendIptvLine(
          extendTarget.external_id,
          extendMode === 'months' ? { months: extendValue } : { days: extendValue }
        );
        newExpDate = res.exp_date || res.expDate || null;
      }
      if (!newExpDate) {
        const base = extendTarget.exp_date && new Date(extendTarget.exp_date).getTime() > Date.now()
          ? new Date(extendTarget.exp_date)
          : new Date();
        if (extendMode === 'months') base.setMonth(base.getMonth() + extendValue);
        else base.setDate(base.getDate() + extendValue);
        newExpDate = base.toISOString();
      }
      await upsertIptvClientToSupabase({
        ...extendTarget,
        exp_date: newExpDate,
        last_renewal_at: new Date().toISOString().slice(0, 10),
        renewal_day: new Date(newExpDate).getDate(),
        status: 'ativo',
      });
      const periodLabel =
        extendMode === 'months'
          ? `${String(extendValue).padStart(2, '0')} ${extendValue === 1 ? 'mês' : 'meses'}`
          : `${extendValue} ${extendValue === 1 ? 'dia' : 'dias'}`;
      const waRes = await sendManualRenewalWhatsApp(extendTarget, newExpDate, periodLabel).catch((e) => ({
        sent: false,
        reason: e?.message || 'Erro OpenWA',
      }));
      setExtendTarget(null);
      notifySuccess(
        waRes.sent
          ? `Validade de ${extendTarget.username} estendida e confirmação enviada no WhatsApp!`
          : `Validade de ${extendTarget.username} estendida! (WhatsApp não enviado: ${waRes.reason})`
      );
      await fetchFromSupabase();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao estender cliente.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdd48h = async (item: SupabaseIptvClient) => {
    if (!window.confirm(`Adicionar +48 horas de bônus para ${item.username}?`)) return;
    setLoading(true);
    try {
      let newExp: string | null = null;
      if (item.external_id) {
        const res = await add48HoursIptvLine(item.external_id);
        newExp = res.exp_date || res.expDate || null;
      }
      if (!newExp) {
        const base = item.exp_date && new Date(item.exp_date).getTime() > Date.now()
          ? new Date(item.exp_date)
          : new Date();
        base.setHours(base.getHours() + 48);
        newExp = base.toISOString();
      }
      await upsertIptvClientToSupabase({ ...item, exp_date: newExp, status: 'ativo' });
      notifySuccess(`+48h adicionadas para ${item.username}.`);
      await fetchFromSupabase();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao adicionar 48h.');
      setLoading(false);
    }
  };

  const handleToggleStatus = async (item: SupabaseIptvClient) => {
    const willBlock = item.status !== 'bloqueado';
    if (!window.confirm(`${willBlock ? 'Bloquear' : 'Desbloquear'} o acesso de ${item.username}?`)) return;
    setLoading(true);
    try {
      if (item.external_id) {
        await setIptvLineStatus(item.external_id, willBlock ? 0 : 1);
      }
      await upsertIptvClientToSupabase({
        ...item,
        status: willBlock ? 'bloqueado' : 'ativo',
      });
      notifySuccess(`Cliente ${item.username} ${willBlock ? 'bloqueado' : 'desbloqueado'}.`);
      await fetchFromSupabase();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao alterar status.');
      setLoading(false);
    }
  };

  const handleDeleteLine = async (item: SupabaseIptvClient) => {
    if (!window.confirm(`Excluir definitivamente o cliente ${item.username}?`)) return;
    setLoading(true);
    try {
      if (item.external_id) {
        await deleteIptvLine(item.external_id).catch(() => {});
      }
      await deleteIptvClientFromSupabase(item.id);
      notifySuccess(`Cliente ${item.username} excluído.`);
      await fetchFromSupabase();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao excluir cliente.');
      setLoading(false);
    }
  };

  const handleActivateTrialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activateTarget) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      if (activateTarget.external_id) {
        const payload: any = {
          planId: newPlanId,
          whatsapp: activateTarget.whatsapp || newWhatsapp || undefined,
          country: 'Brasil',
          package_iptv: newIptvPkg,
          package_p2p: newP2pPkg,
          access_iptv: newAccessIptv,
          access_nexus: newAccessNexus,
        };
        if (newPeriodType === 'months') payload.months = newPeriodValue;
        else payload.days = newPeriodValue;
        await activateIptvTrial(activateTarget.external_id, payload);
      }
      const exp = new Date();
      if (newPeriodType === 'months') exp.setMonth(exp.getMonth() + newPeriodValue);
      else exp.setDate(exp.getDate() + newPeriodValue);
      await upsertIptvClientToSupabase({
        ...activateTarget,
        plan_id: newPlanId,
        plan_name: ENUM_PLANS.find((p) => p.id === newPlanId)?.name || 'Essencial 2 IPTV + 1 P2P',
        exp_date: exp.toISOString(),
        is_trial: false,
        status: 'ativo',
      });
      setActivateTarget(null);
      notifySuccess(`Teste ${activateTarget.username} ativado!`);
      await fetchFromSupabase();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao ativar teste.');
    } finally {
      setSubmitting(false);
    }
  };

  const openManagePlan = (item: SupabaseIptvClient) => {
    setPlanTarget(item);
    setEditPlanId(item.plan_id || 2);
    setEditAddons([]);
  };

  const handleManagePlanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planTarget) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      if (planTarget.external_id) {
        await manageIptvPlan(planTarget.external_id, {
          planId: editPlanId,
          access: editAccessIptv,
          access_nexus: editAccessNexus,
          package_iptv: editIptvPkg,
          package_p2p: editP2pPkg,
          addons: editAddons,
        });
      }
      await upsertIptvClientToSupabase({
        ...planTarget,
        plan_id: editPlanId,
        plan_name: ENUM_PLANS.find((p) => p.id === editPlanId)?.name || planTarget.plan_name,
      });
      setPlanTarget(null);
      notifySuccess(`Plano de ${planTarget.username} atualizado!`);
      await fetchFromSupabase();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao atualizar plano.');
    } finally {
      setSubmitting(false);
    }
  };

  const openAppActivation = async (item: SupabaseIptvClient) => {
    setAppTarget(item);
    setAppActivations([]);
    if (!item.external_id) return;
    try {
      const [apps, activations] = await Promise.all([
        getIptvApps().catch(() => []),
        getIptvAppActivations(item.external_id).catch(() => []),
      ]);
      if (Array.isArray(apps) && apps.length > 0) {
        setAppsList(apps);
        setAppCode(apps[0].code);
      }
      if (Array.isArray(activations)) {
        setAppActivations(activations);
      }
    } catch {}
  };

  const handleActivateAppSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appTarget?.external_id) {
      setErrorMsg('Este cliente não possui ID externo da WManage vinculado.');
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await activateIptvApp({
        nameApp: appCode,
        mac: appMac.trim(),
        namePlaylist: appPlaylist.trim().slice(0, 30),
        id_user: appTarget.external_id,
        ...(appDeviceKey.trim() ? { deviceKey: appDeviceKey.trim() } : {}),
      });
      notifySuccess(`Solicitação enviada (ID #${res.activation_id}, status: ${res.status}).`);
      const updated = await getIptvAppActivations(appTarget.external_id).catch(() => []);
      setAppActivations(Array.isArray(updated) ? updated : []);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao ativar aplicativo.');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleAddon = (id: number) => {
    setEditAddons((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="p-3 sm:p-6 space-y-5 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Tv className="w-6 h-6 text-indigo-600" />
            Painel IPTV / P2P (Fila de Renovação)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Dados criptografados no Supabase • Ordenação prioritária: Prestes a vencer (≤ 3 dias) → Vencidos → Ativos
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={fetchFromSupabase}
            disabled={loading}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
          <button
            onClick={handleValidateWhatsApps}
            disabled={validatingWa}
            className="px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 flex items-center gap-1.5"
            title="Verificar na fila quais números têm WhatsApp ativo via OpenWA"
          >
            <ShieldCheck className={`w-3.5 h-3.5 ${validatingWa ? 'animate-pulse' : ''}`} />
            {validatingWa ? 'Validando...' : 'Validar WhatsApps'}
          </button>
          <button
            onClick={handleSyncWManage}
            disabled={syncingWManage}
            className="px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 flex items-center gap-1.5"
            title="Importar/atualizar clientes da API WManage para o Supabase"
          >
            <CloudDownload className={`w-3.5 h-3.5 ${syncingWManage ? 'animate-pulse' : ''}`} />
            {syncingWManage ? 'Sincronizando...' : 'Sincronizar WManage'}
          </button>
          <button
            onClick={() => {
              setGeneratedTrial(null);
              setShowTestModal(true);
            }}
            className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm"
          >
            <Zap className="w-3.5 h-3.5" />
            Gerar Teste
          </button>
          <button
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Novo Cliente
          </button>
        </div>
      </div>

      {/* Cards Resumo */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/60 rounded-2xl p-3">
          <span className="text-[11px] font-bold uppercase text-indigo-700 dark:text-indigo-300 flex items-center gap-1">
            <Coins className="w-3.5 h-3.5" /> Créditos WManage
          </span>
          <p className="text-2xl font-black text-indigo-900 dark:text-indigo-100 mt-1">
            {creditsBalance !== null ? creditsBalance.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—'}
          </p>
        </div>
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-2xl p-3">
          <span className="text-[11px] font-bold uppercase text-amber-700 dark:text-amber-300">Prestes a Vencer (≤ 3 dias)</span>
          <p className="text-2xl font-black text-amber-900 dark:text-amber-100 mt-1">{stats.expiring3d}</p>
        </div>
        <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/60 rounded-2xl p-3">
          <span className="text-[11px] font-bold uppercase text-red-700 dark:text-red-300">Vencidos / Expirados</span>
          <p className="text-2xl font-black text-red-900 dark:text-red-100 mt-1">{stats.expired}</p>
        </div>
        <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 rounded-2xl p-3">
          <span className="text-[11px] font-bold uppercase text-emerald-700 dark:text-emerald-300">Ativos em Dia</span>
          <p className="text-2xl font-black text-emerald-900 dark:text-emerald-100 mt-1">{stats.active}</p>
        </div>
        <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-3">
          <span className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">Total Cadastrados</span>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{stats.total}</p>
        </div>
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
          <div>
            <p className="font-semibold">{errorMsg}</p>
          </div>
        </div>
      )}

      {/* Filtros e Busca */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'queue', label: 'Fila Prioritária (≤ 3d primeiro)' },
            { id: 'expiring3d', label: `Prestes a Vencer (${stats.expiring3d})` },
            { id: 'expired', label: `Vencidos (${stats.expired})` },
            { id: 'active', label: `Ativos (${stats.active})` },
            { id: 'all', label: `Todos (${stats.total})` },
            { id: 'trials', label: `Testes (${stats.trials})` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilterTab(tab.id as FilterTab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                filterTab === tab.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por nome, usuário, ID ou WhatsApp..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            Exibindo <strong className="text-slate-800 dark:text-white">{filteredClients.length}</strong> de {stats.total}
          </span>
        </div>
      </div>

      {/* Lista de Clientes */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        {loading && clientsList.length === 0 ? (
          <div className="p-10 flex flex-col items-center justify-center text-slate-400 gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
            <span className="text-xs">Carregando clientes criptografados do Supabase...</span>
          </div>
        ) : filteredClients.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            Nenhum cliente encontrado para o filtro selecionado.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <th className="p-3">Cliente / Observação</th>
                  <th className="p-3">Usuário / Senha</th>
                  <th className="p-3">Plano / Dia</th>
                  <th className="p-3">Expiração</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">WhatsApp</th>
                  <th className="p-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filteredClients.map((item) => {
                  const days = getDaysUntilExpiration(item.exp_date);
                  const isExp = (days !== null && days < 0) || item.status === 'expirado';
                  const isExp3d = item.status !== 'bloqueado' && days !== null && days >= 0 && days <= 3;

                  return (
                    <tr
                      key={item.id}
                      className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 ${
                        isExp3d ? 'bg-amber-50/50 dark:bg-amber-950/15' : ''
                      }`}
                    >
                      <td className="p-3">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {item.notes || 'Sem nome'}
                        </p>
                        {item.external_id && (
                          <p className="text-[10px] text-slate-400 font-mono">ID: {item.external_id}</p>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          <div>
                            <p className="font-bold text-slate-900 dark:text-white font-mono">{item.username}</p>
                            <p className="text-[11px] text-slate-500 font-mono">Senha: {item.password}</p>
                          </div>
                          <button
                            onClick={() => copyCredentials(item)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                            title="Copiar usuário e senha"
                          >
                            {copiedId === String(item.id) ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </td>
                      <td className="p-3">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {item.plan_name || `Plano #${item.plan_id || 2}`}
                        </span>
                        {item.renewal_day && (
                          <p className="text-[10px] text-slate-500">Renovação: Dia {item.renewal_day}</p>
                        )}
                      </td>
                      <td className="p-3">
                        <p className={`font-semibold ${isExp ? 'text-red-600 dark:text-red-400' : isExp3d ? 'text-amber-700 dark:text-amber-400' : 'text-slate-700 dark:text-slate-300'}`}>
                          {formatDate(item.exp_date)}
                        </p>
                        {days !== null && (
                          <span className={`text-[10px] font-bold ${isExp ? 'text-red-500' : isExp3d ? 'text-amber-600' : 'text-slate-400'}`}>
                            {days < 0
                              ? `Vencido há ${Math.abs(days)} dia(s)`
                              : days === 0
                              ? 'Vence HOJE!'
                              : `Vence em ${days} dia(s)`}
                          </span>
                        )}
                      </td>
                      <td className="p-3">
                        {item.is_trial ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                            TESTE
                          </span>
                        ) : item.status === 'bloqueado' ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-800">
                            BLOQUEADO
                          </span>
                        ) : isExp ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-800">
                            EXPIRADO
                          </span>
                        ) : isExp3d ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                            PRESTES A VENCER
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            ATIVO
                          </span>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            onClick={() => openChargeModal(item)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-[11px] font-semibold"
                            title="Cobrar / Enviar mensagem usando o template via OpenWA"
                          >
                            <MessageSquare className="w-3 h-3" />
                            {item.whatsapp || 'Sem número'}
                          </button>
                          {waValidityMap[item.id] === 'valid' && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">WA OK</span>
                          )}
                          {waValidityMap[item.id] === 'invalid' && (
                            <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">Sem WA</span>
                          )}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="flex items-center justify-end gap-1 flex-wrap">
                          {item.is_trial && (
                            <button
                              onClick={() => setActivateTarget(item)}
                              className="px-2 py-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-[11px] font-semibold"
                            >
                              Ativar
                            </button>
                          )}
                          <button
                            onClick={() => handleSendRenewalRequest(item)}
                            disabled={requestingRenewalId === item.id}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold disabled:opacity-60"
                            title="Cobrar / Enviar solicitação de renovação via OpenWA (template + link)"
                          >
                            {requestingRenewalId === item.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Send className="w-3 h-3" />
                            )}
                            Cobrar
                          </button>
                          <button
                            onClick={() => setExtendTarget(item)}
                            className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                            title="Renovar / Estender validade"
                          >
                            <CalendarPlus className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleAdd48h(item)}
                            className="px-1.5 py-1 rounded-lg text-[10px] font-bold text-amber-700 bg-amber-50 hover:bg-amber-100"
                            title="Adicionar 48h bônus"
                          >
                            +48h
                          </button>
                          <button
                            onClick={() => openManagePlan(item)}
                            className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Gerenciar plano e addons"
                          >
                            <Sliders className="w-4 h-4" />
                          </button>
                          {item.external_id && (
                            <button
                              onClick={() => openAppActivation(item)}
                              className="p-1.5 rounded-lg text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-950/40"
                              title="Ativar aplicativo parceiro"
                            >
                              <Smartphone className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            onClick={() => handleToggleStatus(item)}
                            className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title={item.status === 'bloqueado' ? 'Desbloquear' : 'Bloquear'}
                          >
                            {item.status === 'bloqueado' ? <Unlock className="w-4 h-4 text-emerald-600" /> : <Lock className="w-4 h-4 text-amber-600" />}
                          </button>
                          <button
                            onClick={() => handleDeleteLine(item)}
                            className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                            title="Excluir cliente"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Criar Cliente */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleCreateClient} className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-5 space-y-4 border border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Novo Cliente IPTV / P2P</h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="font-semibold block mb-1">Nome / Observações</label>
                <input type="text" value={newNotes} onChange={(e) => setNewNotes(e.target.value)} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700" placeholder="Ex: João da Silva" />
              </div>
              <div>
                <label className="font-semibold block mb-1">WhatsApp (com DDI)</label>
                <input type="text" value={newWhatsapp} onChange={(e) => setNewWhatsapp(e.target.value)} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700" placeholder="5593999999999" />
              </div>
              <div>
                <label className="font-semibold block mb-1">País</label>
                <input type="text" value={newCountry} onChange={(e) => setNewCountry(e.target.value)} required className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700" />
              </div>
              <div>
                <label className="font-semibold block mb-1">Unidade de Validade</label>
                <select value={newPeriodType} onChange={(e) => setNewPeriodType(e.target.value as 'months' | 'days')} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700">
                  <option value="months">Meses</option>
                  <option value="days">Dias</option>
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Quantidade</label>
                <input type="number" min={1} value={newPeriodValue} onChange={(e) => setNewPeriodValue(Number(e.target.value))} required className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700" />
              </div>
              <div className="col-span-2">
                <label className="font-semibold block mb-1">Plano</label>
                <select value={newPlanId} onChange={(e) => setNewPlanId(Number(e.target.value))} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700">
                  {ENUM_PLANS.map((p) => (
                    <option key={p.id} value={p.id}>{p.id} - {p.name}</option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="font-semibold block mb-1">Pacote IPTV</label>
                <select value={newIptvPkg} onChange={(e) => setNewIptvPkg(Number(e.target.value))} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700">
                  {ENUM_IPTV_PACKAGES.map((p) => (
                    <option key={p.id} value={p.id}>{p.region} — {p.name}</option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="font-semibold block mb-1">Pacote P2P</label>
                <select value={newP2pPkg} onChange={(e) => setNewP2pPkg(e.target.value)} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700">
                  {ENUM_P2P_PACKAGES.map((p) => (
                    <option key={p.id} value={p.id}>{p.region} — {p.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Telas IPTV</label>
                <input type="number" min={0} value={newAccessIptv} onChange={(e) => setNewAccessIptv(Number(e.target.value))} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700" />
              </div>
              <div>
                <label className="font-semibold block mb-1">Telas Nexus</label>
                <input type="number" min={0} value={newAccessNexus} onChange={(e) => setNewAccessNexus(Number(e.target.value))} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowCreateModal(false)} className="px-4 py-2 text-xs rounded-xl border dark:border-slate-700">Cancelar</button>
              <button type="submit" disabled={submitting} className="px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50">
                {submitting ? 'Criando...' : 'Criar Cliente'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Gerar Teste */}
      {showTestModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-5 space-y-4 border border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-500" />
              Gerar Conta de Teste (Trial)
            </h2>
            {generatedTrial ? (
              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-1 font-mono">
                  <p><strong>Usuário:</strong> {generatedTrial.username}</p>
                  <p><strong>Senha:</strong> {generatedTrial.password}</p>
                  <p><strong>Expira em:</strong> {formatDate(generatedTrial.expDate || generatedTrial.exp_date)}</p>
                  {generatedTrial.access_code && <p><strong>Access Code:</strong> {generatedTrial.access_code}</p>}
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => copyCredentials(generatedTrial)} className="px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1">
                    <Copy className="w-3.5 h-3.5" /> Copiar
                  </button>
                  <button type="button" onClick={() => sendWhatsAppReminder(generatedTrial)} className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1">
                    <MessageSquare className="w-3.5 h-3.5" /> WhatsApp
                  </button>
                  <button type="button" onClick={() => setShowTestModal(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-white text-xs font-semibold">
                    Fechar
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreateTest} className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold block mb-1">Tipo de Teste</label>
                    <select value={testType} onChange={(e) => setTestType(e.target.value as any)} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700">
                      <option value="standard">Padrão (/lines/test)</option>
                      <option value="krator">Krator (/lines/krator/test)</option>
                      <option value="nexus">Nexus (/lines/nexus/test)</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-semibold block mb-1">Duração (dias)</label>
                    <input type="number" min={1} max={7} value={testDuration} onChange={(e) => setTestDuration(Number(e.target.value))} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700" />
                  </div>
                  <div className="col-span-2">
                    <label className="font-semibold block mb-1">Pacote IPTV</label>
                    <select value={testIptvPkg} onChange={(e) => setTestIptvPkg(Number(e.target.value))} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700">
                      {ENUM_IPTV_PACKAGES.map((p) => (
                        <option key={p.id} value={p.id}>{p.region} — {p.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-2">
                    <label className="font-semibold block mb-1">Pacote P2P</label>
                    <select value={testP2pPkg} onChange={(e) => setTestP2pPkg(e.target.value)} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700">
                      {ENUM_P2P_PACKAGES.map((p) => (
                        <option key={p.id} value={p.id}>{p.region} — {p.name}</option>
                      ))}
                    </select>
                  </div>
                  {testType === 'krator' && (
                    <>
                      <div>
                        <label className="font-semibold block mb-1">Pacote Krator</label>
                        <select value={testKratorPkg} onChange={(e) => setTestKratorPkg(e.target.value)} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700">
                          {ENUM_KRATOR_PACKAGES.map((k) => (
                            <option key={k.id} value={k.id}>{k.name}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="font-semibold block mb-1">Service ID Krator</label>
                        <input type="text" value={testServiceId} onChange={(e) => setTestServiceId(e.target.value)} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700" />
                      </div>
                    </>
                  )}
                  <div className="col-span-2">
                    <label className="font-semibold block mb-1">Nome / Notas</label>
                    <input type="text" value={testNotes} onChange={(e) => setTestNotes(e.target.value)} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700" placeholder="Ex: Cliente interessado" />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setShowTestModal(false)} className="px-4 py-2 rounded-xl border dark:border-slate-700">Cancelar</button>
                  <button type="submit" disabled={submitting} className="px-4 py-2 rounded-xl bg-amber-500 text-white font-semibold hover:bg-amber-600 disabled:opacity-50">
                    {submitting ? 'Gerando...' : 'Gerar Teste'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal Estender */}
      {extendTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleExtendSubmit} className="bg-white dark:bg-slate-900 rounded-2xl max-w-sm w-full p-5 space-y-4 border border-slate-200 dark:border-slate-800 text-xs">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Estender: {extendTarget.notes || extendTarget.username}</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold block mb-1">Tipo</label>
                <select value={extendMode} onChange={(e) => setExtendMode(e.target.value as 'months' | 'days')} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700">
                  <option value="months">Meses</option>
                  <option value="days">Dias</option>
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Quantidade</label>
                <input type="number" min={1} value={extendValue} onChange={(e) => setExtendValue(Number(e.target.value))} required className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setExtendTarget(null)} className="px-3 py-2 rounded-xl border dark:border-slate-700">Cancelar</button>
              <button type="submit" disabled={submitting} className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold">Confirmar</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Ativar Teste */}
      {activateTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleActivateTrialSubmit} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-5 space-y-4 border border-slate-200 dark:border-slate-800 text-xs">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Ativar Teste: {activateTarget.username}</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold block mb-1">Unidade</label>
                <select value={newPeriodType} onChange={(e) => setNewPeriodType(e.target.value as any)} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700">
                  <option value="months">Meses</option>
                  <option value="days">Dias</option>
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Quantidade</label>
                <input type="number" min={1} value={newPeriodValue} onChange={(e) => setNewPeriodValue(Number(e.target.value))} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700" />
              </div>
              <div className="col-span-2">
                <label className="font-semibold block mb-1">Plano</label>
                <select value={newPlanId} onChange={(e) => setNewPlanId(Number(e.target.value))} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700">
                  {ENUM_PLANS.map((p) => (
                    <option key={p.id} value={p.id}>{p.id} - {p.name}</option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="font-semibold block mb-1">Pacote IPTV</label>
                <select value={newIptvPkg} onChange={(e) => setNewIptvPkg(Number(e.target.value))} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700">
                  {ENUM_IPTV_PACKAGES.map((p) => (
                    <option key={p.id} value={p.id}>{p.region} — {p.name}</option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="font-semibold block mb-1">Pacote P2P</label>
                <select value={newP2pPkg} onChange={(e) => setNewP2pPkg(e.target.value)} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700">
                  {ENUM_P2P_PACKAGES.map((p) => (
                    <option key={p.id} value={p.id}>{p.region} — {p.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setActivateTarget(null)} className="px-3 py-2 rounded-xl border dark:border-slate-700">Cancelar</button>
              <button type="submit" disabled={submitting} className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-semibold">Ativar Cliente</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Gerenciar Plano e Addons */}
      {planTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleManagePlanSubmit} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-5 space-y-4 border border-slate-200 dark:border-slate-800 text-xs">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Gerenciar Plano: {planTarget.username}</h2>
            <div className="space-y-3">
              <div>
                <label className="font-semibold block mb-1">Plano</label>
                <select value={editPlanId} onChange={(e) => setEditPlanId(Number(e.target.value))} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700">
                  {ENUM_PLANS.map((p) => (
                    <option key={p.id} value={p.id}>{p.id} - {p.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Pacote IPTV</label>
                <select value={editIptvPkg} onChange={(e) => setEditIptvPkg(Number(e.target.value))} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700">
                  {ENUM_IPTV_PACKAGES.map((p) => (
                    <option key={p.id} value={p.id}>{p.region} — {p.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Pacote P2P</label>
                <select value={editP2pPkg} onChange={(e) => setEditP2pPkg(e.target.value)} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700">
                  {ENUM_P2P_PACKAGES.map((p) => (
                    <option key={p.id} value={p.id}>{p.region} — {p.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Telas IPTV</label>
                  <input type="number" min={0} value={editAccessIptv} onChange={(e) => setEditAccessIptv(Number(e.target.value))} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Telas Nexus</label>
                  <input type="number" min={0} value={editAccessNexus} onChange={(e) => setEditAccessNexus(Number(e.target.value))} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700" />
                </div>
              </div>
              <div>
                <label className="font-semibold block mb-1">Adicionais (Addons)</label>
                <div className="flex flex-wrap gap-2">
                  {ENUM_ADDONS.map((ad) => (
                    <label key={ad.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border dark:border-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editAddons.includes(ad.id)}
                        onChange={() => toggleAddon(ad.id)}
                      />
                      <span>{ad.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPlanTarget(null)} className="px-3 py-2 rounded-xl border dark:border-slate-700">Cancelar</button>
              <button type="submit" disabled={submitting} className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold">Salvar Plano</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Ativar App */}
      {appTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-5 space-y-4 border border-slate-200 dark:border-slate-800 text-xs">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-sky-600" />
              Ativar Aplicativo: {appTarget.username}
            </h2>
            <form onSubmit={handleActivateAppSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Aplicativo</label>
                  {appsList.length > 0 ? (
                    <select value={appCode} onChange={(e) => setAppCode(e.target.value)} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700">
                      {appsList.map((a) => (
                        <option key={a.code} value={a.code}>{a.name || a.code}</option>
                      ))}
                    </select>
                  ) : (
                    <input type="text" value={appCode} onChange={(e) => setAppCode(e.target.value)} required className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700" placeholder="BrasilIPTV" />
                  )}
                </div>
                <div>
                  <label className="font-semibold block mb-1">MAC / Código</label>
                  <input type="text" value={appMac} onChange={(e) => setAppMac(e.target.value)} required className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700" placeholder="AA:BB:CC:DD:EE:FF" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Nome Playlist (máx 30)</label>
                  <input type="text" maxLength={30} value={appPlaylist} onChange={(e) => setAppPlaylist(e.target.value)} required className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Device Key (se exigido)</label>
                  <input type="text" maxLength={64} value={appDeviceKey} onChange={(e) => setAppDeviceKey(e.target.value)} className="w-full p-2 rounded-lg border dark:bg-slate-800 dark:border-slate-700" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAppTarget(null)} className="px-3 py-2 rounded-xl border dark:border-slate-700">Fechar</button>
                <button type="submit" disabled={submitting} className="px-4 py-2 rounded-xl bg-sky-600 text-white font-semibold hover:bg-sky-700 disabled:opacity-50">
                  {submitting ? 'Enviando...' : 'Ativar App'}
                </button>
              </div>
            </form>

            {appActivations.length > 0 && (
              <div className="border-t dark:border-slate-800 pt-3 space-y-1.5">
                <p className="font-bold text-[11px] uppercase text-slate-500">Histórico de Ativações</p>
                <div className="max-h-36 overflow-y-auto space-y-1">
                  {appActivations.map((act) => (
                    <div key={act.id} className="flex items-center justify-between p-2 rounded-lg bg-slate-50 dark:bg-slate-800 text-[11px]">
                      <span><strong>{act.app_name}</strong> ({act.mac})</span>
                      <span className="font-bold uppercase">{act.status}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL COBRAR / ESCOLHER PLANO & PERÍODO */}
      {chargeTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-xl w-full p-5 space-y-4 border border-slate-200 dark:border-slate-800 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Send className="w-4 h-4 text-emerald-600" />
                Cobrar / Renovar: {chargeTarget.notes?.trim() || chargeTarget.username}
              </h2>
              <span className="text-[11px] font-mono text-slate-500">
                {chargeTarget.whatsapp || 'Sem WhatsApp'}
              </span>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 flex flex-wrap items-center justify-between gap-2">
              <span>
                Plano atual: <strong>{chargeTarget.plan_name || 'Essencial 2 IPTV + 1 P2P'}</strong>
              </span>
              <span>
                Créditos no painel:{' '}
                <strong className={creditsBalance !== null && creditsBalance < chargeMonths ? 'text-red-600' : 'text-emerald-600'}>
                  {creditsBalance !== null ? creditsBalance : 'Não consultado'}
                </strong>
              </span>
            </div>

            {/* Seleção de Período */}
            <div className="space-y-1.5">
              <label className="font-semibold block">1. Escolha o período:</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {([1, 3, 6, 12] as const).map((m) => {
                  const price = Number(planPrices[`${m}m`] ?? (m * 30));
                  const active = chargeMonths === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setChargeMonths(m)}
                      className={`p-2 rounded-xl border text-center transition-colors ${
                        active
                          ? 'bg-emerald-600 text-white border-emerald-600 font-bold'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div>{m === 1 ? '1 Mês' : `${m} Meses`}</div>
                      <div className={`text-[11px] ${active ? 'text-emerald-100' : 'text-slate-500'}`}>
                        R$ {price.toFixed(2)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Seleção de Novo Plano */}
            <div className="space-y-1.5">
              <label className="font-semibold block">2. Escolher um novo plano (opcional):</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setChargeNewPlanId(null)}
                  className={`p-2 rounded-xl border text-left transition-colors ${
                    chargeNewPlanId === null
                      ? 'bg-indigo-600 text-white border-indigo-600 font-semibold'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Manter plano atual ({chargeTarget.plan_name || 'Atual'})
                </button>
                {ENUM_PLANS.map((p) => {
                  const active = chargeNewPlanId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setChargeNewPlanId(p.id)}
                      className={`p-2 rounded-xl border text-left transition-colors ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-600 font-semibold'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {p.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Aviso de Crédito do Painel */}
            {creditsBalance !== null && creditsBalance < chargeMonths ? (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <span>
                  Painel sem crédito suficiente ({creditsBalance} disponível vs {chargeMonths} necessário). Ao enviar, o cliente será informado que o acesso será ajustado no painel e receberá o link para realizar o pagamento.
                </span>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                <span>
                  {creditsBalance !== null
                    ? `Painel com ${creditsBalance} crédito(s): você pode ativar/renovar direto agora ou enviar o link de cobrança.`
                    : 'Você pode enviar o link de cobrança pelo template ou ativar/renovar direto no painel.'}
                </span>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t dark:border-slate-800">
              <button
                type="button"
                onClick={() => setChargeTarget(null)}
                className="px-3 py-2 rounded-xl border dark:border-slate-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => sendWhatsAppReminder(chargeTarget)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-semibold"
                title="Abrir wa.me no navegador"
              >
                Abrir wa.me
              </button>
              {(creditsBalance === null || creditsBalance >= chargeMonths) && (
                <button
                  type="button"
                  onClick={handleChargeDirectActivate}
                  disabled={chargingAction !== null}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {chargingAction === 'activate' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                  Ativar Direto + WhatsApp
                </button>
              )}
              <button
                type="button"
                onClick={handleChargeSendLink}
                disabled={chargingAction !== null}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                {chargingAction === 'send' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Enviar Cobrança (OpenWA)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
