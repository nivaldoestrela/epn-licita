import { NextResponse } from "next/server";
import { criarClienteServico } from "@/lib/matches";
import { geminiConfigurado } from "@/lib/gemini";
import { githubConfigurado } from "@/lib/github";

// Diagnóstico temporário: testa as chaves sem revelar nenhum valor.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  const anon = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();

  let anonStatus: number | string = "erro";
  try {
    const r = await fetch(`${url}/rest/v1/opportunities?select=id&limit=1`, {
      headers: { apikey: anon, Authorization: `Bearer ${anon}` },
    });
    anonStatus = r.status;
  } catch (e) {
    anonStatus = `excecao: ${(e as Error).message.slice(0, 120)}`;
  }

  const servico = criarClienteServico();
  let servicoInfo: Record<string, unknown> = { cliente: Boolean(servico) };
  if (servico) {
    const { data, error } = await servico.from("opportunities").select("id").limit(1);
    servicoInfo = {
      cliente: true,
      erro: error ? { message: error.message.slice(0, 160), code: error.code } : null,
      linhas: data?.length ?? 0,
    };
  }

  return NextResponse.json(
    {
      urlValida: (() => {
        try {
          return new URL(url).protocol === "https:";
        } catch {
          return false;
        }
      })(),
      anonStatus,
      servico: servicoInfo,
      geminiConfigurado: geminiConfigurado(),
      githubConfigurado: githubConfigurado(),
    },
    { headers: { "cache-control": "no-store" } },
  );
}
