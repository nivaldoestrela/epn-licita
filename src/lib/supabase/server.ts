import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseConfig } from "./env";

// Cliente Supabase para Server Components, Server Actions e Route Handlers.
// Usa a chave anon + cookies da sessão do usuário (RLS aplicada).
export async function createClient() {
  const config = supabaseConfig();

  if (!config) {
    throw new Error(
      "Supabase não configurado. Preencha NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY no .env.local.",
    );
  }

  const cookieStore = await cookies();

  return createServerClient(config.url, config.anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Chamado durante a renderização de Server Component: o proxy já renova a sessão.
        }
      },
    },
  });
}
