// Carrega variáveis do .env.local (quando existir) sem sobrescrever as já definidas no ambiente.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export function carregarEnvLocal(): void {
  const arquivo = path.join(process.cwd(), ".env.local");
  if (!existsSync(arquivo)) return;

  for (const linha of readFileSync(arquivo, "utf8").split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    if (process.env[m[1]] !== undefined) continue;
    let valor = m[2].trim();
    if (
      (valor.startsWith('"') && valor.endsWith('"')) ||
      (valor.startsWith("'") && valor.endsWith("'"))
    ) {
      valor = valor.slice(1, -1);
    }
    process.env[m[1]] = valor;
  }
}

export function numeroEnv(nome: string, padrao: number): number {
  const bruto = process.env[nome];
  if (!bruto) return padrao;
  const n = Number(bruto);
  return Number.isFinite(n) && n > 0 ? n : padrao;
}
