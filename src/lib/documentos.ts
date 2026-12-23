// Regras de documentos (Fase 6): classificação por palavra-chave, nomes de arquivo,
// detecção de formato pelo conteúdo e estrutura de pastas do ZIP.
// Funções puras: usadas pelo coletor, pelas rotas de download e pelo painel.
//
// Estrutura no ZIP: LICITACOES/ANO/ORGAO/ANO-SEQUENCIAL/CATEGORIA/arquivo
// (ORGAO = razão social ou CNPJ; ANO-SEQUENCIAL é o número da contratação sanitizado).

export type CategoriaDocumento =
  | "Edital"
  | "TR"
  | "ETP"
  | "Projeto Básico/Executivo"
  | "Anexo"
  | "Planilha"
  | "Minuta"
  | "Modelo"
  | "Complementar"
  | "Retificação"
  | "Comunicado"
  | "Outro";

export type StatusDocumento = "novo" | "baixado" | "substituido" | "indisponivel";

export const BUCKET_DOCUMENTOS = "documentos";

export const ROTULOS_STATUS_DOCUMENTO: Record<StatusDocumento, string> = {
  novo: "Fonte oficial",
  baixado: "Cópia local",
  substituido: "Substituído",
  indisponivel: "Indisponível",
};

// Subpastas por categoria dentro de cada contratação.
const PASTAS_CATEGORIA: Record<CategoriaDocumento, string> = {
  Edital: "01_EDITAL",
  TR: "02_TR",
  ETP: "03_ETP",
  "Projeto Básico/Executivo": "04_PROJETO_BASICO_EXECUTIVO",
  Anexo: "05_ANEXOS",
  Planilha: "06_PLANILHA",
  Minuta: "07_MINUTA",
  Modelo: "08_MODELO",
  Complementar: "09_COMPLEMENTAR",
  Retificação: "10_RETIFICACAO",
  Comunicado: "11_COMUNICADO",
  Outro: "12_OUTRO",
};

export function pastaCategoria(categoria: string | null | undefined): string {
  return PASTAS_CATEGORIA[categoria as CategoriaDocumento] ?? PASTAS_CATEGORIA.Outro;
}

// Tipos que o coletor tenta copiar para o Storage grátis (quando couber no limite).
// O restante continua disponível pela URL oficial, sem cópia local.
export const CATEGORIAS_PRIORITARIAS: CategoriaDocumento[] = [
  "Edital",
  "TR",
  "ETP",
  "Projeto Básico/Executivo",
  "Anexo",
  "Planilha",
];

function normalizar(texto: string | null | undefined): string {
  return (texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

// Classificação por palavra-chave no tipo oficial + título (texto normalizado).
export function classificarDocumento(
  titulo: string | null | undefined,
  tipo: string | null | undefined,
): CategoriaDocumento {
  const texto = normalizar(`${tipo ?? ""} ${titulo ?? ""}`);
  if (!texto) return "Outro";

  if (/retifica|errata/.test(texto)) return "Retificação";
  if (/comunicado|esclarecimento|impugna|adjudica|homologa|resultado|aviso de/.test(texto)) return "Comunicado";
  if (/termo de referencia|\btr\b/.test(texto)) return "TR";
  if (/estudo tecnico|\betp\b/.test(texto)) return "ETP";
  if (/projeto basico|projeto executivo/.test(texto)) return "Projeto Básico/Executivo";
  if (/minuta|contrato|ata de registro|termo de adesao/.test(texto)) return "Minuta";
  if (/\bedital\b/.test(texto)) return "Edital";
  if (/planilha|orcamento|quantidad|custo|preco|composicao/.test(texto)) return "Planilha";
  if (/anexo|apendice/.test(texto)) return "Anexo";
  if (/modelo|declaracao|proposta|credenciamento/.test(texto)) return "Modelo";
  if (/complementar|informac/.test(texto)) return "Complementar";
  return "Outro";
}

// Nome seguro para arquivo/pasta: sem caracteres proibidos no Windows/Linux e sem espaços nas pontas.
export function sanitizarNome(texto: string | null | undefined, padrao = "SEM_NOME"): string {
  const limpo = (texto ?? "")
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^[\s.]+|[\s.]+$/g, "")
    .trim();
  return limpo.slice(0, 120).trim() || padrao;
}

export type DocumentoParaNome = {
  sequencial_documento: number;
  titulo?: string | null;
  tipo_documento_nome?: string | null;
};

// Extensão pelo conteúdo real do arquivo (o PNCP costuma responder application/octet-stream
// mesmo para PDF). Usa o tipo HTTP como apoio.
export function extensaoPorConteudo(
  inicio: Uint8Array,
  contentType?: string | null,
  dica?: string | null,
): string {
  const tipo = (contentType ?? "").toLowerCase().split(";")[0].trim();
  const b = inicio;
  const dicaNorm = normalizar(dica);

  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return ".pdf";
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) {
    if (tipo.includes("wordprocessingml")) return ".docx";
    if (tipo.includes("spreadsheetml")) return ".xlsx";
    if (tipo.includes("presentationml")) return ".pptx";
    return ".zip";
  }
  if (b.length >= 4 && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) {
    return /xls|excel|planilha/.test(dicaNorm) || tipo.includes("excel") || tipo.includes("spreadsheet")
      ? ".xls"
      : ".doc";
  }
  if (b.length >= 4 && b[0] === 0x7b && b[1] === 0x5c && b[2] === 0x72 && b[3] === 0x74) return ".rtf";
  if (b.length >= 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return ".png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ".jpg";
  if (b.length >= 4 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return ".gif";
  if (b.length >= 2 && b[0] === 0x3c && (b[1] === 0x21 || (b[1] === 0x68 && b[2] === 0x74))) return ".html";

  if (tipo === "application/pdf") return ".pdf";
  if (tipo === "image/png") return ".png";
  if (tipo === "image/jpeg") return ".jpg";
  if (tipo === "application/zip") return ".zip";
  if (tipo === "text/plain") return ".txt";
  if (tipo === "text/html") return ".html";
  if (tipo === "text/csv") return ".csv";
  return ".bin";
}

// Nome do arquivo para download: título oficial sanitizado + extensão detectada.
export function nomeDoArquivo(
  doc: DocumentoParaNome,
  inicio: Uint8Array,
  contentType?: string | null,
): string {
  const bruto = (doc.titulo || doc.tipo_documento_nome || `documento-${doc.sequencial_documento}`).trim();
  const extExistente = /\.([a-z]{2,4})$/i.exec(bruto)?.[0] ?? "";
  const base = sanitizarNome(extExistente ? bruto.slice(0, -extExistente.length) : bruto, `documento-${doc.sequencial_documento}`);
  const ext = extExistente || extensaoPorConteudo(inicio, contentType, `${doc.titulo ?? ""} ${doc.tipo_documento_nome ?? ""}`);
  const limiteBase = Math.max(1, 120 - ext.length);
  return `${base.slice(0, limiteBase).trim() || `documento-${doc.sequencial_documento}`}${ext}`;
}

// Tipo HTTP para a resposta: mantém o oficial quando é específico; senão usa a extensão.
export function tipoConteudoDoArquivo(nome: string, contentType?: string | null): string {
  const atual = (contentType ?? "").trim();
  if (atual && !atual.toLowerCase().startsWith("application/octet-stream")) return atual;
  const ext = nome.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] ?? "";
  const mapa: Record<string, string> = {
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".gif": "image/gif",
    ".zip": "application/zip",
    ".txt": "text/plain",
    ".csv": "text/csv",
    ".html": "text/html",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  };
  return mapa[ext] ?? atual ?? "application/octet-stream";
}

// Lê o primeiro bloco do fluxo para detectar o formato e devolve um fluxo novo com os bytes intactos.
export async function espiarInicio(
  stream: ReadableStream<Uint8Array>,
): Promise<{ inicio: Uint8Array; stream: ReadableStream<Uint8Array> }> {
  const leitor = stream.getReader();
  let primeiro: Uint8Array | undefined;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    if (value && value.length > 0) {
      primeiro = value;
      break;
    }
  }
  if (!primeiro) {
    leitor.releaseLock();
    return { inicio: new Uint8Array(0), stream };
  }
  const bloco = primeiro;
  const inicio = bloco.subarray(0, Math.min(24, bloco.length));
  const novo = new ReadableStream<Uint8Array>({
    start(controlador) {
      controlador.enqueue(bloco);
    },
    async pull(controlador) {
      try {
        const { done, value } = await leitor.read();
        if (done) controlador.close();
        else if (value) controlador.enqueue(value);
      } catch (erro) {
        controlador.error(erro);
      }
    },
    async cancel(motivo) {
      await leitor.cancel(motivo);
    },
  });
  return { inicio, stream: novo };
}

export type OportunidadeParaZip = {
  ano_compra: number | null;
  sequencial_compra: number | null;
  orgao_cnpj: string | null;
  orgao_nome?: string | null;
};

// Pasta da contratação: LICITACOES/ANO/ORGAO/ANO-SEQUENCIAL.
export function pastaOportunidade(op: OportunidadeParaZip): string {
  const ano = op.ano_compra ? String(op.ano_compra) : "SEM_ANO";
  const sequencial = op.sequencial_compra ? String(op.sequencial_compra) : "SEM_NUMERO";
  const orgao = sanitizarNome(op.orgao_nome || op.orgao_cnpj || "ORGAO_NAO_INFORMADO", "ORGAO");
  return `LICITACOES/${ano}/${orgao}/${ano}-${sequencial}`;
}

export function caminhoNoZip(op: OportunidadeParaZip, categoria: string | null | undefined, nomeArquivo: string): string {
  return `${pastaOportunidade(op)}/${pastaCategoria(categoria)}/${nomeArquivo}`;
}

// Garante caminhos únicos dentro do ZIP: arquivos com o mesmo nome recebem sufixo -2, -3...
export function nomeUnico(caminho: string, usados: Set<string>): string {
  if (!usados.has(caminho)) {
    usados.add(caminho);
    return caminho;
  }
  const barra = caminho.lastIndexOf("/");
  const pasta = caminho.slice(0, barra + 1);
  const nome = caminho.slice(barra + 1);
  const ponto = nome.lastIndexOf(".");
  const base = ponto > 0 ? nome.slice(0, ponto) : nome;
  const ext = ponto > 0 ? nome.slice(ponto) : "";
  for (let n = 2; ; n++) {
    const tentativa = `${pasta}${base}-${n}${ext}`;
    if (!usados.has(tentativa)) {
      usados.add(tentativa);
      return tentativa;
    }
  }
}

// Caminho do binário no bucket privado "documentos" do Supabase Storage.
export function caminhoStorage(opportunityId: string, sequencial: number, extensao: string): string {
  return `${opportunityId}/${sequencial}${extensao}`;
}
