"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatarDataHora } from "@/lib/formato";
import {
  CAMPOS_RESPOSTA_IA,
  ROTULOS_STATUS_ARQUIVO_IA,
  type ResultadoIA,
  type ResultadoIAErro,
  type VereditoIA,
} from "@/lib/ia";

export type AnaliseExibida = {
  id: string;
  status: string;
  modelo: string | null;
  resultado: ResultadoIA | ResultadoIAErro | null;
  tokens: number | null;
  criado_em: string;
};

const ESTILO_VEREDITO: Record<VereditoIA, { caixa: string; selo: string }> = {
  Sim: { caixa: "border-teal-300 bg-teal-50", selo: "bg-teal-700 text-white" },
  "Analisar com cautela": { caixa: "border-amber-300 bg-amber-50", selo: "bg-amber-600 text-white" },
  Não: { caixa: "border-rose-300 bg-rose-50", selo: "bg-rose-700 text-white" },
  "Dados insuficientes": { caixa: "border-slate-300 bg-slate-100", selo: "bg-slate-600 text-white" },
};

const ESTILO_STATUS_ARQUIVO: Record<string, string> = {
  incluido: "border-teal-200 bg-teal-50 text-teal-700",
  parcial: "border-amber-200 bg-amber-50 text-amber-800",
  sem_texto: "border-slate-200 bg-slate-50 text-slate-600",
  erro: "border-rose-200 bg-rose-50 text-rose-800",
  omitido: "border-slate-200 bg-slate-50 text-slate-600",
};

function ehErro(resultado: ResultadoIA | ResultadoIAErro | null): resultado is ResultadoIAErro {
  return Boolean(resultado && typeof resultado === "object" && "erro" in resultado);
}

function ehResultado(resultado: ResultadoIA | ResultadoIAErro | null): resultado is ResultadoIA {
  return Boolean(resultado && typeof resultado === "object" && "veredito" in resultado);
}

function MensagemErro({ texto }: { texto: string }) {
  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
      {texto}
    </div>
  );
}

function ListaComCitacoes({ titulo, itens }: { titulo: string; itens: string[] }) {
  if (itens.length === 0) return null;
  return (
    <div>
      <h4 className="text-sm font-bold text-navy-900">{titulo}</h4>
      <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-slate-700">
        {itens.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

function Resultado({ analise }: { analise: AnaliseExibida }) {
  const r = analise.resultado;
  if (!ehResultado(r)) return null;
  const estilo = ESTILO_VEREDITO[r.veredito] ?? ESTILO_VEREDITO["Dados insuficientes"];
  return (
    <article className="mt-5 space-y-6">
      <div className={`rounded-2xl border p-5 ${estilo.caixa}`}>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-bold uppercase tracking-[0.08em] text-slate-600">
            VALE A PENA PARTICIPAR?
          </span>
          <span className={`inline-flex items-center rounded-full px-3 py-1 text-sm font-extrabold ${estilo.selo}`}>
            {r.veredito}
          </span>
        </div>
        <p className="mt-3 text-sm font-medium leading-relaxed text-navy-950">{r.justificativa_veredito}</p>
      </div>

      <dl className="grid gap-5 sm:grid-cols-2">
        {CAMPOS_RESPOSTA_IA.map(({ chave, rotulo }) => (
          <div key={chave} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <dt className="text-xs font-bold uppercase tracking-[0.06em] text-slate-500">{rotulo}</dt>
            <dd className="mt-1 whitespace-pre-line text-sm leading-relaxed text-navy-900">
              {String(r[chave] ?? "")}
            </dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-5 sm:grid-cols-2">
        <ListaComCitacoes titulo="Pontos fortes" itens={r.pontos_fortes} />
        <ListaComCitacoes titulo="Riscos e pontos de atenção" itens={r.riscos} />
        <ListaComCitacoes titulo="Exigências" itens={r.exigencias} />
      </div>

      {r.citacoes.length > 0 ? (
        <div>
          <h4 className="text-sm font-bold text-navy-900">Citações ({r.citacoes.length})</h4>
          <div className="mt-2 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-[0.06em] text-slate-500">
                <tr>
                  <th className="px-3 py-2">Arquivo</th>
                  <th className="whitespace-nowrap px-3 py-2">Página</th>
                  <th className="px-3 py-2">Seção</th>
                  <th className="px-3 py-2">Trecho</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-navy-900">
                {r.citacoes.map((c, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2 align-top text-xs font-semibold">{c.arquivo}</td>
                    <td className="whitespace-nowrap px-3 py-2 align-top tabular-nums">{c.pagina}</td>
                    <td className="px-3 py-2 align-top text-xs text-slate-600">{c.secao}</td>
                    <td className="px-3 py-2 align-top text-xs italic text-slate-700">“{c.trecho}”</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <p className="text-sm text-slate-600">O modelo não devolveu citações nesta análise.</p>
      )}

      <div>
        <h4 className="text-sm font-bold text-navy-900">Documentos considerados</h4>
        {r.texto_truncado ? (
          <p className="mt-1 text-xs font-semibold text-amber-800">
            O texto passou do limite da análise: parte dos documentos foi incluída em parte ou omitida (veja abaixo).
          </p>
        ) : null}
        <ul className="mt-2 space-y-1.5">
          {r.arquivos.map((a, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2 text-sm">
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${
                  ESTILO_STATUS_ARQUIVO[a.status] ?? ESTILO_STATUS_ARQUIVO.sem_texto
                }`}
              >
                {ROTULOS_STATUS_ARQUIVO_IA[a.status] ?? a.status}
              </span>
              <span className="font-medium text-navy-900">{a.nome}</span>
              <span className="text-xs text-slate-500">
                {a.categoria}
                {a.paginasIncluidas > 0 ? ` · ${a.paginasIncluidas} de ${a.paginas} pág. · ${a.caracteres.toLocaleString("pt-BR")} caracteres` : ""}
                {a.observacao ? ` · ${a.observacao}` : ""}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <p className="text-xs text-slate-500">
        Análise gerada em {formatarDataHora(r.gerado_em)} pelo modelo {r.modelo}
        {analise.tokens ? ` · ${analise.tokens} tokens` : ""}. Feita sob demanda na camada gratuita do Google Gemini;
        confira as citações antes de decidir.
      </p>
    </article>
  );
}

export function AnaliseIA({
  oportunidadeId,
  configurada,
  analiseConcluida,
  ultimoErro,
}: {
  oportunidadeId: string;
  configurada: boolean;
  analiseConcluida: AnaliseExibida | null;
  ultimoErro: AnaliseExibida | null;
}) {
  const router = useRouter();
  const [confirmado, setConfirmado] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const erroServidor =
    ultimoErro && ehErro(ultimoErro.resultado) ? ultimoErro.resultado.erro : null;

  async function analisar() {
    if (!confirmado || carregando) return;
    if (!configurada) {
      setErro("A IA documental não está configurada: falta a variável GEMINI_API_KEY no servidor.");
      return;
    }
    setCarregando(true);
    setErro(null);
    try {
      const resposta = await fetch(`/api/oportunidades/${oportunidadeId}/analisar-ia`, { method: "POST" });
      let dados: { ok?: boolean; erro?: string } = {};
      try {
        dados = (await resposta.json()) as { ok?: boolean; erro?: string };
      } catch {
        dados = {};
      }
      if (!resposta.ok || !dados.ok) {
        setErro(dados.erro ?? `Não foi possível concluir a análise (HTTP ${resposta.status}).`);
        return;
      }
      setConfirmado(false);
      router.refresh();
    } catch {
      setErro("Falha de rede ao pedir a análise. Verifique a conexão e tente de novo.");
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div>
      <h2 className="text-lg font-extrabold tracking-tight text-navy-900">IA documental (sob demanda)</h2>
      <p className="mt-2 max-w-3xl text-sm text-slate-600">
        A IA lê os documentos disponíveis desta oportunidade e responde “VALE A PENA PARTICIPAR?”, com citações de
        arquivo e página. Ela só roda quando você clica e confirma. Usa a camada gratuita do Google Gemini (custo zero);
        nenhuma análise roda sozinha.
      </p>

      {!configurada ? (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">IA não configurada neste servidor.</p>
          <p className="mt-1">
            Para ativar, defina a variável <code className="font-mono">GEMINI_API_KEY</code> (chave gratuita do Google
            AI Studio) no arquivo <code className="font-mono">.env.local</code> ou nas variáveis do servidor. O botão
            continua visível e explica o que falta.
          </p>
        </div>
      ) : null}

      <div className="mt-4 space-y-3">
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={confirmado}
            onChange={(e) => setConfirmado(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300"
          />
          <span>
            Confirmo que quero analisar com a IA. Entendo que a chamada usa a camada gratuita do Gemini (custo zero, sem
            serviço pago) e que o conteúdo dos documentos públicos será enviado ao provedor.
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={analisar}
            disabled={!confirmado || carregando}
            className="rounded-full bg-petrol-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-petrol-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {carregando ? "Analisando documentos…" : analiseConcluida ? "Analisar com IA de novo" : "Analisar com IA"}
          </button>
          {carregando ? (
            <span className="text-xs text-slate-500">Isso pode levar até um minuto. Não feche a página.</span>
          ) : null}
        </div>
        {erro ? <MensagemErro texto={erro} /> : null}
        {!erro && erroServidor ? (
          <MensagemErro texto={`A última tentativa falhou: ${erroServidor}`} />
        ) : null}
      </div>

      {analiseConcluida ? (
        <Resultado analise={analiseConcluida} />
      ) : (
        <p className="mt-4 text-sm text-slate-600">Nenhuma análise de IA concluída para esta oportunidade ainda.</p>
      )}
    </div>
  );
}
