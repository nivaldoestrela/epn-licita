# EPN Licita — manual curto de operação

O EPN Licita roda em três peças gratuitas:

- **Vercel (plano Hobby)**: hospeda o site e as rotas do servidor.
- **Supabase (plano Free)**: banco, login e Storage.
- **GitHub Actions**: executa o coletor do PNCP todos os dias às 23h30 (Brasília) e no botão "Atualizar agora".

A IA documental (Google Gemini) só roda quando o usuário clica em "Analisar com IA" na ficha e confirma. Não há serviço pago.

## 1. Deploy na Vercel

1. Crie a conta gratuita em https://vercel.com (plano Hobby).
2. Clique em **Add New → Project** e importe o repositório `nivaldoestrela/epn-licita` do GitHub.
3. Confira as opções de importação:
   - **Framework Preset**: Next.js (detectado sozinho).
   - **Root Directory**: vazio (a raiz do repositório).
   - **Build Command**: `npm run build` (padrão).
   - **Node.js Version**: 24.x (o `package.json` fixa `"engines": { "node": "24.x" }`).
4. Em **Environment Variables**, adicione as variáveis abaixo. Marque **Production** e **Preview**.
5. Clique em **Deploy**. O endereço público fica parecido com `https://epn-licita.vercel.app`.
6. Para mudar uma variável depois: **Project → Settings → Environment Variables** e faça um novo deploy (**Deployments → ⋯ → Redeploy**).

### Variáveis de ambiente

| Variável | Obrigatória | Para que serve | Onde está o valor |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Sim | Endereço do projeto Supabase | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Sim | Chave pública do Supabase (login) | Supabase → Project Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | Sim | Chave secreta do Supabase (servidor) | Supabase → Project Settings → API |
| `GEMINI_API_KEY` | Opcional | Liga a IA documental | Google AI Studio → API key |
| `GITHUB_ACTIONS_TOKEN` | Opcional | Botão "Atualizar agora" | GitHub → Settings → Developer settings → Personal access tokens (permissão Actions: read/write) no repositório |
| `GITHUB_REPOSITORY` | Opcional | Dono/nome do repositório do botão | `nivaldoestrela/epn-licita` |

Opcionais adicionais: `GEMINI_MODEL` (padrão `gemini-3.1-flash-lite`), `GITHUB_WORKFLOW_FILE` (padrão `coletor.yml`), `GITHUB_ACTIONS_REF`.

Sem `GEMINI_API_KEY` o site funciona; a ficha só mostra o aviso de que a IA não está configurada. Sem `GITHUB_ACTIONS_TOKEN` o botão "Atualizar agora" explica o que falta; a coleta agendada do GitHub continua.

> Segredo nunca vai para o repositório (ele é público). As variáveis ficam só no `.env.local` (local) e nas configurações da Vercel e do GitHub Actions. O `.env.example` não tem valores.

## 2. Depois do primeiro deploy

1. Abra o endereço `*.vercel.app` e entre com o e-mail e a senha do usuário já cadastrado no Supabase.
2. Veja se o painel carrega as oportunidades e o perfil EPN aparece em **Perfil**.
3. Abra uma ficha com documentos e clique em **Analisar com IA** (precisa de `GEMINI_API_KEY`).
4. Clique em **Atualizar agora** na página **Atualizações** (precisa de `GITHUB_ACTIONS_TOKEN` e `GITHUB_REPOSITORY`). O link deve levar ao workflow `coletor.yml` no GitHub.
5. O login usa e-mail e senha; não é preciso configurar URL de redirecionamento no Supabase.

## 3. Rotina diária

- **Coleta automática**: GitHub Actions → workflow "Coletor PNCP", todos os dias às 23h30 de Brasília (`30 2 * * *` em UTC). Cada execução traz o que foi publicado no PNCP naquele dia e grava início, fim, duração e resultado na página **Atualizações**.
- **Coleta manual**: botão **Atualizar agora** no painel.
- **IA documental**: só pelo botão "Analisar com IA" na ficha, com confirmação de custo zero.
- **Novos usuários**: crie pelo painel do Supabase (Authentication → Users). O site não tem cadastro aberto.

## 4. Limites grátis e o que fazer

- **Supabase Free pausa após 7 dias sem uso.** A coleta diária mantém o banco ativo. Se pausar, entre no painel do Supabase e clique em **Restore**; o site volta a funcionar sem mudar código.
- **Supabase Free**: 500 MB de banco e 1 GB de Storage. A cópia local de documentos para no teto de `PNCP_STORAGE_LIMITE_MB` (padrão 850 MB); o download oficial do PNCP continua funcionando.
- **GitHub Actions**: grátis em repositório público. O coletor tem teto de 80 minutos (`PNCP_ORCAMENTO_MS`) e limite de 100 minutos no workflow; se não terminar, continua na execução seguinte.
- **Vercel Hobby**: funções podem rodar até 300 s; a análise de IA e o ZIP têm teto de 60 s. O plano Hobby é para uso não comercial; se o uso for comercial, avalie o plano pago ou outra hospedagem.
- **Gemini**: camada gratuita. Se o limite acabar, a ficha mostra a mensagem do provedor e deixa tentar de novo; nenhum serviço pago é acionado.

## 5. Problemas comuns

- **"Supabase não configurado"**: faltam `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` na Vercel; refaça o deploy depois de salvar.
- **"A IA documental não está configurada"**: falta `GEMINI_API_KEY`.
- **"O Gemini está indisponível"**: alta demanda ou modelo ocupado; tente de novo em alguns minutos. Outro modelo grátis pode ser escolhido em `GEMINI_MODEL`.
- **Botão "Atualizar agora" não dispara**: confira `GITHUB_ACTIONS_TOKEN` (permissão Actions: read/write) e `GITHUB_REPOSITORY`.
- **Coleta agendada parada**: confira em GitHub → Actions → "Coletor PNCP" se o workflow está ativo e se os secrets `SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` estão cadastrados no repositório.
