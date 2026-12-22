// Funções puras do coletor: datas, normalização de texto, classificação de documentos e hash.
import { createHash } from "node:crypto";
import type { ItemPncp } from "./pncp.ts";

export function textoOuNull(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  const s = String(valor).trim();
  return s ? s : null;
}

function numeroInteiro(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = Number(valor);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function numeroDecimal(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = Number(valor);
  return Number.isFinite(n) ? n : null;
}

// Remove acentos, coloca em minúsculas e colapsa espaços.
export function normalizarTexto(texto: string | null | undefined): string {
  return (texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

// O PNCP envia datas/horas locais de Brasília (UTC-3), sem fuso.
export function dataHoraSp(valor: unknown): string | null {
  const s = textoOuNull(valor);
  if (!s) return null;
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s)) return s;
  return `${s}-03:00`;
}

export function isoAgora(): string {
  return new Date().toISOString();
}

// Data atual (ou informada) no fuso America/Sao_Paulo, formato YYYY-MM-DD.
export function dataSp(data: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(data);
}

export function somarDias(dataYmd: string, dias: number): string {
  const [ano, mes, dia] = dataYmd.split("-").map(Number);
  const dt = new Date(Date.UTC(ano, mes - 1, dia + dias));
  return dt.toISOString().slice(0, 10);
}

// Converte YYYY-MM-DD em YYYYMMDD (formato aceito pelo PNCP).
export function comprimirData(dataYmd: string): string {
  return dataYmd.replace(/-/g, "");
}

// Dia (YYYY-MM-DD, fuso America/Sao_Paulo) em que a oportunidade foi adicionada ao PNCP.
// O PNCP envia dataPublicacaoPncp como data/hora local sem fuso (ex.: 2026-12-19T12:41:07).
export function diaDaPublicacao(valor: unknown): string | null {
  const s = textoOuNull(valor);
  if (!s) return null;
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  if (m) return m[1];
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : dataSp(d);
}

// ---------------------------------------------------------------------------
// Oportunidades: mapeamento e hash de conteúdo
// ---------------------------------------------------------------------------

export type OportunidadeRow = {
  numero_controle_pncp: string;
  orgao_cnpj: string | null;
  ano_compra: number | null;
  sequencial_compra: number | null;
  modalidade_id: number | null;
  modalidade_nome: string | null;
  objeto_compra: string | null;
  objeto_normalizado: string | null;
  valor_total_estimado: number | null;
  data_publicacao: string | null;
  data_abertura_proposta: string | null;
  data_encerramento_proposta: string | null;
  situacao_compra_nome: string | null;
  uf: string | null;
  municipio: string | null;
  modo_disputa: string | null;
  criterio_julgamento: string | null;
  amparo_legal: string | null;
  srp: boolean | null;
  link_sistema_origem: string | null;
  valor_total_homologado: number | null;
};

export function mapearOportunidade(item: ItemPncp, modalidadeFallback: number): OportunidadeRow {
  const orgao = item.orgaoEntidade ?? {};
  const unidade = item.unidadeOrgao ?? {};
  const objeto = textoOuNull(item.objetoCompra);

  return {
    numero_controle_pncp: String(item.numeroControlePNCP),
    orgao_cnpj: textoOuNull(orgao.cnpj),
    ano_compra: numeroInteiro(item.anoCompra),
    sequencial_compra: numeroInteiro(item.sequencialCompra),
    modalidade_id: numeroInteiro(item.modalidadeId) ?? modalidadeFallback,
    modalidade_nome: textoOuNull(item.modalidadeNome),
    objeto_compra: objeto,
    objeto_normalizado: objeto ? normalizarTexto(objeto) : null,
    valor_total_estimado: numeroDecimal(item.valorTotalEstimado),
    data_publicacao: dataHoraSp(item.dataPublicacaoPncp),
    data_abertura_proposta: dataHoraSp(item.dataAberturaProposta),
    data_encerramento_proposta: dataHoraSp(item.dataEncerramentoProposta),
    situacao_compra_nome: textoOuNull(item.situacaoCompraNome),
    uf: textoOuNull(unidade.ufSigla)?.toUpperCase() ?? null,
    municipio: textoOuNull(unidade.municipioNome),
    modo_disputa: textoOuNull(item.modoDisputaNome),
    criterio_julgamento: textoOuNull(item.criterioJulgamentoNome),
    amparo_legal: textoOuNull(item.amparoLegal?.nome),
    srp: typeof item.srp === "boolean" ? item.srp : null,
    link_sistema_origem: textoOuNull(item.linkSistemaOrigem),
    valor_total_homologado: numeroDecimal(item.valorTotalHomologado),
  };
}

export type OrgaoRow = {
  cnpj: string;
  razao_social: string | null;
  esfera: string | null;
  poder: string | null;
  uf: string | null;
  municipio: string | null;
  codigo_ibge: string | null;
};

export function mapearOrgao(item: ItemPncp): OrgaoRow | null {
  const orgao = item.orgaoEntidade ?? {};
  const unidade = item.unidadeOrgao ?? {};
  const cnpj = textoOuNull(orgao.cnpj);
  if (!cnpj) return null;

  return {
    cnpj,
    razao_social: textoOuNull(orgao.razaoSocial),
    esfera: textoOuNull(orgao.esferaId),
    poder: textoOuNull(orgao.poderId),
    uf: textoOuNull(unidade.ufSigla),
    municipio: textoOuNull(unidade.municipioNome),
    codigo_ibge: textoOuNull(unidade.codigoIbge),
  };
}

const CAMPOS_CONTEUDO = [
  "numero_controle_pncp",
  "orgao_cnpj",
  "ano_compra",
  "sequencial_compra",
  "modalidade_id",
  "modalidade_nome",
  "objeto_compra",
  "objeto_normalizado",
  "valor_total_estimado",
  "data_publicacao",
  "data_abertura_proposta",
  "data_encerramento_proposta",
  "situacao_compra_nome",
  "uf",
  "municipio",
  "modo_disputa",
  "criterio_julgamento",
  "amparo_legal",
  "srp",
  "link_sistema_origem",
  "valor_total_homologado",
] as const;

const CAMPOS_NUMERICOS = new Set(["valor_total_estimado", "valor_total_homologado"]);
const CAMPOS_DATA = new Set(["data_publicacao", "data_abertura_proposta", "data_encerramento_proposta"]);

function valorCanonico(campo: string, valor: unknown): string | boolean | null {
  if (valor === null || valor === undefined) return null;
  if (CAMPOS_NUMERICOS.has(campo)) {
    const n = Number(valor);
    return Number.isFinite(n) ? n.toFixed(2) : null;
  }
  if (CAMPOS_DATA.has(campo)) {
    const d = new Date(String(valor));
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (typeof valor === "boolean") return valor;
  return String(valor).trim();
}

export function hashOportunidade(row: Record<string, unknown>): string {
  const canonico: Record<string, unknown> = {};
  for (const campo of CAMPOS_CONTEUDO) canonico[campo] = valorCanonico(campo, row[campo]);
  return createHash("sha256").update(JSON.stringify(canonico)).digest("hex");
}

export function camposAlterados(
  anterior: Record<string, unknown>,
  novo: Record<string, unknown>,
): string[] {
  return CAMPOS_CONTEUDO.filter(
    (campo) => valorCanonico(campo, anterior[campo]) !== valorCanonico(campo, novo[campo]),
  );
}

// ---------------------------------------------------------------------------
// Documentos
// ---------------------------------------------------------------------------

export type CategoriaDocumento =
  | "Edital"
  | "TR"
  | "ETP"
  | "Projeto Básico/Executivo"
  | "Anexo"
  | "Planilha"
  | "Minuta"
  | "Modelo"
  | "Complementar"
  | "Retificação"
  | "Comunicado"
  | "Outro";

// Classificação por palavra-chave no tipo oficial + título (texto normalizado).
export function classificarDocumento(
  titulo: string | null | undefined,
  tipo: string | null | undefined,
): CategoriaDocumento {
  const texto = normalizarTexto(`${tipo ?? ""} ${titulo ?? ""}`);
  if (!texto) return "Outro";

  if (/retifica|errata/.test(texto)) return "Retificação";
  if (/comunicado|esclarecimento|impugna|adjudica|homologa|resultado|aviso de/.test(texto)) return "Comunicado";
  if (/termo de referencia|\btr\b/.test(texto)) return "TR";
  if (/estudo tecnico|\betp\b/.test(texto)) return "ETP";
  if (/projeto basico|projeto executivo/.test(texto)) return "Projeto Básico/Executivo";
  if (/minuta|contrato|ata de registro|termo de adesao/.test(texto)) return "Minuta";
  if (/\bedital\b/.test(texto)) return "Edital";
  if (/planilha|orcamento|quantidad|custo|preco|composicao/.test(texto)) return "Planilha";
  if (/anexo|apendice/.test(texto)) return "Anexo";
  if (/modelo|declaracao|proposta|credenciamento/.test(texto)) return "Modelo";
  if (/complementar|informac/.test(texto)) return "Complementar";
  return "Outro";
}

export type DocumentoOficial = {
  sequencial: number;
  titulo: string | null;
  tipo: string | null;
  url: string | null;
  statusAtivo: boolean | null;
};

// Sem download do binário, o hash identifica a versão do documento pelos metadados oficiais.
export function hashDocumento(doc: DocumentoOficial): string {
  const canonico = {
    sequencial: doc.sequencial,
    titulo: doc.titulo,
    tipo: doc.tipo,
    url: doc.url,
    statusAtivo: doc.statusAtivo,
  };
  return createHash("sha256").update(JSON.stringify(canonico)).digest("hex");
}
