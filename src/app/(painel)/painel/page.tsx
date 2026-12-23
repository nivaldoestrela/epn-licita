import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import {
  dataHojeSp,
  formatarDataHora,
  formatarDuracao,
  formatarMoeda,
  formatarPontuacao,
  inicioDoDiaSp,
  somarDiasYmd,
} from "@/lib/formato";

export const metadata: Metadata = {
  title: "Painel",
  description: "Indicadores das oportunidades coletadas do PNCP, execuções e distribuição por perfil.",
};

const PERIODOS = [
  { valor: "7", rotulo: "Últimos 7 dias" },
  { valor: "30", rotulo: "Últimos 30 dias" },
  { valor: "90", rotulo: "Últimos 90 dias" },
  { valor: "0", rotulo: "Todo o período" },
];

type LinhaPainel = {
  pontuacao: number | string;
  nivel: string;
  opportunities: {
    id: string;
    uf: string | null;
    modalidade_nome: string | null;
    valor_total_estimado: number | string | null;
    data_publicacao: string | null;
    primeira_vez_visto_em: string | null;
    situacao_compra_nome: string | null;
    orgao_cnpj: string | null;
  };
};

type ItemBarra = { rotulo: string; valor: number; detalhe?: string };

function Barra({
  titulo,
  itens,
  formatarValor = (n: number) => String(n),
}: {
  titulo: string;
  itens: ItemBarra[];
  formatarValor?: (n: number) => string;
}) {
  const maximo = Math.max(1, ...itens.map((i) => i.valor));
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_20px_50px_-35px_rgba(11,37,69,0.35)] sm:p-6">
      <h2 className="text-sm font-extrabold tracking-tight text-navy-900">{titulo}</h2>
      {itens.length === 0 ? (
        <p className="mt-3 text-xs text-slate-500">Sem dados no período selecionado.</p>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {itens.map((item) => (
            <li key={item.rotulo} className="grid grid-cols-[minmax(0,9.5rem)_1fr_auto] items-center gap-3 text-xs">
              <span className="truncate font-semibold text-slate-700" title={item.rotulo}>
                {item.rotulo}
              </span>
              <span className="h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                <span
                  className="block h-full rounded-full bg-petrol-600"
                  style={{ width: `${Math.max(3, Math.round((item.valor / maximo) * 100))}%` }}
                />
              </span>
              <span className="whitespace-nowrap text-right tabular-nums text-slate-600">
                {formatarValor(item.valor)}
                {item.detalhe ? <span className="ml-1 text-slate-400">{item.detalhe}</span> : null}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Cartao({ rotulo, valor, apoio }: { rotulo: string; valor: string; apoio?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_20px_50px_-35px_rgba(11,37,69,0.35)]">
      <p className="text-xs font-bold uppercase tracking-[0.1em] text-slate-500">{rotulo}</p>
      <p className="mt-2 text-2xl font-extrabold tracking-tight text-navy-950 tabular-nums">{valor}</p>
      {apoio ? <p className="mt-1 text-xs text-slate-500">{apoio}</p> : null}
    </div>
  );
}

function ordenarMapa(mapa: Map<string, number>, limite = 20): ItemBarra[] {
  return [...mapa.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limite)
    .map(([rotulo, valor]) => ({ rotulo, valor }));
}

function semanaSp(iso: string | null): { chave: string; rotulo: string } | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
  const [ano, mes, dia] = ymd.split("-").map(Number);
  const utc = new Date(Date.UTC(ano, mes - 1, dia));
  const diaSemana = utc.getUTCDay(); // 0 = domingo
  const recuo = diaSemana === 0 ? 6 : diaSemana - 1;
  const segunda = new Date(utc.getTime() - recuo * 86400000);
  const chave = segunda.toISOString().slice(0, 10);
  const rotulo = `${String(segunda.getUTCDate()).padStart(2, "0")}/${String(segunda.getUTCMonth() + 1).padStart(2, "0")}`;
  return { chave, rotulo };
}

function proximaColeta(): string {
  const agora = new Date();
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(agora);
  const obter = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? "";
  const ano = Number(obter("year"));
  const mes = Number(obter("month"));
  const dia = Number(obter("day"));
  const hora = Number(obter("hour"));
  const minuto = Number(obter("minute"));
  const hoje = `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
  for (let i = 0; i < 8; i++) {
    const ymd = somarDiasYmd(hoje, i);
    const [a, m, d] = ymd.split("-").map(Number);
    const diaSemana = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
    if (diaSemana === 0 || diaSemana === 6) continue;
    if (i === 0 && hora * 60 + minuto >= 23 * 60 + 30) continue;
    return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")} às 23h30 (Brasília)`;
  }
  return "segunda a sexta às 23h30 (Brasília)";
}

export default async function PainelPage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string; perfil?: string }>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();

  const { data: perfisData } = await supabase
    .from("search_profiles")
    .select("id, nome, ativo")
    .order("criado_em", { ascending: true });
  const perfis = (perfisData ?? []) as Array<{ id: string; nome: string; ativo: boolean }>;

  if (perfis.length === 0) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-extrabold tracking-tight text-navy-950 sm:text-3xl">Painel</h1>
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

  const perfilSelecionado =
    perfis.find((p) => p.id === sp.perfil) ?? perfis.find((p) => p.ativo) ?? perfis[0];
  const periodo = PERIODOS.some((p) => p.valor === (sp.periodo ?? "")) ? (sp.periodo as string) : "30";
  const hoje = dataHojeSp();
  const desde = periodo === "0" ? null : inicioDoDiaSp(somarDiasYmd(hoje, -(Number(periodo) - 1)));
  const inicioHoje = inicioDoDiaSp(hoje);
  const inicio7 = inicioDoDiaSp(somarDiasYmd(hoje, -6));

  let linhas: LinhaPainel[] = [];
  let erro: string | null = null;
  try {
    const select =
      "pontuacao, nivel, opportunities!inner(id, uf, modalidade_nome, valor_total_estimado, data_publicacao, primeira_vez_visto_em, situacao_compra_nome, orgao_cnpj)";
    for (let de = 0; ; de += 1000) {
      let consulta = supabase
        .from("opportunity_matches")
        .select(select)
        .eq("search_profile_id", perfilSelecionado.id);
      if (desde) consulta = consulta.gte("opportunities.data_publicacao", desde);
      const { data, error } = await consulta
        .order("opportunity_id", { ascending: true })
        .range(de, de + 999);
      if (error) throw new Error(error.message);
      const lote = (data ?? []) as unknown as LinhaPainel[];
      linhas.push(...lote);
      if (lote.length < 1000) break;
    }
  } catch {
    erro = "Não foi possível carregar os indicadores agora. Recarregue a página em instantes.";
    linhas = [];
  }

  const { count: documentosDisponiveis } = await supabase
    .from("documents")
    .select("id", { count: "exact", head: true })
    .in("status", ["novo", "baixado"]);

  const { data: execucoesData } = await supabase
    .from("sync_runs")
    .select(
      "id, origem, iniciado_em, finalizado_em, duracao_ms, status, novos, alterados, registros_lidos, erros, etapa:detalhes->>etapa, em_andamento:detalhes->>em_andamento",
    )
    .order("iniciado_em", { ascending: false })
    .limit(5);
  const execucoes = (execucoesData ?? []) as unknown as Array<{
    id: string;
    origem: string;
    iniciado_em: string;
    finalizado_em: string | null;
    duracao_ms: number | null;
    status: string;
    novos: number;
    alterados: number;
    registros_lidos: number;
    erros: number;
    etapa: string | null;
    em_andamento: string | null;
  }>;
  const ultima = execucoes[0] ?? null;

  // Agregações em memória (linhas já filtradas pelo perfil e período).
  let valorTotal = 0;
  let novosHoje = 0;
  let novos7 = 0;
  const porNivel = new Map<string, number>([["A", 0], ["B", 0], ["C", 0]]);
  const porUf = new Map<string, number>();
  const valorPorUf = new Map<string, number>();
  const porModalidade = new Map<string, number>();
  const porSituacao = new Map<string, number>();
  const porSemana = new Map<string, { rotulo: string; valor: number }>();
  const porOrgao = new Map<string, { quantidade: number; valor: number }>();

  for (const linha of linhas) {
    const opp = linha.opportunities;
    if (!opp) continue;
    const valor = Number(opp.valor_total_estimado ?? 0);
    if (Number.isFinite(valor)) valorTotal += valor;
    porNivel.set(linha.nivel, (porNivel.get(linha.nivel) ?? 0) + 1);
    const uf = opp.uf || "Sem UF";
    porUf.set(uf, (porUf.get(uf) ?? 0) + 1);
    if (Number.isFinite(valor)) valorPorUf.set(uf, (valorPorUf.get(uf) ?? 0) + valor);
    const modalidade = opp.modalidade_nome || "Sem modalidade";
    porModalidade.set(modalidade, (porModalidade.get(modalidade) ?? 0) + 1);
    const situacao = opp.situacao_compra_nome || "Sem situação";
    porSituacao.set(situacao, (porSituacao.get(situacao) ?? 0) + 1);
    const semana = semanaSp(opp.data_publicacao);
    if (semana) {
      const atual = porSemana.get(semana.chave) ?? { rotulo: semana.rotulo, valor: 0 };
      atual.valor += 1;
      porSemana.set(semana.chave, atual);
    }
    if (opp.orgao_cnpj) {
      const atual = porOrgao.get(opp.orgao_cnpj) ?? { quantidade: 0, valor: 0 };
      atual.quantidade += 1;
      atual.valor += Number.isFinite(valor) ? valor : 0;
      porOrgao.set(opp.orgao_cnpj, atual);
    }
    const visto = opp.primeira_vez_visto_em;
    if (visto) {
      if (visto >= inicioHoje) novosHoje += 1;
      if (visto >= inicio7) novos7 += 1;
    }
  }

  const topOrgaos = [...porOrgao.entries()]
    .sort((a, b) => b[1].quantidade - a[1].quantidade || b[1].valor - a[1].valor)
    .slice(0, 10);
  const nomesOrgaos = new Map<string, string>();
  if (topOrgaos.length > 0) {
    const { data } = await supabase
      .from("orgaos")
      .select("cnpj, razao_social")
      .in("cnpj", topOrgaos.map(([cnpj]) => cnpj));
    for (const o of (data ?? []) as Array<{ cnpj: string; razao_social: string | null }>) {
      if (o.razao_social) nomesOrgaos.set(o.cnpj, o.razao_social);
    }
  }

  const itensSemana = [...porSemana.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .slice(-8)
    .map(([, v]) => ({ rotulo: v.rotulo, valor: v.valor }));
  const itensSituacao = ordenarMapa(porSituacao, 8);
  const itensModalidade = ordenarMapa(porModalidade, 8);
  const itensUf = ordenarMapa(porUf, 15);
  const itensValorUf = [...valorPorUf.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([rotulo, valor]) => ({ rotulo, valor }));
  const itensNivel = (["A", "B", "C"] as const).map((n) => ({
    rotulo: `Nível ${n}`,
    valor: porNivel.get(n) ?? 0,
  }));
  const itensOrgaos: ItemBarra[] = topOrgaos.map(([cnpj, dados]) => ({
    rotulo: nomesOrgaos.get(cnpj) ?? cnpj,
    valor: dados.quantidade,
    detalhe: `· ${formatarMoeda(dados.valor)}`,
  }));

  const linkCentral = `/oportunidades?perfil=${encodeURIComponent(perfilSelecionado.id)}`;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-3xl">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-petrol-700">Visão geral</p>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-navy-950 sm:text-3xl">Painel</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Indicadores das oportunidades coletadas do PNCP para o perfil selecionado. Use o filtro para
            mudar o período e o perfil de busca.
          </p>
        </div>
        <Link
          href={linkCentral}
          className="inline-flex items-center rounded-full bg-petrol-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-petrol-800"
        >
          Ver oportunidades
        </Link>
      </div>

      <form method="get" action="/painel" className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
          Período de publicação
          <select
            name="periodo"
            defaultValue={periodo}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-navy-900"
          >
            {PERIODOS.map((p) => (
              <option key={p.valor} value={p.valor}>
                {p.rotulo}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
          Perfil de busca
          <select
            name="perfil"
            defaultValue={perfilSelecionado.id}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-navy-900"
          >
            {perfis.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
                {p.ativo ? "" : " (inativo)"}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="rounded-full border border-navy-900 bg-white px-4 py-2 text-sm font-semibold text-navy-900 transition-colors hover:bg-navy-50"
        >
          Aplicar filtro
        </button>
      </form>

      {erro ? (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {erro}
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Cartao rotulo="Oportunidades" valor={String(linhas.length)} apoio="no perfil e período" />
        <Cartao rotulo="Nível A" valor={String(porNivel.get("A") ?? 0)} apoio="alta aderência" />
        <Cartao rotulo="Nível B" valor={String(porNivel.get("B") ?? 0)} apoio="média aderência" />
        <Cartao rotulo="Nível C" valor={String(porNivel.get("C") ?? 0)} apoio="baixa aderência" />
        <Cartao rotulo="Novos" valor={`${novosHoje} hoje`} apoio={`${novos7} nos últimos 7 dias`} />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Cartao
          rotulo="Documentos disponíveis"
          valor={String(documentosDisponiveis ?? 0)}
          apoio="na fonte oficial ou cópia local"
        />
        <Cartao rotulo="Valor total estimado" valor={formatarMoeda(valorTotal)} apoio="soma das oportunidades do filtro" />
        <Cartao
          rotulo="Última execução"
          valor={ultima ? formatarDataHora(ultima.iniciado_em) : "—"}
          apoio={
            ultima
              ? `${ultima.status === "sucesso" ? "Concluída" : ultima.status === "parcial" ? "Parcial" : "Erro"} · ${formatarDuracao(ultima.duracao_ms)} · ${ultima.origem === "cron" ? "agendada" : "manual"}`
              : "Nenhuma execução registrada"
          }
        />
      </div>

      <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
        <span className="font-semibold text-navy-900">Próximos passos:</span>{" "}
        {ultima && (ultima.em_andamento === "true" || ultima.status !== "sucesso")
          ? `a execução atual ficou na etapa ${ultima.etapa ?? "em andamento"}; a próxima coleta retoma desse ponto. `
          : ""}
        Coleta automática de segunda a sexta às 23h30 (Brasília). Próxima coleta: {proximaColeta()}.
      </p>

      <div className="grid gap-4 md:grid-cols-2">
        <Barra titulo="Oportunidades por UF" itens={itensUf} />
        <Barra titulo="Oportunidades por modalidade" itens={itensModalidade} />
        <Barra titulo="Novas oportunidades por semana" itens={itensSemana} />
        <Barra titulo="Distribuição por nível de aderência" itens={itensNivel} />
        <Barra titulo="Valor estimado por UF" itens={itensValorUf} formatarValor={(n) => formatarMoeda(n)} />
        <Barra titulo="Top 10 órgãos (quantidade)" itens={itensOrgaos} />
        <Barra titulo="Oportunidades por situação" itens={itensSituacao} />
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-extrabold tracking-tight text-navy-900">Execuções recentes</h2>
        {execucoes.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            Nenhuma execução do coletor registrada ainda.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-[0.08em] text-slate-500">
                <tr>
                  <th className="px-4 py-3">Situação</th>
                  <th className="px-4 py-3">Origem</th>
                  <th className="px-4 py-3">Início</th>
                  <th className="px-4 py-3">Fim</th>
                  <th className="px-4 py-3">Duração</th>
                  <th className="px-4 py-3 text-right">Lidos</th>
                  <th className="px-4 py-3 text-right">Novos</th>
                  <th className="px-4 py-3 text-right">Alterados</th>
                  <th className="px-4 py-3 text-right">Erros</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-navy-900">
                {execucoes.map((run) => (
                  <tr key={run.id}>
                    <td className="px-4 py-3">{run.status === "sucesso" ? "Concluída" : run.status === "parcial" ? "Parcial" : "Erro"}</td>
                    <td className="px-4 py-3">{run.origem === "cron" ? "Agendada" : "Manual"}</td>
                    <td className="whitespace-nowrap px-4 py-3">{formatarDataHora(run.iniciado_em)}</td>
                    <td className="whitespace-nowrap px-4 py-3">{formatarDataHora(run.finalizado_em)}</td>
                    <td className="whitespace-nowrap px-4 py-3">{formatarDuracao(run.duracao_ms)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{run.registros_lidos}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{run.novos}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{run.alterados}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{run.erros}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-slate-500">
          Pontuação do perfil: {formatarPontuacao(linhas.reduce((soma, l) => soma + Number(l.pontuacao || 0), 0) / Math.max(1, linhas.length))} de média
          no período. Horários em America/Sao_Paulo.
        </p>
      </section>
    </div>
  );
}
