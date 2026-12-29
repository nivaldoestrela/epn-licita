// Coletor EPN Licita — Fase 3.
// Coleta contratações públicas do PNCP (publicação + atualização + documentos),
// grava oportunidades sem duplicidade, calcula hash de conteúdo, registra histórico
// e registra cada execução em sync_runs.
//
// Uso: npm run coletor
// Requer no ambiente (ou em .env.local):
//   SUPABASE_URL (ou NEXT_PUBLIC_SUPABASE_URL) e SUPABASE_SERVICE_ROLE_KEY
// Opcionais:
//   PNCP_MODALIDADES=4,6,7,8      modalidades coletadas (padrão: preferência dos perfis ativos;
//                                 sem preferência, 4,6,7,8)
//   PNCP_JANELA_DIAS=15           tamanho da janela do primeiro ciclo
// Publicação é coletada um dia por vez (dataInicial = dataFinal = dia), no Brasil
// inteiro numa única paginação por modalidade (a API leva ~15 s por página); o coletor
// filtra no servidor as UFs dos perfis. Dias já concluídos não são relidos; o dia de
// hoje só é marcado como concluído depois das 23h (horário de Brasília), quando a coleta
// agendada das 23h30 já encontrou tudo o que foi publicado no dia.
// Documentos são buscados para as oportunidades relevantes (nível A ou B em algum perfil).
// A etapa de alterações (atualização) só roda com PNCP_ATUALIZAR=1.
//   PNCP_ORCAMENTO_MS=4800000     tempo máximo por execução (80 min); retoma na próxima
//   PNCP_INTERVALO_MS=3000        pausa mínima entre requisições ao PNCP
//   PNCP_ORIGEM=manual|cron       origem registrada em sync_runs
//   PNCP_BASE_CONSULTA / PNCP_BASE_PNCP  URLs base (padrão: as oficiais)

import { carregarEnvLocal, numeroEnv } from "./config.ts";
import { criarClienteBanco, exigir, type ClienteBanco } from "./banco.ts";
import { ClientePncp, OrcamentoEsgotado, type ItemArquivo, type ItemPncp, type RespostaLista } from "./pncp.ts";
import { recalcularPerfisSemMatches } from "../../src/lib/matches.ts";
import { lerPreferencias } from "../../src/lib/perfis.ts";
import { pontuarOportunidade, type PerfilPontuacao } from "../../src/lib/pontuacao.ts";
import { CATEGORIAS_PRIORITARIAS } from "../../src/lib/documentos.ts";
import { gerarNotificacoesDaExecucao } from "../../src/lib/notificacoes.ts";
import { CopiaDocumentos, type DocumentoCopiavel } from "./armazenamento.ts";
import {
  camposAlterados,
  classificarDocumento,
  dataSp,
  diaDaPublicacao,
  hashDocumento,
  horaSp,
  hashOportunidade,
  isoAgora,
  mapearOportunidade,
  mapearOrgao,
  somarDias,
  textoOuNull,
  type CategoriaDocumento,
} from "./util.ts";

carregarEnvLocal();

const ORCAMENTO_MS = numeroEnv("PNCP_ORCAMENTO_MS", 80 * 60 * 1000);
const INTERVALO_MS = numeroEnv("PNCP_INTERVALO_MS", 3000);
const JANELA_DIAS = Math.trunc(numeroEnv("PNCP_JANELA_DIAS", 15));
const TAMANHO_PAGINA = 50; // máximo aceito pela API (100+ retorna HTTP 400)
const PAUSA_GRAVACAO_MS = 15000;
const LIMITE_ERROS_REGISTRADOS = 100;

// Modalidades a coletar: PNCP_MODALIDADES (se definido) > preferência dos perfis ativos >
// padrão 4,6,7,8. A preferência fica em search_profiles.pesos.preferencias.modalidades.
function modalidadesDoAmbiente(preferidas: number[] = []): number[] {
  const bruto = (process.env.PNCP_MODALIDADES ?? "").trim();
  if (bruto) {
    const lista = bruto
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 20);
    return [...new Set(lista)].sort((a, b) => a - b);
  }
  if (preferidas.length > 0) return [...new Set(preferidas)].sort((a, b) => a - b);
  return [4, 6, 7, 8];
}

type PerfilAtivo = PerfilPontuacao & { id: string };

const CAMPOS_PERFIL_PONTUACAO =
  "id, produtos_servicos, nicho, segmentos, palavras_chave, palavras_negativas, cnaes, catmat, catser, estados, municipios, abrangencia, valor_min, valor_max, pesos";

// Perfis ativos usados para pontuar já na coleta (define o que é relevante para o ramo).
async function carregarPerfisAtivos(base: ClienteBanco): Promise<PerfilAtivo[]> {
  return exigir<PerfilAtivo[]>(
    await base.from("search_profiles").select(CAMPOS_PERFIL_PONTUACAO).eq("ativo", true),
    "consultar perfis ativos para pontuação",
  );
}

// Modalidades preferidas pelos perfis de busca ativos (união).
async function modalidadesDosPerfisAtivos(base: ClienteBanco): Promise<number[]> {
  const perfis = exigir<Array<{ pesos: unknown }>>(
    await base.from("search_profiles").select("pesos").eq("ativo", true),
    "consultar preferências dos perfis ativos",
  );
  return [...new Set(perfis.flatMap((p) => lerPreferencias(p.pesos).modalidades))];
}

// ---------------------------------------------------------------------------
// Estado persistido em sync_runs.detalhes (permite retomar de onde parou)
// ---------------------------------------------------------------------------

type ProgressoCombo = {
  total_paginas?: number;
  proxima_pagina?: number;
  concluido: boolean;
  falhou?: boolean;
};

type Etapa = "publicacao" | "atualizacao" | "documentos" | "concluida";

type Estado = {
  // versão 2: publicação coletada no Brasil inteiro por modalidade/dia (chave "m:dia").
  versao?: number;
  em_andamento: boolean;
  etapa: Etapa;
  janela: { data_inicial: string; data_final: string };
  // Publicação é coletada um dia por vez (filtro dataInicial = dataFinal = dia).
  dias_publicacao: string[];
  // Último dia (anterior a hoje) com publicação 100% concluída; os dias até ele não são relidos.
  publicacao_ate: string | null;
  modalidades: number[];
  ufs: string[];
  publicacao: Record<string, ProgressoCombo>;
  atualizacao: Record<string, ProgressoCombo>;
  fila_docs: string[];
  erros: string[];
  ultima_escrita_em: string;
};

type LinhaOportunidade = Record<string, unknown> & {
  id: string;
  numero_controle_pncp: string;
  hash_conteudo: string | null;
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
  status: "novo" | "baixado" | "substituido" | "indisponivel";
  url_oficial: string | null;
  hash: string | null;
};

function mensagemErro(erro: unknown): string {
  return erro instanceof Error ? erro.message : String(erro);
}

function chaveCombo(modalidade: number, uf: string): string {
  return `${modalidade}:${uf}`;
}

// Chave da publicação: uma por modalidade/dia (sem UF; o filtro de UF é local).
function chavePub(modalidade: number, dia: string): string {
  return `${modalidade}:${dia}`;
}

// Dias YYYY-MM-DD entre inicio e fim (inclusive), do mais recente para o mais antigo.
function diasEntre(inicio: string, fim: string): string[] {
  const dias: string[] = [];
  for (let d = fim; d >= inicio; d = somarDias(d, -1)) {
    dias.push(d);
    if (dias.length > 370) break;
  }
  return dias;
}

// Estados anteriores (publicação por UF) são convertidos para o formato nacional por dia.
// Um dia/modalidade só fica concluído quando todas as UFs terminaram; se ficou incompleto,
// é relido no formato novo (sem duplicar oportunidades já gravadas).
function normalizarEstado(det: Estado): Estado {
  const estado = structuredClone(det);
  if (estado.versao === 2) {
    if (estado.publicacao_ate === undefined) estado.publicacao_ate = null;
    return estado;
  }
  const dias =
    Array.isArray(estado.dias_publicacao) && estado.dias_publicacao.length > 0
      ? estado.dias_publicacao
      : diasEntre(estado.janela.data_inicial, estado.janela.data_final);
  const antigo = (estado.publicacao ?? {}) as Record<string, ProgressoCombo>;
  const chaveAntiga = (m: number, uf: string, dia: string) => `${m}:${uf}:${dia}`;
  const novo: Record<string, ProgressoCombo> = {};
  for (const dia of dias) {
    for (const m of estado.modalidades) {
      const porUf = estado.ufs.length > 0 ? estado.ufs : [""];
      novo[chavePub(m, dia)] = {
        concluido: porUf.every((uf) => antigo[chaveAntiga(m, uf, dia)]?.concluido === true),
      };
    }
  }
  estado.dias_publicacao = dias;
  estado.publicacao = novo;
  if (estado.publicacao_ate === undefined) estado.publicacao_ate = null;
  estado.versao = 2;
  return estado;
}

function totalPaginasDe(resposta: unknown): number {
  const r = (resposta ?? {}) as RespostaLista;
  const total = Number(r.totalPaginas ?? 0);
  return Number.isFinite(total) && total > 0 ? Math.trunc(total) : 0;
}

function itensDe(resposta: unknown): ItemPncp[] {
  const r = (resposta ?? {}) as RespostaLista;
  return Array.isArray(r.data) ? r.data : [];
}

// ---------------------------------------------------------------------------
// Execução
// ---------------------------------------------------------------------------

async function principal(): Promise<number> {
  const inicioMs = Date.now();
  const orcamentoFim = inicioMs + ORCAMENTO_MS;
  const banco: ClienteBanco = criarClienteBanco();
  const cliente = new ClientePncp({
    baseConsulta: process.env.PNCP_BASE_CONSULTA || "https://pncp.gov.br/api/consulta",
    basePncp: process.env.PNCP_BASE_PNCP || "https://pncp.gov.br/api/pncp",
    intervaloMs: INTERVALO_MS,
    orcamentoFim,
    log: (linha) => console.log(`[pncp] ${linha}`),
  });

  const log = (linha: string) => console.log(linha);

  // Perfis ativos: usados para pontuar já na coleta e decidir quais oportunidades
  // do ramo entram na fila de documentos.
  const perfisAtivos = await carregarPerfisAtivos(banco);

  // Cópia opcional dos documentos prioritários para o Storage grátis (Fase 6).
  // PNCP_STORAGE_COPIAR=0 desliga; PNCP_STORAGE_LIMITE_MB define o teto de uso (padrão 850 MB).
  const copiaDocumentos =
    process.env.PNCP_STORAGE_COPIAR !== "0"
      ? new CopiaDocumentos(
          banco,
          orcamentoFim,
          Math.trunc(numeroEnv("PNCP_STORAGE_LIMITE_MB", 850)) * 1024 * 1024,
          log,
        )
      : null;

  // ---- 1. Descobrir se há execução em andamento para retomar ---------------
  const ultimas = exigir<Array<Record<string, unknown>>>(
    await banco
      .from("sync_runs")
      .select("id, status, iniciado_em, finalizado_em, registros_lidos, detalhes")
      .order("iniciado_em", { ascending: false })
      .limit(1),
    "consultar última execução",
  );
  const ultima = ultimas[0];

  let estado: Estado;
  let retomando = false;

  if (ultima) {
    const det = (ultima.detalhes ?? null) as Estado | null;
    if (det && det.em_andamento === true && det.etapa !== "concluida") {
      // A execução anterior não terminou: fecha o registro dela e continua o trabalho.
      const agora = new Date();
      const iniciadoAnterior = new Date(String(ultima.iniciado_em));
      await banco
        .from("sync_runs")
        .update({
          status: Number(ultima.registros_lidos ?? 0) > 0 ? "parcial" : "erro",
          finalizado_em: agora.toISOString(),
          duracao_ms: Math.max(0, agora.getTime() - iniciadoAnterior.getTime()),
          detalhes: { ...det, em_andamento: false, ultima_escrita_em: agora.toISOString() },
        })
        .eq("id", ultima.id as string);
      const estadoAnterior = normalizarEstado(det);
      const preferidas = await modalidadesDosPerfisAtivos(banco);
      const modalidadesAgora = modalidadesDoAmbiente(preferidas);
      const modalidadesAntes = [...estadoAnterior.modalidades].sort((a, b) => a - b);
      if (JSON.stringify(modalidadesAntes) === JSON.stringify(modalidadesAgora)) {
        retomando = true;
        estado = estadoAnterior;
      } else {
        // A preferência de modalidades mudou: começa um ciclo novo só com as modalidades atuais.
        estado = await novoEstadoAsync(banco);
        log(
          `[preferencia] modalidades mudaram de [${modalidadesAntes.join(",")}] para [${modalidadesAgora.join(",")}]; iniciando novo ciclo`,
        );
      }
    } else {
      estado = await novoEstadoAsync(banco);
    }
  } else {
    estado = await novoEstadoAsync(banco);
  }

  async function novoEstadoAsync(base: ClienteBanco): Promise<Estado> {
    // UFs e modalidades preferidas dos perfis de busca ativos
    const perfis = exigir<Array<{ estados: string[] | null; pesos: unknown }>>(
      await base.from("search_profiles").select("estados, pesos").eq("ativo", true),
      "consultar perfis ativos",
    );
    const ufs = [...new Set(perfis.flatMap((p) => p.estados ?? []).map((u) => String(u).toUpperCase()))].sort();
    if (ufs.length === 0) {
      throw new Error("Nenhum perfil de busca ativo com UFs configuradas.");
    }

    // Janela: da última execução bem-sucedida menos 3 dias até hoje (America/Sao_Paulo).
    // Sem execução bem-sucedida, últimos 15 dias (configurável).
    const sucessos = exigir<Array<{ finalizado_em: string | null }>>(
      await base
        .from("sync_runs")
        .select("finalizado_em")
        .eq("status", "sucesso")
        .not("finalizado_em", "is", null)
        .order("finalizado_em", { ascending: false })
        .limit(1),
      "consultar última execução bem-sucedida",
    );
    const hoje = dataSp();
    let dataInicial: string;
    if (sucessos[0]?.finalizado_em) {
      dataInicial = somarDias(dataSp(new Date(sucessos[0].finalizado_em)), -3);
    } else {
      dataInicial = somarDias(hoje, -(JANELA_DIAS - 1));
    }
    if (dataInicial > hoje) dataInicial = hoje;

    // Publicação por dia: começa depois do último dia já coletado por completo.
    // Hoje nunca é marcado como concluído, então é relido até o dia terminar; oportunidades
    // já gravadas são ignoradas e não duplicam. Sem dia anterior concluído, usa a janela inicial.
    const anteriores = exigir<Array<{ detalhes: unknown }>>(
      await base
        .from("sync_runs")
        .select("detalhes")
        .order("iniciado_em", { ascending: false })
        .limit(200),
      "consultar dias de publicação já coletados",
    );
    let publicacaoAte: string | null = null;
    for (const r of anteriores) {
      const det = (r.detalhes ?? null) as Partial<Estado> | null;
      if (det && typeof det.publicacao_ate === "string" && det.publicacao_ate) {
        if (!publicacaoAte || det.publicacao_ate > publicacaoAte) publicacaoAte = det.publicacao_ate;
      }
    }
    const limiteJanela = somarDias(hoje, -(JANELA_DIAS - 1));
    let inicioPublicacao = publicacaoAte ? somarDias(publicacaoAte, 1) : limiteJanela;
    if (inicioPublicacao < limiteJanela) inicioPublicacao = limiteJanela;
    // Recuperação de dias atrasados limitada aos últimos 3 dias (ontem, antes de ontem e
    // hoje): evita gastar horas com dias antigos e deixa a coleta diária chegar aos
    // documentos no mesmo ciclo.
    const limiteRecuperacao = somarDias(hoje, -2);
    if (inicioPublicacao < limiteRecuperacao) inicioPublicacao = limiteRecuperacao;
    if (inicioPublicacao > hoje) inicioPublicacao = hoje;
    const diasPublicacao = diasEntre(inicioPublicacao, hoje);

    const modalidadesPreferidas = [
      ...new Set(perfis.flatMap((p) => lerPreferencias(p.pesos).modalidades)),
    ];
    const modalidades = modalidadesDoAmbiente(modalidadesPreferidas);
    if (modalidades.length === 0) throw new Error("PNCP_MODALIDADES não contém modalidades válidas.");

    const publicacao: Record<string, ProgressoCombo> = {};
    const atualizacao: Record<string, ProgressoCombo> = {};
    for (const m of modalidades) {
      for (const uf of ufs) {
        atualizacao[chaveCombo(m, uf)] = { concluido: false };
      }
      for (const dia of diasPublicacao) {
        publicacao[chavePub(m, dia)] = { concluido: false };
      }
    }

    return {
      versao: 2,
      em_andamento: true,
      etapa: "publicacao",
      janela: { data_inicial: dataInicial, data_final: hoje },
      dias_publicacao: diasPublicacao,
      publicacao_ate: publicacaoAte && publicacaoAte <= hoje ? publicacaoAte : null,
      modalidades,
      ufs,
      publicacao,
      atualizacao,
      fila_docs: [],
      erros: [],
      ultima_escrita_em: isoAgora(),
    };
  }

  // Limpa marcações de falha e erros do ciclo anterior (cada execução registra os seus).
  estado.em_andamento = true;
  estado.erros = [];
  for (const combo of Object.values(estado.publicacao)) delete combo.falhou;
  for (const combo of Object.values(estado.atualizacao)) delete combo.falhou;

  // ---- 2. Criar o registro desta execução -----------------------------------
  const origem = process.env.PNCP_ORIGEM === "cron" ? "cron" : "manual";
  const runId = exigir<{ id: string }>(
    await banco
      .from("sync_runs")
      .insert({
        origem,
        status: "erro",
        iniciado_em: new Date(inicioMs).toISOString(),
        data_inicial: estado.janela.data_inicial,
        data_final: estado.janela.data_final,
        registros_lidos: 0,
        novos: 0,
        alterados: 0,
        erros: 0,
        detalhes: estado,
      })
      .select("id")
      .single(),
    "criar execução em sync_runs",
  ).id;

  log(
    `[inicio] execução ${runId} (${retomando ? "retomando" : "novo ciclo"}) janela ${estado.janela.data_inicial}..${estado.janela.data_final} ` +
      `dias_publicacao=${estado.dias_publicacao.length} (${estado.dias_publicacao[estado.dias_publicacao.length - 1]}..${estado.dias_publicacao[0]}) ` +
      `modalidades=${estado.modalidades.join(",")} ufs=${estado.ufs.length} etapa=${estado.etapa} fila_docs=${estado.fila_docs.length}`,
  );

  // ---- 3. Contadores e estado auxiliar --------------------------------------
  let registrosLidos = 0;
  let novos = 0;
  let alterados = 0;
  let errosCount = 0;
  let ultimaGravacao = 0;

  const vistosPublicacao = new Set<string>();
  const vistosAtualizacao = new Set<string>();
  const filaSet = new Set<string>(estado.fila_docs);
  // Eventos desta execução que geram notificações internas (Fase 7) após a pontuação.
  const idsNovosParaNotificar = new Set<string>();
  const idsAlteradosParaNotificar = new Set<string>();
  const idsDocsNovosParaNotificar = new Set<string>();
  const idsDocsSubstituidosParaNotificar = new Set<string>();

  function registrarErro(mensagem: string): void {
    errosCount += 1;
    if (estado.erros.length < LIMITE_ERROS_REGISTRADOS) estado.erros.push(mensagem);
    console.error(`[erro] ${mensagem}`);
  }

  // Pontua as oportunidades gravadas/atualizadas na hora e devolve os ids relevantes
  // para o ramo do perfil (nível A ou B em algum perfil ativo). É esse conjunto que
  // entra na fila de documentos.
  async function gravarPontuacoes(
    linhas: Array<{ id: string; row: Record<string, unknown> }>,
  ): Promise<Set<string>> {
    const relevantes = new Set<string>();
    if (linhas.length === 0 || perfisAtivos.length === 0) return relevantes;
    const agora = isoAgora();
    const upserts: Array<Record<string, unknown>> = [];
    for (const { id, row } of linhas) {
      for (const perfil of perfisAtivos) {
        const valor = row.valor_total_estimado;
        const resultado = pontuarOportunidade(
          {
            objeto_compra: (row.objeto_compra as string | null) ?? null,
            objeto_normalizado: (row.objeto_normalizado as string | null) ?? null,
            uf: (row.uf as string | null) ?? null,
            municipio: (row.municipio as string | null) ?? null,
            valor_total_estimado: valor === null || valor === undefined ? null : Number(valor),
          },
          perfil,
        );
        upserts.push({
          opportunity_id: id,
          search_profile_id: perfil.id,
          pontuacao: resultado.pontuacao,
          nivel: resultado.nivel,
          motivos: resultado.motivos,
          calculado_em: agora,
        });
        if (resultado.nivel !== "C") relevantes.add(id);
      }
    }
    for (let i = 0; i < upserts.length; i += 500) {
      const r = await banco
        .from("opportunity_matches")
        .upsert(upserts.slice(i, i + 500), { onConflict: "opportunity_id,search_profile_id" });
      if (r.error) registrarErro(`gravar pontuação: ${r.error.message}`);
    }
    return relevantes;
  }

  function enfileirarDocs(numeroControle: string): void {
    if (filaSet.has(numeroControle)) return;
    filaSet.add(numeroControle);
    estado.fila_docs.push(numeroControle);
  }

  async function salvarEstado(forcar = false): Promise<void> {
    const agora = Date.now();
    if (!forcar && agora - ultimaGravacao < PAUSA_GRAVACAO_MS) return;
    ultimaGravacao = agora;
    estado.ultima_escrita_em = isoAgora();
    const r = await banco
      .from("sync_runs")
      .update({
        registros_lidos: registrosLidos,
        novos,
        alterados,
        erros: errosCount,
        detalhes: estado,
      })
      .eq("id", runId);
    if (r.error) console.error(`[aviso] falha ao salvar progresso: ${r.error.message}`);
  }

  // ---- 4. Consultas auxiliares ----------------------------------------------

  async function buscarExistentes(numeros: string[]): Promise<Map<string, LinhaOportunidade>> {
    const mapa = new Map<string, LinhaOportunidade>();
    for (let i = 0; i < numeros.length; i += 100) {
      const lote = numeros.slice(i, i + 100);
      const linhas = exigir<LinhaOportunidade[]>(
        await banco.from("opportunities").select("*").in("numero_controle_pncp", lote),
        "consultar oportunidades existentes",
      );
      for (const linha of linhas) mapa.set(linha.numero_controle_pncp, linha);
    }
    return mapa;
  }

  async function buscarExistente(numeroControle: string): Promise<LinhaOportunidade | null> {
    const r = await banco
      .from("opportunities")
      .select("*")
      .eq("numero_controle_pncp", numeroControle)
      .maybeSingle();
    if (r.error) throw new Error(`consultar oportunidade ${numeroControle}: ${r.error.message}`);
    return (r.data ?? null) as LinhaOportunidade | null;
  }

  async function inserirNovas(linhas: Array<Record<string, unknown>>, origemEvento: string): Promise<void> {
    if (linhas.length === 0) return;
    const agora = isoAgora();
    const comDatas = linhas.map((l) => ({ ...l, primeira_vez_visto_em: agora, ultima_alteracao_em: agora }));

    const ins = await banco
      .from("opportunities")
      .upsert(comDatas, { onConflict: "numero_controle_pncp", ignoreDuplicates: true });
    if (ins.error) throw new Error(`inserir oportunidades: ${ins.error.message}`);

    const ids = exigir<Array<{ id: string; numero_controle_pncp: string }>>(
      await banco
        .from("opportunities")
        .select("id, numero_controle_pncp")
        .in(
          "numero_controle_pncp",
          linhas.map((l) => String(l.numero_controle_pncp)),
        ),
      "buscar ids das novas oportunidades",
    );
    const idPorNumero = new Map(ids.map((i) => [i.numero_controle_pncp, i.id]));
    const linhasComId = linhas
      .map((l) => ({ id: idPorNumero.get(String(l.numero_controle_pncp)) ?? "", row: l }))
      .filter((x) => x.id);
    const relevantes = await gravarPontuacoes(linhasComId);
    for (const [numero, id] of idPorNumero) {
      idsNovosParaNotificar.add(id);
      // Só vai para a fila de documentos o que casa com o ramo do perfil.
      if (relevantes.has(id)) enfileirarDocs(numero);
    }

    const eventos = linhas
      .map((l) => {
        const id = idPorNumero.get(String(l.numero_controle_pncp));
        if (!id) return null;
        return {
          opportunity_id: id,
          tipo_evento: "novo_edital",
          descricao: `Novo edital identificado no PNCP (${String(l.modalidade_nome ?? l.modalidade_id ?? "")}, via ${origemEvento}).`,
          dados: { numero_controle_pncp: l.numero_controle_pncp, origem: origemEvento },
        };
      })
      .filter((e): e is NonNullable<typeof e> => e !== null);

    if (eventos.length) {
      const ev = await banco.from("opportunity_history").insert(eventos);
      if (ev.error) registrarErro(`inserir histórico (novo edital): ${ev.error.message}`);
    }
  }

  async function atualizarExistente(
    existente: LinhaOportunidade,
    row: Record<string, unknown>,
    origemEvento: string,
  ): Promise<boolean> {
    const hash = String(row.hash_conteudo ?? "");
    const alteradosCampos = camposAlterados(existente, row);
    const upd = await banco
      .from("opportunities")
      .update({ ...row, ultima_alteracao_em: isoAgora() })
      .eq("id", existente.id);
    if (upd.error) throw new Error(`atualizar oportunidade ${existente.numero_controle_pncp}: ${upd.error.message}`);
    const relevantes = await gravarPontuacoes([{ id: existente.id, row }]);
    idsAlteradosParaNotificar.add(existente.id);
    if (relevantes.has(existente.id)) enfileirarDocs(existente.numero_controle_pncp);

    const ev = await banco.from("opportunity_history").insert({
      opportunity_id: existente.id,
      tipo_evento: "alteracao_edital",
      descricao:
        alteradosCampos.length > 0
          ? `Edital alterado no PNCP (via ${origemEvento}). Campos: ${alteradosCampos.join(", ")}.`
          : `Edital alterado no PNCP (via ${origemEvento}).`,
      dados: { numero_controle_pncp: existente.numero_controle_pncp, origem: origemEvento, campos_alterados: alteradosCampos, hash_anterior: existente.hash_conteudo, hash_novo: hash },
    });
    if (ev.error) registrarErro(`inserir histórico (alteração): ${ev.error.message}`);
    return true;
  }

  async function inserirOrgaos(itens: ItemPncp[]): Promise<void> {
    const mapa = new Map<string, NonNullable<ReturnType<typeof mapearOrgao>>>();
    for (const item of itens) {
      const orgao = mapearOrgao(item);
      if (orgao) mapa.set(orgao.cnpj, orgao);
    }
    if (mapa.size === 0) return;
    const r = await banco.from("orgaos").upsert([...mapa.values()], { onConflict: "cnpj" });
    if (r.error) registrarErro(`gravar órgãos: ${r.error.message}`);
  }

  // ---- 5. Publicação ---------------------------------------------------------

  async function processarPaginaPublicacao(itens: ItemPncp[], modalidade: number, dia: string): Promise<void> {
    const porControle = new Map<string, ItemPncp>();
    for (const item of itens) {
      const numero = item?.numeroControlePNCP ? String(item.numeroControlePNCP) : "";
      if (!numero) continue;
      // Somente oportunidades adicionadas ao PNCP no dia deste combo.
      if (diaDaPublicacao(item.dataPublicacaoPncp) !== dia) continue;
      // A consulta é nacional; ficam só as UFs dos perfis ativos.
      const ufItem = textoOuNull(item.unidadeOrgao?.ufSigla)?.toUpperCase() ?? null;
      if (estado.ufs.length > 0 && (!ufItem || !estado.ufs.includes(ufItem))) continue;
      if (porControle.has(numero)) continue;
      if (vistosPublicacao.has(numero)) continue;
      vistosPublicacao.add(numero);
      porControle.set(numero, item);
    }
    const lista = [...porControle.values()];
    registrosLidos += lista.length;
    if (lista.length === 0) return;

    await inserirOrgaos(lista);

    const existentes = await buscarExistentes(lista.map((i) => String(i.numeroControlePNCP)));
    const paraInserir: Array<Record<string, unknown>> = [];
    const paraAtualizar: Array<{ existente: LinhaOportunidade; row: Record<string, unknown> }> = [];

    for (const item of lista) {
      const row = mapearOportunidade(item, modalidade) as unknown as Record<string, unknown>;
      const hash = hashOportunidade(row);
      const existente = existentes.get(String(item.numeroControlePNCP));
      if (!existente) {
        paraInserir.push({ ...row, hash_conteudo: hash });
      } else if (existente.hash_conteudo !== hash) {
        paraAtualizar.push({ existente, row: { ...row, hash_conteudo: hash } });
      }
    }

    await inserirNovas(paraInserir, "publicacao");
    novos += paraInserir.length;

    for (const { existente, row } of paraAtualizar) {
      try {
        await atualizarExistente(existente, row, "publicacao");
        alterados += 1;
      } catch (erro) {
        registrarErro(mensagemErro(erro));
      }
    }
  }

  // ---- 6. Atualização (reconsulta o detalhe das contratações afetadas) -------

  async function processarPaginaAtualizacao(itens: ItemPncp[], modalidade: number): Promise<void> {
    registrosLidos += itens.length;

    const porControle = new Map<string, ItemPncp>();
    for (const item of itens) {
      const numero = item?.numeroControlePNCP ? String(item.numeroControlePNCP) : "";
      if (!numero) continue;
      if (porControle.has(numero)) continue;
      if (vistosAtualizacao.has(numero)) continue;
      vistosAtualizacao.add(numero);
      porControle.set(numero, item);
    }
    const lista = [...porControle.values()];
    if (lista.length === 0) return;

    await inserirOrgaos(lista);

    for (const item of lista) {
      const numero = String(item.numeroControlePNCP);
      try {
        const rowLista = mapearOportunidade(item, modalidade) as unknown as Record<string, unknown>;
        const hashLista = hashOportunidade(rowLista);
        const existente = await buscarExistente(numero);

        if (existente && existente.hash_conteudo === hashLista) {
          // Metadados iguais; documentos podem ter mudado — entram na fila.
          enfileirarDocs(numero);
          continue;
        }

        // Contratação nova para a base ou com metadados diferentes: reconsulta o detalhe.
        let row = rowLista;
        const cnpj = textoOuNull(rowLista.orgao_cnpj);
        const ano = Number(rowLista.ano_compra);
        const seq = Number(rowLista.sequencial_compra);
        if (cnpj && Number.isFinite(ano) && ano > 0 && Number.isFinite(seq) && seq > 0) {
          try {
            const detalhe = await cliente.obterJson(cliente.urlDetalhe(cnpj, ano, seq));
            if (detalhe && typeof detalhe === "object") {
              row = mapearOportunidade(detalhe as ItemPncp, modalidade) as unknown as Record<string, unknown>;
            }
          } catch (erro) {
            if (erro instanceof OrcamentoEsgotado) throw erro;
            registrarErro(`detalhe ${numero}: ${mensagemErro(erro)}`);
          }
        }

        const hash = hashOportunidade(row);
        if (!existente) {
          await inserirNovas([{ ...row, hash_conteudo: hash }], "atualizacao");
          novos += 1;
          continue;
        }
        if (existente.hash_conteudo !== hash) {
          await atualizarExistente(existente, { ...row, hash_conteudo: hash }, "atualizacao");
          alterados += 1;
        }
      } catch (erro) {
        if (erro instanceof OrcamentoEsgotado) throw erro;
        registrarErro(`atualizacao ${numero}: ${mensagemErro(erro)}`);
      }
    }
  }

  async function processarCombo(
    etapaLista: "publicacao" | "atualizacao",
    modalidade: number,
    uf: string,
    dia?: string,
  ): Promise<void> {
    const mapa = etapaLista === "publicacao" ? estado.publicacao : estado.atualizacao;
    const chave = etapaLista === "publicacao" && dia ? chavePub(modalidade, dia) : chaveCombo(modalidade, uf);
    const janela = etapaLista === "publicacao" && dia ? { data_inicial: dia, data_final: dia } : estado.janela;
    // Publicação: consulta nacional (sem UF) e filtro local pelas UFs dos perfis.
    const ufConsulta = etapaLista === "publicacao" ? undefined : uf;
    const prog = (mapa[chave] ??= { concluido: false });

    try {
      if (prog.total_paginas === undefined) {
        const resposta = await cliente.obterJson(
          cliente.urlLista(etapaLista, janela, modalidade, ufConsulta, 1, TAMANHO_PAGINA),
        );
        const total = totalPaginasDe(resposta);
        prog.total_paginas = total;
        if (total === 0) {
          prog.concluido = true;
          await salvarEstado(true);
          log(`[${etapaLista} ${chave}] sem registros`);
          return;
        }
        prog.proxima_pagina = total;
        if (total === 1) {
          // Já temos a página 1 em mãos.
          if (etapaLista === "publicacao" && dia) await processarPaginaPublicacao(itensDe(resposta), modalidade, dia);
          else await processarPaginaAtualizacao(itensDe(resposta), modalidade);
          prog.proxima_pagina = 0;
          prog.concluido = true;
          await salvarEstado(true);
          log(`[${etapaLista} ${chave}] pág 1/1 · lidos=${registrosLidos} novos=${novos} alterados=${alterados} fila=${estado.fila_docs.length}`);
          return;
        }
        log(`[${etapaLista} ${chave}] ${total} páginas`);
      }

      while (!prog.concluido) {
        if (Date.now() >= orcamentoFim) throw new OrcamentoEsgotado();
        const pagina = prog.proxima_pagina ?? 1;
        const resposta = await cliente.obterJson(
          cliente.urlLista(etapaLista, janela, modalidade, ufConsulta, pagina, TAMANHO_PAGINA),
        );
        if (etapaLista === "publicacao" && dia) await processarPaginaPublicacao(itensDe(resposta), modalidade, dia);
        else await processarPaginaAtualizacao(itensDe(resposta), modalidade);

        prog.proxima_pagina = pagina - 1;
        if (prog.proxima_pagina < 1) prog.concluido = true;
        await salvarEstado();
        log(
          `[${etapaLista} ${chave}] pág ${pagina}/${prog.total_paginas} · lidos=${registrosLidos} novos=${novos} alterados=${alterados} erros=${errosCount} fila=${estado.fila_docs.length}`,
        );
      }
    } catch (erro) {
      if (erro instanceof OrcamentoEsgotado) throw erro;
      registrarErro(`${etapaLista} ${chave}: ${mensagemErro(erro)}`);
      prog.falhou = true;
      await salvarEstado(true);
    }
  }

  // ---- 7. Documentos ----------------------------------------------------------

  async function sincronizarDocumentos(
    oportunidade: { id: string; orgao_cnpj: string; ano_compra: number; sequencial_compra: number },
    arquivos: ItemArquivo[],
  ): Promise<void> {
    const existentes = exigir<LinhaDocumento[]>(
      await banco
        .from("documents")
        .select("id, sequencial_documento, titulo, tipo_documento_nome, categoria, status, url_oficial, hash")
        .eq("opportunity_id", oportunidade.id),
      "consultar documentos existentes",
    );

    const porSeq = new Map<number, LinhaDocumento[]>();
    for (const doc of existentes) {
      const lista = porSeq.get(doc.sequencial_documento) ?? [];
      lista.push(doc);
      porSeq.set(doc.sequencial_documento, lista);
    }

    const agora = isoAgora();
    const eventos: Array<Record<string, unknown>> = [];
    const novosDocs: Array<Record<string, unknown>> = [];
    const seqsOficiais = new Set<number>();

    for (const arq of arquivos) {
      const seq = Number(arq?.sequencialDocumento);
      if (!Number.isInteger(seq) || seq <= 0) continue;
      if (seqsOficiais.has(seq)) continue;
      seqsOficiais.add(seq);

      const titulo = textoOuNull(arq.titulo);
      const tipo = textoOuNull(arq.tipoDocumentoNome);
      const url = textoOuNull(arq.url) ?? textoOuNull(arq.uri);
      const categoria = classificarDocumento(titulo, tipo);
      const hash = hashDocumento({ sequencial: seq, titulo, tipo, url, statusAtivo: typeof arq.statusAtivo === "boolean" ? arq.statusAtivo : null });
      const rotulo = titulo ?? tipo ?? `sequencial ${seq}`;
      const atuais = porSeq.get(seq) ?? [];

      const mesmoHashAtivo = atuais.find((d) => d.hash === hash && d.status !== "substituido");
      if (mesmoHashAtivo) {
        if (mesmoHashAtivo.status === "indisponivel") {
          const r = await banco.from("documents").update({ status: "novo", visto_em: agora }).eq("id", mesmoHashAtivo.id);
          if (r.error) registrarErro(`reativar documento ${seq}: ${r.error.message}`);
          eventos.push({
            opportunity_id: oportunidade.id,
            tipo_evento: "documento_disponivel",
            descricao: `Documento voltou a estar disponível na fonte oficial: ${rotulo}.`,
            dados: { sequencial: seq, titulo, tipo, url },
          });
        } else {
          const r = await banco.from("documents").update({ visto_em: agora }).eq("id", mesmoHashAtivo.id);
          if (r.error) registrarErro(`atualizar visto_em do documento ${seq}: ${r.error.message}`);
        }
        continue;
      }

      const naoSubstituidos = atuais.filter((d) => d.status !== "substituido" && d.status !== "indisponivel");
      if (naoSubstituidos.length > 0) {
        for (const antigo of naoSubstituidos) {
          const r = await banco.from("documents").update({ status: "substituido" }).eq("id", antigo.id);
          if (r.error) registrarErro(`marcar documento substituído ${seq}: ${r.error.message}`);
        }
        novosDocs.push({
          opportunity_id: oportunidade.id,
          sequencial_documento: seq,
          titulo,
          tipo_documento_nome: tipo,
          categoria,
          status: "novo",
          url_oficial: url,
          hash,
          visto_em: agora,
        });
        idsDocsSubstituidosParaNotificar.add(oportunidade.id);
        eventos.push({
          opportunity_id: oportunidade.id,
          tipo_evento: "documento_substituido",
          descricao: `Documento substituído na fonte oficial: ${rotulo}.`,
          dados: { sequencial: seq, titulo, tipo, url, hash_anterior: naoSubstituidos[0]?.hash ?? null, hash_novo: hash },
        });
      } else {
        const mesmoHash = atuais.find((d) => d.hash === hash);
        if (mesmoHash) {
          const r = await banco.from("documents").update({ status: "novo", visto_em: agora }).eq("id", mesmoHash.id);
          if (r.error) registrarErro(`reativar documento ${seq}: ${r.error.message}`);
          eventos.push({
            opportunity_id: oportunidade.id,
            tipo_evento: "documento_disponivel",
            descricao: `Documento voltou a estar disponível na fonte oficial: ${rotulo}.`,
            dados: { sequencial: seq, titulo, tipo, url },
          });
        } else {
          novosDocs.push({
            opportunity_id: oportunidade.id,
            sequencial_documento: seq,
            titulo,
            tipo_documento_nome: tipo,
            categoria,
            status: "novo",
            url_oficial: url,
            hash,
            visto_em: agora,
          });
          idsDocsNovosParaNotificar.add(oportunidade.id);
          eventos.push({
            opportunity_id: oportunidade.id,
            tipo_evento: "documento_novo",
            descricao: `Documento novo: ${rotulo} (${categoria}).`,
            dados: { sequencial: seq, titulo, tipo, url, categoria },
          });
        }
      }
    }

    if (novosDocs.length > 0) {
      const r = await banco
        .from("documents")
        .upsert(novosDocs, { onConflict: "opportunity_id,sequencial_documento,hash", ignoreDuplicates: true });
      if (r.error) registrarErro(`inserir documentos: ${r.error.message}`);
    }

    // Documentos que sumiram da lista oficial ficam como indisponíveis (nunca como baixados).
    for (const doc of existentes) {
      if (doc.status === "substituido" || doc.status === "indisponivel") continue;
      if (seqsOficiais.has(doc.sequencial_documento)) continue;
      const r = await banco.from("documents").update({ status: "indisponivel" }).eq("id", doc.id);
      if (r.error) registrarErro(`marcar documento indisponível ${doc.sequencial_documento}: ${r.error.message}`);
      eventos.push({
        opportunity_id: oportunidade.id,
        tipo_evento: "documento_indisponivel",
        descricao: `Documento indisponível na fonte oficial: ${doc.titulo ?? doc.tipo_documento_nome ?? `sequencial ${doc.sequencial_documento}`}.`,
        dados: { sequencial: doc.sequencial_documento },
      });
    }

    if (eventos.length > 0) {
      const r = await banco.from("opportunity_history").insert(eventos);
      if (r.error) registrarErro(`inserir histórico de documentos: ${r.error.message}`);
    }

    // Cópia local dos documentos prioritários que ainda estão sem cópia no Storage.
    if (copiaDocumentos && seqsOficiais.size > 0) {
      try {
        const semCopia = exigir<DocumentoCopiavel[]>(
          await banco
            .from("documents")
            .select("id, sequencial_documento, titulo, tipo_documento_nome, categoria, url_oficial")
            .eq("opportunity_id", oportunidade.id)
            .eq("status", "novo")
            .is("storage_path", null)
            .in("sequencial_documento", [...seqsOficiais]),
          "consultar documentos para cópia local",
        );
        const prioritarios = semCopia.filter((d) => CATEGORIAS_PRIORITARIAS.includes(d.categoria));
        if (prioritarios.length > 0) {
          const copiados = await copiaDocumentos.copiar(oportunidade.id, prioritarios);
          if (copiados > 0) log(`[storage] ${copiados} documento(s) copiado(s) para o Storage (oportunidade ${oportunidade.id})`);
        }
      } catch (erro) {
        registrarErro(`cópia local de documentos: ${mensagemErro(erro)}`);
      }
    }
  }

  // Ajusta a fila de documentos ao ramo do perfil: remove o que não é nível A/B e coloca
  // na frente da fila oportunidades relevantes que ainda não têm nenhum documento.
  async function ajustarFilaDocumentos(): Promise<void> {
    const relevantes = new Set<string>();
    for (let de = 0; ; de += 1000) {
      const r = await banco
        .from("opportunity_matches")
        .select("nivel, opportunities!inner(numero_controle_pncp)")
        .in("nivel", ["A", "B"])
        .order("opportunity_id", { ascending: true })
        .range(de, de + 999);
      if (r.error) throw new Error(`consultar oportunidades relevantes: ${r.error.message}`);
      const linhas = (r.data ?? []) as unknown as Array<{
        opportunities: { numero_controle_pncp: string };
      }>;
      for (const linha of linhas) relevantes.add(linha.opportunities.numero_controle_pncp);
      if (linhas.length < 1000) break;
    }

    const antes = estado.fila_docs.length;
    estado.fila_docs = estado.fila_docs.filter((numero) => relevantes.has(numero));
    filaSet.clear();
    for (const numero of estado.fila_docs) filaSet.add(numero);
    if (estado.fila_docs.length !== antes) {
      log(`[documentos] fila ajustada ao ramo do perfil: ${antes} → ${estado.fila_docs.length}`);
    }

    let adicionados = 0;
    for (let de = 0; de < 2000 && adicionados < 400; de += 1000) {
      const r = await banco
        .from("opportunity_matches")
        .select("opportunity_id, pontuacao, opportunities!inner(numero_controle_pncp)")
        .in("nivel", ["A", "B"])
        .order("pontuacao", { ascending: false })
        .order("opportunity_id", { ascending: true })
        .range(de, de + 999);
      if (r.error) throw new Error(`consultar relevantes para documentos: ${r.error.message}`);
      const linhas = (r.data ?? []) as unknown as Array<{
        opportunity_id: string;
        opportunities: { numero_controle_pncp: string };
      }>;
      if (linhas.length === 0) break;
      const ids = [...new Set(linhas.map((l) => l.opportunity_id))];
      const comDoc = new Set<string>();
      for (let i = 0; i < ids.length; i += 100) {
        const d = await banco.from("documents").select("opportunity_id").in("opportunity_id", ids.slice(i, i + 100));
        for (const linha of (d.data ?? []) as Array<{ opportunity_id: string }>) comDoc.add(linha.opportunity_id);
      }
      for (const linha of linhas) {
        if (adicionados >= 400) break;
        if (comDoc.has(linha.opportunity_id)) continue;
        const numero = linha.opportunities.numero_controle_pncp;
        if (filaSet.has(numero)) continue;
        enfileirarDocs(numero);
        adicionados += 1;
      }
      if (linhas.length < 1000) break;
    }
    if (adicionados > 0) {
      log(`[documentos] ${adicionados} oportunidade(s) relevante(s) sem documento entraram na fila`);
    }
    await salvarEstado(true);
  }

  async function processarDocumentos(): Promise<void> {
    while (estado.fila_docs.length > 0) {
      if (Date.now() >= orcamentoFim) throw new OrcamentoEsgotado();

      const numero = estado.fila_docs[0];
      const r = await banco
        .from("opportunities")
        .select("id, orgao_cnpj, ano_compra, sequencial_compra")
        .eq("numero_controle_pncp", numero)
        .maybeSingle();
      if (r.error) {
        registrarErro(`buscar oportunidade ${numero} para documentos: ${r.error.message}`);
        estado.fila_docs.shift();
        filaSet.delete(numero);
        await salvarEstado(true);
        continue;
      }
      const op = r.data as { id: string; orgao_cnpj: string | null; ano_compra: number | null; sequencial_compra: number | null } | null;
      if (!op || !op.orgao_cnpj || !op.ano_compra || !op.sequencial_compra) {
        estado.fila_docs.shift();
        filaSet.delete(numero);
        continue;
      }

      let arquivos: ItemArquivo[] = [];
      try {
        const resp = await cliente.obterJson(cliente.urlArquivos(op.orgao_cnpj, op.ano_compra, op.sequencial_compra));
        arquivos = Array.isArray(resp) ? (resp as ItemArquivo[]) : [];
      } catch (erro) {
        if (erro instanceof OrcamentoEsgotado) throw erro;
        registrarErro(`documentos de ${numero}: ${mensagemErro(erro)}`);
        estado.fila_docs.shift();
        filaSet.delete(numero);
        await salvarEstado(true);
        continue;
      }

      try {
        await sincronizarDocumentos(
          { id: op.id, orgao_cnpj: op.orgao_cnpj, ano_compra: op.ano_compra, sequencial_compra: op.sequencial_compra },
          arquivos,
        );
      } catch (erro) {
        registrarErro(`gravar documentos de ${numero}: ${mensagemErro(erro)}`);
      }
      estado.fila_docs.shift();
      filaSet.delete(numero);
      await salvarEstado();
      if (estado.fila_docs.length % 25 === 0) {
        log(`[documentos] restantes=${estado.fila_docs.length} · ${numero} (${arquivos.length} arquivos) · req=${cliente.requisicoes}`);
      }
    }
  }

  // ---- 8. Fluxo principal ----------------------------------------------------

  let statusFinal: "sucesso" | "parcial" | "erro" = "erro";
  let fatal: string | null = null;
  let trabalhoPendente = true;

  try {
    // Etapa 1: publicação (dia a dia; dias já concluídos não são relidos)
    if (estado.etapa === "publicacao") {
      for (const dia of estado.dias_publicacao) {
        for (const m of estado.modalidades) {
          const prog = estado.publicacao[chavePub(m, dia)];
          if (prog?.concluido || prog?.falhou) continue;
          await processarCombo("publicacao", m, "", dia);
        }
      }
      const faltam = Object.values(estado.publicacao).some((p) => !p.concluido);
      if (!faltam) {
        // Hoje só é fechado depois das 23h (Brasília): a coleta agendada das 23h30 já
        // encontrou o que foi publicado no dia; uma coleta manual de dia ainda aberto
        // relê o dia na próxima execução.
        const hoje = dataSp();
        const fecharHoje = horaSp() >= 23;
        let ate = estado.publicacao_ate;
        for (const dia of estado.dias_publicacao) {
          if (dia > hoje) continue;
          if (dia === hoje && !fecharHoje) continue;
          if (dia > (ate ?? "")) ate = dia;
        }
        estado.publicacao_ate = ate;
        estado.etapa = "atualizacao";
        await salvarEstado(true);
        log("[etapa] publicação concluída; iniciando próxima etapa");
      }
    }

    // Etapa 2: atualização (opcional; desligada por padrão — a API leva ~15 s por página
    // e a janela de alterações tem centenas de páginas por dia).
    if (estado.etapa === "atualizacao" && process.env.PNCP_ATUALIZAR !== "1") {
      estado.etapa = "documentos";
      await salvarEstado(true);
      log("[etapa] atualização desligada; indo para documentos");
    }

    if (estado.etapa === "atualizacao") {
      for (const m of estado.modalidades) {
        for (const uf of estado.ufs) {
          const prog = estado.atualizacao[chaveCombo(m, uf)];
          if (prog?.concluido || prog?.falhou) continue;
          await processarCombo("atualizacao", m, uf);
        }
      }
      const faltam = Object.values(estado.atualizacao).some((p) => !p.concluido);
      if (!faltam) {
        estado.etapa = "documentos";
        await salvarEstado(true);
        log(`[etapa] atualização concluída; iniciando documentos (fila=${estado.fila_docs.length})`);
      }
    }

    // Etapa 3: documentos (somente oportunidades relevantes do ramo)
    if (estado.etapa === "documentos") {
      try {
        await ajustarFilaDocumentos();
      } catch (erro) {
        registrarErro(`ajustar fila de documentos: ${mensagemErro(erro)}`);
      }
      await processarDocumentos();
      if (estado.fila_docs.length === 0) {
        estado.etapa = "concluida";
        log("[etapa] documentos concluídos; ciclo completo");
      }
    }

  } catch (erro) {
    if (erro instanceof OrcamentoEsgotado) {
      log(`[tempo] orçamento de ${Math.round(ORCAMENTO_MS / 1000)}s atingido; a próxima execução retoma daqui`);
    } else {
      fatal = mensagemErro(erro);
      registrarErro(`fatal: ${fatal}`);
      trabalhoPendente = false;
    }
  }

  // ---- 8.1 Pontuação (Fase 5) -------------------------------------------------
  // Roda mesmo quando o tempo do PNCP acabou: pontua as oportunidades novas/alteradas
  // desta execução e dá o cálculo completo a perfis ativos que ainda não têm matches.
  try {
    const semMatches = await recalcularPerfisSemMatches(banco);
    if (semMatches.matches > 0) {
      log(`[pontuacao] ${semMatches.perfis} perfil(is) sem matches: ${semMatches.matches} matches gravados`);
    }
  } catch (erro) {
    registrarErro(`pontuacao: ${mensagemErro(erro)}`);
  }

  // ---- 8.2 Notificações internas (Fase 7) -------------------------------------
  // Só para oportunidades com match nível A/B: novas, alteradas, documentos novos/substituídos.
  try {
    if (
      idsNovosParaNotificar.size > 0 ||
      idsAlteradosParaNotificar.size > 0 ||
      idsDocsNovosParaNotificar.size > 0 ||
      idsDocsSubstituidosParaNotificar.size > 0
    ) {
      const notificadas = await gerarNotificacoesDaExecucao(banco, {
        novos: [...idsNovosParaNotificar],
        alterados: [...idsAlteradosParaNotificar],
        docsNovos: [...idsDocsNovosParaNotificar],
        docsSubstituidos: [...idsDocsSubstituidosParaNotificar],
      });
      if (notificadas > 0) log(`[notificacoes] ${notificadas} notificação(ões) interna(s) criada(s)`);
    }
  } catch (erro) {
    registrarErro(`notificacoes: ${mensagemErro(erro)}`);
  }

  // Resultado final da execução (definido depois da pontuação, para contar seus erros).
  if (!fatal) {
    const pendentes =
      Object.values(estado.publicacao).some((p) => !p.concluido) ||
      Object.values(estado.atualizacao).some((p) => !p.concluido) ||
      estado.fila_docs.length > 0 ||
      estado.etapa !== "concluida";
    trabalhoPendente = pendentes;

    if (!pendentes && errosCount === 0) statusFinal = "sucesso";
    else if (
      registrosLidos > 0 ||
      novos > 0 ||
      alterados > 0 ||
      estado.fila_docs.length > 0 ||
      estado.etapa !== "publicacao"
    )
      statusFinal = "parcial";
    else statusFinal = "erro";
  } else {
    statusFinal = registrosLidos > 0 || novos > 0 || alterados > 0 ? "parcial" : "erro";
  }

  // ---- 9. Fechar o registro da execução --------------------------------------
  // Se o ciclo ficou incompleto (tempo esgotado, fila de documentos etc.), a execução fica
  // marcada como em andamento para a próxima retomar do mesmo ponto sem reler o que já foi feito.
  const duracaoMs = Date.now() - inicioMs;
  estado.em_andamento = fatal === null && statusFinal !== "sucesso" && trabalhoPendente;

  const fim = await banco
    .from("sync_runs")
    .update({
      status: statusFinal,
      finalizado_em: new Date().toISOString(),
      duracao_ms: duracaoMs,
      registros_lidos: registrosLidos,
      novos,
      alterados,
      erros: errosCount,
      detalhes: estado,
    })
    .eq("id", runId);
  if (fim.error) console.error(`[erro] falha ao fechar sync_runs: ${fim.error.message}`);

  log(
    `[fim] execução ${runId} status=${statusFinal} lidos=${registrosLidos} novos=${novos} alterados=${alterados} ` +
      `erros=${errosCount} duracao=${duracaoMs}ms etapa=${estado.etapa} fila_docs=${estado.fila_docs.length} req_pncp=${cliente.requisicoes}`,
  );

  return fatal || statusFinal === "erro" ? 1 : 0;
}

principal()
  .then((codigo) => {
    process.exitCode = codigo;
  })
  .catch((erro) => {
    console.error(`[fatal] ${mensagemErro(erro)}`);
    process.exitCode = 1;
  });
