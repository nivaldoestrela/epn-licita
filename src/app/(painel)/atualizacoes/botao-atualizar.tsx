"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { dispararAtualizacao, type AtualizacaoState } from "./actions";

const initialState: AtualizacaoState = { status: "idle", message: null };

export function BotaoAtualizar({ configurado }: { configurado: boolean }) {
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(dispararAtualizacao, initialState);

  // Depois de disparar, recarrega a página por 30 s para mostrar a execução nova.
  useEffect(() => {
    if (state.status !== "ok") return;
    const timer = setInterval(() => router.refresh(), 5000);
    const parar = setTimeout(() => clearInterval(timer), 30000);
    return () => {
      clearInterval(timer);
      clearTimeout(parar);
    };
  }, [state, router]);

  return (
    <div className="space-y-3">
      <form action={formAction}>
        <button
          type="submit"
          disabled={!configurado || isPending}
          className="rounded-full bg-petrol-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-petrol-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-petrol-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isPending ? "Disparando..." : "Atualizar agora"}
        </button>
      </form>

      {state.message ? (
        <p
          role={state.status === "erro" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm ${
            state.status === "ok"
              ? "border-teal-200 bg-teal-50 text-teal-800"
              : "border-amber-200 bg-amber-50 text-amber-900"
          }`}
        >
          {state.message}
        </p>
      ) : null}
    </div>
  );
}

// Enquanto houver execução em andamento, recarrega os dados da página a cada 10 s.
export function AutoAtualizar({ ativo }: { ativo: boolean }) {
  const router = useRouter();

  useEffect(() => {
    if (!ativo) return;
    const timer = setInterval(() => router.refresh(), 10000);
    return () => clearInterval(timer);
  }, [ativo, router]);

  return null;
}
