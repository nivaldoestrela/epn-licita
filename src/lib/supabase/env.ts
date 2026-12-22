export type SupabaseConfig = {
  url: string;
  anonKey: string;
};

// Lê a configuração pública do Supabase. Retorna null quando ainda não configurada.
export function supabaseConfig(): SupabaseConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) return null;

  return {
    url: url.trim().replace(/\/+$/, "").replace(/\/rest\/v1$/, ""),
    anonKey: anonKey.trim(),
  };
}
