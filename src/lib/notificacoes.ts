// Geração de notificações internas a partir dos eventos do coletor.
// Só cria notificação para oportunidades com match nível A ou B (perfil ativo).
import type { SupabaseClient } from "@supabase/supabase-js";

export type LoteNotificacoes = {
  novos?: string[];
  alterados?: string[];
  docsNovos?: string[];
  docsSubstituidos?: string[];
};

type Categoria = {
  ids: string[];
  tipo: string;
  montar: (ctx: { numero: string; objeto: string | null }, nivel: string, pontuacao: number) => string;
};

function trechoObjeto(objeto: string | null, numero: string): string {
  const texto = (objeto ?? "").replace(/\s+/g, " ").trim();
  const curto = texto.length > 110 ? `${texto.slice(0, 107)}...` : texto || "Objeto não informado";
  return `${curto} (${numero})`;
}

export async function gerarNotificacoesDaExecucao(
  banco: SupabaseClient,
  lote: LoteNotificacoes,
): Promise<number> {
  const categorias: Categoria[] = [
    {
      ids: lote.novos ?? [],
      tipo: "oportunidade_ab",
      montar: (ctx, nivel, pontuacao) =>
        `Nova oportunidade nível ${nivel} (${Math.round(pontuacao)}/100): ${trechoObjeto(ctx.objeto, ctx.numero)}.`,
    },
    {
      ids: lote.alterados ?? [],
      tipo: "alteracao_edital",
      montar: (ctx, nivel) => `Edital alterado (nível ${nivel}): ${trechoObjeto(ctx.objeto, ctx.numero)}.`,
    },
    {
      ids: lote.docsNovos ?? [],
      tipo: "documento_novo",
      montar: (ctx, nivel) => `Documento novo em oportunidade nível ${nivel}: ${trechoObjeto(ctx.objeto, ctx.numero)}.`,
    },
    {
      ids: lote.docsSubstituidos ?? [],
      tipo: "documento_substituido",
      montar: (ctx, nivel) => `Documento substituído em oportunidade nível ${nivel}: ${trechoObjeto(ctx.objeto, ctx.numero)}.`,
    },
  ];

  let criadas = 0;

  for (const categoria of categorias) {
    const ids = [...new Set(categoria.ids)].filter(Boolean);
    if (ids.length === 0) continue;

    for (let i = 0; i < ids.length; i += 100) {
      const bloco = ids.slice(i, i + 100);
      const { data: matches, error: erroMatches } = await banco
        .from("opportunity_matches")
        .select("opportunity_id, search_profile_id, nivel, pontuacao")
        .in("opportunity_id", bloco)
        .in("nivel", ["A", "B"]);
      if (erroMatches) throw new Error(`notificações: consultar matches: ${erroMatches.message}`);
      const linhas = (matches ?? []) as Array<{
        opportunity_id: string;
        search_profile_id: string;
        nivel: string;
        pontuacao: number;
      }>;
      if (linhas.length === 0) continue;

      const perfisIds = [...new Set(linhas.map((l) => l.search_profile_id))];
      const { data: perfis, error: erroPerfis } = await banco
        .from("search_profiles")
        .select("id, user_id, nome")
        .in("id", perfisIds);
      if (erroPerfis) throw new Error(`notificações: consultar perfis: ${erroPerfis.message}`);
      const perfilPorId = new Map(
        ((perfis ?? []) as Array<{ id: string; user_id: string; nome: string }>).map((p) => [p.id, p]),
      );

      const { data: opps, error: erroOpps } = await banco
        .from("opportunities")
        .select("id, numero_controle_pncp, objeto_compra")
        .in("id", bloco);
      if (erroOpps) throw new Error(`notificações: consultar oportunidades: ${erroOpps.message}`);
      const oppPorId = new Map(
        ((opps ?? []) as Array<{ id: string; numero_controle_pncp: string; objeto_compra: string | null }>).map((o) => [
          o.id,
          o,
        ]),
      );

      const novas: Array<Record<string, unknown>> = [];
      for (const match of linhas) {
        const perfil = perfilPorId.get(match.search_profile_id);
        const opp = oppPorId.get(match.opportunity_id);
        if (!perfil || !opp) continue;
        novas.push({
          user_id: perfil.user_id,
          opportunity_id: match.opportunity_id,
          tipo: categoria.tipo,
          mensagem: categoria.montar(
            { numero: opp.numero_controle_pncp, objeto: opp.objeto_compra },
            match.nivel,
            Number(match.pontuacao),
          ),
          canal: "interno",
        });
      }
      if (novas.length === 0) continue;

      for (let j = 0; j < novas.length; j += 500) {
        const inserir = await banco.from("notifications").insert(novas.slice(j, j + 500));
        if (inserir.error) throw new Error(`notificações: gravar: ${inserir.error.message}`);
        criadas += novas.slice(j, j + 500).length;
      }
    }
  }

  return criadas;
}
