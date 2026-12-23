// Exportação da central de oportunidades em CSV e Excel (.xlsx) com os mesmos filtros.
import { createClient } from "@/lib/supabase/server";
import {
  ROTULOS_DECISAO,
  ROTULOS_STATUS_ANALISE,
  exportarCentral,
  lerFiltros,
} from "@/lib/oportunidades-consulta";
import { formatarDataHora, formatarMoeda, dataHojeSp } from "@/lib/formato";
import { gerarXlsx } from "@/lib/xlsx";

const CABECALHOS = [
  "Nível",
  "Pontuação",
  "Número do controle PNCP",
  "Órgão (CNPJ)",
  "Órgão (razão social)",
  "UF",
  "Município",
  "Modalidade",
  "Objeto",
  "Valor estimado (R$)",
  "Data de publicação",
  "Abertura da proposta",
  "Encerramento da proposta",
  "Situação",
  "Documentos disponíveis",
  "Cópias locais",
  "Favorito",
  "Status de análise",
  "Decisão",
  "Justificativa da decisão",
];

function valorMonetario(bruto: number | string | null): string {
  if (bruto === null || bruto === undefined) return "";
  const n = Number(bruto);
  return Number.isFinite(n) ? n.toFixed(2) : "";
}

function campoCsv(valor: string): string {
  const texto = valor ?? "";
  if (/[;"\n\r]/.test(texto)) return `"${texto.replace(/"/g, '""')}"`;
  return texto;
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return new Response("Faça login para exportar oportunidades.", { status: 401 });
  }

  const params = new URL(request.url).searchParams;
  const sp: Record<string, string> = {};
  params.forEach((valor, chave) => {
    if (chave !== "formato") sp[chave] = valor;
  });
  const formato = (params.get("formato") ?? "csv").toLowerCase() === "xlsx" ? "xlsx" : "csv";

  const { data: perfisData } = await supabase
    .from("search_profiles")
    .select("id, ativo")
    .order("criado_em", { ascending: true });
  const perfis = (perfisData ?? []) as Array<{ id: string; ativo: boolean }>;
  if (perfis.length === 0) {
    return new Response("Nenhum perfil de busca encontrado para exportar.", { status: 404 });
  }

  const filtros = lerFiltros(sp);
  filtros.perfil =
    perfis.find((p) => p.id === filtros.perfil)?.id ?? perfis.find((p) => p.ativo)?.id ?? perfis[0].id;

  let linhas: Awaited<ReturnType<typeof exportarCentral>>;
  try {
    linhas = await exportarCentral(supabase, user.id, filtros);
  } catch {
    return new Response("Não foi possível gerar a exportação agora. Tente novamente.", { status: 500 });
  }

  const registros = linhas.map((linha) => {
    const opp = linha.oportunidade;
    return {
      nivel: linha.nivel,
      pontuacao: linha.pontuacao,
      numero: opp.numero_controle_pncp,
      orgaoCnpj: opp.orgao_cnpj ?? "",
      orgaoNome: linha.orgao_nome ?? "",
      uf: opp.uf ?? "",
      municipio: opp.municipio ?? "",
      modalidade: opp.modalidade_nome ?? "",
      objeto: opp.objeto_compra ?? "",
      valor: opp.valor_total_estimado === null || opp.valor_total_estimado === undefined ? "" : Number(opp.valor_total_estimado),
      publicacao: formatarDataHora(opp.data_publicacao),
      abertura: formatarDataHora(opp.data_abertura_proposta),
      encerramento: formatarDataHora(opp.data_encerramento_proposta),
      situacao: opp.situacao_compra_nome ?? "",
      documentos: linha.documentos_disponiveis,
      copiasLocais: linha.documentos_baixados,
      favorito: linha.favorito ? "Sim" : "Não",
      statusAnalise: ROTULOS_STATUS_ANALISE[opp.status_analise ?? "nao_analisado"] ?? opp.status_analise ?? "",
      decisao: linha.decisao ? (ROTULOS_DECISAO[linha.decisao] ?? linha.decisao) : "",
      justificativa: linha.decisao_justificativa ?? "",
    };
  });

  const agora = new Date();
  const selo = `${dataHojeSp(agora).replace(/-/g, "")}-${String(agora.getUTCHours()).padStart(2, "0")}${String(agora.getUTCMinutes()).padStart(2, "0")}`;
  const nomeArquivo = `oportunidades-${selo}.${formato}`;

  if (formato === "xlsx") {
    const linhasXlsx = registros.map((r) => [
      r.nivel,
      Number.isFinite(r.pontuacao) ? r.pontuacao : null,
      r.numero,
      r.orgaoCnpj,
      r.orgaoNome,
      r.uf,
      r.municipio,
      r.modalidade,
      r.objeto,
      typeof r.valor === "number" && Number.isFinite(r.valor) ? r.valor : null,
      r.publicacao,
      r.abertura,
      r.encerramento,
      r.situacao,
      r.documentos,
      r.copiasLocais,
      r.favorito,
      r.statusAnalise,
      r.decisao,
      r.justificativa,
    ]);
    try {
      const bytes = await gerarXlsx({ nomePlanilha: "Oportunidades", cabecalhos: CABECALHOS, linhas: linhasXlsx });
      return new Response(new Uint8Array(bytes), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${nomeArquivo}"`,
          "Cache-Control": "private, no-store",
        },
      });
    } catch {
      return new Response("Não foi possível gerar o Excel agora. Tente novamente.", { status: 500 });
    }
  }

  const linhasCsv = registros.map((r) =>
    [
      r.nivel,
      r.pontuacao.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      r.numero,
      r.orgaoCnpj,
      r.orgaoNome,
      r.uf,
      r.municipio,
      r.modalidade,
      r.objeto,
      valorMonetario(r.valor === "" ? null : String(r.valor)).replace(".", ","),
      r.publicacao,
      r.abertura,
      r.encerramento,
      r.situacao,
      String(r.documentos),
      String(r.copiasLocais),
      r.favorito,
      r.statusAnalise,
      r.decisao,
      r.justificativa,
    ]
      .map(campoCsv)
      .join(";"),
  );
  const csv = `\uFEFF${[CABECALHOS.map(campoCsv).join(";"), ...linhasCsv].join("\r\n")}\r\n`;
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${nomeArquivo}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
