"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { configGithub } from "@/lib/github";

export type AtualizacaoState = {
  status: "idle" | "ok" | "erro";
  message: string | null;
};

export async function dispararAtualizacao(
  _anterior: AtualizacaoState,
): Promise<AtualizacaoState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { status: "erro", message: "Sua sessão expirou. Entre novamente." };
  }

  const { token, repositorio, workflow, ref } = configGithub();

  if (!token || !repositorio) {
    return {
      status: "erro",
      message:
        "Disparo manual não configurado. Defina GITHUB_ACTIONS_TOKEN e GITHUB_REPOSITORY no servidor (e na Vercel).",
    };
  }

  const cabecalhos = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
  };

  try {
    // Sem ref configurada, usa o branch padrão do repositório.
    let branch = ref;
    if (!branch) {
      const respostaRepo = await fetch(`https://api.github.com/repos/${repositorio}`, {
        headers: cabecalhos,
        cache: "no-store",
      });
      if (!respostaRepo.ok) {
        return {
          status: "erro",
          message: mensagemErroGitHub(respostaRepo.status, "repositório", repositorio),
        };
      }
      const dadosRepo = (await respostaRepo.json()) as { default_branch?: string };
      branch = dadosRepo.default_branch || "main";
    }

    const resposta = await fetch(
      `https://api.github.com/repos/${repositorio}/actions/workflows/${encodeURIComponent(workflow)}/dispatches`,
      {
        method: "POST",
        headers: { ...cabecalhos, "Content-Type": "application/json" },
        body: JSON.stringify({ ref: branch }),
        cache: "no-store",
      },
    );

    if (resposta.status !== 204) {
      return {
        status: "erro",
        message: mensagemErroGitHub(resposta.status, "workflow", workflow),
      };
    }

    revalidatePath("/atualizacoes");
    return {
      status: "ok",
      message:
        "Coleta disparada no GitHub Actions. O andamento aparece abaixo em alguns segundos.",
    };
  } catch {
    return {
      status: "erro",
      message: "Não foi possível falar com o GitHub agora. Tente novamente em instantes.",
    };
  }
}

function mensagemErroGitHub(status: number, alvo: string, valor: string): string {
  if (status === 401) return "O token do GitHub foi recusado. Verifique GITHUB_ACTIONS_TOKEN.";
  if (status === 403)
    return "O token do GitHub não tem permissão para disparar o workflow. Dê acesso de Actions: leitura e escrita.";
  if (status === 404)
    return `Não encontrei o ${alvo} "${valor}" no GitHub. Verifique GITHUB_REPOSITORY e GITHUB_WORKFLOW_FILE.`;
  if (status === 422)
    return "O GitHub recusou o disparo. Verifique se o branch existe e se o workflow tem workflow_dispatch.";
  return `O GitHub respondeu com erro ${status}. Tente novamente em instantes.`;
}
