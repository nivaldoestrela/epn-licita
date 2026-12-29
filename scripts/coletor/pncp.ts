// Cliente HTTP do PNCP: requisições sequenciais com pausa mínima, retentativa e backoff.
// Rotas usadas (validadas em 22/12/2026, seção 1 do plano):
//   GET /api/consulta/v1/contratacoes/publicacao
//   GET /api/consulta/v1/contratacoes/atualizacao
//   GET /api/consulta/v1/orgaos/{cnpj}/compras/{ano}/{sequencial}
//   GET /api/pncp/v1/orgaos/{cnpj}/compras/{ano}/{sequencial}/arquivos

export type ItemPncp = {
  numeroControlePNCP: string;
  orgaoEntidade?: {
    cnpj?: string | null;
    razaoSocial?: string | null;
    esferaId?: string | null;
    poderId?: string | null;
  } | null;
  unidadeOrgao?: {
    codigoIbge?: string | null;
    municipioNome?: string | null;
    ufSigla?: string | null;
  } | null;
  anoCompra?: number | null;
  sequencialCompra?: number | null;
  modalidadeId?: number | null;
  modalidadeNome?: string | null;
  objetoCompra?: string | null;
  valorTotalEstimado?: number | null;
  dataPublicacaoPncp?: string | null;
  dataAberturaProposta?: string | null;
  dataEncerramentoProposta?: string | null;
  situacaoCompraNome?: string | null;
  modoDisputaNome?: string | null;
  amparoLegal?: { nome?: string | null; descricao?: string | null } | null;
  srp?: boolean | null;
  linkSistemaOrigem?: string | null;
  valorTotalHomologado?: number | null;
  criterioJulgamentoNome?: string | null;
};

export type RespostaLista = {
  data?: ItemPncp[];
  totalPaginas?: number;
  totalRegistros?: number;
  paginasRestantes?: number;
};

export type ItemArquivo = {
  sequencialDocumento: number;
  titulo?: string | null;
  tipoDocumentoNome?: string | null;
  statusAtivo?: boolean | null;
  url?: string | null;
  uri?: string | null;
  dataPublicacaoPncp?: string | null;
};

export class OrcamentoEsgotado extends Error {
  constructor(mensagem = "orçamento de tempo da execução esgotado") {
    super(mensagem);
    this.name = "OrcamentoEsgotado";
  }
}

export class ErroPncp extends Error {
  status?: number;
  constructor(mensagem: string, status?: number) {
    super(mensagem);
    this.name = "ErroPncp";
    this.status = status;
  }
}

export type ClientePncpOpcoes = {
  baseConsulta: string;
  basePncp: string;
  intervaloMs: number;
  orcamentoFim: number;
  log?: (linha: string) => void;
};

const PAUSA_MAXIMA_MS = 8000;
const ESPERA_429_MS = 20000;
const ESPERA_5XX_MS = 5000;

export class ClientePncp {
  private readonly baseConsulta: string;
  private readonly basePncp: string;
  private readonly intervaloBase: number;
  private intervalo: number;
  private readonly orcamentoFim: number;
  private readonly log: (linha: string) => void;
  private ultimaRequisicao = 0;
  requisicoes = 0;

  constructor(opcoes: ClientePncpOpcoes) {
    this.baseConsulta = opcoes.baseConsulta.replace(/\/+$/, "");
    this.basePncp = opcoes.basePncp.replace(/\/+$/, "");
    this.intervaloBase = opcoes.intervaloMs;
    this.intervalo = opcoes.intervaloMs;
    this.orcamentoFim = opcoes.orcamentoFim;
    this.log = opcoes.log ?? (() => {});
  }

  private async aguardar(ms: number): Promise<void> {
    if (Date.now() + ms > this.orcamentoFim) {
      throw new OrcamentoEsgotado();
    }
    if (ms > 0) await new Promise<void>((resolve) => setTimeout(resolve, ms));
  }

  // Retorna o JSON da resposta, ou null quando a API responde 204 (sem conteúdo).
  async obterJson(url: string): Promise<unknown> {
    let tentativa = 0;

    for (;;) {
      if (Date.now() >= this.orcamentoFim) throw new OrcamentoEsgotado();

      const espera = this.ultimaRequisicao + this.intervalo - Date.now();
      if (espera > 0) await this.aguardar(espera);
      if (Date.now() >= this.orcamentoFim) throw new OrcamentoEsgotado();

      this.ultimaRequisicao = Date.now();
      this.requisicoes += 1;

      let resposta: Response;
      try {
        resposta = await fetch(url, { headers: { accept: "application/json" } });
      } catch (erro) {
        tentativa += 1;
        if (tentativa > 4) {
          throw new ErroPncp(`falha de rede em ${url}: ${erro instanceof Error ? erro.message : String(erro)}`);
        }
        await this.aguardar(ESPERA_5XX_MS * tentativa);
        continue;
      }

      if (resposta.status === 204) {
        await resposta.arrayBuffer().catch(() => undefined);
        this.ajustarIntervaloAposSucesso();
        return null;
      }

      if (resposta.ok) {
        try {
          const json = await resposta.json();
          this.ajustarIntervaloAposSucesso();
          return json;
        } catch {
          throw new ErroPncp(`resposta inválida (JSON) em ${url}`, resposta.status);
        }
      }

      const corpo = (await resposta.text().catch(() => "")).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 160);

      if (resposta.status === 429) {
        tentativa += 1;
        this.intervalo = Math.min(Math.round(this.intervalo * 1.5), PAUSA_MAXIMA_MS);
        if (tentativa > 5) {
          throw new ErroPncp(`HTTP 429 (limite de requisições do PNCP) em ${url}`, 429);
        }
        this.log(`429 em ${url} — aguardando ${Math.round((ESPERA_429_MS * tentativa) / 1000)}s (tentativa ${tentativa})`);
        await this.aguardar(ESPERA_429_MS * tentativa);
        continue;
      }

      if (resposta.status >= 500) {
        tentativa += 1;
        if (tentativa > 4) {
          throw new ErroPncp(`HTTP ${resposta.status} em ${url}`, resposta.status);
        }
        await this.aguardar(ESPERA_5XX_MS * tentativa);
        continue;
      }

      throw new ErroPncp(`HTTP ${resposta.status} em ${url}: ${corpo}`, resposta.status);
    }
  }

  private ajustarIntervaloAposSucesso(): void {
    if (this.intervalo > this.intervaloBase) {
      this.intervalo = Math.max(this.intervaloBase, Math.round(this.intervalo * 0.9));
    }
  }

  urlLista(
    tipo: "publicacao" | "atualizacao",
    janela: { data_inicial: string; data_final: string },
    modalidade: number,
    uf: string | undefined,
    pagina: number,
    tamanhoPagina: number,
  ): string {
    const params = new URLSearchParams({
      dataInicial: janela.data_inicial.replace(/-/g, ""),
      dataFinal: janela.data_final.replace(/-/g, ""),
      codigoModalidadeContratacao: String(modalidade),
      pagina: String(pagina),
      tamanhoPagina: String(tamanhoPagina),
    });
    // Sem UF: a consulta traz o Brasil inteiro numa única paginação e o coletor
    // filtra as UFs dos perfis no servidor (a API leva ~15 s por página e a UF não
    // reduz o tempo total). Com UF, o parâmetro vai explícito (etapa de atualização).
    if (uf) params.set("uf", uf);
    return `${this.baseConsulta}/v1/contratacoes/${tipo}?${params.toString()}`;
  }

  urlDetalhe(cnpj: string, ano: number, sequencial: number): string {
    return `${this.baseConsulta}/v1/orgaos/${cnpj}/compras/${ano}/${sequencial}`;
  }

  urlArquivos(cnpj: string, ano: number, sequencial: number): string {
    return `${this.basePncp}/v1/orgaos/${cnpj}/compras/${ano}/${sequencial}/arquivos`;
  }
}
