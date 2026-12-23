import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { githubConfigurado } from "@/lib/github";
import { AutoAtualizar, BotaoAtualizar } from "./botao-atualizar";

export const metadata: Metadata = {
  title: "Atualizações",
  description: "Dispare a coleta do PNCP e acompanhe as últimas execuções do coletor.",
};

type Execucao = {
  id: string;
  origem: "cron" | "manual";
  iniciado_em: string;
  finalizado_em: string | null;
  duracao_ms: number | null;
  status: "sucesso" | "parcial" | "erro";
  data_inicial: string | null;
  data_final: string | null;
  registros_lidos: number;
  novos: number;
  alterados: number;
  erros: number;
  em_andamento: string | null;
  etapa: string | null;
};

const dataHora = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function formatarDataHora(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : dataHora.format(d);
}

function formatarDuracao(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return "—";
  const total = Math.max(0, Math.round(ms / 1000));
  const min = Math.floor(total / 60);
  const s = total % 60;
  if (min === 0) return `${s} s`;
  return `${min} min ${s.toString().padStart(2, "0")} s`;
}

function situacao(run: Execucao): { rotulo: string; classe: string } {
  if (!run.finalizado_em && run.status === "erro") {
    return { rotulo: "Em andamento", classe: "border-sky-200 bg-sky-50 text-sky-800" };
  }
  if (run.status === "sucesso") {
    return { rotulo: "Concluída", classe: "border-teal-200 bg-teal-50 text-teal-700" };
  }
  if (run.status === "parcial") {
    return {
      rotulo: run.em_andamento === "true" ? "Parcial · continua na próxima" : "Parcial",
      classe: "border-amber-200 bg-amber-50 text-amber-900",
    };
  }
  return { rotulo: "Erro", classe: "border-rose-200 bg-rose-50 text-rose-800" };
}

const ETAPAS: Record<string, string> = {
  publicacao: "Coleta de publicações",
  atualizacao: "Coleta de alterações",
  documentos: "Documentos",
};

export default async function AtualizacoesPage() {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("sync_runs")
    .select(
      "id, origem, iniciado_em, finalizado_em, duracao_ms, status, data_inicial, data_final, registros_lidos, novos, alterados, erros, em_andamento:detalhes->>em_andamento, etapa:detalhes->>etapa",
    )
    .order("iniciado_em", { ascending: false })
    .limit(10);

  const execucoes = (data ?? []) as unknown as Execucao[];
  const configurado = githubConfigurado();

  const emAndamento = execucoes.some(
    (run) =>
      (!run.finalizado_em && run.status === "erro") ||
      (run.em_andamento === "true" && run.status !== "sucesso"),
  );

  return (
    <div className="space-y-8">
      <div className="max-w-3xl">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-petrol-700">Coleta</p>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-navy-950 sm:text-3xl">
          Atualizações
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          O coletor busca novas oportunidades no PNCP de segunda a sexta às 23h30 (horário de
          Brasília). Assim, tudo o que foi publicado ao longo do dia aparece na manhã seguinte. Use
          o botão para pedir uma coleta agora e acompanhe o resultado abaixo.
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_20px_50px_-35px_rgba(11,37,69,0.35)] sm:p-8">
        <div className="space-y-4">
          {!configurado ? (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              O disparo manual ainda não foi configurado neste servidor. Defina
              <span className="font-mono"> GITHUB_ACTIONS_TOKEN </span> e
              <span className="font-mono"> GITHUB_REPOSITORY </span> no ambiente do servidor (e na
              Vercel). A coleta agendada do GitHub Actions funciona sem isso.
            </p>
          ) : null}
          <BotaoAtualizar configurado={configurado} />
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-extrabold tracking-tight text-navy-900">
          Últimas execuções
        </h2>
        <AutoAtualizar ativo={emAndamento} />

        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            Não foi possível carregar as execuções agora. Recarregue a página em instantes.
          </p>
        ) : null}

        {!error && execucoes.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            Nenhuma execução do coletor registrada ainda.
          </div>
        ) : null}

        {execucoes.length > 0 ? (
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
                {execucoes.map((run) => {
                  const s = situacao(run);
                  return (
                    <tr key={run.id}>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${s.classe}`}
                        >
                          {s.rotulo}
                        </span>
                        {run.etapa ? (
                          <p className="mt-1 text-xs text-slate-500">
                            {ETAPAS[run.etapa] ?? run.etapa}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        {run.origem === "cron" ? "Agendada" : "Manual"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {formatarDataHora(run.iniciado_em)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {formatarDataHora(run.finalizado_em)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {formatarDuracao(run.duracao_ms)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {run.registros_lidos}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{run.novos}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{run.alterados}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{run.erros}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
        <p className="text-xs text-slate-500">
          Horários em America/Sao_Paulo. Uma execução parcial continua na execução seguinte.
        </p>
      </section>
    </div>
  );
}
