"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { criarClienteServico, recalcularPerfil } from "@/lib/matches";
import {
  dividirLista,
  MODALIDADES_PNCP,
  PESOS_PADRAO,
  type Abrangencia,
  type PesosPerfil,
  type ProdutosServicos,
} from "@/lib/perfis";

export type PerfilState = {
  status: "idle" | "ok" | "erro";
  message: string | null;
};

function numero(valor: FormDataEntryValue | null): number | null {
  const texto = String(valor ?? "").trim().replace(",", ".");
  if (!texto) return null;
  const n = Number(texto);
  return Number.isFinite(n) ? n : null;
}

function peso(valor: FormDataEntryValue | null, padrao: number): number {
  const n = numero(valor);
  if (n === null || n < 0) return padrao;
  return Math.round(n * 100) / 100;
}

function limiar(valor: FormDataEntryValue | null, padrao: number): number {
  const n = numero(valor);
  if (n === null) return padrao;
  return Math.min(100, Math.max(0, Math.round(n * 100) / 100));
}

export async function atualizarPerfil(
  _anterior: PerfilState,
  formData: FormData,
): Promise<PerfilState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { status: "erro", message: "Sua sessão expirou. Entre novamente." };
  }

  const id = String(formData.get("id") ?? "");
  const nome = String(formData.get("nome") ?? "").trim();

  if (!id) return { status: "erro", message: "Perfil não identificado." };
  if (!nome) return { status: "erro", message: "Informe o nome do perfil." };

  // Lê o perfil atual (RLS garante que é do usuário) para usar como base dos pesos.
  const { data: atual, error: erroAtual } = await supabase
    .from("search_profiles")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (erroAtual || !atual) {
    return { status: "erro", message: "Perfil não encontrado." };
  }

  const pesosAtuais = {
    ...PESOS_PADRAO,
    ...((atual.pesos ?? {}) as Partial<PesosPerfil>),
  };
  const limiaresAtuais = { ...PESOS_PADRAO.limiares, ...(pesosAtuais.limiares ?? {}) };

  const codigosValidos = MODALIDADES_PNCP.map((m) => m.id) as number[];
  const modalidadesPreferidas = [
    ...new Set(
      formData
        .getAll("modalidades")
        .map((valor) => Number(valor))
        .filter((n) => codigosValidos.includes(n)),
    ),
  ].sort((a, b) => a - b);

  const pesos: PesosPerfil = {
    palavras_chave: peso(formData.get("peso_palavras_chave"), pesosAtuais.palavras_chave),
    contexto_semantico: peso(formData.get("peso_contexto_semantico"), pesosAtuais.contexto_semantico),
    catmat_catser: peso(formData.get("peso_catmat_catser"), pesosAtuais.catmat_catser),
    cnae: peso(formData.get("peso_cnae"), pesosAtuais.cnae),
    localidade: peso(formData.get("peso_localidade"), pesosAtuais.localidade),
    valor: peso(formData.get("peso_valor"), pesosAtuais.valor),
    aderencia: peso(formData.get("peso_aderencia"), pesosAtuais.aderencia),
    palavra_negativa: peso(formData.get("peso_palavra_negativa"), pesosAtuais.palavra_negativa),
    limiares: {
      nivel_a: limiar(formData.get("limiar_a"), limiaresAtuais.nivel_a),
      nivel_b: limiar(formData.get("limiar_b"), limiaresAtuais.nivel_b),
    },
    preferencias: {
      modalidades: modalidadesPreferidas,
      somente_com_documentos: formData.get("somente_com_documentos") === "on",
      excluir_obras_servicos: formData.get("excluir_obras_servicos") === "on",
    },
  };

  if (pesos.limiares.nivel_b > pesos.limiares.nivel_a) {
    return { status: "erro", message: "O limiar do nível B não pode ser maior que o do nível A." };
  }

  const valorMin = numero(formData.get("valor_min"));
  const valorMax = numero(formData.get("valor_max"));

  if ((valorMin !== null && valorMin < 0) || (valorMax !== null && valorMax < 0)) {
    return { status: "erro", message: "A faixa de valor não pode ter números negativos." };
  }
  if (valorMin !== null && valorMax !== null && valorMin > valorMax) {
    return { status: "erro", message: "O valor mínimo não pode ser maior que o valor máximo." };
  }

  const produtosServicos = String(formData.get("produtos_servicos") ?? "produtos") as ProdutosServicos;
  if (!["produtos", "servicos", "ambos"].includes(produtosServicos)) {
    return { status: "erro", message: "Tipo de oferta inválido." };
  }

  const abrangencia = String(formData.get("abrangencia") ?? "nacional") as Abrangencia;
  if (!["nacional", "estadual", "municipal"].includes(abrangencia)) {
    return { status: "erro", message: "Abrangência inválida." };
  }

  const estados = [
    ...new Set(
      formData
        .getAll("estados")
        .map((valor) => String(valor).trim().toUpperCase())
        .filter(Boolean),
    ),
  ];

  const { data: atualizado, error } = await supabase
    .from("search_profiles")
    .update({
      nome,
      nicho: String(formData.get("nicho") ?? "").trim(),
      segmentos: dividirLista(formData.get("segmentos")),
      produtos_servicos: produtosServicos,
      palavras_chave: dividirLista(formData.get("palavras_chave")),
      palavras_negativas: dividirLista(formData.get("palavras_negativas")),
      cnaes: dividirLista(formData.get("cnaes")),
      catmat: dividirLista(formData.get("catmat")),
      catser: dividirLista(formData.get("catser")),
      estados,
      municipios: dividirLista(formData.get("municipios")),
      abrangencia,
      valor_min: valorMin,
      valor_max: valorMax,
      ativo: formData.get("ativo") === "on",
      pesos,
    })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error || !atualizado) {
    return { status: "erro", message: "Não foi possível salvar o perfil. Tente novamente." };
  }

  revalidatePath("/perfil");

  // Recalcula a pontuação de todas as oportunidades com os novos critérios do perfil.
  const servico = criarClienteServico();
  if (!servico) {
    return {
      status: "ok",
      message:
        "Perfil salvo. A pontuação será recalculada na próxima coleta (falta SUPABASE_SERVICE_ROLE_KEY no servidor).",
    };
  }

  try {
    const recalculado = await recalcularPerfil(servico, id);
    return {
      status: "ok",
      message: `Perfil salvo. ${recalculado.oportunidades} oportunidade(s) repontuada(s) com os novos critérios.`,
    };
  } catch {
    return {
      status: "ok",
      message: "Perfil salvo, mas o recálculo falhou agora. Ele será refeito na próxima coleta.",
    };
  }
}
