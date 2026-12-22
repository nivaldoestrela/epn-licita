import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/brand-logo";
import { createClient } from "@/lib/supabase/server";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Entrar",
  description: "Acesse o painel EPN Licita.",
};

const highlights = [
  "Oportunidades pontuadas por aderência ao seu perfil.",
  "Documentos classificados e prontos para baixar.",
  "Decisões, notas e lembretes em um só histórico.",
];

export default async function LoginPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) redirect("/perfil");

  return (
    <main className="grid min-h-screen lg:grid-cols-[1.05fr_0.95fr]">
      <section className="relative isolate hidden overflow-hidden bg-navy-950 p-10 text-white lg:flex lg:flex-col xl:p-14">
        <div aria-hidden="true" className="bg-grid-dark absolute inset-0 -z-10" />
        <div
          aria-hidden="true"
          className="absolute -bottom-40 -left-24 -z-10 size-96 rounded-full bg-petrol-500/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="absolute -right-20 top-20 -z-10 size-72 rounded-full bg-sky-500/10 blur-3xl"
        />

        <BrandLogo tone="light" />

        <div className="my-auto max-w-md py-12">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-petrol-300">
            Painel EPN Licita
          </p>
          <h1 className="mt-4 text-3xl font-extrabold leading-[1.15] tracking-tight xl:text-4xl">
            As oportunidades certas, organizadas para a sua decisão.
          </h1>
          <p className="mt-5 text-sm leading-relaxed text-white/65">
            O EPN Licita acompanha as contratações públicas do seu nicho e
            transforma o volume de publicações em uma lista objetiva de editais.
          </p>

          <ul className="mt-8 space-y-3">
            {highlights.map((item) => (
              <li key={item} className="flex items-start gap-3 text-sm text-white/80">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-petrol-500/20 text-petrol-300">
                  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-3">
                    <path
                      d="m3.5 8.2 2.8 2.8 6.2-6.4"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-white/40">
          Dados públicos do PNCP · Acesso individual
        </p>
      </section>

      <section className="flex items-center justify-center px-5 py-12 sm:px-10">
        <div className="w-full max-w-md">
          <div className="mb-10 flex items-center justify-between lg:hidden">
            <BrandLogo />
            <Link
              href="/"
              className="text-sm font-semibold text-slate-500 transition-colors hover:text-navy-900"
            >
              Voltar ao início
            </Link>
          </div>

          <div className="hidden lg:block">
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 transition-colors hover:text-navy-900"
            >
              <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-4">
                <path
                  d="M12.5 8h-9m0 0L7 4.5M3.5 8 7 11.5"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              Voltar ao início
            </Link>
          </div>

          <p className="mt-8 text-xs font-bold uppercase tracking-[0.18em] text-petrol-700 lg:mt-0">
            Bem-vindo de volta
          </p>
          <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-navy-900 sm:text-3xl">
            Entrar no painel
          </h2>
          <p className="mt-2 text-sm text-slate-500">
            Use o e-mail e a senha cadastrados para acessar.
          </p>

          <LoginForm />

          <p className="mt-8 text-center text-xs leading-relaxed text-slate-400">
            Acesso restrito. O cadastro de usuários é feito pela administração do sistema.
          </p>
        </div>
      </section>
    </main>
  );
}
