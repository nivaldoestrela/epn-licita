import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

const flowSteps = [
  {
    title: "Coleta oficial",
    text: "Publicações e documentos lidos direto do PNCP.",
  },
  {
    title: "Pontuação por aderência",
    text: "Perfil, palavras-chave, UF e valor definem a nota.",
  },
  {
    title: "Documentos organizados",
    text: "Edital, termo de referência e anexos classificados.",
  },
  {
    title: "Decisão com clareza",
    text: "Ficha única com histórico, notas e lembretes.",
  },
];

const workflow = [
  {
    step: "01",
    title: "Coleta oficial",
    text: "As contratações publicadas no Portal Nacional de Contratações Públicas são lidas pelas rotas públicas oficiais, com janela de segurança e registro de cada execução.",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-5">
        <path
          d="M4 7.5C4 6.12 5.12 5 6.5 5h3.2c.7 0 1.37.3 1.84.82l.86.96c.2.22.48.34.78.34h4.32C18.88 7.12 20 8.24 20 9.62v6.88C20 17.88 18.88 19 17.5 19h-11A2.5 2.5 0 0 1 4 16.5v-9Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M8 13h8M8 16h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    step: "02",
    title: "Filtragem por perfil",
    text: "Cada oportunidade recebe nota de 0 a 100 e nível A, B ou C. Os pesos são editáveis e os motivos ficam sempre visíveis.",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-5">
        <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="12" cy="12" r="4.5" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="12" cy="12" r="1.4" fill="currentColor" />
      </svg>
    ),
  },
  {
    step: "03",
    title: "Documentos em ordem",
    text: "Edital, termo de referência, anexos, planilhas e minutas são classificados, acompanhados por status e disponíveis para download individual ou em ZIP.",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-5">
        <path
          d="M8 4h6l4 4v11a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M14 4v4h4M9.5 13h6M9.5 16.5h4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    step: "04",
    title: "Apoio à decisão",
    text: "Favoritos, notas, decisão, lembretes, histórico e análise documental sob demanda com citações do edital. A IA só roda quando você pedir.",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-5">
        <path
          d="m12 3.5 2.35 4.76 5.25.76-3.8 3.7.9 5.23L12 15.48l-4.7 2.47.9-5.23-3.8-3.7 5.25-.76L12 3.5Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
];

const principles = [
  {
    label: "Fonte dos dados",
    value: "PNCP",
    detail: "Rotas públicas oficiais, sem dados fictícios.",
  },
  {
    label: "Aderência",
    value: "0 a 100",
    detail: "Níveis A, B e C com motivos explicados.",
  },
  {
    label: "Custo",
    value: "Zero",
    detail: "Nenhum serviço pago sem autorização.",
  },
];

const segmentKeywords = [
  "Informática",
  "Hardware",
  "Periféricos",
  "Eletrônicos",
  "Áudio e vídeo",
  "Computadores e notebooks",
  "Projetores e câmeras",
  "Redes e cabeamento",
  "Nobreaks e monitores",
  "Videoconferência",
];

const initialStates = ["DF", "TO", "RS", "SC", "BA", "GO", "MS", "MT", "PR", "RJ", "SP", "MG", "ES"];

function ArrowRight() {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-4">
      <path
        d="M3.5 8h9m0 0L9 4.5M12.5 8 9 11.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function HeroPanel() {
  return (
    <div className="relative mx-auto w-full max-w-lg lg:max-w-none">
      <div
        aria-hidden="true"
        className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-gradient-to-tr from-petrol-100 via-white to-navy-100 blur-2xl"
      />

      <div className="rounded-[2rem] border border-slate-200/80 bg-white p-5 shadow-[0_30px_80px_-35px_rgba(11,37,69,0.45)] sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-petrol-700">
              Fluxo EPN Licita
            </p>
            <p className="mt-1 text-lg font-extrabold tracking-tight text-navy-900">
              Da publicação à decisão
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-700">
            <span className="size-1.5 rounded-full bg-teal-500" />
            Fonte pública
          </span>
        </div>

        <ol className="mt-6 space-y-4">
          {flowSteps.map((step, index) => (
            <li key={step.title} className="relative flex gap-4">
              <div className="flex flex-col items-center">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-navy-900 text-[11px] font-bold text-white">
                  {index + 1}
                </span>
                {index < flowSteps.length - 1 ? (
                  <span aria-hidden="true" className="mt-1 w-px flex-1 bg-slate-200" />
                ) : null}
              </div>
              <div className="pb-1">
                <p className="text-sm font-bold text-navy-900">{step.title}</p>
                <p className="mt-0.5 text-sm leading-relaxed text-slate-500">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-6 rounded-2xl bg-navy-950 p-4 sm:p-5">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.16em] text-white/45">
            <span>Níveis de aderência</span>
            <span className="normal-case tracking-normal text-petrol-300">PNCP → painel</span>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-white/10 bg-white/5 p-3">
              <p className="text-xl font-extrabold text-petrol-300">A</p>
              <p className="mt-0.5 text-[11px] leading-tight text-white/60">Alta aderência</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-3">
              <p className="text-xl font-extrabold text-sky-300">B</p>
              <p className="mt-0.5 text-[11px] leading-tight text-white/60">Média aderência</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-3">
              <p className="text-xl font-extrabold text-slate-300">C</p>
              <p className="mt-0.5 text-[11px] leading-tight text-white/60">Baixa aderência</p>
            </div>
          </div>
        </div>
      </div>

      <div className="absolute -bottom-5 -left-4 hidden items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xl shadow-navy-900/10 sm:flex">
        <span className="flex size-9 items-center justify-center rounded-xl bg-petrol-50 text-petrol-700">
          <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="size-4">
            <path
              d="M4 14.5 8 10l2.8 2.8L16 6.5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
            Aderência
          </p>
          <p className="text-sm font-bold text-navy-900">Nota de 0 a 100</p>
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <>
      <SiteHeader />

      <main>
        <section id="visao-geral" className="relative isolate scroll-mt-24 overflow-hidden">
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-20 bg-gradient-to-b from-navy-50 via-white to-white"
          />
          <div aria-hidden="true" className="bg-grid mask-fade-b absolute inset-0 -z-10" />

          <div className="mx-auto grid max-w-6xl items-center gap-16 px-5 pb-24 pt-14 sm:px-8 sm:pt-20 lg:grid-cols-[1.04fr_0.96fr] lg:pb-32 lg:pt-24">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-petrol-200 bg-white/80 px-3.5 py-1.5 text-xs font-semibold text-petrol-800 shadow-sm">
                <span className="size-1.5 rounded-full bg-petrol-500" />
                Inteligência de licitações · Fonte oficial PNCP
              </p>

              <h1 className="mt-6 text-4xl font-extrabold leading-[1.08] tracking-tight text-navy-950 sm:text-5xl lg:text-[3.4rem]">
                Licitações de tecnologia e audiovisual{" "}
                <span className="text-petrol-700">com clareza para decidir.</span>
              </h1>

              <p className="mt-6 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
                O EPN Licita lê o Portal Nacional de Contratações Públicas, pontua
                cada oportunidade conforme o seu perfil e reúne os documentos do
                edital em um só lugar.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-navy-900 px-6 py-3.5 text-sm font-bold text-white shadow-lg shadow-navy-900/15 transition-colors hover:bg-navy-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-petrol-600"
                >
                  Acessar o painel
                  <ArrowRight />
                </Link>
                <a
                  href="#como-funciona"
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-slate-300 bg-white px-6 py-3.5 text-sm font-bold text-navy-900 transition-colors hover:border-navy-200 hover:bg-navy-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-petrol-600"
                >
                  Como funciona
                </a>
              </div>

              <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-500">
                {["Perfis de busca editáveis", "Nota de aderência com motivos", "Documentos organizados"].map(
                  (item) => (
                    <li key={item} className="flex items-center gap-2">
                      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-4 text-petrol-600">
                        <path
                          d="m3.5 8.2 2.8 2.8 6.2-6.4"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      {item}
                    </li>
                  ),
                )}
              </ul>
            </div>

            <HeroPanel />
          </div>
        </section>

        <section aria-label="Princípios do EPN Licita" className="border-y border-slate-200 bg-slate-50/70">
          <div className="mx-auto grid max-w-6xl gap-8 px-5 py-10 sm:px-8 md:grid-cols-3 md:gap-0">
            {principles.map((principle, index) => (
              <div
                key={principle.label}
                className={`flex items-center gap-4 md:px-8 ${
                  index > 0 ? "md:border-l md:border-slate-200" : ""
                } ${index === 0 ? "md:pl-0" : ""} ${index === principles.length - 1 ? "md:pr-0" : ""}`}
              >
                <p className="min-w-24 text-2xl font-extrabold tracking-tight text-navy-900 sm:text-[1.7rem]">
                  {principle.value}
                </p>
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-petrol-700">
                    {principle.label}
                  </p>
                  <p className="mt-1 text-sm leading-snug text-slate-600">{principle.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section id="como-funciona" className="mx-auto max-w-6xl scroll-mt-24 px-5 py-20 sm:px-8 sm:py-28">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-petrol-700">
              Como funciona
            </p>
            <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-navy-950 sm:text-4xl">
              Um fluxo simples, do edital à decisão.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-slate-600">
              O EPN Licita reduz o ruído do acompanhamento diário e deixa à vista
              somente o que importa para o seu negócio.
            </p>
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {workflow.map((item) => (
              <article
                key={item.step}
                className="group relative flex flex-col rounded-2xl border border-slate-200 bg-white p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-petrol-200 hover:shadow-[0_20px_50px_-28px_rgba(11,37,69,0.35)]"
              >
                <div className="flex items-start justify-between">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-petrol-50 text-petrol-700 transition-colors group-hover:bg-petrol-100">
                    {item.icon}
                  </span>
                  <span className="text-xs font-bold tracking-[0.18em] text-slate-300">
                    {item.step}
                  </span>
                </div>
                <h3 className="mt-5 text-base font-extrabold text-navy-900">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.text}</p>
              </article>
            ))}
          </div>

          <div className="mt-8 flex flex-col gap-4 rounded-2xl border border-petrol-200 bg-petrol-50/70 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-white text-petrol-700 shadow-sm">
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="size-4">
                  <path
                    d="M10 2.5 4 5v4.5c0 3.7 2.5 6.4 6 7.9 3.5-1.5 6-4.2 6-7.9V5l-6-2.5Z"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                  <path
                    d="m7.4 10 1.8 1.8 3.4-3.6"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <div>
                <p className="text-sm font-bold text-navy-900">
                  A IA documental só roda quando você pede.
                </p>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">
                  A análise usa a chave gratuita do Google Gemini configurada no
                  servidor e cita arquivo e página de cada afirmação.
                </p>
              </div>
            </div>
            <Link
              href="/login"
              className="inline-flex shrink-0 items-center gap-2 text-sm font-bold text-petrol-800 transition-colors hover:text-petrol-700"
            >
              Conhecer o painel
              <ArrowRight />
            </Link>
          </div>
        </section>

        <section
          id="nicho"
          className="relative isolate scroll-mt-24 overflow-hidden bg-navy-950 py-20 text-white sm:py-28"
        >
          <div aria-hidden="true" className="bg-grid-dark absolute inset-0 -z-10" />
          <div
            aria-hidden="true"
            className="absolute -right-32 top-0 -z-10 h-96 w-96 rounded-full bg-petrol-500/20 blur-3xl"
          />

          <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 sm:px-8 lg:grid-cols-[1.05fr_0.95fr]">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-petrol-300">
                Nosso nicho
              </p>
              <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                Feito para quem vende tecnologia, áudio, vídeo e eletrônicos.
              </h2>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-white/65">
                O perfil inicial do EPN Licita acompanha o mercado de informática
                e eletrônicos em 13 estados. Tudo é editável: palavras-chave,
                estados, faixa de valor, CNAEs e códigos CATMAT/CATSER.
              </p>

              <div className="mt-7 flex flex-wrap gap-2">
                {segmentKeywords.map((keyword) => (
                  <span
                    key={keyword}
                    className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/80"
                  >
                    {keyword}
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-sm sm:p-7">
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold text-white">Perfil inicial</p>
                <span className="rounded-full bg-petrol-500/15 px-2.5 py-1 text-[11px] font-semibold text-petrol-300">
                  Editável
                </span>
              </div>

              <dl className="mt-5 space-y-4 text-sm">
                <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
                  <dt className="text-white/50">Nicho</dt>
                  <dd className="text-right font-semibold text-white">
                    Informática, áudio e vídeo, eletrônicos
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
                  <dt className="text-white/50">Oferta</dt>
                  <dd className="text-right font-semibold text-white">Produtos</dd>
                </div>
                <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
                  <dt className="text-white/50">Faixa de valor</dt>
                  <dd className="text-right font-semibold text-white">Todos os valores</dd>
                </div>
                <div className="border-b border-white/10 pb-4">
                  <dt className="text-white/50">Estados acompanhados</dt>
                  <dd className="mt-3 flex flex-wrap gap-1.5">
                    {initialStates.map((uf) => (
                      <span
                        key={uf}
                        className="rounded-md bg-white/10 px-2 py-1 text-[11px] font-bold tracking-wide text-petrol-200"
                      >
                        {uf}
                      </span>
                    ))}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-white/50">Palavras negativas</dt>
                  <dd className="text-right font-semibold text-white">
                    Obras, limpeza, vigilância e outras
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-24">
          <div className="relative isolate overflow-hidden rounded-3xl border border-slate-200 bg-gradient-to-br from-navy-50 via-white to-petrol-50 px-6 py-12 text-center sm:px-12 sm:py-16">
            <div aria-hidden="true" className="bg-grid absolute inset-0 -z-10 opacity-60" />
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-petrol-700">
              EPN Licita
            </p>
            <h2 className="mx-auto mt-3 max-w-2xl text-3xl font-extrabold tracking-tight text-navy-950 sm:text-4xl">
              Menos tempo procurando. Mais tempo decidindo.
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-slate-600">
              Entre no painel para acompanhar as oportunidades pontuadas para o
              seu perfil e os documentos de cada edital.
            </p>
            <div className="mt-8 flex justify-center">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-full bg-navy-900 px-6 py-3.5 text-sm font-bold text-white shadow-lg shadow-navy-900/15 transition-colors hover:bg-navy-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-petrol-600"
              >
                Entrar no painel
                <ArrowRight />
              </Link>
            </div>
            <p className="mt-4 text-xs text-slate-500">
              Acesso individual e protegido por login.
            </p>
          </div>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
