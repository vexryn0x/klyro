import 'server-only'
import { requireSupabaseEnv } from './env'

export function getServerSupabaseConfig() {
  return {
    url: requireSupabaseEnv('SUPABASE_URL', process.env.SUPABASE_URL),
    anonKey: requireSupabaseEnv(
      'SUPABASE_ANON_KEY',
      process.env.SUPABASE_ANON_KEY
    ),
  }
}
