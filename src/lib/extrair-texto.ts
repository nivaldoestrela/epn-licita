// Extração local de texto de documentos (Fase 8), com número de página.
// PDF: unpdf (PDF.js no servidor). DOCX/XLSX/ODT/ODS: leitura direta do ZIP.
// TXT/CSV/HTML: texto direto. Formatos não suportados são informados, nunca inventados.
import { extractText, getDocumentProxy } from "unpdf";
import { lerTextoZip, lerZip } from "./zip-leitura.ts";

export type PaginaExtraida = { numero: number; texto: string };
export type FormatoExtraido = "pdf" | "docx" | "xlsx" | "odt" | "ods" | "texto" | "html" | "desconhecido";

export type TextoExtraido = {
  formato: FormatoExtraido;
  paginas: PaginaExtraida[];
  totalPaginas: number;
  aviso?: string;
};

const LIMITE_CARACTERES_EXTRAIDOS = 1_500_000;

function decodificarTexto(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Muitos arquivos públicos usam Windows-1252/Latin-1.
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function decodificarEntidades(texto: string): string {
  return texto
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");
}

function limparTexto(texto: string): string {
  return texto
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function inicioDoArquivo(bytes: Uint8Array): string {
  return new TextDecoder("latin1").decode(bytes.subarray(0, 8));
}

function detectarFormato(bytes: Uint8Array, nome: string, contentType: string): FormatoExtraido {
  const assinatura = inicioDoArquivo(bytes);
  if (assinatura.startsWith("%PDF")) return "pdf";
  const nomeMin = nome.toLowerCase();
  const tipoMin = (contentType || "").toLowerCase();
  if (assinatura.startsWith("PK\u0003\u0004")) {
    let mapa: Map<string, Uint8Array>;
    try {
      mapa = lerZip(bytes);
    } catch {
      return "desconhecido";
    }
    if (mapa.has("word/document.xml")) return "docx";
    if (mapa.has("xl/workbook.xml")) return "xlsx";
    if (mapa.has("content.xml")) {
      if (mapa.has("mimetype")) {
        const mimetype = lerTextoZip(mapa, "mimetype") ?? "";
        if (mimetype.includes("opendocument.spreadsheet")) return "ods";
        if (mimetype.includes("opendocument.text")) return "odt";
      }
      const conteudo = lerTextoZip(mapa, "content.xml") ?? "";
      return conteudo.includes("urn:oasis:names:tc:opendocument:xmlns:table:1.0") ? "ods" : "odt";
    }
    return "desconhecido";
  }
  if (tipoMin.includes("html") || /\.x?html?$/.test(nomeMin)) return "html";
  if (tipoMin.startsWith("text/") || /\.(txt|csv|tsv|md|json|xml|rtf)$/.test(nomeMin)) return "texto";
  return "desconhecido";
}

async function extrairPdf(bytes: Uint8Array): Promise<TextoExtraido> {
  const pdf = await getDocumentProxy(bytes);
  const resultado = await extractText(pdf, { mergePages: false });
  const paginas = resultado.text.map((texto, i) => ({ numero: i + 1, texto: limparTexto(texto) }));
  const comTexto = paginas.filter((p) => p.texto.length > 0);
  return {
    formato: "pdf",
    paginas,
    totalPaginas: resultado.totalPages,
    aviso: comTexto.length === 0 ? "PDF sem texto extraível (pode ser digitalizado)." : undefined,
  };
}

function extrairDocx(bytes: Uint8Array): TextoExtraido {
  const mapa = lerZip(bytes);
  const xml = lerTextoZip(mapa, "word/document.xml") ?? "";
  const comEstrutura = xml
    .replace(/<w:tab\/>/g, "\t")
    .replace(/<w:br\/>/g, "\n")
    .replace(/<\/w:tc>/g, "\t")
    .replace(/<\/w:tr>/g, "\n")
    .replace(/<\/w:p>/g, "\n");
  const texto = limparTexto(decodificarEntidades(comEstrutura.replace(/<[^>]+>/g, "")));
  return {
    formato: "docx",
    paginas: texto ? [{ numero: 1, texto }] : [],
    totalPaginas: 1,
    aviso: texto ? "DOCX não tem paginação fixa; o texto foi citado como pág. 1." : "Documento sem texto.",
  };
}

function textoDeCelulasXlsx(xml: string, compartilhados: string[]): string {
  const linhas: string[] = [];
  const regexLinha = /<row[^>]*>([\s\S]*?)<\/row>/g;
  let m: RegExpExecArray | null;
  while ((m = regexLinha.exec(xml))) {
    const celulas: string[] = [];
    const regexCelula = /<c([^>]*)>([\s\S]*?)<\/c>|<c([^>]*)\/>/g;
    let c: RegExpExecArray | null;
    while ((c = regexCelula.exec(m[1]))) {
      const attrs = c[1] ?? c[3] ?? "";
      const corpo = c[2] ?? "";
      const tipo = /t="([^"]+)"/.exec(attrs)?.[1] ?? "";
      const valorXml = /<v>([\s\S]*?)<\/v>/.exec(corpo)?.[1] ?? "";
      const inline = Array.from(corpo.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g))
        .map((x) => x[1])
        .join("");
      let valor = "";
      if (tipo === "s") valor = compartilhados[Number(valorXml)] ?? "";
      else if (tipo === "inlineStr") valor = inline;
      else if (tipo === "b") valor = valorXml === "1" ? "VERDADEIRO" : "FALSO";
      else valor = valorXml;
      celulas.push(decodificarEntidades(valor).replace(/\s+/g, " ").trim());
    }
    const linha = celulas.join(" | ").replace(/(\s*\|\s*)+$/, "");
    if (linha.trim()) linhas.push(linha);
  }
  return linhas.join("\n");
}

function extrairXlsx(bytes: Uint8Array): TextoExtraido {
  const mapa = lerZip(bytes);
  const compartilhados: string[] = [];
  const xmlShared = lerTextoZip(mapa, "xl/sharedStrings.xml");
  if (xmlShared) {
    for (const si of xmlShared.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
      const texto = Array.from(si[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g))
        .map((x) => x[1])
        .join("");
      compartilhados.push(decodificarEntidades(texto));
    }
  }
  const abaPorNumero = new Map<number, string>();
  const xmlWorkbook = lerTextoZip(mapa, "xl/workbook.xml") ?? "";
  let pos = 0;
  for (const s of xmlWorkbook.matchAll(/<sheet\b[^>]*>/g)) {
    pos += 1;
    const nome = /name="([^"]*)"/.exec(s[0])?.[1] ?? `Aba ${pos}`;
    abaPorNumero.set(pos, decodificarEntidades(nome));
  }
  const partes: string[] = [];
  const nomes = Array.from(mapa.keys())
    .filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))
    .sort((a, b) => Number(/(\d+)\.xml$/.exec(a)?.[1]) - Number(/(\d+)\.xml$/.exec(b)?.[1]));
  for (const nome of nomes) {
    const numero = Number(/(\d+)\.xml$/.exec(nome)?.[1]);
    const xml = lerTextoZip(mapa, nome) ?? "";
    const texto = textoDeCelulasXlsx(xml, compartilhados);
    if (texto) partes.push(`### Planilha: ${abaPorNumero.get(numero) ?? `Aba ${numero}`}\n${texto}`);
  }
  const texto = limparTexto(partes.join("\n\n"));
  return {
    formato: "xlsx",
    paginas: texto ? [{ numero: 1, texto }] : [],
    totalPaginas: 1,
    aviso: texto ? "Planilha sem paginação fixa; o texto foi citado como pág. 1 e o nome da aba como seção." : "Planilha sem células preenchidas.",
  };
}

function extrairOdt(bytes: Uint8Array): TextoExtraido {
  const mapa = lerZip(bytes);
  const xml = lerTextoZip(mapa, "content.xml") ?? "";
  const comEstrutura = xml
    .replace(/<text:tab\/>/g, "\t")
    .replace(/<text:line-break\/>/g, "\n")
    .replace(/<\/(text:p|text:h|table:table-row)>/g, "\n")
    .replace(/<\/table:table-cell>/g, "\t");
  const texto = limparTexto(decodificarEntidades(comEstrutura.replace(/<[^>]+>/g, "")));
  return {
    formato: "odt",
    paginas: texto ? [{ numero: 1, texto }] : [],
    totalPaginas: 1,
    aviso: texto ? "ODT não tem paginação fixa; o texto foi citado como pág. 1." : "Documento sem texto.",
  };
}

function extrairOds(bytes: Uint8Array): TextoExtraido {
  const mapa = lerZip(bytes);
  const xml = lerTextoZip(mapa, "content.xml") ?? "";
  const blocos: string[] = [];
  const regexTabela = /<table:table(?=[\s>])([^>]*)>([\s\S]*?)<\/table:table>/g;
  let tabela: RegExpExecArray | null;
  let indiceTabela = 0;
  while ((tabela = regexTabela.exec(xml))) {
    indiceTabela += 1;
    const nomeAba = /table:name="([^"]*)"/.exec(tabela[1])?.[1] ?? `Planilha ${indiceTabela}`;
    const corpo = tabela[2]
      .replace(/<table:table-row\b[^>]*>/g, "\n")
      .replace(/<\/table:table-cell>/g, "\t")
      .replace(/<table:table-cell\b[^>]*\/>/g, "\t");
    const linhas = corpo
      .split("\n")
      .map((l) =>
        decodificarEntidades(l.replace(/<[^>]+>/g, ""))
          .split("\t")
          .map((v) => v.replace(/\s+/g, " ").trim())
          .join(" | ")
          .replace(/(\s*\|\s*)+$/, ""),
      )
      .filter((l) => l.trim());
    if (linhas.length > 0) blocos.push(`### Planilha: ${decodificarEntidades(nomeAba)}\n${linhas.join("\n")}`);
  }
  const texto = limparTexto(blocos.join("\n\n"));
  return {
    formato: "ods",
    paginas: texto ? [{ numero: 1, texto }] : [],
    totalPaginas: 1,
    aviso: texto ? "Planilha sem paginação fixa; o texto foi citado como pág. 1 e o nome da aba como seção." : "Planilha sem células preenchidas.",
  };
}

function extrairTextoSimples(bytes: Uint8Array, html: boolean): TextoExtraido {
  let texto = decodificarTexto(bytes);
  if (html) {
    texto = texto
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
      .replace(/<[^>]+>/g, " ");
    texto = decodificarEntidades(texto);
  }
  texto = limparTexto(texto);
  return {
    formato: html ? "html" : "texto",
    paginas: texto ? [{ numero: 1, texto }] : [],
    totalPaginas: 1,
  };
}

export async function extrairTextoDoArquivo(
  bytes: Uint8Array,
  nome: string,
  contentType: string,
): Promise<TextoExtraido> {
  const formato = detectarFormato(bytes, nome, contentType);
  let resultado: TextoExtraido;
  try {
    switch (formato) {
      case "pdf":
        resultado = await extrairPdf(bytes);
        break;
      case "docx":
        resultado = extrairDocx(bytes);
        break;
      case "xlsx":
        resultado = extrairXlsx(bytes);
        break;
      case "odt":
        resultado = extrairOdt(bytes);
        break;
      case "ods":
        resultado = extrairOds(bytes);
        break;
      case "html":
        resultado = extrairTextoSimples(bytes, true);
        break;
      case "texto":
        resultado = extrairTextoSimples(bytes, false);
        break;
      default:
        return {
          formato: "desconhecido",
          paginas: [],
          totalPaginas: 0,
          aviso: "Formato não suportado para extração de texto (ex.: DOC, XLS antigo, imagem ou ZIP).",
        };
    }
  } catch {
    return {
      formato,
      paginas: [],
      totalPaginas: 0,
      aviso: "Não foi possível ler o texto deste arquivo (arquivo protegido, corrompido ou digitalizado).",
    };
  }

  // Limite de segurança por arquivo, preservando páginas inteiras.
  const paginas: PaginaExtraida[] = [];
  let acumulado = 0;
  let truncado = false;
  for (const pagina of resultado.paginas) {
    if (acumulado + pagina.texto.length > LIMITE_CARACTERES_EXTRAIDOS) {
      truncado = true;
      break;
    }
    paginas.push(pagina);
    acumulado += pagina.texto.length;
  }
  return {
    ...resultado,
    paginas,
    aviso: truncado ? `${resultado.aviso ? `${resultado.aviso} ` : ""}Texto do arquivo truncado no limite de segurança.` : resultado.aviso,
  };
}
