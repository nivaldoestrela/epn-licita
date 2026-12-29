// Motor de filtragem e pontuação das oportunidades (Fase 5).
// Funções puras, sem dependências externas: usadas pelo painel (ao salvar um perfil),
// pelo coletor (ao gravar oportunidades) e pelo script de recálculo.
//
// Regras (seção 5 do plano):
// - Cada critério vale uma proporção de 0 a 1; os pesos positivos avaliados são
//   normalizados para 100. Critério sem informação (no perfil ou na oportunidade)
//   não penaliza: o peso dele sai da conta e o motivo diz "não avaliado".
// - Palavras negativas subtraem o peso de penalidade por termo distinto encontrado.
// - Nível A: pontuação >= limiar A; B: >= limiar B; C: abaixo do limiar B.
import { PESOS_PADRAO, type PesosPerfil } from "./perfis.ts";

export type NivelPontuacao = "A" | "B" | "C";

export type PerfilPontuacao = {
  produtos_servicos: string;
  nicho: string | null;
  segmentos: string[] | null;
  palavras_chave: string[] | null;
  palavras_negativas: string[] | null;
  cnaes: string[] | null;
  catmat: string[] | null;
  catser: string[] | null;
  estados: string[] | null;
  municipios: string[] | null;
  abrangencia: string | null;
  valor_min: number | null;
  valor_max: number | null;
  pesos: unknown;
};

export type OportunidadePontuacao = {
  objeto_compra: string | null;
  objeto_normalizado?: string | null;
  uf: string | null;
  municipio: string | null;
  valor_total_estimado: number | null;
};

export type ResultadoPontuacao = {
  pontuacao: number;
  nivel: NivelPontuacao;
  motivos: string[];
};

const STOPWORDS = new Set([
  "de", "da", "do", "das", "dos", "e", "para", "com", "a", "o", "em", "no", "na", "por",
  "ou", "um", "uma", "ao", "aos", "as", "os",
]);

// Dicionário de sinônimos/termos relacionados usado no contexto semântico
// (o plano permite sobreposição de radicais e sinônimos do dicionário do perfil).
const GRUPOS_SINONIMOS: string[][] = [
  ["computador", "microcomputador", "notebook", "laptop", "desktop", "servidor", "workstation"],
  ["monitor", "tela", "projetor", "televisor", "painel de led", "display"],
  ["impressora", "scanner", "toner", "cartucho", "multifuncional", "digitalizador"],
  ["teclado", "mouse", "headset", "webcam", "periferico", "fone de ouvido"],
  ["audio", "som", "microfone", "caixa de som", "amplificador", "mixer", "mesa de som", "alto-falante"],
  ["camera", "filmadora", "videoconferencia", "captura de video"],
  ["rede", "switch", "roteador", "cabeamento", "cabo de rede", "modem", "access point"],
  ["nobreak", "estabilizador", "ups"],
  ["tablet", "smartphone", "celular"],
  ["armazenamento", "ssd", "hd", "disco", "pen drive", "memoria"],
  ["informatica", "hardware", "eletronico", "equipamento"],
  ["software", "licenca", "sistema", "aplicativo"],
];

// Termos que indicam objeto de obra ou serviço (texto já normalizado: sem acento, minúsculo).
// Perfil de produtos exclui esses objetos da pontuação e da central.
// A mesma expressão é usada como filtro no banco (oportunidades-consulta.ts).
export const REGEX_OBRA_SERVICO_FONTE =
  "(^|[^a-z])(obras?|reformas?|construcao|pavimentacao|drenagem|terraplenagem|alvenaria|edificacao|servicos?|terceirizacao|consultoria|assessoria|treinamento|vigilancia|limpeza|engenharia|manutencao|locacao)([^a-z]|$)";

const REGEX_OBRA_SERVICO = new RegExp(REGEX_OBRA_SERVICO_FONTE, "i");

// Retorna o termo encontrado quando o objeto indica obra ou serviço; senão, null.
export function termoObraOuServico(texto: string | null | undefined): string | null {
  const normalizado = normalizarTexto(texto);
  if (!normalizado) return null;
  const achado = REGEX_OBRA_SERVICO.exec(normalizado);
  return achado ? achado[2] : null;
}

// Termos de serviço mantidos para o motivo de aderência (perfil de produtos).
const TERMOS_SERVICO = ["manutencao", "locacao", "reforma", "obra", "servicos"];

const formatoMoeda = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 0,
});

// ---------------------------------------------------------------------------
// Normalização e comparação de termos
// ---------------------------------------------------------------------------

// Remove acentos, coloca em minúsculas e troca pontuação por espaço.
export function normalizarTexto(texto: string | null | undefined): string {
  return (texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function paraTokens(texto: string | null | undefined): string[] {
  const normalizado = normalizarTexto(texto);
  return normalizado ? normalizado.split(" ") : [];
}

function tokensRelevantes(texto: string | null | undefined): string[] {
  return paraTokens(texto).filter((t) => !STOPWORDS.has(t));
}

// Singular simples (remove "s" final em palavras com mais de 3 letras).
function base(token: string): string {
  return token.length > 3 && token.endsWith("s") ? token.slice(0, -1) : token;
}

// Igualdade por radical: mesma base (singular) ou mesmo prefixo de 6 letras.
function mesmoRadical(a: string, b: string): boolean {
  const ba = base(a);
  const bb = base(b);
  if (ba === bb) return true;
  return ba.length >= 6 && bb.length >= 6 && ba.slice(0, 6) === bb.slice(0, 6);
}

// 2 = termo exato (sequência de palavras igual); 1 = radical/derivado; 0 = não encontrado.
function acharTermo(tokensObjeto: string[], termo: string | null | undefined): 0 | 1 | 2 {
  const tokensTermo = paraTokens(termo);
  if (tokensTermo.length === 0 || tokensObjeto.length === 0) return 0;

  if (tokensTermo.length <= tokensObjeto.length) {
    for (let i = 0; i + tokensTermo.length <= tokensObjeto.length; i++) {
      let igual = true;
      for (let j = 0; j < tokensTermo.length; j++) {
        if (tokensObjeto[i + j] !== tokensTermo[j]) {
          igual = false;
          break;
        }
      }
      if (igual) return 2;
    }
  }

  const relevantes = tokensTermo.filter((t) => !STOPWORDS.has(t));
  if (relevantes.length > 0 && relevantes.every((t) => tokensObjeto.some((o) => mesmoRadical(o, t)))) {
    return 1;
  }
  return 0;
}

function listaUnica(itens: string[] | null | undefined): string[] {
  const vistos = new Set<string>();
  const saida: string[] = [];
  for (const item of itens ?? []) {
    const texto = String(item ?? "").trim();
    const chave = normalizarTexto(texto);
    if (!texto || !chave || vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push(texto);
  }
  return saida;
}

function lerPesos(valor: unknown): PesosPerfil {
  const bruto = (valor ?? {}) as Partial<PesosPerfil> & { limiares?: Partial<PesosPerfil["limiares"]> };
  const numero = (v: unknown, padrao: number): number =>
    typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : padrao;

  const limiares: Partial<PesosPerfil["limiares"]> = bruto.limiares ?? {};
  const limitar = (v: unknown, padrao: number): number =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v * 100) / 100)) : padrao;
  let nivelA = limitar(limiares.nivel_a, PESOS_PADRAO.limiares.nivel_a);
  let nivelB = limitar(limiares.nivel_b, PESOS_PADRAO.limiares.nivel_b);
  if (nivelB > nivelA) [nivelA, nivelB] = [nivelB, nivelA];

  return {
    palavras_chave: numero(bruto.palavras_chave, PESOS_PADRAO.palavras_chave),
    contexto_semantico: numero(bruto.contexto_semantico, PESOS_PADRAO.contexto_semantico),
    catmat_catser: numero(bruto.catmat_catser, PESOS_PADRAO.catmat_catser),
    cnae: numero(bruto.cnae, PESOS_PADRAO.cnae),
    localidade: numero(bruto.localidade, PESOS_PADRAO.localidade),
    valor: numero(bruto.valor, PESOS_PADRAO.valor),
    aderencia: numero(bruto.aderencia, PESOS_PADRAO.aderencia),
    palavra_negativa: numero(bruto.palavra_negativa, PESOS_PADRAO.palavra_negativa),
    limiares: { nivel_a: nivelA, nivel_b: nivelB },
  };
}

// ---------------------------------------------------------------------------
// Pontuação
// ---------------------------------------------------------------------------

export function pontuarOportunidade(
  oportunidade: OportunidadePontuacao,
  perfil: PerfilPontuacao,
): ResultadoPontuacao {
  const pesos = lerPesos(perfil.pesos);
  const motivos: string[] = [];
  // Critérios avaliados: peso e proporção (0 a 1). Os não avaliados ficam fora da conta.
  const avaliados: Array<{ peso: number; proporcao: number }> = [];

  const objeto =
    oportunidade.objeto_compra ?? oportunidade.objeto_normalizado ?? "";
  // Tokens com stopwords para achar frases exatas ("caixa de som"); o radical ignora stopwords.
  const tokensObjeto = paraTokens(objeto);

  // ---- 1. Palavras-chave positivas ----------------------------------------
  const palavrasChave = listaUnica(perfil.palavras_chave);
  const achadosChave = palavrasChave
    .map((termo) => ({ termo, achado: acharTermo(tokensObjeto, termo) }))
    .filter((item) => item.achado > 0);

  if (palavrasChave.length === 0) {
    motivos.push("Palavras-chave: não avaliado no perfil");
  } else {
    // Termo exato vale 1; radical/derivado vale 0,6. Dois termos exatos (ou 1 exato + 1 radical) saturam.
    const soma = achadosChave.reduce((total, item) => total + (item.achado === 2 ? 1 : 0.6), 0);
    const alvo = Math.min(1.5, palavrasChave.length);
    avaliados.push({ peso: pesos.palavras_chave, proporcao: Math.min(1, soma / alvo) });

    if (achadosChave.length === 0) {
      motivos.push(
        `Palavras-chave: nenhuma das ${palavrasChave.length} do perfil encontrada no objeto`,
      );
    } else {
      for (const item of achadosChave.slice(0, 6)) {
        motivos.push(
          `Palavra-chave: ${item.termo} (${item.achado === 2 ? "objeto" : "radical no objeto"})`,
        );
      }
      if (achadosChave.length > 6) {
        motivos.push(`Palavras-chave: +${achadosChave.length - 6} outro(s) termo(s) encontrado(s)`);
      }
    }
  }

  // ---- 2. Contexto semântico (sinônimos e termos relacionados) -------------
  const termosPerfil = listaUnica([
    ...palavrasChave,
    perfil.nicho ?? "",
    ...(perfil.segmentos ?? []),
  ]);
  const tokensPerfil = [...new Set(termosPerfil.flatMap((t) => tokensRelevantes(t)))];
  const candidatosContexto = new Set<string>();

  for (const grupo of GRUPOS_SINONIMOS) {
    const ativado = grupo.some((membro) => {
      const tokens = tokensRelevantes(membro);
      return tokens.length > 0 && tokens.every((t) => tokensPerfil.some((p) => mesmoRadical(p, t)));
    });
    if (!ativado) continue;
    for (const membro of grupo) candidatosContexto.add(membro);
  }
  for (const segmento of perfil.segmentos ?? []) {
    if (normalizarTexto(segmento)) candidatosContexto.add(segmento);
  }
  for (const token of tokensRelevantes(perfil.nicho ?? "")) candidatosContexto.add(token);

  // Termos que já entraram como palavra-chave exata não contam de novo no contexto.
  const chavesExatas = new Set(
    achadosChave.filter((item) => item.achado === 2).map((item) => normalizarTexto(item.termo)),
  );
  const encontradosContexto = [...candidatosContexto].filter(
    (candidato) =>
      !chavesExatas.has(normalizarTexto(candidato)) && acharTermo(tokensObjeto, candidato) > 0,
  );

  if (termosPerfil.length === 0) {
    motivos.push("Contexto semântico: não avaliado no perfil");
  } else {
    avaliados.push({ peso: pesos.contexto_semantico, proporcao: Math.min(1, encontradosContexto.length / 2) });
    if (encontradosContexto.length === 0) {
      motivos.push("Contexto semântico: nenhum termo relacionado encontrado no objeto");
    } else {
      const amostra = encontradosContexto.slice(0, 5).join(", ");
      motivos.push(
        `Contexto semântico: ${amostra}${encontradosContexto.length > 5 ? ` (+${encontradosContexto.length - 5})` : ""} (termos relacionados)`,
      );
    }
  }

  // ---- 3. CATMAT / CATSER e 4. CNAE ---------------------------------------
  // A oportunidade guardada hoje não traz itens (CATMAT/CATSER) nem CNAE do órgão;
  // por isso os dois critérios ficam como "não avaliado" e não penalizam.
  const temCatalogo = listaUnica(perfil.catmat).length > 0 || listaUnica(perfil.catser).length > 0;
  motivos.push(
    temCatalogo
      ? "CATMAT/CATSER: não avaliado (oportunidade sem itens do PNCP na base)"
      : "CATMAT/CATSER: não avaliado no perfil",
  );

  const temCnae = listaUnica(perfil.cnaes).length > 0;
  motivos.push(
    temCnae
      ? "CNAE: não avaliado (oportunidade sem CNAE na base)"
      : "CNAE: não avaliado no perfil",
  );

  // ---- 5. Localidade (UF, município, abrangência) --------------------------
  const estados = [...new Set((perfil.estados ?? []).map((e) => String(e).trim().toUpperCase()).filter(Boolean))];
  const municipios = [...new Set((perfil.municipios ?? []).map((m) => normalizarTexto(m)).filter(Boolean))];

  if (estados.length === 0 && municipios.length === 0) {
    motivos.push("Localidade: não avaliado no perfil");
  } else {
    const ufOp = (oportunidade.uf ?? "").trim().toUpperCase();
    const munOp = normalizarTexto(oportunidade.municipio);
    const ufFora = estados.length > 0 && (!ufOp || !estados.includes(ufOp));
    const munFora =
      municipios.length > 0 && (!munOp || !municipios.some((m) => mesmoRadical(munOp, m)));

    if (ufFora) {
      avaliados.push({ peso: pesos.localidade, proporcao: 0 });
      motivos.push(`UF: ${ufOp || "não informada"} fora da lista do perfil`);
    } else if (munFora) {
      const proporcao = perfil.abrangencia === "municipal" ? 0 : 0.5;
      avaliados.push({ peso: pesos.localidade, proporcao });
      motivos.push(`Município: ${oportunidade.municipio ?? "não informado"} fora da lista do perfil`);
      if (estados.length > 0) motivos.push(`UF: ${ufOp} (perfil)`);
    } else {
      avaliados.push({ peso: pesos.localidade, proporcao: 1 });
      if (estados.length > 0) motivos.push(`UF: ${ufOp} (perfil)`);
      if (municipios.length > 0) motivos.push(`Município: ${oportunidade.municipio} (perfil)`);
    }
  }

  // ---- 6. Faixa de valor ----------------------------------------------------
  const valorMin = perfil.valor_min === null || perfil.valor_min === undefined ? null : Number(perfil.valor_min);
  const valorMax = perfil.valor_max === null || perfil.valor_max === undefined ? null : Number(perfil.valor_max);
  const temFaixa = valorMin !== null && Number.isFinite(valorMin) || valorMax !== null && Number.isFinite(valorMax);

  if (!temFaixa) {
    avaliados.push({ peso: pesos.valor, proporcao: 1 });
    motivos.push("Valor: faixa livre (todos)");
  } else if (oportunidade.valor_total_estimado === null || oportunidade.valor_total_estimado === undefined) {
    motivos.push("Valor: não informado na oportunidade");
  } else {
    const valor = Number(oportunidade.valor_total_estimado);
    if (!Number.isFinite(valor)) {
      motivos.push("Valor: não informado na oportunidade");
    } else if (valorMax !== null && Number.isFinite(valorMax) && valor > valorMax + 0.005) {
      avaliados.push({ peso: pesos.valor, proporcao: 0 });
      motivos.push(`Valor: ${formatoMoeda.format(valor)} acima do máximo (${formatoMoeda.format(valorMax)})`);
    } else if (valorMin !== null && Number.isFinite(valorMin) && valor < valorMin - 0.005) {
      avaliados.push({ peso: pesos.valor, proporcao: 0 });
      motivos.push(`Valor: ${formatoMoeda.format(valor)} abaixo do mínimo (${formatoMoeda.format(valorMin)})`);
    } else {
      avaliados.push({ peso: pesos.valor, proporcao: 1 });
      motivos.push(`Valor: ${formatoMoeda.format(valor)} dentro da faixa`);
    }
  }

  // ---- 7. Aderência do objeto (produto x serviço) ----------------------------
  const oferta = perfil.produtos_servicos;
  if (oferta === "produtos") {
    // Objeto de obra ou serviço não é oportunidade de fornecimento de produtos:
    // pontuação zero (nível C) com motivo explícito. A central também filtra esses objetos.
    const obraServico = termoObraOuServico(objeto);
    if (obraServico) {
      motivos.push(
        `Excluído: objeto de obra/serviço ("${obraServico}"); perfil é de produtos`,
      );
      return { pontuacao: 0, nivel: "C", motivos };
    }
    const servico = TERMOS_SERVICO.find((termo) => acharTermo(tokensObjeto, termo) > 0);
    if (servico) {
      avaliados.push({ peso: pesos.aderencia, proporcao: 0 });
      motivos.push(`Aderência: objeto parece serviço ("${servico}"); perfil é de produtos`);
    } else {
      avaliados.push({ peso: pesos.aderencia, proporcao: 1 });
      motivos.push("Aderência: objeto compatível com produtos");
    }
  } else if (oferta === "servicos") {
    avaliados.push({ peso: pesos.aderencia, proporcao: 1 });
    motivos.push("Aderência: perfil de serviços");
  } else {
    avaliados.push({ peso: pesos.aderencia, proporcao: 1 });
    motivos.push("Aderência: perfil aceita produtos e serviços");
  }

  // ---- 8. Palavras negativas (penalidade) ------------------------------------
  const negativas = listaUnica(perfil.palavras_negativas);
  const negativasAchadas = negativas.filter((termo) => acharTermo(tokensObjeto, termo) > 0);
  const penalidade = Math.min(100, negativasAchadas.length * pesos.palavra_negativa);
  for (const termo of negativasAchadas) {
    motivos.push(`Palavra negativa: ${termo} (−${pesos.palavra_negativa})`);
  }
  if (negativas.length === 0) motivos.push("Palavras negativas: não avaliado no perfil");

  // ---- Pontuação final --------------------------------------------------------
  const somaPesos = avaliados.reduce((total, item) => total + item.peso, 0);
  if (somaPesos <= 0) {
    motivos.push("Perfil sem critérios avaliáveis");
  }
  const bruta =
    somaPesos > 0
      ? (avaliados.reduce((total, item) => total + item.peso * item.proporcao, 0) / somaPesos) * 100
      : 0;
  const pontuacao = Math.round(Math.max(0, Math.min(100, bruta - penalidade)) * 100) / 100;
  const nivel: NivelPontuacao =
    pontuacao >= pesos.limiares.nivel_a ? "A" : pontuacao >= pesos.limiares.nivel_b ? "B" : "C";

  return { pontuacao, nivel, motivos };
}
