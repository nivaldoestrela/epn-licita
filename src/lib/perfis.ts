export type ProdutosServicos = "produtos" | "servicos" | "ambos";
export type Abrangencia = "nacional" | "estadual" | "municipal";

export type LimiaresPerfil = {
  nivel_a: number;
  nivel_b: number;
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
};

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
