// Conexão do coletor com o Supabase usando a chave service role (somente servidor/CI).
import { createClient } from "@supabase/supabase-js";
import { normalizarUrlSupabase } from "../../src/lib/supabase/env.ts";

export function criarClienteBanco() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !chave) {
    throw new Error(
      "Defina SUPABASE_URL (ou NEXT_PUBLIC_SUPABASE_URL) e SUPABASE_SERVICE_ROLE_KEY no ambiente.",
    );
  }

  return createClient(normalizarUrlSupabase(url), chave, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type ClienteBanco = ReturnType<typeof criarClienteBanco>;

// Garante que a consulta ao banco deu certo; caso contrário, lança erro com contexto.
export function exigir<T>(
  resposta: { data: T | null; error: { message: string } | null },
  contexto: string,
): T {
  if (resposta.error) throw new Error(`${contexto}: ${resposta.error.message}`);
  return resposta.data as T;
}
