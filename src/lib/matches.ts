// Gravação dos matches (oportunidade × perfil) no Supabase usando a chave service role.
// Usado pelo painel (ao salvar um perfil), pelo coletor (ao gravar oportunidades)
// e pelo script de recálculo total.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { pontuarOportunidade, type OportunidadePontuacao, type PerfilPontuacao } from "./pontuacao.ts";
import { normalizarUrlSupabase } from "./supabase/env.ts";

export type ClienteServico = SupabaseClient;

const CAMPOS_PERFIL =
  "id, produtos_servicos, nicho, segmentos, palavras_chave, palavras_negativas, cnaes, catmat, catser, estados, municipios, abrangencia, valor_min, valor_max, pesos";
const CAMPOS_OPORTUNIDADE = "id, objeto_compra, objeto_normalizado, uf, municipio, valor_total_estimado";

const LOTE_LEITURA = 1000;
const LOTE_GRAVACAO = 500;

export type ResultadoRecalculo = {
  perfis: number;
  oportunidades: number;
  matches: number;
};

// Cliente com a chave service role (somente servidor/CI). Retorna null se faltar configuração.
export function criarClienteServico(): ClienteServico | null {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !chave) return null;
  return createClient(normalizarUrlSupabase(url), chave, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function carregarPerfis(cliente: ClienteServico, perfilIds?: string[]): Promise<PerfilPontuacao[]> {
  let consulta = cliente
    .from("search_profiles")
    .select(CAMPOS_PERFIL)
    .eq("ativo", true)
    .order("id", { ascending: true });
  if (perfilIds) consulta = consulta.in("id", perfilIds);

  const { data, error } = await consulta;
  if (error) throw new Error(`carregar perfis ativos: ${error.message}`);
  return (data ?? []) as unknown as PerfilPontuacao[];
}

type LinhaOportunidade = OportunidadePontuacao & { id: string };

async function carregarOportunidades(
  cliente: ClienteServico,
  oportunidadeIds?: string[],
): Promise<LinhaOportunidade[]> {
  const linhas: LinhaOportunidade[] = [];

  if (oportunidadeIds) {
    for (let i = 0; i < oportunidadeIds.length; i += 100) {
      const lote = oportunidadeIds.slice(i, i + 100);
      const { data, error } = await cliente
        .from("opportunities")
        .select(CAMPOS_OPORTUNIDADE)
        .in("id", lote);
      if (error) throw new Error(`carregar oportunidades: ${error.message}`);
      linhas.push(...((data ?? []) as unknown as LinhaOportunidade[]));
    }
    return linhas;
  }

  for (let inicio = 0; ; inicio += LOTE_LEITURA) {
    const { data, error } = await cliente
      .from("opportunities")
      .select(CAMPOS_OPORTUNIDADE)
      .order("id", { ascending: true })
      .range(inicio, inicio + LOTE_LEITURA - 1);
    if (error) throw new Error(`carregar oportunidades: ${error.message}`);
    const lote = (data ?? []) as unknown as LinhaOportunidade[];
    linhas.push(...lote);
    if (lote.length < LOTE_LEITURA) break;
  }
  return linhas;
}

// Recalcula os matches dos perfis ativos informados (ou de todos) contra as
// oportunidades informadas (ou todas) e grava com upsert por (opportunity_id, search_profile_id).
export async function recalcularPontuacoes(
  cliente: ClienteServico,
  opcoes: { perfilIds?: string[]; oportunidadeIds?: string[] } = {},
): Promise<ResultadoRecalculo> {
  const perfis = await carregarPerfis(cliente, opcoes.perfilIds);
  if (perfis.length === 0) return { perfis: 0, oportunidades: 0, matches: 0 };

  const oportunidades = await carregarOportunidades(cliente, opcoes.oportunidadeIds);
  if (oportunidades.length === 0) return { perfis: perfis.length, oportunidades: 0, matches: 0 };

  const agora = new Date().toISOString();
  const linhas: Array<Record<string, unknown>> = [];
  for (const oportunidade of oportunidades) {
    for (const perfil of perfis) {
      const resultado = pontuarOportunidade(oportunidade, perfil);
      linhas.push({
        opportunity_id: oportunidade.id,
        search_profile_id: (perfil as PerfilPontuacao & { id: string }).id,
        pontuacao: resultado.pontuacao,
        nivel: resultado.nivel,
        motivos: resultado.motivos,
        calculado_em: agora,
      });
    }
  }

  for (let i = 0; i < linhas.length; i += LOTE_GRAVACAO) {
    const lote = linhas.slice(i, i + LOTE_GRAVACAO);
    const { error } = await cliente
      .from("opportunity_matches")
      .upsert(lote, { onConflict: "opportunity_id,search_profile_id" });
    if (error) throw new Error(`gravar matches: ${error.message}`);
  }

  return { perfis: perfis.length, oportunidades: oportunidades.length, matches: linhas.length };
}

// Recalcula todas as oportunidades para um perfil (usado ao salvar o perfil no painel).
export async function recalcularPerfil(
  cliente: ClienteServico,
  perfilId: string,
): Promise<ResultadoRecalculo> {
  return recalcularPontuacoes(cliente, { perfilIds: [perfilId] });
}

// Perfis ativos que ainda não têm nenhum match (ex.: perfil novo criado fora do painel)
// recebem o cálculo completo. Retorna o total de matches gravados.
export async function recalcularPerfisSemMatches(cliente: ClienteServico): Promise<ResultadoRecalculo> {
  const perfis = await carregarPerfis(cliente);
  const total: ResultadoRecalculo = { perfis: 0, oportunidades: 0, matches: 0 };

  for (const perfil of perfis) {
    const id = (perfil as PerfilPontuacao & { id: string }).id;
    const { count, error } = await cliente
      .from("opportunity_matches")
      .select("id", { count: "exact", head: true })
      .eq("search_profile_id", id);
    if (error) throw new Error(`contar matches do perfil ${id}: ${error.message}`);
    if ((count ?? 0) > 0) continue;

    const resultado = await recalcularPerfil(cliente, id);
    total.perfis += 1;
    total.oportunidades += resultado.oportunidades;
    total.matches += resultado.matches;
  }
  return total;
}
