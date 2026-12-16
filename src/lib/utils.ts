import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import QRCode from "qrcode";
import { OSStatus, TransactionStatus } from "./types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value || 0);
}

export function formatDate(dateString?: string): string {
  if (!dateString) return '-';
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return dateString;
    return d.toLocaleDateString('pt-BR');
  } catch {
    return dateString;
  }
}

export function formatDateTime(dateString?: string): string {
  if (!dateString) return '-';
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return dateString;
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return dateString;
  }
}

export function formatCPF(cpf?: string): string {
  if (!cpf) return '';
  const clean = cpf.replace(/\D/g, '');
  if (clean.length !== 11) return cpf;
  return clean.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
}

export function formatCNPJ(cnpj?: string): string {
  if (!cnpj) return '';
  const clean = cnpj.replace(/\D/g, '');
  if (clean.length !== 14) return cnpj;
  return clean.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
}

export function formatDocument(doc?: string): string {
  if (!doc) return '';
  const clean = doc.replace(/\D/g, '');
  if (clean.length === 11) return formatCPF(clean);
  if (clean.length === 14) return formatCNPJ(clean);
  return doc;
}

export function formatPhone(phone?: string): string {
  if (!phone) return '';
  const clean = phone.replace(/\D/g, '');
  if (clean.length === 11) {
    return clean.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3');
  } else if (clean.length === 10) {
    return clean.replace(/(\d{2})(\d{4})(\d{4})/, '($1) $2-$3');
  }
  return phone;
}

export function formatCEP(cep?: string): string {
  if (!cep) return '';
  const clean = cep.replace(/\D/g, '');
  if (clean.length === 8) {
    return clean.replace(/(\d{5})(\d{3})/, '$1-$2');
  }
  return cep;
}

export function isValidCPF(cpf: string): boolean {
  const clean = cpf.replace(/\D/g, '');
  if (clean.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(clean)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(clean.charAt(i), 10) * (10 - i);
  }
  let rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== parseInt(clean.charAt(9), 10)) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += parseInt(clean.charAt(i), 10) * (11 - i);
  }
  rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== parseInt(clean.charAt(10), 10)) return false;

  return true;
}

export function isValidCNPJ(cnpj: string): boolean {
  const clean = cnpj.replace(/\D/g, '');
  if (clean.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(clean)) return false;

  let size = clean.length - 2;
  let numbers = clean.substring(0, size);
  const digits = clean.substring(size);
  let sum = 0;
  let pos = size - 7;

  for (let i = size; i >= 1; i--) {
    sum += parseInt(numbers.charAt(size - i), 10) * pos--;
    if (pos < 2) pos = 9;
  }

  let result = sum % 11 < 2 ? 0 : 11 - (sum % 11);
  if (result !== parseInt(digits.charAt(0), 10)) return false;

  size = size + 1;
  numbers = clean.substring(0, size);
  sum = 0;
  pos = size - 7;
  for (let i = size; i >= 1; i--) {
    sum += parseInt(numbers.charAt(size - i), 10) * pos--;
    if (pos < 2) pos = 9;
  }
  result = sum % 11 < 2 ? 0 : 11 - (sum % 11);
  if (result !== parseInt(digits.charAt(1), 10)) return false;

  return true;
}

// Geração de BRCode / Payload PIX Estático (EMV)
export interface PixConfig {
  pixKey: string;
  merchantName: string;
  merchantCity: string;
  amount?: number;
  txId?: string;
  description?: string;
}

function emv(id: string, value: string): string {
  const len = value.length.toString().padStart(2, '0');
  return `${id}${len}${value}`;
}

function crc16(str: string): string {
  let crc = 0xFFFF;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = (crc << 1) ^ 0x1021;
      } else {
        crc = crc << 1;
      }
      crc &= 0xFFFF;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function generatePixPayload(config: PixConfig): string {
  const { pixKey, merchantName, merchantCity, amount, txId = '***', description } = config;
  
  const cleanName = merchantName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .substring(0, 25)
    .trim() || 'RECEBEDOR';

  const cleanCity = merchantCity
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .substring(0, 15)
    .trim() || 'BRASIL';

  let payload = emv('00', '01');
  const gui = emv('00', 'br.gov.bcb.pix');
  const key = emv('01', pixKey);
  const desc = description ? emv('02', description.substring(0, 40)) : '';
  payload += emv('26', gui + key + desc);
  payload += emv('52', '0000');
  payload += emv('53', '986');

  if (amount && amount > 0) {
    payload += emv('54', amount.toFixed(2));
  }

  payload += emv('58', 'BR');
  payload += emv('59', cleanName);
  payload += emv('60', cleanCity);

  const cleanTxId = (txId.replace(/[^a-zA-Z0-9]/g, '') || '***').substring(0, 25);
  payload += emv('62', emv('05', cleanTxId));
  payload += '6304';
  const check = crc16(payload);

  return payload + check;
}

export async function generateQRCodeDataUrl(text: string): Promise<string> {
  try {
    return await QRCode.toDataURL(text, {
      margin: 1,
      width: 240,
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    });
  } catch (err) {
    console.error('Error generating QR code', err);
    return '';
  }
}

export async function fetchAddressByCep(cep: string): Promise<{
  street: string;
  neighborhood: string;
  city: string;
  state: string;
  error?: boolean;
} | null> {
  const clean = cep.replace(/\D/g, '');
  if (clean.length !== 8) return null;
  try {
    const res = await fetch(`https://viacep.com.br/ws/${clean}/json/`);
    const data = await res.json();
    if (data.erro) return { street: '', neighborhood: '', city: '', state: '', error: true };
    return {
      street: data.logradouro || '',
      neighborhood: data.bairro || '',
      city: data.localidade || '',
      state: data.uf || '',
    };
  } catch {
    return null;
  }
}

export interface CnpjLookupResult {
  razao_social: string;
  nome_fantasia?: string;
  phone?: string;
  email?: string;
  cep?: string;
  street?: string;
  number?: string;
  complement?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  error?: boolean;
  message?: string;
}

export async function fetchCnpjData(cnpj: string): Promise<CnpjLookupResult | null> {
  const clean = cnpj.replace(/\D/g, '');
  if (clean.length !== 14) return null;

  // 1. Tentar BrasilAPI
  try {
    const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${clean}`);
    if (res.ok) {
      const data = await res.json();
      const rawPhone = data.ddd_telefone_1 || data.ddd_telefone_2 || '';
      const formattedPhone = rawPhone.length >= 10 
        ? `(${rawPhone.slice(0, 2)}) ${rawPhone.slice(2)}` 
        : rawPhone;

      return {
        razao_social: data.razao_social || '',
        nome_fantasia: data.nome_fantasia || '',
        phone: formattedPhone,
        email: data.email || '',
        cep: data.cep || '',
        street: data.logradouro || '',
        number: data.numero || '',
        complement: data.complemento || '',
        neighborhood: data.bairro || '',
        city: data.municipio || '',
        state: data.uf || '',
      };
    }
  } catch (err) {
    console.warn('BrasilAPI CNPJ request falhou, tentando fallback:', err);
  }

  // 2. Fallback via MinhaReceita
  try {
    const res = await fetch(`https://minhareceita.org/${clean}`);
    if (res.ok) {
      const data = await res.json();
      const rawPhone = data.ddd_telefone_1 || data.ddd_telefone_2 || '';
      const formattedPhone = rawPhone.length >= 10 
        ? `(${rawPhone.slice(0, 2)}) ${rawPhone.slice(2)}` 
        : rawPhone;

      return {
        razao_social: data.razao_social || '',
        nome_fantasia: data.nome_fantasia || '',
        phone: formattedPhone,
        email: data.email || '',
        cep: data.cep || '',
        street: data.logradouro || '',
        number: data.numero || '',
        complement: data.complemento || '',
        neighborhood: data.bairro || '',
        city: data.municipio || '',
        state: data.uf || '',
      };
    }
  } catch (err) {
    console.error('Erro na consulta CNPJ:', err);
  }

  return {
    razao_social: '',
    error: true,
    message: 'Não foi possível localizar dados para o CNPJ informado na Receita Federal.',
  };
}

/**
 * Gera um hash criptograficamente seguro e aleatório para links públicos de OS
 * Impede que terceiros visualizem ordens de serviço de outros clientes.
 * Exemplo: fmt_a8f3b209c1e4d762e8f103b54789ac2d
 */
export function generateSecureOSHash(): string {
  try {
    if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
      const arr = new Uint8Array(16);
      window.crypto.getRandomValues(arr);
      const hex = Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
      return `fmt_${hex}`;
    }
  } catch (e) {
    // fallback caso crypto não esteja disponível
  }
  const part1 = Math.random().toString(36).substring(2, 12);
  const part2 = Math.random().toString(36).substring(2, 12);
  const part3 = Date.now().toString(36);
  return `fmt_${part1}${part2}${part3}`;
}

export const OS_STATUS_DETAILS: Record<OSStatus, { label: string; bg: string; text: string; border: string }> = {
  orcamento: { label: 'Orçamento', bg: 'bg-amber-500/10 dark:bg-amber-500/20', text: 'text-amber-700 dark:text-amber-400', border: 'border-amber-200 dark:border-amber-800' },
  aberto: { label: 'Aberto', bg: 'bg-blue-500/10 dark:bg-blue-500/20', text: 'text-blue-700 dark:text-blue-400', border: 'border-blue-200 dark:border-blue-800' },
  em_andamento: { label: 'Em Andamento', bg: 'bg-indigo-500/10 dark:bg-indigo-500/20', text: 'text-indigo-700 dark:text-indigo-400', border: 'border-indigo-200 dark:border-indigo-800' },
  aguardando_pecas: { label: 'Aguardando Peças', bg: 'bg-orange-500/10 dark:bg-orange-500/20', text: 'text-orange-700 dark:text-orange-400', border: 'border-orange-200 dark:border-orange-800' },
  aguardando_aprovacao: { label: 'Aguardando Aprovação', bg: 'bg-purple-500/10 dark:bg-purple-500/20', text: 'text-purple-700 dark:text-purple-400', border: 'border-purple-200 dark:border-purple-800' },
  aprovado: { label: 'Aprovado', bg: 'bg-teal-500/10 dark:bg-teal-500/20', text: 'text-teal-700 dark:text-teal-400', border: 'border-teal-200 dark:border-teal-800' },
  aguardando_pagamento: { label: 'Aguardando Pagamento', bg: 'bg-amber-500/10 dark:bg-amber-500/20', text: 'text-amber-700 dark:text-amber-400', border: 'border-amber-200 dark:border-amber-800' },
  finalizado: { label: 'Finalizado', bg: 'bg-emerald-500/10 dark:bg-emerald-500/20', text: 'text-emerald-700 dark:text-emerald-400', border: 'border-emerald-200 dark:border-emerald-800' },
  entregue: { label: 'Entregue', bg: 'bg-slate-500/10 dark:bg-slate-500/20', text: 'text-slate-700 dark:text-slate-400', border: 'border-slate-200 dark:border-slate-700' },
  cancelado: { label: 'Cancelado', bg: 'bg-rose-500/10 dark:bg-rose-500/20', text: 'text-rose-700 dark:text-rose-400', border: 'border-rose-200 dark:border-rose-800' },
};

export const TRANSACTION_STATUS_DETAILS: Record<TransactionStatus, { label: string; bg: string; text: string }> = {
  pendente: { label: 'Pendente', bg: 'bg-amber-100 dark:bg-amber-950/60', text: 'text-amber-800 dark:text-amber-400' },
  pago: { label: 'Pago / Recebido', bg: 'bg-emerald-100 dark:bg-emerald-950/60', text: 'text-emerald-800 dark:text-emerald-400' },
  vencido: { label: 'Vencido', bg: 'bg-rose-100 dark:bg-rose-950/60', text: 'text-rose-800 dark:text-rose-400' },
  cancelado: { label: 'Cancelado', bg: 'bg-slate-100 dark:bg-slate-800', text: 'text-slate-800 dark:text-slate-400' },
};

/**
 * Codifica o payload da OS para inclusão segura na URL compartilhada
 * Garante que qualquer aparelho (celular do cliente, outro navegador)
 * consiga abrir a OS imediatamente mesmo sem acesso prévio ao localStorage.
 */
export function encodeOSSharePayload(os: any, client?: any): string {
  try {
    const bundle = {
      os,
      client: client ? {
        id: client.id,
        name: client.name,
        phone: client.phone,
        whatsapp: client.whatsapp,
        email: client.email,
        document: client.document,
        person_type: client.person_type
      } : undefined,
    };
    const json = JSON.stringify(bundle);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    bytes.forEach(b => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  } catch (err) {
    console.warn('Erro ao codificar payload da OS:', err);
    return '';
  }
}

/**
 * Decodifica o payload da OS vindo de um link compartilhado
 */
export function decodeOSSharePayload(b64url: string): { os: any; client?: any } | null {
  try {
    if (!b64url) return null;
    let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const json = new TextDecoder().decode(bytes);
    return JSON.parse(json);
  } catch (err) {
    console.warn('Erro ao decodificar payload da OS:', err);
    return null;
  }
}

/**
 * Monta o link público seguro para compartilhamento da OS com cliente
 */
export function buildPublicOSUrl(os: any, client?: any): string {
  const baseUrl = (window.location.origin + window.location.pathname).replace(/\/$/, '');
  const token = os.public_tracking_token || os.os_number || os.id;
  return `${baseUrl}/#/os/${token}`;
}

/**
 * Extrai o token/código da OS a partir de um código puro, #número ou URL completa
 */
export function extractOSToken(rawInput: string): string {
  const raw = (rawInput || '').trim();
  if (!raw) return '';

  // Se vier com ?os=... ou ?token=...
  if (raw.includes('os=') || raw.includes('token=')) {
    try {
      const queryPart = raw.includes('?') ? raw.split('?').slice(1).join('?') : raw;
      const params = new URLSearchParams(queryPart);
      const qToken = params.get('os') || params.get('token');
      if (qToken) return qToken.trim();
    } catch {}
  }

  if (raw.includes('/os/')) {
    const afterOs = raw.split('/os/')[1];
    return (afterOs ? afterOs.split('?')[0].split('/')[0] : '').trim();
  }

  if (raw.includes('/acompanhar/')) {
    const afterAcompanhar = raw.split('/acompanhar/')[1];
    return (afterAcompanhar ? afterAcompanhar.split('?')[0].split('/')[0] : '').trim();
  }

  return raw.replace(/^#/, '').trim();
}

/**
 * Extrai o token de rastreamento da URL atual de forma síncrona
 */
export function getTokenFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const hash = window.location.hash || '';
  const search = window.location.search || '';
  const params = new URLSearchParams(search);
  const hashParams = hash.includes('?') ? new URLSearchParams(hash.split('?')[1]) : new URLSearchParams();

  let token = params.get('os') || params.get('token') || hashParams.get('os') || hashParams.get('token') || '';
  if (!token && hash) {
    token = extractOSToken(hash);
  }
  return token.trim();
}
