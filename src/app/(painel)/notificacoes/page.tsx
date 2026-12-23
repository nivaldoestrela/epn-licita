import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatarDataHora } from "@/lib/formato";
import { excluirNotificacao, marcarLida, marcarTodasLidas } from "./actions";

export const metadata: Metadata = {
  title: "Notificações",
  description: "Central interna de notificações: novas oportunidades A/B, documentos, alterações e lembretes.",
};

const ROTULOS_TIPO: Record<string, string> = {
  oportunidade_ab: "Nova oportunidade A/B",
  alteracao_edital: "Edital alterado",
  documento_novo: "Documento novo",
  documento_substituido: "Documento substituído",
  lembrete: "Lembrete",
};

const ESTILO_TIPO: Record<string, string> = {
  oportunidade_ab: "border-teal-200 bg-teal-50 text-teal-700",
  alteracao_edital: "border-amber-200 bg-amber-50 text-amber-900",
  documento_novo: "border-sky-200 bg-sky-50 text-sky-800",
  documento_substituido: "border-slate-200 bg-slate-50 text-slate-600",
  lembrete: "border-rose-200 bg-rose-50 text-rose-800",
};

type Notificacao = {
  id: string;
  opportunity_id: string | null;
  tipo: string;
  mensagem: string;
  lida: boolean;
  criado_em: string;
  canal: string;
};

export default async function NotificacoesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Lembretes vencidos viram notificação interna (uma vez por lembrete/mensagem).
  if (user) {
    const agora = new Date().toISOString();
    const { data: vencendo } = await supabase
      .from("reminders")
      .select("opportunity_id, mensagem, data_lembrete")
      .eq("concluido", false)
      .lte("data_lembrete", agora);
    const lembretesVencidos = (vencendo ?? []) as Array<{ opportunity_id: string; mensagem: string | null }>;
    if (lembretesVencidos.length > 0) {
      const { data: existentes } = await supabase
        .from("notifications")
        .select("opportunity_id, mensagem")
        .eq("tipo", "lembrete");
      const chaves = new Set(
        ((existentes ?? []) as Array<{ opportunity_id: string | null; mensagem: string }>).map(
          (n) => `${n.opportunity_id ?? ""}|${n.mensagem}`,
        ),
      );
      const novas = lembretesVencidos
        .map((r) => ({
          opportunity_id: r.opportunity_id,
          mensagem: `Lembrete: ${r.mensagem || "sem mensagem"}`,
        }))
        .filter((n) => !chaves.has(`${n.opportunity_id}|${n.mensagem}`))
        .map((n) => ({ ...n, user_id: user.id, tipo: "lembrete", canal: "interno" }));
      if (novas.length > 0) {
        await supabase.from("notifications").insert(novas);
      }
    }
  }

  const { data, error } = await supabase
    .from("notifications")
    .select("id, opportunity_id, tipo, mensagem, lida, criado_em, canal")
    .order("criado_em", { ascending: false })
    .limit(100);
  const notificacoes = (data ?? []) as Notificacao[];
  const naoLidas = notificacoes.filter((n) => !n.lida).length;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-3xl">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-petrol-700">Avisos</p>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-navy-950 sm:text-3xl">Notificações</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Central interna com novas oportunidades de nível A/B que casam com o seu perfil, alterações de
            edital, documentos novos ou substituídos e lembretes vencendo. Nada é enviado por e-mail ou
            WhatsApp; a coluna <span className="font-mono text-xs">canal</span> já está pronta para esses
            canais no futuro.
          </p>
        </div>
        {naoLidas > 0 ? (
          <form action={marcarTodasLidas}>
            <button
              type="submit"
              className="rounded-full border border-navy-900 bg-white px-4 py-2 text-sm font-semibold text-navy-900 transition-colors hover:bg-navy-50"
            >
              Marcar todas como lidas ({naoLidas})
            </button>
          </form>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Não foi possível carregar as notificações agora. Recarregue a página em instantes.
        </p>
      ) : null}

      {!error && notificacoes.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Nenhuma notificação por aqui. Elas aparecem quando o coletor encontrar oportunidades de nível A/B
          para o seu perfil, novos documentos, alterações ou quando houver lembretes vencendo.
        </div>
      ) : null}

      {notificacoes.length > 0 ? (
        <ul className="space-y-3">
          {notificacoes.map((n) => (
            <li
              key={n.id}
              className={`rounded-2xl border p-4 sm:p-5 ${
                n.lida ? "border-slate-200 bg-white" : "border-petrol-200 bg-petrol-50/40"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${ESTILO_TIPO[n.tipo] ?? "border-slate-200 bg-slate-50 text-slate-600"}`}
                    >
                      {ROTULOS_TIPO[n.tipo] ?? n.tipo}
                    </span>
                    {!n.lida ? (
                      <span className="inline-flex items-center rounded-full bg-petrol-700 px-2 py-0.5 text-xs font-bold text-white">
                        Não lida
                      </span>
                    ) : null}
                    <span className="text-xs text-slate-500">
                      {formatarDataHora(n.criado_em)} · canal: {n.canal === "interno" ? "interno" : n.canal}
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-navy-900">{n.mensagem}</p>
                  {n.opportunity_id ? (
                    <Link
                      href={`/oportunidades/${n.opportunity_id}`}
                      className="mt-1 inline-block text-sm font-semibold text-petrol-700 underline underline-offset-4"
                    >
                      Abrir ficha da oportunidade
                    </Link>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-3 text-xs">
                  {!n.lida ? (
                    <form action={marcarLida}>
                      <input type="hidden" name="notificacao_id" value={n.id} />
                      <button type="submit" className="font-semibold text-petrol-700 underline underline-offset-4">
                        Marcar como lida
                      </button>
                    </form>
                  ) : null}
                  <form action={excluirNotificacao}>
                    <input type="hidden" name="notificacao_id" value={n.id} />
                    <button type="submit" className="font-semibold text-rose-700 underline underline-offset-4">
                      Excluir
                    </button>
                  </form>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
