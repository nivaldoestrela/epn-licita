import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/brand-logo";
import { PainelNav } from "@/components/painel-nav";
import { createClient } from "@/lib/supabase/server";
import { sair } from "./actions";

export default async function PainelLayout({ children }: { children: ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: perfil } = await supabase
    .from("profiles")
    .select("nome, email")
    .eq("id", user.id)
    .maybeSingle();

  const nome = (perfil?.nome as string | undefined) || user.email || "";
  const email = (perfil?.email as string | undefined) || user.email || "";

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-18 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex items-center gap-6">
            <BrandLogo href="/painel" />
            <PainelNav />
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold leading-tight text-navy-900">{nome}</p>
              <p className="text-xs leading-tight text-slate-500">{email}</p>
            </div>
            <form action={sair}>
              <button
                type="submit"
                className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-navy-900 transition-colors hover:border-navy-200 hover:bg-navy-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-petrol-600"
              >
                Sair
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10 sm:px-8 sm:py-12">{children}</main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-1 px-5 py-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>EPN Licita · dados públicos oficiais do PNCP</p>
          <p>Alterações no perfil recalculam a pontuação das oportunidades na hora.</p>
        </div>
      </footer>
    </div>
  );
}
