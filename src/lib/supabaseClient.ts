import { createClient, SupabaseClient } from '@supabase/supabase-js';

const viteEnv = (import.meta as unknown as { env?: Record<string, string> }).env;
export const DEFAULT_SUPABASE_URL =
  viteEnv?.VITE_SUPABASE_URL || 'https://qovxwtylbyfhuficavjz.supabase.co';
export const DEFAULT_SUPABASE_KEY =
  viteEnv?.VITE_SUPABASE_ANON_KEY || 'sb_publishable_wbe-ee2hxNf9d_ZfqmyffA_KWLUioVa';

export function getCleanSupabaseUrl(url?: string): string {
  const raw = url || localStorage.getItem('mapos_pf_supabase_url') || DEFAULT_SUPABASE_URL;
  return raw.replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '').trim();
}

export function getSupabaseAnonKey(key?: string): string {
  return (key || localStorage.getItem('mapos_pf_supabase_key') || DEFAULT_SUPABASE_KEY).trim();
}

let clientInstance: SupabaseClient | null = null;
let lastUrl = '';
let lastKey = '';

/**
 * Remove tokens antigos persistidos em localStorage para garantir que a sessão
 * nunca permaneça salva após fechar o navegador/aba.
 */
export function clearLegacyLocalAuthStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('fmtech_auth_user');
    localStorage.removeItem('fmtech_admin_credentials');
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('sb-') && key.endsWith('-auth-token')) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignora falhas de acesso ao storage
  }
}

export function getSupabaseClient(url?: string, anonKey?: string): SupabaseClient {
  const finalUrl = getCleanSupabaseUrl(url);
  const finalKey = getSupabaseAnonKey(anonKey);

  if (!clientInstance || lastUrl !== finalUrl || lastKey !== finalKey) {
    lastUrl = finalUrl;
    lastKey = finalKey;
    clearLegacyLocalAuthStorage();
    clientInstance = createClient(finalUrl, finalKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storage: typeof window !== 'undefined' ? window.sessionStorage : undefined,
      },
    });
  }

  return clientInstance;
}

/**
 * Redimensiona/comprime imagem no navegador caso precise de fallback em DataURL
 */
function compressImageToDataUrl(file: File, maxDim = 900): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler arquivo de imagem'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(reader.result as string);
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(mime, 0.82));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Faz upload de imagem para o Supabase Storage (bucket 'fmtech-assets')
 * com fallback automático para DataURL comprimido se o bucket não existir.
 */
export async function uploadImageToSupabaseStorage(
  file: File,
  folder: 'logos' | 'signatures' | 'os-photos',
  url?: string,
  anonKey?: string
): Promise<{ publicUrl: string; fromStorage: boolean }> {
  const client = getSupabaseClient(url, anonKey);
  const ext = (file.name.split('.').pop() || 'png').replace(/[^a-zA-Z0-9]/g, '');
  const filePath = `${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;

  try {
    const { error } = await client.storage
      .from('fmtech-assets')
      .upload(filePath, file, { upsert: true, contentType: file.type });

    if (!error) {
      // Prefere URL assinada (compatível com bucket privado) e usa URL pública apenas como fallback
      const { data: signedData } = await client.storage
        .from('fmtech-assets')
        .createSignedUrl(filePath, 60 * 60 * 24 * 365);
      if (signedData?.signedUrl) {
        return { publicUrl: signedData.signedUrl, fromStorage: true };
      }
      const { data } = client.storage.from('fmtech-assets').getPublicUrl(filePath);
      if (data?.publicUrl) {
        return { publicUrl: data.publicUrl, fromStorage: true };
      }
    }
  } catch (err) {
    console.warn('Fallback para imagem comprimida local:', err);
  }

  const compressed = await compressImageToDataUrl(file);
  return { publicUrl: compressed, fromStorage: false };
}
