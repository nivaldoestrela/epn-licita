import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import type { SearchProfile } from "@/lib/perfis";
import { PerfilForm } from "./perfil-form";

export const metadata: Metadata = {
  title: "Perfis de busca",
  description: "Edite os perfis de busca que filtram e pontuam as oportunidades do EPN Licita.",
};

export default async function PerfilPage() {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("search_profiles")
    .select("*")
    .order("criado_em", { ascending: true });

  const perfis = (data ?? []) as SearchProfile[];

  return (
    <div className="space-y-8">
      <div className="max-w-3xl">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-petrol-700">
          Configuração
        </p>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-navy-950 sm:text-3xl">
          Perfis de busca
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Cada perfil define o que o EPN Licita deve procurar no PNCP e como pontuar cada
          oportunidade. Tudo aqui é editável e vale sem alterar código.
        </p>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          Não foi possível carregar os perfis agora. Recarregue a página em instantes.
        </p>
      ) : null}

      {!error && perfis.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Nenhum perfil encontrado para a sua conta. Só a administração cria perfis iniciais; se
          você acabou de criar o usuário, saia e entre novamente. Se o problema continuar,{" "}
          <Link href="/perfil" className="font-semibold text-petrol-700 underline underline-offset-4">
            recarregue a página
          </Link>
          .
        </div>
      ) : null}

      {perfis.map((perfil) => (
        <section
          key={perfil.id}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_20px_50px_-35px_rgba(11,37,69,0.35)] sm:p-8"
        >
          <div className="mb-6 flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-5">
            <div>
              <h2 className="text-lg font-extrabold tracking-tight text-navy-900">{perfil.nome}</h2>
              <p className="mt-1 text-sm text-slate-500">
                {perfil.palavras_chave.length} palavra(s)-chave · {perfil.estados.length} estado(s)
                {perfil.ativo ? "" : " · inativo"}
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                perfil.ativo
                  ? "border-teal-200 bg-teal-50 text-teal-700"
                  : "border-slate-200 bg-slate-50 text-slate-500"
              }`}
            >
              <span
                className={`size-1.5 rounded-full ${perfil.ativo ? "bg-teal-500" : "bg-slate-400"}`}
              />
              {perfil.ativo ? "Ativo" : "Inativo"}
            </span>
          </div>

          <PerfilForm key={perfil.id} perfil={perfil} />
        </section>
      ))}
    </div>
  );
}
