// Configuração do GitHub Actions lida só no servidor. Nunca vai para o navegador.
export type GithubConfig = {
  token: string | undefined;
  repositorio: string | undefined;
  workflow: string;
  ref: string | undefined;
};

export function configGithub(): GithubConfig {
  return {
    token: process.env.GITHUB_ACTIONS_TOKEN?.trim(),
    repositorio: process.env.GITHUB_REPOSITORY?.trim(),
    workflow: process.env.GITHUB_WORKFLOW_FILE?.trim() || "coletor.yml",
    ref: process.env.GITHUB_ACTIONS_REF?.trim(),
  };
}

export function githubConfigurado(): boolean {
  const { token, repositorio } = configGithub();
  return Boolean(token && repositorio);
}
