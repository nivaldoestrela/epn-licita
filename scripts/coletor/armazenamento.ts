// Cópia opcional dos documentos prioritários para o Supabase Storage (1 GB grátis).
// O binário só é copiado quando a categoria é prioritária e ainda cabe no limite
// configurado (PNCP_STORAGE_LIMITE_MB). O status vira "baixado" somente depois que
// a cópia local existe; se o Storage lotar ou falhar, o documento segue como "novo"
// e continua disponível pela URL oficial.
import type { ClienteBanco } from "./banco.ts";
import {
  BUCKET_DOCUMENTOS,
  CATEGORIAS_PRIORITARIAS,
  caminhoStorage,
  extensaoPorConteudo,
  espiarInicio,
  type CategoriaDocumento,
} from "../../src/lib/documentos.ts";

export type DocumentoCopiavel = {
  id: string;
  sequencial_documento: number;
  titulo: string | null;
  tipo_documento_nome: string | null;
  categoria: CategoriaDocumento;
  url_oficial: string | null;
};

const LIMITE_ARQUIVO_BYTES = 80 * 1024 * 1024; // um único arquivo maior que isso não é copiado
const RESERVA_TEMPO_MS = 90_000; // para de copiar antes do fim do orçamento da execução

export class CopiaDocumentos {
  private usadoBytes: number | null = null;
  private desativada = false;
  private avisouLimite = false;
  copiados = 0;
  private readonly banco: ClienteBanco;
  private readonly orcamentoFim: number;
  private readonly limiteBytes: number;
  private readonly log: (linha: string) => void;

  constructor(
    banco: ClienteBanco,
    orcamentoFim: number,
    limiteBytes: number,
    log: (linha: string) => void = () => {},
  ) {
    this.banco = banco;
    this.orcamentoFim = orcamentoFim;
    this.limiteBytes = limiteBytes;
    this.log = log;
  }

  private async carregarUsado(): Promise<number> {
    if (this.usadoBytes !== null) return this.usadoBytes;
    let total = 0;
    const TAMANHO = 1000;
    for (let inicio = 0; ; inicio += TAMANHO) {
      const r = await this.banco
        .from("documents")
        .select("tamanho_bytes")
        .not("storage_path", "is", null)
        .order("id", { ascending: true })
        .range(inicio, inicio + TAMANHO - 1);
      if (r.error) throw new Error(`somar documentos no Storage: ${r.error.message}`);
      const linhas = (r.data ?? []) as Array<{ tamanho_bytes: number | null }>;
      for (const linha of linhas) total += Number(linha.tamanho_bytes ?? 0);
      if (linhas.length < TAMANHO) break;
    }
    this.usadoBytes = total;
    return total;
  }

  async copiar(oportunidadeId: string, docs: DocumentoCopiavel[]): Promise<number> {
    if (this.desativada) return 0;
    let copiadosAgora = 0;

    for (const doc of docs) {
      if (!doc.url_oficial) continue;
      if (!CATEGORIAS_PRIORITARIAS.includes(doc.categoria)) continue;
      if (Date.now() > this.orcamentoFim - RESERVA_TEMPO_MS) break;

      let usado: number;
      try {
        usado = await this.carregarUsado();
      } catch (erro) {
        console.error(`[storage] ${erro instanceof Error ? erro.message : String(erro)}`);
        this.desativada = true;
        break;
      }

      try {
        const resposta = await fetch(doc.url_oficial, {
          headers: { accept: "*/*" },
          signal: AbortSignal.timeout(60_000),
        });
        if (!resposta.ok || !resposta.body) {
          await resposta.body?.cancel().catch(() => undefined);
          continue;
        }
        const contentType = resposta.headers.get("content-type") ?? "application/octet-stream";
        const declarado = Number(resposta.headers.get("content-length") ?? 0);
        if (declarado > LIMITE_ARQUIVO_BYTES || usado + (declarado > 0 ? declarado : 0) > this.limiteBytes) {
          await resposta.body.cancel().catch(() => undefined);
          continue;
        }

        const { inicio, stream } = await espiarInicio(resposta.body);
        const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
        if (bytes.length === 0 || bytes.length > LIMITE_ARQUIVO_BYTES) continue;

        if (usado + bytes.length > this.limiteBytes) {
          if (!this.avisouLimite) {
            this.log(
              `[storage] limite de ${Math.round(this.limiteBytes / (1024 * 1024))} MB atingido; documentos seguem sem cópia local (fonte oficial)`,
            );
            this.avisouLimite = true;
          }
          break;
        }

        const extensao = extensaoPorConteudo(inicio, contentType, `${doc.titulo ?? ""} ${doc.tipo_documento_nome ?? ""}`);
        const caminho = caminhoStorage(oportunidadeId, doc.sequencial_documento, extensao);
        const upload = await this.banco.storage.from(BUCKET_DOCUMENTOS).upload(caminho, new Blob([bytes]), {
          contentType,
          upsert: true,
        });
        if (upload.error) {
          const mensagem = upload.error.message ?? "";
          console.error(`[storage] falha ao copiar documento ${doc.sequencial_documento}: ${mensagem}`);
          if (/bucket/i.test(mensagem)) this.desativada = true;
          continue;
        }

        const atualizado = await this.banco
          .from("documents")
          .update({ status: "baixado", storage_path: caminho, tamanho_bytes: bytes.length })
          .eq("id", doc.id);
        if (atualizado.error) {
          console.error(`[storage] falha ao marcar documento ${doc.sequencial_documento}: ${atualizado.error.message}`);
          continue;
        }

        usado += bytes.length;
        this.usadoBytes = usado;
        this.copiados += 1;
        copiadosAgora += 1;
      } catch (erro) {
        console.error(`[storage] documento ${doc.sequencial_documento}: ${erro instanceof Error ? erro.message : String(erro)}`);
      }
    }

    return copiadosAgora;
  }
}
