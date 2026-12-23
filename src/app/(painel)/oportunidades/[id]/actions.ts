"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { criarClienteServico } from "@/lib/matches";

const STATUS_VALIDOS: Record<string, string> = {
  nao_analisado: "Não analisado",
  em_analise: "Em análise",
  analisado: "Analisado",
  descartado: "Descartado",
};

const DECISOES_VALIDAS: Record<string, string> = {
  participar: "Participar",
  analisar: "Analisar",
  descartar: "Descartar",
};

async function contexto() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

async function registrarHistorico(
  oportunidadeId: string,
  tipoEvento: string,
  descricao: string,
  dados: Record<string, unknown>,
): Promise<void> {
  const servico = criarClienteServico();
  if (!servico) return;
  await servico.from("opportunity_history").insert({
    opportunity_id: oportunidadeId,
    tipo_evento: tipoEvento,
    descricao,
    dados,
  });
}

export async function alternarFavorito(formData: FormData): Promise<void> {
  const id = String(formData.get("oportunidade_id") ?? "").trim();
  if (!id) return;
  const { supabase, user } = await contexto();
  if (!user) return;

  const { data: existente } = await supabase
    .from("favorites")
    .select("id")
    .eq("opportunity_id", id)
    .maybeSingle();

  if (existente) {
    await supabase.from("favorites").delete().eq("id", existente.id);
  } else {
    await supabase.from("favorites").insert({ user_id: user.id, opportunity_id: id });
  }
  revalidatePath(`/oportunidades/${id}`);
  revalidatePath("/oportunidades");
}

export async function salvarStatusAnalise(formData: FormData): Promise<void> {
  const id = String(formData.get("oportunidade_id") ?? "").trim();
  const status = String(formData.get("status_analise") ?? "").trim();
  if (!id || !STATUS_VALIDOS[status]) return;
  const { supabase, user } = await contexto();
  if (!user) return;

  const servico = criarClienteServico();
  if (!servico) return;
  const { error } = await servico.from("opportunities").update({ status_analise: status }).eq("id", id);
  if (!error) {
    await registrarHistorico(id, "usuario_status_analise", `Status de análise alterado para "${STATUS_VALIDOS[status]}".`, { status });
  }
  revalidatePath(`/oportunidades/${id}`);
  revalidatePath("/oportunidades");
}

export async function salvarNota(formData: FormData): Promise<void> {
  const id = String(formData.get("oportunidade_id") ?? "").trim();
  const texto = String(formData.get("texto") ?? "").trim();
  if (!id || !texto) return;
  const { supabase, user } = await contexto();
  if (!user) return;

  const { error } = await supabase.from("notes").insert({ user_id: user.id, opportunity_id: id, texto });
  if (!error) {
    await registrarHistorico(id, "usuario_nota", "Nota adicionada à oportunidade.", { texto: texto.slice(0, 200) });
  }
  revalidatePath(`/oportunidades/${id}`);
}

export async function excluirNota(formData: FormData): Promise<void> {
  const id = String(formData.get("oportunidade_id") ?? "").trim();
  const notaId = String(formData.get("nota_id") ?? "").trim();
  if (!id || !notaId) return;
  const { supabase, user } = await contexto();
  if (!user) return;

  const { error } = await supabase.from("notes").delete().eq("id", notaId).eq("user_id", user.id);
  if (!error) await registrarHistorico(id, "usuario_nota", "Nota removida da oportunidade.", { nota_id: notaId });
  revalidatePath(`/oportunidades/${id}`);
}

export async function registrarDecisao(formData: FormData): Promise<void> {
  const id = String(formData.get("oportunidade_id") ?? "").trim();
  const decisao = String(formData.get("decisao") ?? "").trim();
  const justificativa = String(formData.get("justificativa") ?? "").trim().slice(0, 2000);
  if (!id || !DECISOES_VALIDAS[decisao]) return;
  const { supabase, user } = await contexto();
  if (!user) return;

  await supabase.from("decisions").delete().eq("user_id", user.id).eq("opportunity_id", id);
  const { error } = await supabase.from("decisions").insert({
    user_id: user.id,
    opportunity_id: id,
    decisao,
    justificativa: justificativa || null,
  });
  if (!error) {
    await registrarHistorico(
      id,
      "usuario_decisao",
      `Decisão registrada: ${DECISOES_VALIDAS[decisao]}${justificativa ? ` — ${justificativa.slice(0, 160)}` : ""}.`,
      { decisao, justificativa: justificativa || null },
    );
  }
  revalidatePath(`/oportunidades/${id}`);
  revalidatePath("/oportunidades");
}

export async function removerDecisao(formData: FormData): Promise<void> {
  const id = String(formData.get("oportunidade_id") ?? "").trim();
  if (!id) return;
  const { supabase, user } = await contexto();
  if (!user) return;

  const { error } = await supabase.from("decisions").delete().eq("user_id", user.id).eq("opportunity_id", id);
  if (!error) await registrarHistorico(id, "usuario_decisao", "Decisão removida.", {});
  revalidatePath(`/oportunidades/${id}`);
  revalidatePath("/oportunidades");
}

export async function adicionarLembrete(formData: FormData): Promise<void> {
  const id = String(formData.get("oportunidade_id") ?? "").trim();
  const dataLocal = String(formData.get("data_lembrete") ?? "").trim();
  const mensagem = String(formData.get("mensagem") ?? "").trim().slice(0, 500);
  if (!id) return;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(dataLocal)) return;
  // datetime-local é interpretado em Brasília (UTC-3), como todo o painel.
  const dataIso = new Date(`${dataLocal}:00-03:00`).toISOString();
  const { supabase, user } = await contexto();
  if (!user) return;

  const { error } = await supabase.from("reminders").insert({
    user_id: user.id,
    opportunity_id: id,
    data_lembrete: dataIso,
    mensagem: mensagem || null,
  });
  if (!error) {
    await registrarHistorico(id, "usuario_lembrete", `Lembrete criado${mensagem ? `: ${mensagem.slice(0, 160)}` : ""}.`, {
      data_lembrete: dataIso,
      mensagem: mensagem || null,
    });
  }
  revalidatePath(`/oportunidades/${id}`);
}

export async function concluirLembrete(formData: FormData): Promise<void> {
  const id = String(formData.get("oportunidade_id") ?? "").trim();
  const lembreteId = String(formData.get("lembrete_id") ?? "").trim();
  const concluido = String(formData.get("concluido") ?? "") === "true";
  if (!id || !lembreteId) return;
  const { supabase, user } = await contexto();
  if (!user) return;

  const { error } = await supabase
    .from("reminders")
    .update({ concluido })
    .eq("id", lembreteId)
    .eq("user_id", user.id);
  if (!error) {
    await registrarHistorico(id, "usuario_lembrete", concluido ? "Lembrete concluído." : "Lembrete reaberto.", {
      lembrete_id: lembreteId,
    });
  }
  revalidatePath(`/oportunidades/${id}`);
  revalidatePath("/notificacoes");
}

export async function excluirLembrete(formData: FormData): Promise<void> {
  const id = String(formData.get("oportunidade_id") ?? "").trim();
  const lembreteId = String(formData.get("lembrete_id") ?? "").trim();
  if (!id || !lembreteId) return;
  const { supabase, user } = await contexto();
  if (!user) return;

  const { error } = await supabase.from("reminders").delete().eq("id", lembreteId).eq("user_id", user.id);
  if (!error) await registrarHistorico(id, "usuario_lembrete", "Lembrete removido.", { lembrete_id: lembreteId });
  revalidatePath(`/oportunidades/${id}`);
}
