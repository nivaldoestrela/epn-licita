import { NextResponse } from "next/server";

// Diagnóstico temporário: informa só presença e formato das variáveis (nunca os valores).
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function info(nome: string) {
  const bruto = process.env[nome];
  const valor = (bruto ?? "").trim();
  let urlValida: boolean | null = null;
  if (nome.endsWith("_URL")) {
    try {
      urlValida = new URL(valor).protocol === "https:";
    } catch {
      urlValida = false;
    }
  }
  return {
    presente: valor.length > 0,
    tamanho: valor.length,
    temPrefixoDoNome: valor.startsWith(`${nome}=`),
    temQuebraDeLinha: /[\r\n]/.test(bruto ?? ""),
    urlValida,
  };
}

export async function GET() {
  return NextResponse.json(
    {
      NEXT_PUBLIC_SUPABASE_URL: info("NEXT_PUBLIC_SUPABASE_URL"),
      NEXT_PUBLIC_SUPABASE_ANON_KEY: info("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
      SUPABASE_SERVICE_ROLE_KEY: info("SUPABASE_SERVICE_ROLE_KEY"),
      GEMINI_API_KEY: info("GEMINI_API_KEY"),
      GITHUB_ACTIONS_TOKEN: info("GITHUB_ACTIONS_TOKEN"),
      GITHUB_REPOSITORY: info("GITHUB_REPOSITORY"),
    },
    { headers: { "cache-control": "no-store" } },
  );
}
