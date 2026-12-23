import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import {
  ROTULOS_STATUS_DOCUMENTO,
  type CategoriaDocumento,
  type StatusDocumento,
} from "@/lib/documentos";

export const metadata: Metadata = {
  title: "Documentos",
  description: "Liste os documentos das oportunidades, classifique, baixe individualmente ou em ZIP.",
};

const POR_PAGINA = 20;

type DocumentoLista = {
  id: string;
  sequencial_documento: number;
  titulo: string | null;
  tipo_documento_nome: string | null;
  categoria: CategoriaDocumento;
  status: StatusDocumento;
  url_oficial: string | null;
};

type OportunidadeLista = {
  id: string;
  numero_controle_pncp: string;
  objeto_compra: string | null;
  orgao_cnpj: string | null;
  uf: string | null;
  municipio: string | null;
  ano_compra: number | null;
  sequencial_compra: number | null;
  documents: DocumentoLista[];
};

const ESTILO_STATUS: Record<StatusDocumento, string> = {
  novo: "border-sky-200 bg-sky-50 text-sky-800",
  baixado: "border-teal-200 bg-teal-50 text-teal-700",
  substituido: "border-slate-200 bg-slate-50 text-slate-600",
  indisponivel: "border-rose-200 bg-rose-50 text-rose-800",
};

export default async function DocumentosPage({
  searchParams,
}: {
  searchParams: Promise<{ pagina?: string }>;
}) {
  const { pagina } = await searchParams;
  const paginaAtual = Math.max(1, Number.parseInt(pagina ?? "1", 10) || 1);
  const supabase = await createClient();

  const de = (paginaAtual - 1) * POR_PAGINA;
  const { data, error, count } = await supabase
    .from("opportunities")
    .select(
      "id, numero_controle_pncp, objeto_compra, orgao_cnpj, uf, municipio, ano_compra, sequencial_compra, documents!inner(id, sequencial_documento, titulo, tipo_documento_nome, categoria, status, url_oficial)",
      { count: "exact" },
    )
    .in("documents.status", ["novo", "baixado"])
    .order("data_publicacao", { ascending: false, nullsFirst: false })
    .order("id", { ascending: true })
    .range(de, de + POR_PAGINA - 1);

  const oportunidades = (data ?? []) as unknown as OportunidadeLista[];
  const total = count ?? 0;
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));

  return (
    <div className="space-y-8">
      <div className="max-w-3xl">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-petrol-700">Acervo</p>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-navy-950 sm:text-3xl">
          Documentos
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Documentos das oportunidades já coletados do PNCP, classificados por tipo. Baixe um arquivo
          individual ou todos de uma vez em ZIP. Dentro do ZIP, as pastas seguem a estrutura{" "}
          <span className="font-mono text-xs">LICITACOES/ANO/ORGAO/NUMERO_DA_CONTRATACAO/CATEGORIA</span>.
        </p>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500">
          <li>
            <span className="font-semibold text-slate-700">Fonte oficial</span>: disponível na URL do PNCP, sem cópia local.
          </li>
          <li>
            <span className="font-semibold text-slate-700">Cópia local</span>: arquivo guardado no Storage do projeto.
          </li>
          <li>Documentos indisponíveis ou substituídos não entram no ZIP e não são entregues como atuais.</li>
        </ul>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          Não foi possível carregar os documentos agora. Recarregue a página em instantes.
        </p>
      ) : null}

      {!error && oportunidades.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Nenhum documento disponível ainda. A carga inicial do PNCP preenche os documentos aos poucos;
          acompanhe o andamento em{" "}
          <Link href="/atualizacoes" className="font-semibold text-petrol-700 underline underline-offset-4">
            Atualizações
          </Link>
          .
        </div>
      ) : null}

      {oportunidades.map((op) => {
        const documentos = [...(op.documents ?? [])].sort(
          (a, b) => a.sequencial_documento - b.sequencial_documento,
        );
        return (
          <section
            key={op.id}
            className="rounded-2xl border border-slate-200 bg-white shadow-[0_20px_50px_-35px_rgba(11,37,69,0.35)]"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 p-5 sm:p-6">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-[0.08em] text-slate-500">
                  {op.numero_controle_pncp}
                  {op.uf ? ` · ${op.uf}` : ""}
                  {op.municipio ? ` · ${op.municipio}` : ""}
                  {op.orgao_cnpj ? ` · CNPJ ${op.orgao_cnpj}` : ""}
                </p>
                <h2 className="mt-1 text-base font-bold leading-snug text-navy-900">
                  {op.objeto_compra ?? "Objeto não informado"}
                </h2>
              </div>
              <a
                href={`/api/oportunidades/${op.id}/documentos/zip`}
                className="inline-flex shrink-0 items-center rounded-full bg-petrol-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-petrol-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-petrol-600"
              >
                Baixar ZIP ({documentos.length})
              </a>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-[0.08em] text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 sm:px-6">Documento</th>
                    <th className="px-4 py-2.5">Categoria</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right sm:px-6">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-navy-900">
                  {documentos.map((doc) => (
                    <tr key={doc.id}>
                      <td className="px-4 py-3 sm:px-6">
                        <p className="font-semibold">{doc.titulo || doc.tipo_documento_nome || `Documento ${doc.sequencial_documento}`}</p>
                        {doc.tipo_documento_nome && doc.titulo && doc.tipo_documento_nome !== doc.titulo ? (
                          <p className="text-xs text-slate-500">{doc.tipo_documento_nome}</p>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">{doc.categoria}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${ESTILO_STATUS[doc.status] ?? ESTILO_STATUS.novo}`}
                        >
                          {ROTULOS_STATUS_DOCUMENTO[doc.status] ?? doc.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right sm:px-6">
                        <a
                          href={`/api/documentos/${doc.id}/download`}
                          className="font-semibold text-petrol-700 underline underline-offset-4 hover:text-petrol-800"
                        >
                          Baixar
                        </a>
                        {doc.url_oficial ? (
                          <>
                            <span className="mx-2 text-slate-300">·</span>
                            <a
                              href={doc.url_oficial}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-semibold text-slate-600 underline underline-offset-4 hover:text-navy-900"
                            >
                              Ver oficial
                            </a>
                          </>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}

      {total > POR_PAGINA ? (
        <nav aria-label="Paginação de documentos" className="flex items-center justify-between text-sm">
          <div>
            {paginaAtual > 1 ? (
              <Link
                href={`/documentos?pagina=${paginaAtual - 1}`}
                className="font-semibold text-petrol-700 underline underline-offset-4"
              >
                ← Página anterior
              </Link>
            ) : null}
          </div>
          <p className="text-slate-500">
            Página {paginaAtual} de {totalPaginas} · {total} oportunidade(s) com documentos
          </p>
          <div>
            {paginaAtual < totalPaginas ? (
              <Link
                href={`/documentos?pagina=${paginaAtual + 1}`}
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
