// Gerador mínimo de planilha .xlsx (Office Open XML) sem dependências externas.
// Usa o ZIP em fluxo de src/lib/zip.ts e grava as células como texto embutido (inlineStr).
import { gerarZip, type EntradaZip } from "./zip.ts";

type ValorCelula = string | number | null | undefined;

function escaparXml(texto: string): string {
  return texto
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function coluna(indice: number): string {
  let n = indice + 1;
  let nome = "";
  while (n > 0) {
    const resto = (n - 1) % 26;
    nome = String.fromCharCode(65 + resto) + nome;
    n = Math.floor((n - 1) / 26);
  }
  return nome;
}

function celula(referencia: string, valor: ValorCelula): string {
  if (valor === null || valor === undefined || valor === "") return `<c r="${referencia}"/>`;
  if (typeof valor === "number" && Number.isFinite(valor)) {
    return `<c r="${referencia}"><v>${valor}</v></c>`;
  }
  return `<c r="${referencia}" t="inlineStr"><is><t xml:space="preserve">${escaparXml(String(valor))}</t></is></c>`;
}

function montarPlanilha(cabecalhos: string[], linhas: ValorCelula[][]): string {
  const todas = [cabecalhos, ...linhas];
  const partes: string[] = [];
  todas.forEach((linha, i) => {
    const numeroLinha = i + 1;
    const celulas = linha
      .map((valor, j) => celula(`${coluna(j)}${numeroLinha}`, valor))
      .join("");
    partes.push(`<row r="${numeroLinha}">${celulas}</row>`);
  });
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetData>${partes.join("")}</sheetData>` +
    `</worksheet>`
  );
}

function nomeAba(nome: string): string {
  return (nome || "Planilha").replace(/[\[\]:*?/\\]/g, " ").slice(0, 31) || "Planilha";
}

export async function gerarXlsx(opcoes: {
  nomePlanilha: string;
  cabecalhos: string[];
  linhas: ValorCelula[][];
}): Promise<Uint8Array> {
  const aba = escaparXml(nomeAba(opcoes.nomePlanilha));
  const arquivos: Array<{ caminho: string; texto: string }> = [
    {
      caminho: "[Content_Types].xml",
      texto:
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
        `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
        `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
        `</Types>`,
    },
    {
      caminho: "_rels/.rels",
      texto:
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
        `</Relationships>`,
    },
    {
      caminho: "xl/workbook.xml",
      texto:
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
        `<sheets><sheet name="${aba}" sheetId="1" r:id="rId1"/></sheets>` +
        `</workbook>`,
    },
    {
      caminho: "xl/_rels/workbook.xml.rels",
      texto:
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
        `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        `</Relationships>`,
    },
    {
      caminho: "xl/styles.xml",
      texto:
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
        `<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>` +
        `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
        `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
        `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
        `<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>` +
        `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
        `</styleSheet>`,
    },
    { caminho: "xl/worksheets/sheet1.xml", texto: montarPlanilha(opcoes.cabecalhos, opcoes.linhas) },
  ];

  const entradas: EntradaZip[] = arquivos.map((arquivo) => ({
    abrir: async () => ({
      caminho: arquivo.caminho,
      conteudo: new Response(arquivo.texto).body,
    }),
  }));

  const buffer = await new Response(gerarZip(entradas)).arrayBuffer();
  return new Uint8Array(buffer);
}
