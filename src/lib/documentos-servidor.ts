// Abertura de documentos oficiais (cópia local no Storage ou fonte oficial do PNCP).
// Usado somente no servidor, pelas rotas de download individual e de ZIP.
import { criarClienteServico } from "./matches.ts";
import {
  BUCKET_DOCUMENTOS,
  espiarInicio,
  nomeDoArquivo,
  tipoConteudoDoArquivo,
} from "./documentos.ts";

export type DocumentoArmazenado = {
  sequencial_documento: number;
  titulo: string | null;
  tipo_documento_nome: string | null;
  url_oficial: string | null;
  storage_path: string | null;
};

export type DocumentoAberto = {
  nome: string;
  contentType: string;
  stream: ReadableStream<Uint8Array>;
};

const TEMPO_LIMITE_MS = 120_000;

async function abrirFluxo(doc: DocumentoArmazenado): Promise<{ stream: ReadableStream<Uint8Array>; contentType: string } | null> {
  // 1) Cópia local no Storage (quando existe).
  if (doc.storage_path) {
    const servico = criarClienteServico();
    if (servico) {
      try {
        const { data, error } = await servico.storage.from(BUCKET_DOCUMENTOS).download(doc.storage_path);
        if (!error && data) {
          return { stream: data.stream(), contentType: data.type || "application/octet-stream" };
        }
      } catch {
        // Sem cópia local acessível: segue para a fonte oficial.
      }
    }
  }

  // 2) Fonte oficial do PNCP (URL guardada no banco).
  if (!doc.url_oficial) return null;
  try {
    const resposta = await fetch(doc.url_oficial, {
      headers: { accept: "*/*" },
      cache: "no-store",
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
    });
    if (!resposta.ok || !resposta.body) {
      await resposta.body?.cancel().catch(() => undefined);
      return null;
    }
    return {
      stream: resposta.body,
      contentType: resposta.headers.get("content-type") ?? "application/octet-stream",
    };
  } catch {
    return null;
  }
}

// Abre o documento e devolve o nome correto do arquivo (título + extensão detectada).
export async function abrirComNome(doc: DocumentoArmazenado): Promise<DocumentoAberto | null> {
  const fluxo = await abrirFluxo(doc);
  if (!fluxo) return null;
  try {
    const { inicio, stream } = await espiarInicio(fluxo.stream);
    const nome = nomeDoArquivo(doc, inicio, fluxo.contentType);
    return { nome, contentType: tipoConteudoDoArquivo(nome, fluxo.contentType), stream };
  } catch {
    await fluxo.stream.cancel().catch(() => undefined);
    return null;
  }
}

// Cabeçalho Content-Disposition com nome em UTF-8 e fallback ASCII.
export function cabecalhoAnexo(nome: string): string {
  const ascii = nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nome)}`;
}
