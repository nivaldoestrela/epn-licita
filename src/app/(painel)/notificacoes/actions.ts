"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function marcarLida(formData: FormData): Promise<void> {
  const id = String(formData.get("notificacao_id") ?? "").trim();
  if (!id) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  await supabase.from("notifications").update({ lida: true }).eq("id", id).eq("user_id", user.id);
  revalidatePath("/notificacoes");
}

export async function marcarTodasLidas(): Promise<void> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  await supabase.from("notifications").update({ lida: true }).eq("user_id", user.id).eq("lida", false);
  revalidatePath("/notificacoes");
}

export async function excluirNotificacao(formData: FormData): Promise<void> {
  const id = String(formData.get("notificacao_id") ?? "").trim();
  if (!id) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  await supabase.from("notifications").delete().eq("id", id).eq("user_id", user.id);
  revalidatePath("/notificacoes");
}
