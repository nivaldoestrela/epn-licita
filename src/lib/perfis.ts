export type ProdutosServicos = "produtos" | "servicos" | "ambos";
export type Abrangencia = "nacional" | "estadual" | "municipal";

export type LimiaresPerfil = {
  nivel_a: number;
  nivel_b: number;
};

// Preferência do perfil: modalidades do PNCP (códigos; vazio = todas), se a
// central/coleta devem considerar só oportunidades com documentos do edital e se
// objetos de obra/serviço ficam fora quando a oferta é de produtos.
// Fica guardada dentro de search_profiles.pesos.preferencias (jsonb editável).
export type PreferenciasPerfil = {
  modalidades: number[];
  somente_com_documentos: boolean;
  excluir_obras_servicos: boolean;
};

export type PesosPerfil = {
  palavras_chave: number;
  contexto_semantico: number;
  catmat_catser: number;
  cnae: number;
  localidade: number;
  valor: number;
  aderencia: number;
  palavra_negativa: number;
  limiares: LimiaresPerfil;
  preferencias?: PreferenciasPerfil;
};

export const MODALIDADES_PNCP = [
  { id: 4, nome: "Concorrência Eletrônica" },
  { id: 6, nome: "Pregão Eletrônico" },
  { id: 7, nome: "Pregão Presencial" },
  { id: 8, nome: "Dispensa" },
] as const;

// Lê as preferências do jsonb pesos com valores seguros (códigos de 1 a 20).
export function lerPreferencias(pesos: unknown): PreferenciasPerfil {
  const bruto = (pesos ?? {}) as {
    preferencias?: {
      modalidades?: unknown;
      somente_com_documentos?: unknown;
      excluir_obras_servicos?: unknown;
    };
  };
  const p = bruto.preferencias ?? {};
  const modalidades = Array.isArray(p.modalidades)
    ? [
        ...new Set(
          p.modalidades
            .map((n) => Number(n))
            .filter((n) => Number.isInteger(n) && n >= 1 && n <= 20),
        ),
      ].sort((a, b) => a - b)
    : [];
  return {
    modalidades,
    somente_com_documentos: p.somente_com_documentos === true,
    // Ligado por padrão: perfil de produtos não mostra obras nem serviços.
    excluir_obras_servicos: p.excluir_obras_servicos !== false,
  };
}

export type SearchProfile = {
  id: string;
  user_id: string;
  nome: string;
  nicho: string;
  segmentos: string[];
  produtos_servicos: ProdutosServicos;
  palavras_chave: string[];
  palavras_negativas: string[];
  cnaes: string[];
  catmat: string[];
  catser: string[];
  estados: string[];
  municipios: string[];
  abrangencia: Abrangencia;
  valor_min: number | null;
  valor_max: number | null;
  ativo: boolean;
  pesos: PesosPerfil;
  criado_em: string;
  atualizado_em: string;
};

export const UFS = [
  "AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT",
  "PA", "PB", "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO",
] as const;

export const ROTULOS_PRODUTOS_SERVICOS: Record<ProdutosServicos, string> = {
  produtos: "Produtos",
  servicos: "Serviços",
  ambos: "Produtos e serviços",
};

export const ROTULOS_ABRANGENCIA: Record<Abrangencia, string> = {
  nacional: "Nacional",
  estadual: "Estadual",
  municipal: "Municipal",
};

export const PESOS_PADRAO: PesosPerfil = {
  palavras_chave: 35,
  contexto_semantico: 15,
  catmat_catser: 20,
  cnae: 10,
  localidade: 10,
  valor: 5,
  aderencia: 5,
  palavra_negativa: 30,
  limiares: { nivel_a: 70, nivel_b: 40 },
};

// Aceita itens separados por linha, vírgula ou ponto e vírgula; remove vazios e repetidos.
export function dividirLista(valor: FormDataEntryValue | null): string[] {
  const itens = String(valor ?? "")
    .split(/[\n,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  return [...new Set(itens)];
}
