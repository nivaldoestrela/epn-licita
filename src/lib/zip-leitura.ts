// Leitor mínimo de arquivos ZIP em memória (usado para ler DOCX, XLSX, ODT e ODS).
// Lê o diretório central e descomprime com zlib (métodos "armazenado" e "deflate").
import { inflateRawSync } from "node:zlib";

const LIMITE_ENTRADA_BYTES = 40 * 1024 * 1024;

export function lerZip(dados: Uint8Array): Map<string, Uint8Array> {
  const dv = new DataView(dados.buffer, dados.byteOffset, dados.byteLength);

  // Localiza o registro de fim do diretório central (EOCD), lendo do fim para o início.
  let eocd = -1;
  const inicioBusca = Math.max(0, dados.length - 65_557);
  for (let i = dados.length - 22; i >= inicioBusca; i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Arquivo ZIP inválido (fim do diretório não encontrado).");

  const total = dv.getUint16(eocd + 10, true);
  let off = dv.getUint32(eocd + 16, true);
  const mapa = new Map<string, Uint8Array>();
  const decodificador = new TextDecoder("utf-8");

  for (let n = 0; n < total; n++) {
    if (off + 46 > dados.length || dv.getUint32(off, true) !== 0x02014b50) {
      throw new Error("Arquivo ZIP inválido (entrada do diretório central).");
    }
    const metodo = dv.getUint16(off + 10, true);
    const tamanhoComprimido = dv.getUint32(off + 20, true);
    const tamanhoDescomprimido = dv.getUint32(off + 24, true);
    const nomeLen = dv.getUint16(off + 28, true);
    const extraLen = dv.getUint16(off + 30, true);
    const comentarioLen = dv.getUint16(off + 32, true);
    const localOff = dv.getUint32(off + 42, true);
    const nome = decodificador.decode(dados.subarray(off + 46, off + 46 + nomeLen));
    off += 46 + nomeLen + extraLen + comentarioLen;

    if (nome.endsWith("/")) continue;
    if (tamanhoDescomprimido > LIMITE_ENTRADA_BYTES) continue;
    if (localOff + 30 > dados.length || dv.getUint32(localOff, true) !== 0x04034b50) {
      throw new Error("Arquivo ZIP inválido (cabeçalho local).");
    }
    const nomeLocal = dv.getUint16(localOff + 26, true);
    const extraLocal = dv.getUint16(localOff + 28, true);
    const inicio = localOff + 30 + nomeLocal + extraLocal;
    if (inicio + tamanhoComprimido > dados.length) continue;
    const comprimido = dados.subarray(inicio, inicio + tamanhoComprimido);

    if (metodo === 0) {
      mapa.set(nome, comprimido);
    } else if (metodo === 8) {
      try {
        mapa.set(nome, new Uint8Array(inflateRawSync(comprimido)));
      } catch {
        // Entrada corrompida: ignora e segue.
      }
    }
  }
  return mapa;
}

export function lerTextoZip(mapa: Map<string, Uint8Array>, nome: string): string | null {
  const entrada = mapa.get(nome);
  if (!entrada) return null;
  const texto = new TextDecoder("utf-8").decode(entrada);
  return texto;
}
