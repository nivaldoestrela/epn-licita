import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatarDataHora, formatarMoeda, formatarPontuacao } from "@/lib/formato";
import { ROTULOS_STATUS_DOCUMENTO, type StatusDocumento } from "@/lib/documentos";
import { ROTULOS_DECISAO, ROTULOS_STATUS_ANALISE } from "@/lib/oportunidades-consulta";
import { AnaliseIA, type AnaliseExibida } from "@/components/analise-ia";
import {
  adicionarLembrete,
  alternarFavorito,
  concluirLembrete,
  excluirLembrete,
  excluirNota,
  registrarDecisao,
  removerDecisao,
  salvarNota,
  salvarStatusAnalise,
} from "./actions";

export const metadata: Metadata = {
  title: "Ficha da oportunidade",
  description: "Dados completos do edital, pontuação, documentos e ações do usuário.",
};

type Oportunidade = {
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
  modo_disputa: string | null;
  criterio_julgamento: string | null;
  amparo_legal: string | null;
  srp: boolean | null;
  link_sistema_origem: string | null;
  valor_total_homologado: number | string | null;
  status_analise: string | null;
  ultima_alteracao_em: string | null;
};

type Match = {
  id: string;
  search_profile_id: string;
  pontuacao: number | string;
  nivel: string;
  motivos: string[] | null;
  calculado_em: string | null;
};

type Documento = {
  id: string;
  sequencial_documento: number;
  titulo: string | null;
  tipo_documento_nome: string | null;
  categoria: string;
  status: StatusDocumento;
  url_oficial: string | null;
  storage_path: string | null;
  tamanho_bytes: number | null;
  visto_em: string | null;
};

type Nota = { id: string; texto: string; criado_em: string };
type Lembrete = { id: string; data_lembrete: string; mensagem: string | null; concluido: boolean };
type Evento = { id: string; tipo_evento: string; descricao: string | null; criado_em: string };

const ESTILO_NIVEL: Record<string, string> = {
  A: "border-teal-200 bg-teal-50 text-teal-700",
  B: "border-sky-200 bg-sky-50 text-sky-800",
  C: "border-slate-200 bg-slate-50 text-slate-600",
};

const ESTILO_DOC: Record<string, string> = {
  novo: "border-sky-200 bg-sky-50 text-sky-800",
  baixado: "border-teal-200 bg-teal-50 text-teal-700",
  substituido: "border-slate-200 bg-slate-50 text-slate-600",
  indisponivel: "border-rose-200 bg-rose-50 text-rose-800",
};

const ROTULOS_EVENTO: Record<string, string> = {
  novo_edital: "Novo edital",
  alteracao_edital: "Alteração do edital",
  documento_novo: "Documento novo",
  documento_substituido: "Documento substituído",
  documento_indisponivel: "Documento indisponível",
  documento_disponivel: "Documento disponível novamente",
  usuario_status_analise: "Status de análise",
  usuario_nota: "Nota",
  usuario_decisao: "Decisão",
  usuario_lembrete: "Lembrete",
};

function LinhaDado({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-bold uppercase tracking-[0.08em] text-slate-500">{rotulo}</dt>
      <dd className="mt-0.5 text-sm text-navy-900">{children}</dd>
    </div>
  );
}

export default async function OportunidadePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ perfil?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();

  const { data: oppData, error: erroOpp } = await supabase
    .from("opportunities")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (erroOpp || !oppData) notFound();
  const opp = oppData as Oportunidade;

  const [
    { data: perfisData },
    { data: matchesData },
    { data: docsData },
    { data: orgaoData },
    { data: favoritoData },
    { data: notasData },
    { data: decisaoData },
    { data: lembretesData },
    { data: historicoData },
    { data: iaData },
  ] = await Promise.all([
    supabase.from("search_profiles").select("id, nome").order("criado_em", { ascending: true }),
    supabase
      .from("opportunity_matches")
      .select("id, search_profile_id, pontuacao, nivel, motivos, calculado_em")
      .eq("opportunity_id", id)
      .order("pontuacao", { ascending: false }),
    supabase
      .from("documents")
      .select("id, sequencial_documento, titulo, tipo_documento_nome, categoria, status, url_oficial, storage_path, tamanho_bytes, visto_em")
      .eq("opportunity_id", id)
      .order("sequencial_documento", { ascending: true }),
    opp.orgao_cnpj
      ? supabase.from("orgaos").select("cnpj, razao_social, esfera, poder, uf, municipio").eq("cnpj", opp.orgao_cnpj).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("favorites").select("id").eq("opportunity_id", id).maybeSingle(),
    supabase.from("notes").select("id, texto, criado_em").eq("opportunity_id", id).order("criado_em", { ascending: false }),
    supabase
      .from("decisions")
      .select("decisao, justificativa, criado_em")
      .eq("opportunity_id", id)
      .order("criado_em", { ascending: false })
      .limit(1),
    supabase
      .from("reminders")
      .select("id, data_lembrete, mensagem, concluido")
      .eq("opportunity_id", id)
      .order("data_lembrete", { ascending: true }),
    supabase
      .from("opportunity_history")
      .select("id, tipo_evento, descricao, criado_em")
      .eq("opportunity_id", id)
      .order("criado_em", { ascending: false })
      .limit(50),
    supabase
      .from("ai_analyses")
      .select("id, status, modelo, resultado, tokens, criado_em")
      .eq("opportunity_id", id)
      .order("criado_em", { ascending: false })
      .limit(5),
  ]);

  const perfis = (perfisData ?? []) as Array<{ id: string; nome: string }>;
  const perfilPorId = new Map(perfis.map((p) => [p.id, p.nome]));
  const perfilSelecionado = perfis.find((p) => p.id === sp.perfil) ?? perfis[0] ?? null;
  const matches = ((matchesData ?? []) as Match[]).filter((m) => perfilPorId.has(m.search_profile_id));
  const documentos = (docsData ?? []) as Documento[];
  const orgao = orgaoData as { cnpj: string; razao_social: string | null; esfera: string | null; poder: string | null; uf: string | null; municipio: string | null } | null;
  const favorito = Boolean(favoritoData);
  const notas = (notasData ?? []) as Nota[];
  const decisaoAtual = ((decisaoData ?? []) as Array<{ decisao: string; justificativa: string | null }>)[0] ?? null;
  const lembretes = (lembretesData ?? []) as Lembrete[];
  const historico = (historicoData ?? []) as Evento[];
  const analisesIA = (iaData ?? []) as AnaliseExibida[];
  const analiseConcluida = analisesIA.find((a) => a.status === "concluida") ?? null;
  const primeiraErro = analisesIA.find((a) => a.status === "erro") ?? null;
  const ultimoErroVisivel =
    primeiraErro && (!analiseConcluida || primeiraErro.criado_em > analiseConcluida.criado_em) ? primeiraErro : null;
  const iaConfigurada = Boolean(process.env.GEMINI_API_KEY?.trim());
  const documentosAtuais = documentos.filter((d) => d.status === "novo" || d.status === "baixado");
  const agoraIso = new Date().toISOString();
  const linkVoltar = perfilSelecionado
    ? `/oportunidades?perfil=${encodeURIComponent(perfilSelecionado.id)}`
    : "/oportunidades";

  return (
    <div className="space-y-8">
      <div>
        <Link href={linkVoltar} className="text-sm font-semibold text-petrol-700 underline underline-offset-4">
          ← Voltar para a central
        </Link>
      </div>

      <header className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_20px_50px_-35px_rgba(11,37,69,0.35)] sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="font-mono text-xs text-slate-500">{opp.numero_controle_pncp}</p>
            <h1 className="mt-2 text-xl font-extrabold leading-snug tracking-tight text-navy-950 sm:text-2xl">
              {opp.objeto_compra ?? "Objeto não informado"}
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              {orgao?.razao_social ?? opp.orgao_cnpj ?? "Órgão não informado"}
              {opp.uf ? ` · ${opp.uf}` : ""}
              {opp.municipio ? ` · ${opp.municipio}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {matches.length === 0 ? (
              <span className="text-xs text-slate-500">Sem pontuação para os seus perfis.</span>
            ) : (
              matches.map((match) => (
                <span
                  key={match.id}
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-bold ${ESTILO_NIVEL[match.nivel] ?? ESTILO_NIVEL.C}`}
                >
                  Nível {match.nivel} · {formatarPontuacao(match.pontuacao)}/100
                  <span className="text-xs font-semibold opacity-75">{perfilPorId.get(match.search_profile_id)}</span>
                </span>
              ))
            )}
          </div>
        </div>
      </header>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
        <h2 className="text-lg font-extrabold tracking-tight text-navy-900">Dados do edital</h2>
        <dl className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <LinhaDado rotulo="Órgão">
            <span className="block font-semibold">{orgao?.razao_social ?? "Não informado"}</span>
            <span className="block font-mono text-xs text-slate-500">{opp.orgao_cnpj ?? "—"}</span>
            {orgao?.esfera || orgao?.poder ? (
              <span className="block text-xs text-slate-500">
                {[orgao?.esfera, orgao?.poder].filter(Boolean).join(" · ")}
              </span>
            ) : null}
          </LinhaDado>
          <LinhaDado rotulo="Unidade / local">
            {[opp.municipio, opp.uf].filter(Boolean).join(" · ") || orgao?.municipio || "—"}
          </LinhaDado>
          <LinhaDado rotulo="Modalidade">
            {opp.modalidade_nome ?? "—"}
            {opp.modalidade_id ? <span className="block text-xs text-slate-500">Código {opp.modalidade_id}</span> : null}
          </LinhaDado>
          <LinhaDado rotulo="Modo de disputa">{opp.modo_disputa ?? "—"}</LinhaDado>
          <LinhaDado rotulo="Critério de julgamento">{opp.criterio_julgamento ?? "—"}</LinhaDado>
          <LinhaDado rotulo="Amparo legal">{opp.amparo_legal ?? "—"}</LinhaDado>
          <LinhaDado rotulo="SRP">{opp.srp === null || opp.srp === undefined ? "—" : opp.srp ? "Sim" : "Não"}</LinhaDado>
          <LinhaDado rotulo="Situação">{opp.situacao_compra_nome ?? "—"}</LinhaDado>
          <LinhaDado rotulo="Valor total estimado">{formatarMoeda(opp.valor_total_estimado)}</LinhaDado>
          <LinhaDado rotulo="Valor total homologado">{formatarMoeda(opp.valor_total_homologado)}</LinhaDado>
          <LinhaDado rotulo="Data de publicação">{formatarDataHora(opp.data_publicacao)}</LinhaDado>
          <LinhaDado rotulo="Abertura da proposta">{formatarDataHora(opp.data_abertura_proposta)}</LinhaDado>
          <LinhaDado rotulo="Encerramento da proposta">{formatarDataHora(opp.data_encerramento_proposta)}</LinhaDado>
          <LinhaDado rotulo="Contratação">
            {opp.ano_compra ?? "—"}/{opp.sequencial_compra ?? "—"}
          </LinhaDado>
          <LinhaDado rotulo="Última alteração no PNCP">{formatarDataHora(opp.ultima_alteracao_em)}</LinhaDado>
          <LinhaDado rotulo="Links oficiais">
            {opp.link_sistema_origem ? (
              <a
                href={opp.link_sistema_origem}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-petrol-700 underline underline-offset-4"
              >
                Sistema de origem
              </a>
            ) : (
              "—"
            )}
            <span className="mt-1 block">
              <a
                href={`https://pncp.gov.br/app/editais/${opp.ano_compra ?? ""}/${opp.sequencial_compra ?? ""}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-petrol-700 underline underline-offset-4"
              >
                Ver no PNCP (pelo número {opp.numero_controle_pncp})
              </a>
            </span>
          </LinhaDado>
        </dl>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
        <h2 className="text-lg font-extrabold tracking-tight text-navy-900">Pontuação e motivos</h2>
        {matches.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">
            Esta oportunidade ainda não tem pontuação para os perfis da sua conta.
          </p>
        ) : (
          <div className="mt-4 space-y-5">
            {matches.map((match) => (
              <div key={match.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${ESTILO_NIVEL[match.nivel] ?? ESTILO_NIVEL.C}`}>
                    Nível {match.nivel}
                  </span>
                  <span className="text-sm font-bold tabular-nums text-navy-900">
                    {formatarPontuacao(match.pontuacao)}/100
                  </span>
                  <span className="text-xs text-slate-500">
                    Perfil: {perfilPorId.get(match.search_profile_id)} · calculado em {formatarDataHora(match.calculado_em)}
                  </span>
                </div>
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-700">
                  {(match.motivos ?? []).map((motivo, i) => (
                    <li key={i}>{motivo}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold tracking-tight text-navy-900">Documentos</h2>
          {documentosAtuais.length > 0 ? (
            <a
              href={`/api/oportunidades/${opp.id}/documentos/zip`}
              className="inline-flex items-center rounded-full bg-petrol-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-petrol-800"
            >
              Baixar ZIP ({documentosAtuais.length})
            </a>
          ) : null}
        </div>
        {documentos.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">
            Nenhum documento coletado para esta oportunidade até agora. A fila de documentos do coletor
            preenche esta lista nas próximas execuções.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-[0.06em] text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Documento</th>
                  <th className="px-3 py-2.5">Categoria</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-navy-900">
                {documentos.map((doc) => {
                  const atual = doc.status === "novo" || doc.status === "baixado";
                  return (
                    <tr key={doc.id}>
                      <td className="px-3 py-3">
                        <p className="font-semibold">
                          {doc.titulo || doc.tipo_documento_nome || `Documento ${doc.sequencial_documento}`}
                        </p>
                        {doc.tipo_documento_nome && doc.titulo && doc.titulo !== doc.tipo_documento_nome ? (
                          <p className="text-xs text-slate-500">{doc.tipo_documento_nome}</p>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-600">{doc.categoria}</td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${ESTILO_DOC[doc.status] ?? ESTILO_DOC.novo}`}
                        >
                          {ROTULOS_STATUS_DOCUMENTO[doc.status] ?? doc.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right">
                        {atual ? (
                          <a
                            href={`/api/documentos/${doc.id}/download`}
                            className="font-semibold text-petrol-700 underline underline-offset-4"
                          >
                            Baixar
                          </a>
                        ) : (
                          <span className="text-xs text-slate-400">Indisponível para download</span>
                        )}
                        {atual && doc.url_oficial ? (
                          <>
                            <span className="mx-2 text-slate-300">·</span>
                            <a
                              href={doc.url_oficial}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-semibold text-slate-600 underline underline-offset-4"
                            >
                              Ver oficial
                            </a>
                          </>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
        <AnaliseIA
          oportunidadeId={opp.id}
          configurada={iaConfigurada}
          analiseConcluida={analiseConcluida}
          ultimoErro={ultimoErroVisivel}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <h2 className="text-lg font-extrabold tracking-tight text-navy-900">Ações do usuário</h2>

          <div className="mt-4 space-y-6">
            <div className="flex flex-wrap items-center gap-3">
              <form action={alternarFavorito}>
                <input type="hidden" name="oportunidade_id" value={opp.id} />
                <button
                  type="submit"
                  className={`rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${
                    favorito
                      ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                      : "border-slate-300 bg-white text-navy-900 hover:bg-slate-50"
                  }`}
                >
                  {favorito ? "★ Favorito (remover)" : "☆ Adicionar aos favoritos"}
                </button>
              </form>
            </div>

            <div>
              <h3 className="text-sm font-bold text-navy-900">Status de análise</h3>
              <form action={salvarStatusAnalise} className="mt-2 flex flex-wrap items-end gap-2">
                <input type="hidden" name="oportunidade_id" value={opp.id} />
                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                  Status atual
                  <select
                    name="status_analise"
                    defaultValue={opp.status_analise ?? "nao_analisado"}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-navy-900"
                  >
                    {Object.entries(ROTULOS_STATUS_ANALISE).map(([valor, rotulo]) => (
                      <option key={valor} value={valor}>
                        {rotulo}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="submit"
                  className="rounded-full bg-petrol-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-petrol-800"
                >
                  Salvar status
                </button>
              </form>
            </div>

            <div>
              <h3 className="text-sm font-bold text-navy-900">Decisão</h3>
              {decisaoAtual ? (
                <div className="mt-2 rounded-xl border border-navy-200 bg-navy-50 px-4 py-3 text-sm text-navy-900">
                  <p className="font-semibold">
                    Decisão atual: {ROTULOS_DECISAO[decisaoAtual.decisao] ?? decisaoAtual.decisao}
                  </p>
                  {decisaoAtual.justificativa ? <p className="mt-1 text-slate-700">{decisaoAtual.justificativa}</p> : null}
                  <form action={removerDecisao} className="mt-2">
                    <input type="hidden" name="oportunidade_id" value={opp.id} />
                    <button type="submit" className="text-xs font-semibold text-rose-700 underline underline-offset-4">
                      Remover decisão
                    </button>
                  </form>
                </div>
              ) : (
                <p className="mt-1 text-xs text-slate-500">Nenhuma decisão registrada.</p>
              )}
              <form action={registrarDecisao} className="mt-3 space-y-2">
                <input type="hidden" name="oportunidade_id" value={opp.id} />
                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                  Nova decisão
                  <select
                    name="decisao"
                    defaultValue={decisaoAtual?.decisao ?? "analisar"}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-navy-900"
                  >
                    {Object.entries(ROTULOS_DECISAO).map(([valor, rotulo]) => (
                      <option key={valor} value={valor}>
                        {rotulo}
                      </option>
                    ))}
                  </select>
                </label>
                <textarea
                  name="justificativa"
                  rows={2}
                  placeholder="Justificativa (opcional)"
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy-900"
                />
                <button
                  type="submit"
                  className="rounded-full bg-petrol-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-petrol-800"
                >
                  Salvar decisão
                </button>
              </form>
            </div>

            <div>
              <h3 className="text-sm font-bold text-navy-900">Notas</h3>
              <form action={salvarNota} className="mt-2 space-y-2">
                <input type="hidden" name="oportunidade_id" value={opp.id} />
                <textarea
                  name="texto"
                  rows={2}
                  required
                  placeholder="Escreva uma nota sobre esta oportunidade"
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy-900"
                />
                <button
                  type="submit"
                  className="rounded-full bg-petrol-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-petrol-800"
                >
                  Adicionar nota
                </button>
              </form>
              {notas.length > 0 ? (
                <ul className="mt-3 space-y-2">
                  {notas.map((nota) => (
                    <li key={nota.id} className="rounded-xl border border-slate-200 px-3 py-2 text-sm">
                      <p className="whitespace-pre-line text-slate-800">{nota.texto}</p>
                      <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                        <span>{formatarDataHora(nota.criado_em)}</span>
                        <form action={excluirNota}>
                          <input type="hidden" name="oportunidade_id" value={opp.id} />
                          <input type="hidden" name="nota_id" value={nota.id} />
                          <button type="submit" className="font-semibold text-rose-700 underline underline-offset-4">
                            Excluir
                          </button>
                        </form>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-slate-500">Nenhuma nota registrada.</p>
              )}
            </div>

            <div>
              <h3 className="text-sm font-bold text-navy-900">Lembretes</h3>
              <form action={adicionarLembrete} className="mt-2 space-y-2">
                <input type="hidden" name="oportunidade_id" value={opp.id} />
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                    Data e hora (Brasília)
                    <input
                      type="datetime-local"
                      name="data_lembrete"
                      required
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-navy-900"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                    Mensagem
                    <input
                      type="text"
                      name="mensagem"
                      placeholder="ex.: conferir edital e enviar proposta"
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-navy-900"
                    />
                  </label>
                </div>
                <button
                  type="submit"
                  className="rounded-full bg-petrol-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-petrol-800"
                >
                  Adicionar lembrete
                </button>
              </form>
              {lembretes.length > 0 ? (
                <ul className="mt-3 space-y-2">
                  {lembretes.map((lembrete) => {
                    const vencido = !lembrete.concluido && lembrete.data_lembrete <= agoraIso;
                    return (
                      <li key={lembrete.id} className="rounded-xl border border-slate-200 px-3 py-2 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-navy-900">{formatarDataHora(lembrete.data_lembrete)}</span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${
                              lembrete.concluido
                                ? "border-teal-200 bg-teal-50 text-teal-700"
                                : vencido
                                  ? "border-rose-200 bg-rose-50 text-rose-800"
                                  : "border-sky-200 bg-sky-50 text-sky-800"
                            }`}
                          >
                            {lembrete.concluido ? "Concluído" : vencido ? "Vencido" : "Pendente"}
                          </span>
                        </div>
                        {lembrete.mensagem ? <p className="mt-1 text-slate-700">{lembrete.mensagem}</p> : null}
                        <div className="mt-2 flex items-center gap-3 text-xs">
                          <form action={concluirLembrete}>
                            <input type="hidden" name="oportunidade_id" value={opp.id} />
                            <input type="hidden" name="lembrete_id" value={lembrete.id} />
                            <input type="hidden" name="concluido" value={lembrete.concluido ? "false" : "true"} />
                            <button type="submit" className="font-semibold text-petrol-700 underline underline-offset-4">
                              {lembrete.concluido ? "Reabrir" : "Concluir"}
                            </button>
                          </form>
                          <form action={excluirLembrete}>
                            <input type="hidden" name="oportunidade_id" value={opp.id} />
                            <input type="hidden" name="lembrete_id" value={lembrete.id} />
                            <button type="submit" className="font-semibold text-rose-700 underline underline-offset-4">
                              Excluir
                            </button>
                          </form>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-slate-500">Nenhum lembrete registrado.</p>
              )}
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <h2 className="text-lg font-extrabold tracking-tight text-navy-900">Histórico</h2>
          {historico.length === 0 ? (
            <p className="mt-3 text-sm text-slate-600">Nenhum evento registrado.</p>
          ) : (
            <ol className="mt-4 space-y-3">
              {historico.map((evento) => (
                <li key={evento.id} className="border-l-2 border-petrol-200 pl-3">
                  <p className="text-xs font-bold uppercase tracking-[0.06em] text-petrol-700">
                    {ROTULOS_EVENTO[evento.tipo_evento] ?? evento.tipo_evento}
                  </p>
                  {evento.descricao ? <p className="mt-0.5 text-sm text-slate-700">{evento.descricao}</p> : null}
                  <p className="mt-0.5 text-xs text-slate-500">{formatarDataHora(evento.criado_em)}</p>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
