import Link from "next/link";
import { BrandLogo } from "./brand-logo";

export function SiteFooter() {
  return (
    <footer className="border-t border-slate-200 bg-slate-50">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 sm:px-8 md:flex-row md:items-center md:justify-between">
        <div className="space-y-3">
          <BrandLogo />
          <p className="max-w-md text-sm leading-relaxed text-slate-500">
            Inteligência de licitações públicas para os segmentos de informática,
            áudio e vídeo e eletrônicos.
          </p>
        </div>

        <div className="flex flex-col gap-2 text-sm text-slate-500 md:items-end">
          <p>
            Fonte de dados:{" "}
            <a
              href="https://pncp.gov.br"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-navy-900 underline decoration-slate-300 underline-offset-4 transition-colors hover:text-petrol-700"
            >
              Portal Nacional de Contratações Públicas
            </a>
          </p>
          <Link
            href="/login"
            className="font-semibold text-petrol-700 transition-colors hover:text-petrol-800"
          >
            Acessar o painel
          </Link>
          <p className="text-xs text-slate-400">
            © {new Date().getFullYear()} EPN Licita. Todos os direitos reservados.
          </p>
        </div>
      </div>
    </footer>
  );
}
