// Cliente mínimo da API do Google Gemini (camada gratuita), somente no servidor.
// Endpoint oficial: POST /v1beta/models/{model}:generateContent com o cabeçalho x-goog-api-key.
// Nada aqui é chamado automaticamente: só pela ação "Analisar com IA" na ficha.

export type ErroGeminiCodigo =
  | "sem_chave"
  | "chave_invalida"
  | "modelo_invalido"
  | "limite"
  | "permissao"
  | "rede"
  | "tempo_limite"
  | "resposta_invalida"
  | "servidor";

export class ErroGemini extends Error {
  codigo: ErroGeminiCodigo;
  constructor(codigo: ErroGeminiCodigo, mensagem: string) {
    super(mensagem);
    this.codigo = codigo;
  }
}

type ParteResposta = { text?: string; thought?: boolean };
type RespostaGemini = {
  candidates?: Array<{
    content?: { parts?: ParteResposta[] };
    finishReason?: string;
  }>;
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { totalTokenCount?: number; promptTokenCount?: number; candidatesTokenCount?: number };
};

export type ResultadoGemini = {
  texto: string;
  tokens: number | null;
  finishReason: string | null;
};

const BASE_PADRAO = "https://generativelanguage.googleapis.com";

export function geminiConfigurado(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

function mensagemDoErro(status: number, corpo: string): ErroGemini {
  const texto = corpo.toLowerCase();
  if (status === 401 || (status === 400 && (texto.includes("api key not valid") || texto.includes("api_key_invalid")))) {
    return new ErroGemini(
      "chave_invalida",
      "A chave do Gemini (GEMINI_API_KEY) não foi aceita. Confira a chave configurada no servidor.",
    );
  }
  if (status === 404 || texto.includes("is not found for api version") || texto.includes("models/") && texto.includes("not found")) {
    return new ErroGemini(
      "modelo_invalido",
      "O modelo configurado em GEMINI_MODEL não está disponível para esta chave. Escolha um modelo da camada gratuita.",
    );
  }
  if (status === 429 || texto.includes("resource_exhausted") || texto.includes("quota")) {
    return new ErroGemini(
      "limite",
      "Limite da camada gratuita do Gemini atingido. Tente de novo mais tarde; nenhum serviço pago foi acionado.",
    );
  }
  if (status === 403) {
    return new ErroGemini(
      "permissao",
      "A chave do Gemini não tem permissão para esta chamada (verifique se a API Generative Language está ativa e se a chave não tem restrição de região).",
    );
  }
  if (status >= 500) {
    return new ErroGemini("servidor", "O Gemini está indisponível no momento. Tente de novo em alguns minutos.");
  }
  return new ErroGemini("servidor", `O Gemini recusou a chamada (HTTP ${status}).`);
}

export async function chamarGemini(opcoes: {
  modelo: string;
  instrucaoSistema: string;
  prompt: string;
  esquema: Record<string, unknown>;
  chave?: string;
  tempoLimiteMs?: number;
}): Promise<ResultadoGemini> {
  const chave = (opcoes.chave ?? process.env.GEMINI_API_KEY ?? "").trim();
  if (!chave) {
    throw new ErroGemini(
      "sem_chave",
      "A IA documental não está configurada: falta a variável GEMINI_API_KEY no servidor.",
    );
  }
  const base = (process.env.GEMINI_API_BASE_URL ?? BASE_PADRAO).replace(/\/+$/, "");
  const url = `${base}/v1beta/models/${encodeURIComponent(opcoes.modelo)}:generateContent`;
  let resposta: Response;
  try {
    resposta = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": chave },
      cache: "no-store",
      signal: AbortSignal.timeout(opcoes.tempoLimiteMs ?? 55_000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: opcoes.instrucaoSistema }] },
        contents: [{ role: "user", parts: [{ text: opcoes.prompt }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
          responseSchema: opcoes.esquema,
          maxOutputTokens: 8192,
        },
      }),
    });
  } catch (erro) {
    const nome = (erro as { name?: string })?.name ?? "";
    if (nome === "TimeoutError" || nome === "AbortError") {
      throw new ErroGemini(
        "tempo_limite",
        "A análise passou do tempo limite. Tente de novo; documentos muito grandes podem não caber em uma só chamada.",
      );
    }
    throw new ErroGemini("rede", "Não foi possível falar com o Gemini (falha de rede no servidor).");
  }

  const corpo = await resposta.text();
  if (!resposta.ok) throw mensagemDoErro(resposta.status, corpo);

  let dados: RespostaGemini;
  try {
    dados = JSON.parse(corpo) as RespostaGemini;
  } catch {
    throw new ErroGemini("resposta_invalida", "O Gemini devolveu uma resposta que não pôde ser lida.");
  }
  if (dados.promptFeedback?.blockReason) {
    throw new ErroGemini(
      "resposta_invalida",
      `O Gemini bloqueou o conteúdo enviado (${dados.promptFeedback.blockReason}).`,
    );
  }
  const candidato = dados.candidates?.[0];
  const partes = candidato?.content?.parts ?? [];
  const texto = partes
    .filter((p) => typeof p.text === "string" && p.thought !== true)
    .map((p) => p.text as string)
    .join("");
  const finishReason = candidato?.finishReason ?? null;
  if (!texto.trim()) {
    throw new ErroGemini(
      "resposta_invalida",
      finishReason === "MAX_TOKENS"
        ? "A resposta do Gemini ficou longa demais e foi cortada. Tente de novo."
        : "O Gemini não devolveu texto na resposta.",
    );
  }
  if (finishReason === "MAX_TOKENS") {
    throw new ErroGemini("resposta_invalida", "A resposta do Gemini ficou longa demais e foi cortada. Tente de novo.");
  }
  return { texto, tokens: dados.usageMetadata?.totalTokenCount ?? null, finishReason };
}
