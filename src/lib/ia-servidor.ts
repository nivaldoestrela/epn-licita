// Fase 8 — Orquestração da IA documental sob demanda (somente servidor).
// Baixa os documentos, extrai o texto com página, chama o Gemini (camada gratuita)
// e guarda o resultado (com citações) na tabela ai_analyses.
import type { SupabaseClient } from "@supabase/supabase-js";
import { baixarBytesDocumento } from "./documentos-servidor.ts";
import { nomeDoArquivo } from "./documentos.ts";
import { extrairTextoDoArquivo } from "./extrair-texto.ts";
import { chamarGemini, ErroGemini, geminiConfigurado } from "./gemini.ts";
import {
  ESQUEMA_RESPOSTA_IA,
  INSTRUCAO_SISTEMA_IA,
  LIMITE_BYTES_ARQUIVO,
  LIMITE_CARACTERES_ARQUIVO,
  LIMITE_CARACTERES_TOTAL,
  MODELO_GEMINI_PADRAO,
  montarPromptIA,
  normalizarRespostaIA,
  type ArquivoAnalisadoIA,
  type DocumentoParaPrompt,
  type ResultadoIA,
  type ResultadoIAErro,
} from "./ia.ts";

export type DocumentoIA = {
  id: string;
  sequencial_documento: number;
  titulo: string | null;
  tipo_documento_nome: string | null;
  categoria: string;
  status: string;
  url_oficial: string | null;
  storage_path: string | null;
};

export type ResultadoAnaliseIA =
  | { ok: true; analiseId: string; resultado: ResultadoIA }
  | { ok: false; codigo: string; erro: string };

const ORDEM_CATEGORIAS = [
  "Edital",
  "Retificação",
  "TR",
  "ETP",
  "Projeto Básico/Executivo",
  "Anexo",
  "Planilha",
  "Complementar",
  "Minuta",
  "Modelo",
  "Comunicado",
  "Outro",
];

function prioridadeCategoria(categoria: string | null | undefined): number {
  const indice = ORDEM_CATEGORIAS.indexOf(categoria ?? "");
  return indice < 0 ? ORDEM_CATEGORIAS.length : indice;
}

function modeloConfigurado(): string {
  return (process.env.GEMINI_MODEL ?? "").trim() || MODELO_GEMINI_PADRAO;
}

// Baixa e extrai o texto dos documentos, priorizando Edital, Retificação, TR, ETP e anexos.
// Respeita o orçamento total de caracteres e informa quais arquivos entraram (inteiros ou em parte).
export async function prepararArquivos(
  documentos: DocumentoIA[],
  limites: { total: number; arquivo: number } = {
    total: LIMITE_CARACTERES_TOTAL,
    arquivo: LIMITE_CARACTERES_ARQUIVO,
  },
): Promise<{
  blocos: DocumentoParaPrompt[];
  arquivos: ArquivoAnalisadoIA[];
  naoIncluidos: string[];
  truncado: boolean;
}> {
  const ordenados = [...documentos].sort((a, b) => {
    const pa = prioridadeCategoria(a.categoria);
    const pb = prioridadeCategoria(b.categoria);
    if (pa !== pb) return pa - pb;
    return a.sequencial_documento - b.sequencial_documento;
  });

  let restante = limites.total;
  let truncado = false;
  const blocos: DocumentoParaPrompt[] = [];
  const arquivos: ArquivoAnalisadoIA[] = [];
  const naoIncluidos: string[] = [];

  for (const doc of ordenados) {
    const nomeBase = doc.titulo || doc.tipo_documento_nome || `Documento ${doc.sequencial_documento}`;
    if (restante < 500) {
      arquivos.push({
        nome: nomeBase,
        categoria: doc.categoria,
        formato: "—",
        paginas: 0,
        paginasIncluidas: 0,
        caracteres: 0,
        status: "omitido",
        observacao: "Limite total de texto da análise atingido.",
      });
      naoIncluidos.push(nomeBase);
      truncado = true;
      continue;
    }
    const baixado = await baixarBytesDocumento(doc, LIMITE_BYTES_ARQUIVO);
    if ("erro" in baixado) {
      arquivos.push({
        nome: nomeBase,
        categoria: doc.categoria,
        formato: "—",
        paginas: 0,
        paginasIncluidas: 0,
        caracteres: 0,
        status: "erro",
        observacao: baixado.erro,
      });
      continue;
    }
    const nome = nomeDoArquivo(doc, baixado.bytes.subarray(0, 24), baixado.contentType);
    const extraido = await extrairTextoDoArquivo(baixado.bytes, nome, baixado.contentType);
    const totalCaracteres = extraido.paginas.reduce((soma, p) => soma + p.texto.length, 0);
    if (extraido.paginas.length === 0 || totalCaracteres === 0) {
      arquivos.push({
        nome,
        categoria: doc.categoria,
        formato: extraido.formato,
        paginas: extraido.totalPaginas,
        paginasIncluidas: 0,
        caracteres: 0,
        status: "sem_texto",
        observacao: extraido.aviso ?? "Sem texto extraível.",
      });
      continue;
    }

    const limiteDoc = Math.min(limites.arquivo, restante);
    const paginasIncluidas: Array<{ numero: number; texto: string }> = [];
    let usado = 0;
    let truncouDoc = false;
    for (const pagina of extraido.paginas) {
      if (usado + pagina.texto.length > limiteDoc) {
        truncouDoc = true;
        break;
      }
      paginasIncluidas.push(pagina);
      usado += pagina.texto.length;
    }
    if (paginasIncluidas.length === 0) {
      arquivos.push({
        nome,
        categoria: doc.categoria,
        formato: extraido.formato,
        paginas: extraido.totalPaginas,
        paginasIncluidas: 0,
        caracteres: 0,
        status: "omitido",
        observacao: "Limite total de texto da análise atingido.",
      });
      naoIncluidos.push(nome);
      truncado = true;
      continue;
    }
    restante -= usado;
    if (truncouDoc) truncado = true;
    blocos.push({ nome, categoria: doc.categoria, paginas: paginasIncluidas });
    const observacoes: string[] = [];
    if (extraido.aviso) observacoes.push(extraido.aviso);
    if (truncouDoc) {
      observacoes.push(
        `Texto incluído em parte (páginas 1 a ${paginasIncluidas[paginasIncluidas.length - 1].numero} de ${extraido.totalPaginas}).`,
      );
      naoIncluidos.push(`${nome} (continuação após a pág. ${paginasIncluidas[paginasIncluidas.length - 1].numero})`);
    }
    arquivos.push({
      nome,
      categoria: doc.categoria,
      formato: extraido.formato,
      paginas: extraido.totalPaginas,
      paginasIncluidas: paginasIncluidas.length,
      caracteres: usado,
      status: truncouDoc ? "parcial" : "incluido",
      observacao: observacoes.join(" ") || undefined,
    });
  }

  return { blocos, arquivos, naoIncluidos, truncado };
}

type OportunidadeIA = {
  id: string;
  numero_controle_pncp: string | null;
  orgao_cnpj: string | null;
  objeto_compra: string | null;
  uf: string | null;
  municipio: string | null;
  modalidade_nome: string | null;
  valor_total_estimado: number | string | null;
  data_publicacao: string | null;
  data_abertura_proposta: string | null;
  data_encerramento_proposta: string | null;
  situacao_compra_nome: string | null;
};

class ErroAnalise extends Error {
  codigo: string;
  constructor(codigo: string, mensagem: string) {
    super(mensagem);
    this.codigo = codigo;
  }
}

// Executa uma análise completa e registra o resultado (concluída ou erro) em ai_analyses.
export async function analisarComIA(
  servico: SupabaseClient,
  entrada: { userId: string; opportunityId: string },
): Promise<ResultadoAnaliseIA> {
  if (!geminiConfigurado()) {
    return {
      ok: false,
      codigo: "sem_chave",
      erro: "A IA documental não está configurada: falta a variável GEMINI_API_KEY no servidor.",
    };
  }
  const modelo = modeloConfigurado();

  const { data: oppData, error: erroOpp } = await servico
    .from("opportunities")
    .select(
      "id, numero_controle_pncp, orgao_cnpj, objeto_compra, uf, municipio, modalidade_nome, valor_total_estimado, data_publicacao, data_abertura_proposta, data_encerramento_proposta, situacao_compra_nome",
    )
    .eq("id", entrada.opportunityId)
    .maybeSingle();
  if (erroOpp || !oppData) {
    return { ok: false, codigo: "oportunidade", erro: "Oportunidade não encontrada." };
  }
  const opp = oppData as OportunidadeIA;

  const { data: docsData, error: erroDocs } = await servico
    .from("documents")
    .select("id, sequencial_documento, titulo, tipo_documento_nome, categoria, status, url_oficial, storage_path")
    .eq("opportunity_id", entrada.opportunityId)
    .in("status", ["novo", "baixado"])
    .order("sequencial_documento", { ascending: true });
  if (erroDocs) return { ok: false, codigo: "documentos", erro: "Não foi possível carregar os documentos da oportunidade." };
  const documentos = (docsData ?? []) as DocumentoIA[];
  if (documentos.length === 0) {
    return {
      ok: false,
      codigo: "sem_documentos",
      erro: "Esta oportunidade não tem documentos disponíveis para analisar.",
    };
  }

  // Marca análises pendentes antigas como interrompidas e cria a linha "pendente".
  const { error: erroPendentes } = await servico
    .from("ai_analyses")
    .update({
      status: "erro",
      resultado: { erro: "Análise anterior não foi concluída.", codigo: "interrompida" } satisfies ResultadoIAErro,
    })
    .eq("user_id", entrada.userId)
    .eq("opportunity_id", entrada.opportunityId)
    .eq("status", "pendente");
  if (erroPendentes) {
    return { ok: false, codigo: "banco", erro: "Não foi possível preparar o registro da análise." };
  }

  const { data: criada, error: erroCriar } = await servico
    .from("ai_analyses")
    .insert({ user_id: entrada.userId, opportunity_id: entrada.opportunityId, status: "pendente", modelo })
    .select("id")
    .single();
  if (erroCriar || !criada) {
    return { ok: false, codigo: "banco", erro: "Não foi possível registrar a análise no banco." };
  }
  const analiseId = (criada as { id: string }).id;

  try {
    const preparado = await prepararArquivos(documentos);
    if (preparado.blocos.length === 0) {
      const detalhes = preparado.arquivos
        .map((a) => `${a.nome}: ${a.observacao ?? a.status}`)
        .slice(0, 6)
        .join(" | ");
      throw new ErroAnalise(
        "sem_texto",
        `Nenhum documento com texto extraível (PDF pode ser digitalizado ou o formato não é suportado).${detalhes ? ` Detalhes: ${detalhes}` : ""}`,
      );
    }

    // Nome do órgão (contexto; não é documento).
    let orgaoNome: string | null = null;
    if (opp.orgao_cnpj) {
      const { data: orgao } = await servico
        .from("orgaos")
        .select("razao_social")
        .eq("cnpj", opp.orgao_cnpj)
        .maybeSingle();
      orgaoNome = (orgao as { razao_social: string | null } | null)?.razao_social ?? null;
    }

    const prompt = montarPromptIA({
      oportunidade: {
        numero_controle_pncp: opp.numero_controle_pncp,
        objeto_compra: opp.objeto_compra,
        orgao: orgaoNome ?? opp.orgao_cnpj,
        uf: opp.uf,
        municipio: opp.municipio,
        modalidade_nome: opp.modalidade_nome,
        valor_total_estimado: opp.valor_total_estimado,
        data_publicacao: opp.data_publicacao,
        data_abertura_proposta: opp.data_abertura_proposta,
        data_encerramento_proposta: opp.data_encerramento_proposta,
        situacao_compra_nome: opp.situacao_compra_nome,
      },
      documentos: preparado.blocos,
      arquivosNaoIncluidos: preparado.naoIncluidos,
    });

    const resposta = await chamarGemini({
      modelo,
      instrucaoSistema: INSTRUCAO_SISTEMA_IA,
      prompt,
      esquema: ESQUEMA_RESPOSTA_IA,
    });

    let bruto: unknown;
    try {
      bruto = JSON.parse(resposta.texto);
    } catch {
      throw new ErroAnalise("resposta_invalida", "O Gemini devolveu um JSON inválido. Tente de novo.");
    }
    const normalizado = normalizarRespostaIA(bruto);
    if (!normalizado) {
      throw new ErroAnalise(
        "resposta_invalida",
        "A resposta do Gemini não seguiu o formato pedido (veredito ausente ou inválido). Tente de novo.",
      );
    }

    const resultado: ResultadoIA = {
      ...normalizado,
      resumo: normalizado.resumo_objeto,
      arquivos: preparado.arquivos,
      texto_truncado: preparado.truncado,
      modelo,
      gerado_em: new Date().toISOString(),
    };
    const { error: erroSalvar } = await servico
      .from("ai_analyses")
      .update({ status: "concluida", resultado, tokens: resposta.tokens, modelo })
      .eq("id", analiseId);
    if (erroSalvar) {
      return {
        ok: false,
        codigo: "banco",
        erro: "A análise foi feita, mas não foi possível salvar o resultado no banco.",
      };
    }
    return { ok: true, analiseId, resultado };
  } catch (erro) {
    const codigo = erro instanceof ErroGemini || erro instanceof ErroAnalise ? erro.codigo : "inesperado";
    const mensagem =
      erro instanceof ErroGemini || erro instanceof ErroAnalise
        ? erro.message
        : "Erro inesperado durante a análise. Tente de novo; se persistir, verifique os documentos.";
    await servico
      .from("ai_analyses")
      .update({ status: "erro", resultado: { erro: mensagem, codigo } satisfies ResultadoIAErro, modelo })
      .eq("id", analiseId);
    return { ok: false, codigo, erro: mensagem };
  }
}
