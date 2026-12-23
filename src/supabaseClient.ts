// Supabase Client
import { createClient } from '@supabase/supabase-js'

// ---------- Utilidade: client por "igreja" (tenant) ----------
/**
 * Cria um client Supabase apontado para o projeto da igreja especificada.
 * Se url/key não forem informados, usa os valores padrão do projeto IPBA.
 */
export function createChurchClient(
  url?: string,
  anonKey?: string
) {
  const baseUrl = url || (typeof process !== 'undefined' && process.env
    ? (process.env.NEXT_PUBLIC_SUPABASE_URL ||
      'https://qwbeumgbwknmzeoxnrvz.supabase.co')
    : 'https://qwbeumgbwknmzeoxnrvz.supabase.co')
  const baseKey = anonKey || (typeof process !== 'undefined' && process.env
    ? (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      'sb_publishable_lAylmI2BmXUYSkD1xK8hGA_3b7e33-5')
    : 'sb_publishable_lAylmI2BmXUYSkD1xK8hGA_3b7e33-5')

  return createClient(baseUrl, baseKey, {
    auth: {
      persistSession: true,
      autoRefreshSession: true,
      storage: typeof window !== 'undefined' ? localStorage : undefined,
    },
  })
}

// Client padrão (IPBA) — usado quando o app começa sem slug definido
export const supabase = createChurchClient()

// Exporta a função pra o boot do app trocar de tenant dinamicamente
export type { createChurchClient }
