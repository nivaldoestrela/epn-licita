export type SupabaseConfig = {
  url: string;
  anonKey: string;
};

// Aceita a URL do projeto com ou sem o sufixo "/rest/v1" e sem barras no fim.
export function normalizarUrlSupabase(url: string): string {
  return url
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/rest\/v1$/, "")
    .replace(/\/+$/, "");
}

// Lê a configuração pública do Supabase. Retorna null quando ainda não configurada.
export function supabaseConfig(): SupabaseConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) return null;

  return {
    url: normalizarUrlSupabase(url),
    anonKey: anonKey.trim(),
  };
}
