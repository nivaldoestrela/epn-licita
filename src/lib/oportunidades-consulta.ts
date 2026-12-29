// Consultas da central de oportunidades e da exportação (somente servidor).
// A central é montada a partir de opportunity_matches: uma linha por oportunidade × perfil.
import type { SupabaseClient } from "@supabase/supabase-js";
import { lerPreferencias, MODALIDADES_PNCP } from "./perfis.ts";
import { REGEX_OBRA_SERVICO_FONTE } from "./pontuacao.ts";

export const POR_PAGINA_CENTRAL = 25;
const LIMITE_LISTA_IDS = 250;

export type FiltrosCentral = {
  perfil: string;
  q: string;
  nivel: string;
  pontuacaoMin: number | null;
  uf: string;
  municipio: string;
  modalidade: string;
  orgao: string;
  valorMin: number | null;
  valorMax: number | null;
  pubDe: string;
  pubAte: string;
  abertDe: string;
  abertAte: string;
  encDe: string;
  encAte: string;
  situacao: string;
  docs: string;
  favoritos: boolean;
  decisao: string;
  ordem: string;
  pagina: number;
};

type Entrada = Record<string, string | string[] | undefined>;

function texto(sp: Entrada, chave: string): string {
  const v = sp[chave];
  if (Array.isArray(v)) return (v[0] ?? "").trim();
  return (v ?? "").trim();
}

function numero(sp: Entrada, chave: string): number | null {
  const t = texto(sp, chave).replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function dataValida(valor: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor : "";
}

function inicioDoDia(dataYmd: string): string {
  return `${dataYmd}T00:00:00-03:00`;
}

function somarDias(dataYmd: string, dias: number): string {
  const [ano, mes, dia] = dataYmd.split("-").map(Number);
  return new Date(Date.UTC(ano, mes - 1, dia + dias)).toISOString().slice(0, 10);
}

export function lerFiltros(sp: Entrada): FiltrosCentral {
  const nivel = texto(sp, "nivel").toUpperCase();
  const docs = texto(sp, "docs").toLowerCase();
  const ordem = texto(sp, "ordem");
  const decisao = texto(sp, "decisao").toLowerCase();
  const pagina = Number.parseInt(texto(sp, "pagina") || "1", 10);
  return {
    perfil: texto(sp, "perfil"),
    q: texto(sp, "q").slice(0, 120),
    nivel: ["A", "B", "C"].includes(nivel) ? nivel : "",
    pontuacaoMin: numero(sp, "min"),
    uf: texto(sp, "uf").toUpperCase().slice(0, 2),
    municipio: texto(sp, "municipio").slice(0, 80),
    modalidade: texto(sp, "modalidade"),
    orgao: texto(sp, "orgao").slice(0, 100),
    valorMin: numero(sp, "valor_min"),
    valorMax: numero(sp, "valor_max"),
    pubDe: dataValida(texto(sp, "pub_de")),
    pubAte: dataValida(texto(sp, "pub_ate")),
    abertDe: dataValida(texto(sp, "abert_de")),
    abertAte: dataValida(texto(sp, "abert_ate")),
    encDe: dataValida(texto(sp, "enc_de")),
    encAte: dataValida(texto(sp, "enc_ate")),
    situacao: texto(sp, "situacao").slice(0, 80),
    docs: ["com", "sem"].includes(docs) ? docs : "",
    favoritos: texto(sp, "favoritos") === "1",
    decisao: ["participar", "analisar", "descartar"].includes(decisao) ? decisao : "",
    ordem: ["pontuacao", "data", "valor", "encerramento"].includes(ordem) ? ordem : "pontuacao",
    pagina: Number.isFinite(pagina) && pagina > 0 ? pagina : 1,
  };
}

// Monta a query string com os filtros (para paginação, ordenação e exportação).
export function filtrosParaQuery(filtros: FiltrosCentral, extras: Record<string, string> = {}): string {
  const p = new URLSearchParams();
  const adicionar = (chave: string, valor: string | number | null | undefined) => {
    const t = valor === null || valor === undefined ? "" : String(valor).trim();
    if (t) p.set(chave, t);
  };
  adicionar("perfil", filtros.perfil);
  adicionar("q", filtros.q);
  adicionar("nivel", filtros.nivel);
  adicionar("min", filtros.pontuacaoMin);
  adicionar("uf", filtros.uf);
  adicionar("municipio", filtros.municipio);
  adicionar("modalidade", filtros.modalidade);
  adicionar("orgao", filtros.orgao);
  adicionar("valor_min", filtros.valorMin);
  adicionar("valor_max", filtros.valorMax);
  adicionar("pub_de", filtros.pubDe);
  adicionar("pub_ate", filtros.pubAte);
  adicionar("abert_de", filtros.abertDe);
  adicionar("abert_ate", filtros.abertAte);
  adicionar("enc_de", filtros.encDe);
  adicionar("enc_ate", filtros.encAte);
  adicionar("situacao", filtros.situacao);
  adicionar("docs", filtros.docs);
  if (filtros.favoritos) p.set("favoritos", "1");
  adicionar("decisao", filtros.decisao);
  if (filtros.ordem !== "pontuacao") p.set("ordem", filtros.ordem);
  for (const [chave, valor] of Object.entries(extras)) adicionar(chave, valor);
  return p.toString();
}

export type OportunidadeResumo = {
  id: string;
  numero_controle_pncp: string;
  orgao_cnpj: string | null;
  ano_compra: number | null;
  sequencial_compra: number | null;
  modalidade_id: number | null;
  modalidade_nome: string | null;
  objeto_compra: string | null;
  valor_total_estimado: number | string | null;
  data_publicacao: string | null;
  data_abertura_proposta: string | null;
  data_encerramento_proposta: string | null;
  situacao_compra_nome: string | null;
  uf: string | null;
  municipio: string | null;
  status_analise: string | null;
};

export type LinhaCentral = {
  matchId: string;
  pontuacao: number;
  nivel: string;
  motivos: string[];
  oportunidade: OportunidadeResumo;
  orgao_nome: string | null;
  documentos_disponiveis: number;
  documentos_baixados: number;
  favorito: boolean;
  decisao: string | null;
  decisao_justificativa: string | null;
};

type LinhaBruta = {
  id: string;
  pontuacao: number;
  nivel: string;
  motivos: string[] | null;
  opportunity_id: string;
  opportunities: OportunidadeResumo;
};

const CAMPOS_OP =
  "id, numero_controle_pncp, orgao_cnpj, ano_compra, sequencial_compra, modalidade_id, modalidade_nome, objeto_compra, valor_total_estimado, data_publicacao, data_abertura_proposta, data_encerramento_proposta, situacao_compra_nome, uf, municipio, status_analise";

const SELECT_BASE = `id, pontuacao, nivel, motivos, opportunity_id, opportunities!inner(${CAMPOS_OP})`;
const SELECT_COM_DOCS = `id, pontuacao, nivel, motivos, opportunity_id, opportunities!inner(${CAMPOS_OP}, documents!inner(id))`;
const SELECT_LEVE =
  "id, opportunity_id, pontuacao, nivel, opportunities!inner(data_publicacao, valor_total_estimado, data_encerramento_proposta)";

type Preparo = {
  perfil: string;
  filtros: FiltrosCentral;
  orgaoCnpjs: string[];
  idsFixos: string[] | null; // lista restrita (favoritos / decisão); null = sem restrição
  vazio: boolean;
  modalidadesPreferidas: number[]; // preferência do perfil; vazio = todas
  somenteComDocumentos: boolean; // preferência do perfil: só com documentos
  excluirObrasServicos: boolean; // perfil de produtos: esconde objetos de obra/serviço
};

function limparBusca(valor: string): string {
  return valor.replace(/[,()*%\\]/g, " ").replace(/\s+/g, " ").trim();
}

function aplicarFiltros(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  consulta: any,
  preparo: Preparo,
): any {
  const f = preparo.filtros;
  let q = consulta.eq("search_profile_id", preparo.perfil);

  if (f.nivel) q = q.eq("nivel", f.nivel);
  if (f.pontuacaoMin !== null) q = q.gte("pontuacao", f.pontuacaoMin);

  const busca = limparBusca(f.q);
  if (busca) {
    q = q.or(
      `objeto_compra.ilike.*${busca}*,numero_controle_pncp.ilike.*${busca}*,orgao_cnpj.ilike.*${busca}*`,
      { referencedTable: "opportunities" },
    );
  }
  if (f.uf) q = q.eq("opportunities.uf", f.uf);
  if (f.municipio) q = q.ilike("opportunities.municipio", `%${limparBusca(f.municipio)}%`);
  if (f.modalidade) {
    const n = Number(f.modalidade);
    if (Number.isFinite(n)) q = q.eq("opportunities.modalidade_id", n);
  }
  // Preferência do perfil (ex.: só Pregão Eletrônico): vale sempre na central e na exportação.
  if (preparo.modalidadesPreferidas.length > 0) {
    q = q.in("opportunities.modalidade_id", preparo.modalidadesPreferidas);
  }
  // Perfil de produtos (padrão): obras e serviços ficam fora da central e da exportação.
  if (preparo.excluirObrasServicos) {
    q = q.not("opportunities.objeto_normalizado", "imatch", REGEX_OBRA_SERVICO_FONTE);
  }
  const orgao = limparBusca(f.orgao);
  if (orgao) {
    const partes = [`orgao_cnpj.ilike.*${orgao.replace(/\s+/g, "")}*`];
    for (const cnpj of preparo.orgaoCnpjs.slice(0, 40)) partes.push(`orgao_cnpj.eq.${cnpj}`);
    q = q.or(partes.join(","), { referencedTable: "opportunities" });
  }
  if (f.valorMin !== null) q = q.gte("opportunities.valor_total_estimado", f.valorMin);
  if (f.valorMax !== null) q = q.lte("opportunities.valor_total_estimado", f.valorMax);

  if (f.pubDe) q = q.gte("opportunities.data_publicacao", inicioDoDia(f.pubDe));
  if (f.pubAte) q = q.lt("opportunities.data_publicacao", inicioDoDia(somarDias(f.pubAte, 1)));
  if (f.abertDe) q = q.gte("opportunities.data_abertura_proposta", inicioDoDia(f.abertDe));
  if (f.abertAte) q = q.lt("opportunities.data_abertura_proposta", inicioDoDia(somarDias(f.abertAte, 1)));
  if (f.encDe) q = q.gte("opportunities.data_encerramento_proposta", inicioDoDia(f.encDe));
  if (f.encAte) q = q.lt("opportunities.data_encerramento_proposta", inicioDoDia(somarDias(f.encAte, 1)));

  if (f.situacao) q = q.ilike("opportunities.situacao_compra_nome", `%${limparBusca(f.situacao)}%`);

  if (preparo.idsFixos !== null) q = q.in("opportunity_id", preparo.idsFixos);
  return q;
}

function aplicarOrdem(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  consulta: any,
  ordem: string,
  leve = false,
): any {
  const desempate = (q: typeof consulta) =>
    leve ? q.order("opportunity_id", { ascending: true }) : q.order("pontuacao", { ascending: false }).order("opportunity_id", { ascending: true });
  switch (ordem) {
    case "data":
      return desempate(
        consulta.order("data_publicacao", { referencedTable: "opportunities", ascending: false, nullsFirst: false }),
      );
    case "valor":
      return desempate(
        consulta.order("valor_total_estimado", { referencedTable: "opportunities", ascending: false, nullsFirst: false }),
      );
    case "encerramento":
      return desempate(
        consulta.order("data_encerramento_proposta", {
          referencedTable: "opportunities",
          ascending: true,
          nullsFirst: false,
        }),
      );
    default:
      return desempate(consulta.order("pontuacao", { ascending: false }));
  }
}

async function resolverOrgaoCnpjs(supabase: SupabaseClient, textoOrgao: string): Promise<string[]> {
  const termo = limparBusca(textoOrgao);
  if (!termo || /^\d+$/.test(termo)) return [];
  const { data } = await supabase.from("orgaos").select("cnpj").ilike("razao_social", `%${termo}%`).limit(40);
  return ((data ?? []) as Array<{ cnpj: string }>).map((o) => o.cnpj).filter(Boolean);
}

async function idsComDocumentos(supabase: SupabaseClient): Promise<string[]> {
  const ids = new Set<string>();
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase
      .from("documents")
      .select("opportunity_id")
      .in("status", ["novo", "baixado"])
      .order("opportunity_id", { ascending: true })
      .range(de, de + 999);
    if (error) throw new Error(`consultar documentos: ${error.message}`);
    const linhas = (data ?? []) as Array<{ opportunity_id: string }>;
    for (const linha of linhas) ids.add(linha.opportunity_id);
    if (linhas.length < 1000) break;
  }
  return [...ids];
}

async function carregarApoioUsuario(supabase: SupabaseClient, usuarioId: string) {
  const favoritos = new Set<string>();
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase
      .from("favorites")
      .select("opportunity_id")
      .eq("user_id", usuarioId)
      .order("opportunity_id", { ascending: true })
      .range(de, de + 999);
    if (error) throw new Error(`consultar favoritos: ${error.message}`);
    const linhas = (data ?? []) as Array<{ opportunity_id: string }>;
    for (const linha of linhas) favoritos.add(linha.opportunity_id);
    if (linhas.length < 1000) break;
  }

  const decisoes = new Map<string, { decisao: string; justificativa: string | null }>();
  {
    const { data, error } = await supabase
      .from("decisions")
      .select("opportunity_id, decisao, justificativa, criado_em")
      .eq("user_id", usuarioId)
      .order("criado_em", { ascending: false })
      .limit(1000);
    if (error) throw new Error(`consultar decisões: ${error.message}`);
    for (const linha of (data ?? []) as Array<{ opportunity_id: string; decisao: string; justificativa: string | null }>) {
      if (!decisoes.has(linha.opportunity_id)) {
        decisoes.set(linha.opportunity_id, { decisao: linha.decisao, justificativa: linha.justificativa });
      }
    }
  }

  return { favoritos, decisoes };
}

async function mapaOrgaos(supabase: SupabaseClient, cnpjs: string[]): Promise<Map<string, string>> {
  const nomes = new Map<string, string>();
  const unicos = [...new Set(cnpjs.filter(Boolean))];
  for (let i = 0; i < unicos.length; i += 100) {
    const bloco = unicos.slice(i, i + 100);
    const { data } = await supabase.from("orgaos").select("cnpj, razao_social").in("cnpj", bloco);
    for (const o of (data ?? []) as Array<{ cnpj: string; razao_social: string | null }>) {
      if (o.razao_social) nomes.set(o.cnpj, o.razao_social);
    }
  }
  return nomes;
}

async function mapaDocumentos(
  supabase: SupabaseClient,
  idsOportunidades: string[],
): Promise<Map<string, { disponiveis: number; baixados: number }>> {
  const mapa = new Map<string, { disponiveis: number; baixados: number }>();
  const unicos = [...new Set(idsOportunidades.filter(Boolean))];
  for (let i = 0; i < unicos.length; i += 100) {
    const bloco = unicos.slice(i, i + 100);
    const { data } = await supabase
      .from("documents")
      .select("opportunity_id, status")
      .in("opportunity_id", bloco)
      .in("status", ["novo", "baixado"]);
    for (const doc of (data ?? []) as Array<{ opportunity_id: string; status: string }>) {
      const atual = mapa.get(doc.opportunity_id) ?? { disponiveis: 0, baixados: 0 };
      atual.disponiveis += 1;
      if (doc.status === "baixado") atual.baixados += 1;
      mapa.set(doc.opportunity_id, atual);
    }
  }
  return mapa;
}

function enriquecer(
  linhas: LinhaBruta[],
  nomesOrgaos: Map<string, string>,
  docs: Map<string, { disponiveis: number; baixados: number }>,
  favoritos: Set<string>,
  decisoes: Map<string, { decisao: string; justificativa: string | null }>,
): LinhaCentral[] {
  return linhas.map((linha) => {
    const opp = linha.opportunities;
    const doc = docs.get(opp.id) ?? { disponiveis: 0, baixados: 0 };
    const decisao = decisoes.get(opp.id) ?? null;
    return {
      matchId: linha.id,
      pontuacao: Number(linha.pontuacao),
      nivel: linha.nivel,
      motivos: Array.isArray(linha.motivos) ? linha.motivos : [],
      oportunidade: opp,
      orgao_nome: opp.orgao_cnpj ? (nomesOrgaos.get(opp.orgao_cnpj) ?? null) : null,
      documentos_disponiveis: doc.disponiveis,
      documentos_baixados: doc.baixados,
      favorito: favoritos.has(opp.id),
      decisao: decisao?.decisao ?? null,
      decisao_justificativa: decisao?.justificativa ?? null,
    };
  });
}

async function preparar(
  supabase: SupabaseClient,
  usuarioId: string,
  filtros: FiltrosCentral,
): Promise<{
  preparo: Preparo;
  idsDocs: string[];
  apoio: Awaited<ReturnType<typeof carregarApoioUsuario>>;
}> {
  const apoio = await carregarApoioUsuario(supabase, usuarioId);
  const idsDocs = await idsComDocumentos(supabase);
  const orgaoCnpjs = await resolverOrgaoCnpjs(supabase, filtros.orgao);

  const { data: perfilDados } = await supabase
    .from("search_profiles")
    .select("pesos, produtos_servicos")
    .eq("id", filtros.perfil)
    .maybeSingle();
  const perfilLinha = perfilDados as { pesos?: unknown; produtos_servicos?: string } | null;
  const preferencias = lerPreferencias(perfilLinha?.pesos);
  const perfilProdutos = (perfilLinha?.produtos_servicos ?? "produtos") === "produtos";

  let idsFixos: string[] | null = null;
  let vazio = false;
  const filtrosIds: string[][] = [];
  if (filtros.favoritos) filtrosIds.push([...apoio.favoritos]);
  if (filtros.decisao) {
    filtrosIds.push([...apoio.decisoes.entries()].filter(([, d]) => d.decisao === filtros.decisao).map(([id]) => id));
  }
  if (filtrosIds.length > 0) {
    let intersecao = new Set(filtrosIds[0]);
    for (const lista of filtrosIds.slice(1)) {
      const conjunto = new Set(lista);
      intersecao = new Set([...intersecao].filter((id) => conjunto.has(id)));
    }
    idsFixos = [...intersecao];
    if (idsFixos.length === 0) vazio = true;
  }

  return {
    preparo: {
      perfil: filtros.perfil,
      filtros,
      orgaoCnpjs,
      idsFixos,
      vazio,
      modalidadesPreferidas: preferencias.modalidades,
      somenteComDocumentos: preferencias.somente_com_documentos,
      excluirObrasServicos: perfilProdutos && preferencias.excluir_obras_servicos,
    },
    idsDocs,
    apoio,
  };
}

export async function consultarCentral(
  supabase: SupabaseClient,
  usuarioId: string,
  filtros: FiltrosCentral,
  porPagina = POR_PAGINA_CENTRAL,
): Promise<{ linhas: LinhaCentral[]; total: number; pagina: number }> {
  const pagina = Math.max(1, filtros.pagina);
  if (!filtros.perfil) return { linhas: [], total: 0, pagina };

  const { preparo, idsDocs, apoio } = await preparar(supabase, usuarioId, filtros);
  if (preparo.vazio) return { linhas: [], total: 0, pagina };

  // Preferência "só com documentos" do perfil vale para qualquer filtro da tela.
  const docsFiltro = preparo.somenteComDocumentos ? "com" : filtros.docs;

  const de = (pagina - 1) * porPagina;
  let brutas: LinhaBruta[] = [];
  let total = 0;

  const idsDocsSet = new Set(idsDocs);

  if (docsFiltro === "sem" && idsDocs.length > LIMITE_LISTA_IDS) {
    // Muitas oportunidades com documentos: filtra em memória mantendo a ordenação do banco.
    const leves: Array<{ id: string; opportunity_id: string }> = [];
    for (let inicio = 0; ; inicio += 1000) {
      const consulta = aplicarOrdem(
        aplicarFiltros(
          supabase.from("opportunity_matches").select(SELECT_LEVE),
          preparo,
        ),
        filtros.ordem,
        true,
      ).range(inicio, inicio + 999);
      const { data, error } = await consulta;
      if (error) throw new Error(`consultar oportunidades: ${error.message}`);
      const lote = (data ?? []) as Array<{ id: string; opportunity_id: string }>;
      leves.push(...lote);
      if (lote.length < 1000) break;
    }
    const filtradas = leves.filter((l) => !idsDocsSet.has(l.opportunity_id));
    total = filtradas.length;
    const idsPagina = filtradas.slice(de, de + porPagina).map((l) => l.id);
    const detalhes: LinhaBruta[] = [];
    for (let i = 0; i < idsPagina.length; i += 100) {
      const { data, error } = await supabase
        .from("opportunity_matches")
        .select(SELECT_BASE)
        .in("id", idsPagina.slice(i, i + 100));
      if (error) throw new Error(`consultar oportunidades: ${error.message}`);
      detalhes.push(...((data ?? []) as unknown as LinhaBruta[]));
    }
    const porId = new Map(detalhes.map((d) => [d.id, d]));
    brutas = idsPagina.map((id) => porId.get(id)).filter((l): l is LinhaBruta => Boolean(l));
  } else {
    let select = SELECT_BASE;
    if (docsFiltro === "com") select = SELECT_COM_DOCS;
    let consulta = aplicarFiltros(
      supabase.from("opportunity_matches").select(select, { count: "exact" }),
      preparo,
    );
    if (docsFiltro === "com") {
      consulta = consulta.in("opportunities.documents.status", ["novo", "baixado"]);
    } else if (docsFiltro === "sem" && idsDocs.length > 0) {
      consulta = consulta.not("opportunity_id", "in", `(${idsDocs.join(",")})`);
    }
    consulta = aplicarOrdem(consulta, filtros.ordem).range(de, de + porPagina - 1);
    const { data, error, count } = await consulta;
    if (error) throw new Error(`consultar oportunidades: ${error.message}`);
    brutas = (data ?? []) as unknown as LinhaBruta[];
    total = count ?? 0;
  }

  const idsOpp = brutas.map((l) => l.opportunities?.id).filter(Boolean);
  const [nomes, docs] = await Promise.all([
    mapaOrgaos(supabase, brutas.map((l) => l.opportunities?.orgao_cnpj ?? "")),
    mapaDocumentos(supabase, idsOpp),
  ]);
  const linhas = enriquecer(brutas, nomes, docs, apoio.favoritos, apoio.decisoes).filter(
    (l) => l.oportunidade !== null && l.oportunidade !== undefined,
  );
  return { linhas, total, pagina };
}

// Todas as linhas filtradas, para exportação.
export async function exportarCentral(
  supabase: SupabaseClient,
  usuarioId: string,
  filtros: FiltrosCentral,
): Promise<LinhaCentral[]> {
  if (!filtros.perfil) return [];
  const { preparo, idsDocs, apoio } = await preparar(supabase, usuarioId, filtros);
  if (preparo.vazio) return [];

  const idsDocsSet = new Set(idsDocs);
  const brutas: LinhaBruta[] = [];

  const docsFiltro = preparo.somenteComDocumentos ? "com" : filtros.docs;
  const modoSemEmJs = docsFiltro === "sem" && idsDocs.length > LIMITE_LISTA_IDS;
  if (modoSemEmJs) {
    for (let inicio = 0; ; inicio += 1000) {
      const consulta = aplicarOrdem(
        aplicarFiltros(supabase.from("opportunity_matches").select(SELECT_BASE), preparo),
        filtros.ordem,
      ).range(inicio, inicio + 999);
      const { data, error } = await consulta;
      if (error) throw new Error(`exportar oportunidades: ${error.message}`);
      const lote = (data ?? []) as unknown as LinhaBruta[];
      for (const linha of lote) {
        if (!idsDocsSet.has(linha.opportunity_id)) brutas.push(linha);
      }
      if (lote.length < 1000) break;
    }
  } else {
    let select = SELECT_BASE;
    if (docsFiltro === "com") select = SELECT_COM_DOCS;
    for (let inicio = 0; ; inicio += 1000) {
      let consulta = aplicarFiltros(
        supabase.from("opportunity_matches").select(select),
        preparo,
      );
      if (docsFiltro === "com") {
        consulta = consulta.in("opportunities.documents.status", ["novo", "baixado"]);
      } else if (docsFiltro === "sem" && idsDocs.length > 0) {
        consulta = consulta.not("opportunity_id", "in", `(${idsDocs.join(",")})`);
      }
      consulta = aplicarOrdem(consulta, filtros.ordem).range(inicio, inicio + 999);
      const { data, error } = await consulta;
      if (error) throw new Error(`exportar oportunidades: ${error.message}`);
      const lote = (data ?? []) as unknown as LinhaBruta[];
      brutas.push(...lote);
      if (lote.length < 1000) break;
    }
  }

  const idsOpp = brutas.map((l) => l.opportunities?.id).filter(Boolean);
  const [nomes, docs] = await Promise.all([
    mapaOrgaos(supabase, brutas.map((l) => l.opportunities?.orgao_cnpj ?? "")),
    mapaDocumentos(supabase, idsOpp),
  ]);
  return enriquecer(brutas, nomes, docs, apoio.favoritos, apoio.decisoes);
}

export const ROTULOS_NIVEL: Record<string, string> = { A: "A (alta)", B: "B (média)", C: "C (baixa)" };

export const ROTULOS_STATUS_ANALISE: Record<string, string> = {
  nao_analisado: "Não analisado",
  em_analise: "Em análise",
  analisado: "Analisado",
  descartado: "Descartado",
};

export const ROTULOS_DECISAO: Record<string, string> = {
  participar: "Participar",
  analisar: "Analisar",
  descartar: "Descartar",
};

export const MODALIDADES_COLETA = MODALIDADES_PNCP.map((m) => ({ id: String(m.id), nome: m.nome }));
