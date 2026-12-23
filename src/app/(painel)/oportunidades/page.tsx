import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatarDataHora, formatarMoeda, formatarPontuacao, formatarData } from "@/lib/formato";
import { lerPreferencias, MODALIDADES_PNCP, UFS } from "@/lib/perfis";
import {
  POR_PAGINA_CENTRAL,
  ROTULOS_DECISAO,
  ROTULOS_STATUS_ANALISE,
  consultarCentral,
  filtrosParaQuery,
  lerFiltros,
  type FiltrosCentral,
} from "@/lib/oportunidades-consulta";

export const metadata: Metadata = {
  title: "Central de oportunidades",
  description: "Filtre, ordene e exporte as oportunidades pontuadas pelo perfil de busca.",
};

const ESTILO_NIVEL: Record<string, string> = {
  A: "border-teal-200 bg-teal-50 text-teal-700",
  B: "border-sky-200 bg-sky-50 text-sky-800",
  C: "border-slate-200 bg-slate-50 text-slate-600",
};

function campo(
  rotulo: string,
  name: string,
  valor: string | number | null,
  opcoes?: {
    tipo?: string;
    placeholder?: string;
    step?: string;
    min?: string;
    opcoes?: Array<{ valor: string; rotulo: string }>;
    classe?: string;
  },
) {
  const base =
    "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-normal text-navy-900 placeholder:text-slate-400";
  return (
    <label key={name} className={`flex flex-col gap-1 text-xs font-semibold text-slate-600 ${opcoes?.classe ?? ""}`}>
      {rotulo}
      {opcoes?.opcoes ? (
        <select name={name} defaultValue={valor === null || valor === undefined ? "" : String(valor)} className={base}>
          {opcoes.opcoes.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.rotulo}
            </option>
          ))}
        </select>
      ) : (
        <input
          type={opcoes?.tipo ?? "text"}
          name={name}
          defaultValue={valor === null || valor === undefined ? "" : String(valor)}
          placeholder={opcoes?.placeholder}
          step={opcoes?.step}
          min={opcoes?.min}
          className={base}
        />
      )}
    </label>
  );
}

export default async function OportunidadesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: perfisData } = await supabase
    .from("search_profiles")
    .select("id, nome, ativo, pesos")
    .order("criado_em", { ascending: true });
  const perfis = (perfisData ?? []) as Array<{ id: string; nome: string; ativo: boolean; pesos?: unknown }>;

  if (perfis.length === 0) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-extrabold tracking-tight text-navy-950 sm:text-3xl">
          Central de oportunidades
        </h1>
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Nenhum perfil de busca encontrado para a sua conta. Crie ou reative um perfil em{" "}
          <Link href="/perfil" className="font-semibold text-petrol-700 underline underline-offset-4">
            Perfis de busca
          </Link>
          .
        </p>
      </div>
    );
  }

  const filtrosRecebidos = lerFiltros(sp);
  const perfilSelecionado =
    perfis.find((p) => p.id === filtrosRecebidos.perfil) ?? perfis.find((p) => p.ativo) ?? perfis[0];
  const filtros: FiltrosCentral = { ...filtrosRecebidos, perfil: perfilSelecionado.id };
  const preferencias = lerPreferencias(perfilSelecionado.pesos);
  // Ajusta os filtros visíveis à preferência do perfil (modalidades e documentos).
  if (preferencias.modalidades.length > 0) {
    const codigo = Number(filtros.modalidade);
    if (filtros.modalidade && !preferencias.modalidades.includes(codigo)) filtros.modalidade = "";
  }
  if (preferencias.somente_com_documentos) filtros.docs = "com";
  const modalidadesDisponiveis =
    preferencias.modalidades.length > 0
      ? MODALIDADES_PNCP.filter((m) => preferencias.modalidades.includes(m.id))
      : MODALIDADES_PNCP;
  const nomeModalidadesPreferidas = modalidadesDisponiveis.map((m) => m.nome).join(", ");

  let linhas: Awaited<ReturnType<typeof consultarCentral>>["linhas"] = [];
  let total = 0;
  let erro: string | null = null;
  let paginaAtual = filtros.pagina;
  try {
    const resultado = await consultarCentral(supabase, user.id, filtros, POR_PAGINA_CENTRAL);
    linhas = resultado.linhas;
    total = resultado.total;
    paginaAtual = resultado.pagina;
  } catch {
    erro = "Não foi possível consultar as oportunidades agora. Recarregue a página em instantes.";
  }

  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA_CENTRAL));
  const querySemPagina = filtrosParaQuery(filtros);
  const baseExport = querySemPagina ? `&${querySemPagina}` : "";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-3xl">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-petrol-700">Oportunidades</p>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-navy-950 sm:text-3xl">
            Central de oportunidades
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Oportunidades pontuadas para o perfil selecionado. Filtre, ordene e exporte em CSV ou Excel
            com as mesmas colunas e filtros da tela.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-slate-600">
            <strong className="text-navy-900 tabular-nums">{total}</strong> oportunidade(s)
          </span>
          <a
            href={`/api/oportunidades/exportar?formato=csv${baseExport}`}
            className="rounded-full border border-navy-900 bg-white px-4 py-2 text-sm font-semibold text-navy-900 transition-colors hover:bg-navy-50"
          >
            Exportar CSV
          </a>
          <a
            href={`/api/oportunidades/exportar?formato=xlsx${baseExport}`}
            className="rounded-full bg-petrol-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-petrol-800"
          >
            Exportar Excel
          </a>
        </div>
      </div>

      <form method="get" action="/oportunidades" className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {campo("Perfil de busca", "perfil", perfilSelecionado.id, {
            opcoes: perfis.map((p) => ({ valor: p.id, rotulo: `${p.nome}${p.ativo ? "" : " (inativo)"}` })),
          })}
          {campo("Busca textual (objeto, número, CNPJ)", "q", filtros.q, {
            placeholder: "ex.: computador, projetor...",
          })}
          {campo("Nível", "nivel", filtros.nivel, {
            opcoes: [
              { valor: "", rotulo: "Todos" },
              { valor: "A", rotulo: "A (alta)" },
              { valor: "B", rotulo: "B (média)" },
              { valor: "C", rotulo: "C (baixa)" },
            ],
          })}
          {campo("Pontuação mínima", "min", filtros.pontuacaoMin, { tipo: "number", min: "0", step: "1", placeholder: "0 a 100" })}
          {campo("UF", "uf", filtros.uf, {
            opcoes: [{ valor: "", rotulo: "Todas" }, ...UFS.map((u) => ({ valor: u, rotulo: u }))],
          })}
          {campo("Município", "municipio", filtros.municipio, { placeholder: "nome do município" })}
          {campo("Modalidade", "modalidade", filtros.modalidade, {
            opcoes: [
              { valor: "", rotulo: preferencias.modalidades.length > 0 ? "Todas da preferência" : "Todas" },
              ...modalidadesDisponiveis.map((m) => ({ valor: String(m.id), rotulo: m.nome })),
            ],
          })}
          {campo("Órgão (CNPJ ou razão social)", "orgao", filtros.orgao, { placeholder: "ex.: prefeitura, 12345..." })}
          {campo("Valor mínimo (R$)", "valor_min", filtros.valorMin, { tipo: "number", min: "0", step: "0.01" })}
          {campo("Valor máximo (R$)", "valor_max", filtros.valorMax, { tipo: "number", min: "0", step: "0.01" })}
          {campo("Publicação de", "pub_de", filtros.pubDe, { tipo: "date" })}
          {campo("Publicação até", "pub_ate", filtros.pubAte, { tipo: "date" })}
          {campo("Abertura de", "abert_de", filtros.abertDe, { tipo: "date" })}
          {campo("Abertura até", "abert_ate", filtros.abertAte, { tipo: "date" })}
          {campo("Encerramento de", "enc_de", filtros.encDe, { tipo: "date" })}
          {campo("Encerramento até", "enc_ate", filtros.encAte, { tipo: "date" })}
          {campo("Situação", "situacao", filtros.situacao, { placeholder: "ex.: Divulgada" })}
          {campo("Documentos", "docs", filtros.docs, {
            opcoes: preferencias.somente_com_documentos
              ? [{ valor: "com", rotulo: "Com documentos" }]
              : [
                  { valor: "", rotulo: "Todos" },
                  { valor: "com", rotulo: "Com documentos" },
                  { valor: "sem", rotulo: "Sem documentos" },
                ],
          })}
          {campo("Decisão", "decisao", filtros.decisao, {
            opcoes: [
              { valor: "", rotulo: "Todas" },
              { valor: "participar", rotulo: "Participar" },
              { valor: "analisar", rotulo: "Analisar" },
              { valor: "descartar", rotulo: "Descartar" },
            ],
          })}
          {campo("Ordenar por", "ordem", filtros.ordem, {
            opcoes: [
              { valor: "pontuacao", rotulo: "Pontuação (maior primeiro)" },
              { valor: "data", rotulo: "Data de publicação (mais recente)" },
              { valor: "valor", rotulo: "Valor estimado (maior primeiro)" },
              { valor: "encerramento", rotulo: "Encerramento (mais próximo)" },
            ],
          })}
          <label className="flex items-end gap-2 pb-2 text-sm font-semibold text-slate-700">
            <input
              type="checkbox"
              name="favoritos"
              value="1"
              defaultChecked={filtros.favoritos}
              className="size-4 rounded border-slate-300 accent-petrol-700"
            />
            Somente favoritos
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            className="rounded-full bg-petrol-700 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-petrol-800"
          >
            Filtrar
          </button>
          <Link href="/oportunidades" className="text-sm font-semibold text-slate-600 underline underline-offset-4">
            Limpar filtros
          </Link>
        </div>
        {preferencias.modalidades.length > 0 || preferencias.somente_com_documentos ? (
          <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
            Preferência do perfil:{" "}
            {preferencias.modalidades.length > 0 ? nomeModalidadesPreferidas : "todas as modalidades"}
            {preferencias.somente_com_documentos ? " · somente oportunidades com documentos" : ""}.{" "}
            <Link href="/perfil" className="font-semibold text-petrol-700 underline underline-offset-4">
              Alterar em Perfis de busca
            </Link>
          </p>
        ) : null}
      </form>

      {erro ? (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {erro}
        </p>
      ) : null}

      {!erro && linhas.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Nenhuma oportunidade encontrada com esses filtros. Ajuste os critérios ou aguarde a próxima coleta.
        </div>
      ) : null}

      {linhas.length > 0 ? (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="min-w-[1500px] divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-[0.06em] text-slate-500">
              <tr>
                <th className="px-3 py-3">Nível / Nota</th>
                <th className="px-3 py-3">Número PNCP</th>
                <th className="px-3 py-3">Órgão</th>
                <th className="px-3 py-3">UF / Município</th>
                <th className="px-3 py-3">Modalidade</th>
                <th className="px-3 py-3">Objeto</th>
                <th className="px-3 py-3 text-right">Valor estimado</th>
                <th className="px-3 py-3">Publicação</th>
                <th className="px-3 py-3">Abertura</th>
                <th className="px-3 py-3">Encerramento</th>
                <th className="px-3 py-3">Situação</th>
                <th className="px-3 py-3">Documentos</th>
                <th className="px-3 py-3 text-center">Favorito</th>
                <th className="px-3 py-3">Análise / Decisão</th>
              </tr>
            </thead>
            <tbody className="align-top divide-y divide-slate-100 text-navy-900">
              {linhas.map((linha) => {
                const opp = linha.oportunidade;
                const href = `/oportunidades/${opp.id}?perfil=${encodeURIComponent(perfilSelecionado.id)}`;
                return (
                  <tr key={linha.matchId} className="hover:bg-slate-50/60">
                    <td className="whitespace-nowrap px-3 py-3">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-bold ${ESTILO_NIVEL[linha.nivel] ?? ESTILO_NIVEL.C}`}
                        >
                          {linha.nivel}
                        </span>
                        <span className="font-bold tabular-nums">{formatarPontuacao(linha.pontuacao)}</span>
                      </div>
                      {linha.motivos.length > 0 ? (
                        <details className="mt-1 text-xs text-slate-600">
                          <summary className="cursor-pointer font-semibold text-petrol-700">ver motivos</summary>
                          <ul className="mt-1 w-64 list-disc space-y-0.5 pl-4">
                            {linha.motivos.map((motivo, i) => (
                              <li key={i}>{motivo}</li>
                            ))}
                          </ul>
                        </details>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 font-mono text-xs">{opp.numero_controle_pncp}</td>
                    <td className="px-3 py-3">
                      <p className="font-mono text-xs text-slate-600">{opp.orgao_cnpj ?? "—"}</p>
                      <p className="max-w-[220px] truncate text-xs text-slate-600" title={linha.orgao_nome ?? ""}>
                        {linha.orgao_nome ?? "Razão social não informada"}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      {opp.uf ?? "—"}
                      {opp.municipio ? <span className="block text-xs text-slate-500">{opp.municipio}</span> : null}
                    </td>
                    <td className="max-w-[160px] px-3 py-3 text-xs">{opp.modalidade_nome ?? "—"}</td>
                    <td className="max-w-[360px] px-3 py-3">
                      <Link href={href} className="line-clamp-3 font-medium text-navy-900 hover:text-petrol-700 hover:underline">
                        {opp.objeto_compra ?? "Objeto não informado"}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">
                      {formatarMoeda(opp.valor_total_estimado)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-xs">{formatarData(opp.data_publicacao)}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-xs">{formatarDataHora(opp.data_abertura_proposta)}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-xs">{formatarDataHora(opp.data_encerramento_proposta)}</td>
                    <td className="max-w-[140px] px-3 py-3 text-xs">{opp.situacao_compra_nome ?? "—"}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-xs">
                      {linha.documentos_disponiveis > 0 ? (
                        <>
                          <span className="font-semibold">{linha.documentos_disponiveis} doc(s)</span>
                          {linha.documentos_baixados > 0 ? (
                            <span className="block text-slate-500">{linha.documentos_baixados} cópia(s) local(is)</span>
                          ) : (
                            <span className="block text-slate-500">fonte oficial</span>
                          )}
                        </>
                      ) : (
                        <span className="text-slate-500">Sem documentos</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-center text-lg" aria-label={linha.favorito ? "Favorito" : "Não favorito"}>
                      {linha.favorito ? <span className="text-amber-500">★</span> : <span className="text-slate-300">☆</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-xs">
                      <span className="block text-slate-600">
                        {ROTULOS_STATUS_ANALISE[opp.status_analise ?? "nao_analisado"] ?? opp.status_analise ?? "Não analisado"}
                      </span>
                      {linha.decisao ? (
                        <span className="mt-1 inline-flex rounded-full border border-navy-200 bg-navy-50 px-2 py-0.5 font-semibold text-navy-900">
                          {ROTULOS_DECISAO[linha.decisao] ?? linha.decisao}
                        </span>
                      ) : (
                        <span className="text-slate-400">Sem decisão</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {total > POR_PAGINA_CENTRAL ? (
        <nav aria-label="Paginação de oportunidades" className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <div>
            {paginaAtual > 1 ? (
              <Link
                href={`/oportunidades?${filtrosParaQuery(filtros, { pagina: String(paginaAtual - 1) })}`}
                className="font-semibold text-petrol-700 underline underline-offset-4"
              >
                ← Página anterior
              </Link>
            ) : null}
          </div>
          <p className="text-slate-500">
            Página {paginaAtual} de {totalPaginas} · {total} oportunidade(s)
          </p>
          <div>
            {paginaAtual < totalPaginas ? (
              <Link
                href={`/oportunidades?${filtrosParaQuery(filtros, { pagina: String(paginaAtual + 1) })}`}
                className="font-semibold text-petrol-700 underline underline-offset-4"
              >
                Próxima página →
              </Link>
            ) : null}
          </div>
        </nav>
      ) : null}
    </div>
  );
}
