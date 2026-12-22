// Aplica os arquivos SQL de supabase/migrations em ordem, cada um em uma transação.
// Uso: SUPABASE_DB_URL="postgresql://postgres.<ref>:<senha>@<host>:5432/postgres" node scripts/aplicar-migracoes.mjs
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";

const url = process.env.SUPABASE_DB_URL;

if (!url) {
  console.error("Defina SUPABASE_DB_URL com a string de conexão do banco.");
  process.exit(1);
}

const dir = path.join(process.cwd(), "supabase", "migrations");
const arquivos = (await readdir(dir)).filter((nome) => nome.endsWith(".sql")).sort();

const client = new pg.Client({
  connectionString: url,
  ssl: { rejectUnauthorized: false },
});

await client.connect();

try {
  for (const arquivo of arquivos) {
    const sql = await readFile(path.join(dir, arquivo), "utf8");
    await client.query("begin");
    try {
      await client.query(sql);
      await client.query("commit");
      console.log(`OK  ${arquivo}`);
    } catch (erro) {
      await client.query("rollback");
      console.error(`ERRO em ${arquivo}: ${erro.message}`);
      process.exitCode = 1;
      break;
    }
  }
} finally {
  await client.end();
}
