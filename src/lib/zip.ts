// Gerador de ZIP em fluxo (sem gravar todos os arquivos em memória/disco).
// Usa zlib.createDeflateRaw e data descriptors (flags 0x08) para começar a enviar
// os bytes antes de conhecer o tamanho de cada arquivo. Limite de 4 GB por arquivo.
import { createDeflateRaw } from "node:zlib";
import { Readable, Transform } from "node:stream";
import type { ReadableStream as FluxoNode } from "node:stream/web";

export type EntradaZip = {
  // Retorna null para pular a entrada (ex.: arquivo que não pôde ser obtido).
  abrir: () => Promise<{ caminho: string; conteudo: ReadableStream<Uint8Array> | null } | null>;
};

type RegistroCentral = {
  nome: Uint8Array;
  crc: number;
  comprimido: number;
  original: number;
  offset: number;
  hora: number;
  data: number;
  flags: number;
};

const ASSINATURA_LOCAL = 0x04034b50;
const ASSINATURA_DESCRITOR = 0x08074b50;
const ASSINATURA_CENTRAL = 0x02014b50;
const ASSINATURA_FIM = 0x06054b50;
const FLAGS_UTF8_DESCRITOR = 0x0808; // bit 11 (UTF-8) + bit 3 (data descriptor)
const LIMITE_32 = 0xffffffff;

let tabelaCrc: Uint32Array | null = null;

function obterTabelaCrc(): Uint32Array {
  if (tabelaCrc) return tabelaCrc;
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  tabelaCrc = t;
  return t;
}

export function crc32Atualizar(crc: number, dados: Uint8Array): number {
  const t = obterTabelaCrc();
  let c = (crc ^ 0xffffffff) >>> 0;
  for (let i = 0; i < dados.length; i++) c = t[(c ^ dados[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(d: Date): { hora: number; data: number } {
  const ano = Math.max(1980, Math.min(2107, d.getFullYear()));
  return {
    hora: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    data: ((ano - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

function cabecalhoLocal(nome: Uint8Array, hora: number, data: number): Uint8Array {
  const buf = new Uint8Array(30 + nome.length);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, ASSINATURA_LOCAL, true);
  dv.setUint16(4, 20, true);
  dv.setUint16(6, FLAGS_UTF8_DESCRITOR, true);
  dv.setUint16(8, 8, true); // deflate
  dv.setUint16(10, hora, true);
  dv.setUint16(12, data, true);
  dv.setUint32(14, 0, true);
  dv.setUint32(18, 0, true);
  dv.setUint32(22, 0, true);
  dv.setUint16(26, nome.length, true);
  dv.setUint16(28, 0, true);
  buf.set(nome, 30);
  return buf;
}

function descritorDados(crc: number, comprimido: number, original: number): Uint8Array {
  const buf = new Uint8Array(16);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, ASSINATURA_DESCRITOR, true);
  dv.setUint32(4, crc, true);
  dv.setUint32(8, comprimido, true);
  dv.setUint32(12, original, true);
  return buf;
}

function registroCentral(r: RegistroCentral): Uint8Array {
  const buf = new Uint8Array(46 + r.nome.length);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, ASSINATURA_CENTRAL, true);
  dv.setUint16(4, 20, true); // versão que criou
  dv.setUint16(6, 20, true); // versão necessária
  dv.setUint16(8, r.flags, true);
  dv.setUint16(10, 8, true); // deflate
  dv.setUint16(12, r.hora, true);
  dv.setUint16(14, r.data, true);
  dv.setUint32(16, r.crc, true);
  dv.setUint32(20, r.comprimido, true);
  dv.setUint32(24, r.original, true);
  dv.setUint16(28, r.nome.length, true);
  dv.setUint16(30, 0, true);
  dv.setUint16(32, 0, true);
  dv.setUint16(34, 0, true);
  dv.setUint16(36, 0, true);
  dv.setUint32(38, 0, true);
  dv.setUint32(42, r.offset, true);
  buf.set(r.nome, 46);
  return buf;
}

function fimDoZip(quantidade: number, tamanhoCentral: number, offsetCentral: number): Uint8Array {
  const buf = new Uint8Array(22);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, ASSINATURA_FIM, true);
  dv.setUint16(4, 0, true);
  dv.setUint16(6, 0, true);
  dv.setUint16(8, quantidade, true);
  dv.setUint16(10, quantidade, true);
  dv.setUint32(12, tamanhoCentral, true);
  dv.setUint32(16, offsetCentral, true);
  dv.setUint16(20, 0, true);
  return buf;
}

export function gerarZip(entradas: EntradaZip[]): ReadableStream<Uint8Array> {
  let controlador: ReadableStreamDefaultController<Uint8Array> | null = null;
  let liberar: (() => void) | null = null;
  let cancelado = false;

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controlador = c;
    },
    pull() {
      liberar?.();
      liberar = null;
    },
    cancel() {
      cancelado = true;
      liberar?.();
      liberar = null;
    },
  });

  async function escrever(bytes: Uint8Array): Promise<void> {
    if (cancelado) throw new Error("Download cancelado.");
    const c = controlador!;
    if (c.desiredSize !== null && c.desiredSize <= 0) {
      await new Promise<void>((resolve) => {
        liberar = resolve;
      });
      if (cancelado) throw new Error("Download cancelado.");
    }
    c.enqueue(bytes);
  }

  async function produzir(): Promise<void> {
    const centrais: RegistroCentral[] = [];
    let offset = 0;
    try {
      for (const entrada of entradas) {
        if (cancelado) return;
        let aberto: { caminho: string; conteudo: ReadableStream<Uint8Array> | null } | null = null;
        try {
          aberto = await entrada.abrir();
        } catch {
          aberto = null;
        }
        if (!aberto || !aberto.conteudo) continue;

        const horaData = dosDateTime(new Date());
        const nome = new TextEncoder().encode(aberto.caminho);
        const cabecalho = cabecalhoLocal(nome, horaData.hora, horaData.data);
        const inicioCabecalho = offset;
        await escrever(cabecalho);
        offset = inicioCabecalho + cabecalho.length;

        let crc = 0;
        let original = 0;
        let comprimido = 0;

        const deflate = createDeflateRaw({ level: 6 });
        const leitura = Readable.fromWeb(aberto.conteudo as unknown as FluxoNode<Uint8Array>);
        const contador = new Transform({
          transform(pedaco: Buffer, _codificacao, proximo) {
            crc = crc32Atualizar(crc, pedaco);
            original += pedaco.length;
            proximo(null, pedaco);
          },
        });
        leitura.on("error", (erro) => contador.destroy(erro));
        contador.on("error", (erro) => deflate.destroy(erro));
        leitura.pipe(contador).pipe(deflate);

        for await (const pedaco of deflate) {
          const b = pedaco as Uint8Array;
          comprimido += b.length;
          if (comprimido > LIMITE_32 || original > LIMITE_32) {
            throw new Error("Arquivo grande demais para o ZIP (limite de 4 GB).");
          }
          await escrever(b);
        }

        const descritor = descritorDados(crc, comprimido, original);
        await escrever(descritor);
        offset += comprimido + descritor.length;

        centrais.push({
          nome,
          crc,
          comprimido,
          original,
          offset: inicioCabecalho,
          hora: horaData.hora,
          data: horaData.data,
          flags: FLAGS_UTF8_DESCRITOR,
        });
      }

      const inicioCentral = offset;
      let tamanhoCentral = 0;
      for (const registro of centrais) {
        const bytes = registroCentral(registro);
        await escrever(bytes);
        tamanhoCentral += bytes.length;
      }
      await escrever(fimDoZip(centrais.length, tamanhoCentral, inicioCentral));
      if (!cancelado) controlador!.close();
    } catch (erro) {
      if (!cancelado) controlador!.error(erro);
    }
  }

  void produzir();
  return stream;
}
