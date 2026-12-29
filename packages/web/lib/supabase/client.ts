import { createBrowserClient } from '@supabase/ssr'
import { requireSupabaseEnv } from './env'

export function getPublicSupabaseConfig() {
  return {
    url: requireSupabaseEnv(
      'NEXT_PUBLIC_SUPABASE_URL',
      process.env.NEXT_PUBLIC_SUPABASE_URL
    ),
    anonKey: requireSupabaseEnv(
      'NEXT_PUBLIC_SUPABASE_ANON_KEY',
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ),
  }
}

export function createClient() {
  const { url, anonKey } = getPublicSupabaseConfig()
  return createBrowserClient(url, anonKey)
}
