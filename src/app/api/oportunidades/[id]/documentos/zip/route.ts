// ZIP sob demanda dos documentos atuais de uma oportunidade, em fluxo.
// Estrutura: LICITACOES/ANO/ORGAO/ANO-SEQUENCIAL/CATEGORIA/arquivo
// Documentos substituídos ou indisponíveis ficam fora do ZIP.
import { createClient } from "@/lib/supabase/server";
import { abrirComNome, cabecalhoAnexo } from "@/lib/documentos-servidor";
import {
  caminhoNoZip,
  nomeUnico,
  pastaOportunidade,
  sanitizarNome,
  type CategoriaDocumento,
} from "@/lib/documentos";
import { gerarZip, type EntradaZip } from "@/lib/zip";

export const maxDuration = 60;

type LinhaOportunidade = {
  id: string;
  numero_controle_pncp: string;
  orgao_cnpj: string | null;
  ano_compra: number | null;
  sequencial_compra: number | null;
};

type LinhaDocumento = {
  id: string;
  sequencial_documento: number;
  titulo: string | null;
  tipo_documento_nome: string | null;
  categoria: CategoriaDocumento;
  status: string;
  url_oficial: string | null;
  storage_path: string | null;
};

export async function GET(
  _request: Request,
  contexto: { params: Promise<{ id: string }> },
) {
  const { id } = await contexto.params;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return new Response("Faça login para baixar documentos.", { status: 401 });
  }

  const { data: opData, error: erroOp } = await supabase
    .from("opportunities")
    .select("id, numero_controle_pncp, orgao_cnpj, ano_compra, sequencial_compra")
    .eq("id", id)
    .maybeSingle();

  if (erroOp) {
    return new Response("Não foi possível consultar a oportunidade agora.", { status: 500 });
  }
  if (!opData) {
    return new Response("Oportunidade não encontrada.", { status: 404 });
  }
  const op = opData as LinhaOportunidade;

  const { data: docsData, error: erroDocs } = await supabase
    .from("documents")
    .select("id, sequencial_documento, titulo, tipo_documento_nome, categoria, status, url_oficial, storage_path")
    .eq("opportunity_id", id)
    .in("status", ["novo", "baixado"])
    .order("sequencial_documento", { ascending: true });

  if (erroDocs) {
    return new Response("Não foi possível consultar os documentos agora.", { status: 500 });
  }
  const docs = (docsData ?? []) as LinhaDocumento[];
  if (docs.length === 0) {
    return new Response("Esta oportunidade não tem documentos disponíveis para baixar.", { status: 404 });
  }

  let orgaoNome: string | null = null;
  if (op.orgao_cnpj) {
    const { data: orgao } = await supabase
      .from("orgaos")
      .select("razao_social")
      .eq("cnpj", op.orgao_cnpj)
      .maybeSingle();
    orgaoNome = ((orgao as { razao_social?: string | null } | null)?.razao_social ?? null) || null;
  }

  const dadosOportunidade = {
    ano_compra: op.ano_compra,
    sequencial_compra: op.sequencial_compra,
    orgao_cnpj: op.orgao_cnpj,
    orgao_nome: orgaoNome,
  };
  const pasta = pastaOportunidade(dadosOportunidade);
  const usados = new Set<string>();
  const falhas: string[] = [];

  const entradas: EntradaZip[] = docs.map((doc) => ({
    abrir: async () => {
      const aberto = await abrirComNome(doc);
      if (!aberto) {
        falhas.push(
          `${doc.titulo ?? doc.tipo_documento_nome ?? "Documento"} (sequencial ${doc.sequencial_documento})`,
        );
        return null;
      }
      const caminho = nomeUnico(caminhoNoZip(dadosOportunidade, doc.categoria, aberto.nome), usados);
      return { caminho, conteudo: aberto.stream };
    },
  }));

  // Se algum arquivo falhar, o ZIP leva um aviso com a lista (nada é omitido em silêncio).
  entradas.push({
    abrir: async () => {
      if (falhas.length === 0) return null;
      const texto = [
        "Alguns documentos não puderam ser baixados da fonte oficial e ficaram fora deste ZIP:",
        "",
        ...falhas.map((nome) => `- ${nome}`),
        "",
        "Baixe esses arquivos individualmente pelo painel ou pela URL oficial.",
      ].join("\n");
      return { caminho: `${pasta}/_AVISOS.txt`, conteudo: new Response(texto).body };
    },
  });

  const nomeArquivoZip = `${sanitizarNome(op.numero_controle_pncp, "documentos")}.zip`;

  return new Response(gerarZip(entradas), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": cabecalhoAnexo(nomeArquivoZip),
      "Cache-Control": "private, no-store",
    },
  });
}
