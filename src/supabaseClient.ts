// Supabase Client
import { createClient } from '@supabase/supabase-js'

// URL e chave vêm das variáveis de ambiente do Vercel (fallback = valores do projeto)
const env: Record<string, string | undefined> =
  (typeof process !== 'undefined' && process.env) || {}
const supabaseUrl = env.SUPABASE_URL || 'https://qwbeumgbwknmzeoxnrvz.supabase.co'
const supabaseAnonKey = env.SUPABASE_ANON_KEY || 'sb_publishable_lAylmI2BmXUYSkD1xK8hGA_3b7e33-5'

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshSession: true,
    storage: typeof window !== 'undefined' ? localStorage : undefined,
  }
})
