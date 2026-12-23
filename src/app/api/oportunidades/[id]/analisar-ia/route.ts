import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { criarClienteServico } from "@/lib/matches";
import { analisarComIA } from "@/lib/ia-servidor";

export const runtime = "nodejs";
// A análise lê os documentos, extrai o texto e chama o Gemini; pode levar até ~1 minuto.
export const maxDuration = 60;

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ erro: "Entre na sua conta para usar a IA documental." }, { status: 401 });
  }
  const servico = criarClienteServico();
  if (!servico) {
    return NextResponse.json({ erro: "O servidor não tem a chave de serviço do Supabase configurada." }, { status: 500 });
  }

  // Evita duas análises simultâneas do mesmo usuário para a mesma oportunidade.
  const desde = new Date(Date.now() - 3 * 60 * 1000).toISOString();
  const { data: pendente } = await servico
    .from("ai_analyses")
    .select("id")
    .eq("user_id", user.id)
    .eq("opportunity_id", id)
    .eq("status", "pendente")
    .gte("criado_em", desde)
    .limit(1)
    .maybeSingle();
  if (pendente) {
    return NextResponse.json({ erro: "Já existe uma análise em andamento para esta oportunidade." }, { status: 409 });
  }

  const resultado = await analisarComIA(servico, { userId: user.id, opportunityId: id });
  if (resultado.ok) {
    return NextResponse.json({ ok: true, analiseId: resultado.analiseId });
  }
  const status = resultado.codigo === "sem_chave" ? 503 : resultado.codigo === "oportunidade" ? 404 : 502;
  return NextResponse.json({ ok: false, erro: resultado.erro, codigo: resultado.codigo }, { status });
}
