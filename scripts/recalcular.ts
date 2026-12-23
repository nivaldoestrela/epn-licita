// Recálculo total da pontuação (Fase 5).
// Pontua todas as oportunidades para todos os perfis de busca ativos e grava em
// opportunity_matches. Uso: npm run recalcular
// Requer SUPABASE_URL (ou NEXT_PUBLIC_SUPABASE_URL) e SUPABASE_SERVICE_ROLE_KEY
// no ambiente ou no .env.local.
import { carregarEnvLocal } from "./coletor/config.ts";
import { criarClienteServico, recalcularPontuacoes } from "../src/lib/matches.ts";

carregarEnvLocal();

async function principal(): Promise<number> {
  const cliente = criarClienteServico();
  if (!cliente) {
    console.error(
      "Defina SUPABASE_URL (ou NEXT_PUBLIC_SUPABASE_URL) e SUPABASE_SERVICE_ROLE_KEY no ambiente ou no .env.local.",
    );
    return 1;
  }

  const resultado = await recalcularPontuacoes(cliente);
  console.log(
    `[pontuacao] ${resultado.matches} matches gravados para ${resultado.oportunidades} oportunidade(s) e ${resultado.perfis} perfil(is) ativo(s).`,
  );
  return 0;
}

principal()
  .then((codigo) => {
    process.exitCode = codigo;
  })
  .catch((erro) => {
    console.error(`[fatal] ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exitCode = 1;
  });
