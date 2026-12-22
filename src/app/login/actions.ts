"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type LoginState = {
  error: string | null;
};

export async function login(
  _previousState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "Informe e-mail e senha." };
  }

  if (!email.includes("@")) {
    return { error: "Informe um e-mail válido." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    if (error.code === "invalid_credentials" || /invalid login credentials/i.test(error.message)) {
      return { error: "E-mail ou senha incorretos." };
    }
    if (error.code === "email_not_confirmed" || /email not confirmed/i.test(error.message)) {
      return { error: "Confirme o e-mail antes de entrar. Verifique sua caixa de entrada." };
    }
    if (error.code === "over_request_rate_limit" || error.status === 429) {
      return { error: "Muitas tentativas em pouco tempo. Espere alguns minutos e tente de novo." };
    }
    return { error: "Não foi possível entrar agora. Tente novamente em instantes." };
  }

  redirect("/perfil");
}
