import React, { useState } from 'react';
import { ServiceOrder, Client } from '../../lib/types';
import { useAppStore } from '../../lib/store';
import { formatCurrency } from '../../lib/utils';
import { X, Copy, Check, ExternalLink, FileText, Save } from 'lucide-react';

interface ISSNetModalProps {
  os: ServiceOrder;
  client?: Client;
  onClose: () => void;
}

const ISSNET_URL = 'https://www.issnetonline.com.br/oriximina/online/Default/Master.aspx';

export const ISSNetModal: React.FC<ISSNetModalProps> = ({ os, client, onClose }) => {
  const { updateServiceOrder } = useAppStore();
  const [nfseNumber, setNfseNumber] = useState(os.nfse_number || '');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const serviceLines = (os.services || []).map(s => `${s.quantity}x ${s.name} (${formatCurrency(s.subtotal)})`).join('; ');
  const description = [
    `Prestação de serviço referente à OS #${os.os_number}`,
    `Equipamento: ${os.equipment_type} ${os.brand || ''} ${os.model || ''}`.trim(),
    serviceLines ? `Serviços: ${serviceLines}` : (os.solution_applied || os.reported_defect || 'Manutenção técnica especializada'),
  ].filter(Boolean).join(' | ');

  const copyValue = (key: string, value: string) => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleSaveNfse = () => {
    updateServiceOrder(os.id, { nfse_number: nfseNumber.trim() });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const CopyBtn = ({ field, value }: { field: string; value: string }) => (
    <button
      type="button"
      onClick={() => copyValue(field, value)}
      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
    >
      {copiedField === field ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
      <span>{copiedField === field ? 'Copiado' : 'Copiar'}</span>
    </button>
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white dark:bg-slate-900 w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Assistente NFS-e ISSNet (Oriximiná - PA)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                OS #{os.os_number} • Copie os campos prontos para emitir no portal
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-3 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[11px] text-slate-500 block">CPF/CNPJ do Tomador (Cliente)</span>
              <strong className="font-mono text-slate-900 dark:text-white break-all">{client?.document || 'Não informado'}</strong>
            </div>
            <CopyBtn field="doc" value={client?.document || ''} />
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[11px] text-slate-500 block">Nome / Razão Social do Tomador</span>
              <strong className="text-slate-900 dark:text-white break-words">{client?.name || 'Cliente'}</strong>
            </div>
            <CopyBtn field="name" value={client?.name || ''} />
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[11px] text-slate-500 block">Discriminação do Serviço</span>
              <p className="text-slate-800 dark:text-slate-200 mt-0.5 break-words">{description}</p>
            </div>
            <CopyBtn field="desc" value={description} />
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
            <div>
              <span className="text-[11px] text-slate-500 block">Valor do Serviço (R$)</span>
              <strong className="text-emerald-600 dark:text-emerald-400 font-mono text-sm">
                {os.total_amount.toFixed(2).replace('.', ',')}
              </strong>
            </div>
            <CopyBtn field="val" value={os.total_amount.toFixed(2).replace('.', ',')} />
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <label className="font-semibold text-slate-700 dark:text-slate-300 block">
              Registrar Nº da NFS-e Emitida na OS
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Ex: 202600000012"
                value={nfseNumber}
                onChange={(e) => setNfseNumber(e.target.value)}
                className="flex-1 p-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
              <button
                type="button"
                onClick={handleSaveNfse}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savedNotice ? 'Salvo!' : 'Salvar'}</span>
              </button>
            </div>
          </div>
        </div>

        <div className="shrink-0 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Fechar
          </button>
          <a
            href={ISSNET_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Abrir Portal ISSNet Oriximiná</span>
          </a>
        </div>
      </div>
    </div>
  );
};
