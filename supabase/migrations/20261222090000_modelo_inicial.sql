-- EPN Licita — Fase 2: modelo de dados, RLS, triggers e seed do perfil inicial EPN.
-- Idempotente: pode ser executada mais de uma vez sem duplicar objetos nem dados.

-- ---------------------------------------------------------------------------
-- Funções auxiliares
-- ---------------------------------------------------------------------------

create or replace function public.set_atualizado_em()
returns trigger
language plpgsql
as $$
begin
  new.atualizado_em = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------

-- Perfil do usuário do painel (id = auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null default '',
  email text not null,
  criado_em timestamptz not null default now()
);

-- Perfis de busca independentes por usuário (tudo editável sem mexer em código)
create table if not exists public.search_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  nome text not null,
  nicho text not null default '',
  segmentos text[] not null default '{}',
  produtos_servicos text not null default 'produtos'
    check (produtos_servicos in ('produtos', 'servicos', 'ambos')),
  palavras_chave text[] not null default '{}',
  palavras_negativas text[] not null default '{}',
  cnaes text[] not null default '{}',
  catmat text[] not null default '{}',
  catser text[] not null default '{}',
  estados text[] not null default '{}',
  municipios text[] not null default '{}',
  abrangencia text not null default 'nacional'
    check (abrangencia in ('nacional', 'estadual', 'municipal')),
  valor_min numeric(14, 2),
  valor_max numeric(14, 2),
  ativo boolean not null default true,
  -- pesos jsonb: pesos positivos (0 a 100), palavra_negativa (penalidade, >= 0)
  -- e limiares dos níveis (nivel_a >= 70, nivel_b >= 40).
  pesos jsonb not null default
    '{"palavras_chave":35,"contexto_semantico":15,"catmat_catser":20,"cnae":10,"localidade":10,"valor":5,"aderencia":5,"palavra_negativa":30,"limiares":{"nivel_a":70,"nivel_b":40}}'::jsonb,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint search_profiles_valor_faixa
    check (valor_min is null or valor_max is null or valor_min <= valor_max)
);

create index if not exists search_profiles_user_id_idx
  on public.search_profiles (user_id);

-- Cache de órgãos
create table if not exists public.orgaos (
  cnpj text primary key,
  razao_social text,
  esfera text,
  poder text,
  uf text,
  municipio text,
  codigo_ibge text
);

-- Oportunidades do PNCP (sem duplicidade por numero_controle_pncp)
create table if not exists public.opportunities (
  id uuid primary key default gen_random_uuid(),
  numero_controle_pncp text not null unique,
  orgao_cnpj text,
  ano_compra integer,
  sequencial_compra integer,
  modalidade_id integer,
  modalidade_nome text,
  objeto_compra text,
  objeto_normalizado text,
  valor_total_estimado numeric(16, 2),
  data_publicacao timestamptz,
  data_abertura_proposta timestamptz,
  data_encerramento_proposta timestamptz,
  situacao_compra_nome text,
  uf text,
  municipio text,
  modo_disputa text,
  criterio_julgamento text,
  amparo_legal text,
  srp boolean,
  link_sistema_origem text,
  valor_total_homologado numeric(16, 2),
  hash_conteudo text,
  primeira_vez_visto_em timestamptz not null default now(),
  ultima_alteracao_em timestamptz not null default now(),
  status_analise text not null default 'nao_analisado'
);

create index if not exists opportunities_uf_data_publicacao_idx
  on public.opportunities (uf, data_publicacao);
create index if not exists opportunities_data_encerramento_idx
  on public.opportunities (data_encerramento_proposta);
create index if not exists opportunities_valor_estimado_idx
  on public.opportunities (valor_total_estimado);
create index if not exists opportunities_objeto_tsv_idx
  on public.opportunities
  using gin (to_tsvector('portuguese', coalesce(objeto_normalizado, '')));

-- Resultado da filtragem por perfil
create table if not exists public.opportunity_matches (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  search_profile_id uuid not null references public.search_profiles (id) on delete cascade,
  pontuacao numeric(5, 2) not null check (pontuacao >= 0 and pontuacao <= 100),
  nivel text not null check (nivel in ('A', 'B', 'C')),
  motivos jsonb not null default '[]'::jsonb,
  calculado_em timestamptz not null default now(),
  unique (opportunity_id, search_profile_id)
);

create index if not exists opportunity_matches_perfil_idx
  on public.opportunity_matches (search_profile_id, nivel, pontuacao desc);

-- Documentos do edital
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  sequencial_documento integer not null,
  titulo text,
  tipo_documento_nome text,
  categoria text not null default 'Outro'
    check (categoria in (
      'Edital', 'TR', 'ETP', 'Projeto Básico/Executivo', 'Anexo', 'Planilha',
      'Minuta', 'Modelo', 'Complementar', 'Retificação', 'Comunicado', 'Outro'
    )),
  status text not null default 'novo'
    check (status in ('novo', 'baixado', 'substituido', 'indisponivel')),
  url_oficial text,
  storage_path text,
  tamanho_bytes bigint,
  hash text,
  visto_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (opportunity_id, sequencial_documento, hash)
);

create index if not exists documents_opportunity_idx
  on public.documents (opportunity_id);

-- Histórico de eventos da oportunidade
create table if not exists public.opportunity_history (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  tipo_evento text not null,
  descricao text,
  dados jsonb,
  criado_em timestamptz not null default now()
);

create index if not exists opportunity_history_opportunity_idx
  on public.opportunity_history (opportunity_id, criado_em desc);

-- Favoritos
create table if not exists public.favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  criado_em timestamptz not null default now(),
  unique (user_id, opportunity_id)
);

-- Notas
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  texto text not null default '',
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists notes_user_opportunity_idx
  on public.notes (user_id, opportunity_id);

-- Lembretes
create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  data_lembrete timestamptz not null,
  mensagem text,
  concluido boolean not null default false,
  criado_em timestamptz not null default now()
);

create index if not exists reminders_user_idx
  on public.reminders (user_id, data_lembrete);

-- Decisões do usuário
create table if not exists public.decisions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  decisao text not null check (decisao in ('participar', 'analisar', 'descartar')),
  justificativa text,
  criado_em timestamptz not null default now()
);

create index if not exists decisions_user_opportunity_idx
  on public.decisions (user_id, opportunity_id);

-- Execuções do coletor
create table if not exists public.sync_runs (
  id uuid primary key default gen_random_uuid(),
  origem text not null check (origem in ('cron', 'manual')),
  iniciado_em timestamptz not null default now(),
  finalizado_em timestamptz,
  duracao_ms integer,
  status text not null check (status in ('sucesso', 'parcial', 'erro')),
  data_inicial date,
  data_final date,
  registros_lidos integer not null default 0,
  novos integer not null default 0,
  alterados integer not null default 0,
  erros integer not null default 0,
  detalhes jsonb
);

create index if not exists sync_runs_iniciado_em_idx
  on public.sync_runs (iniciado_em desc);

-- Notificações internas (canal pronto para e-mail/WhatsApp futuro)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  opportunity_id uuid references public.opportunities (id) on delete cascade,
  tipo text not null,
  mensagem text not null,
  lida boolean not null default false,
  criado_em timestamptz not null default now(),
  canal text not null default 'interno' check (canal in ('interno', 'email', 'whatsapp'))
);

create index if not exists notifications_user_idx
  on public.notifications (user_id, lida, criado_em desc);

-- Análises de IA sob demanda
create table if not exists public.ai_analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  status text not null default 'pendente' check (status in ('pendente', 'concluida', 'erro')),
  modelo text,
  resultado jsonb,
  tokens integer,
  criado_em timestamptz not null default now()
);

create index if not exists ai_analyses_user_opportunity_idx
  on public.ai_analyses (user_id, opportunity_id);

-- ---------------------------------------------------------------------------
-- Triggers de atualizado_em
-- ---------------------------------------------------------------------------

drop trigger if exists search_profiles_atualizado_em on public.search_profiles;
create trigger search_profiles_atualizado_em
  before update on public.search_profiles
  for each row execute function public.set_atualizado_em();

drop trigger if exists documents_atualizado_em on public.documents;
create trigger documents_atualizado_em
  before update on public.documents
  for each row execute function public.set_atualizado_em();

drop trigger if exists notes_atualizado_em on public.notes;
create trigger notes_atualizado_em
  before update on public.notes
  for each row execute function public.set_atualizado_em();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.search_profiles enable row level security;
alter table public.orgaos enable row level security;
alter table public.opportunities enable row level security;
alter table public.opportunity_matches enable row level security;
alter table public.documents enable row level security;
alter table public.opportunity_history enable row level security;
alter table public.favorites enable row level security;
alter table public.notes enable row level security;
alter table public.reminders enable row level security;
alter table public.decisions enable row level security;
alter table public.sync_runs enable row level security;
alter table public.notifications enable row level security;
alter table public.ai_analyses enable row level security;

-- profiles: cada usuário lê e edita apenas o próprio perfil
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- search_profiles: apenas o dono
drop policy if exists "search_profiles_owner_all" on public.search_profiles;
create policy "search_profiles_owner_all" on public.search_profiles
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Catálogo compartilhado: leitura para usuários autenticados.
-- Escrita é feita apenas pelo coletor com service role (que ignora RLS).
drop policy if exists "orgaos_select_authenticated" on public.orgaos;
create policy "orgaos_select_authenticated" on public.orgaos
  for select to authenticated using (true);

drop policy if exists "opportunities_select_authenticated" on public.opportunities;
create policy "opportunities_select_authenticated" on public.opportunities
  for select to authenticated using (true);

drop policy if exists "opportunity_matches_select_authenticated" on public.opportunity_matches;
create policy "opportunity_matches_select_authenticated" on public.opportunity_matches
  for select to authenticated using (true);

drop policy if exists "documents_select_authenticated" on public.documents;
create policy "documents_select_authenticated" on public.documents
  for select to authenticated using (true);

drop policy if exists "opportunity_history_select_authenticated" on public.opportunity_history;
create policy "opportunity_history_select_authenticated" on public.opportunity_history
  for select to authenticated using (true);

drop policy if exists "sync_runs_select_authenticated" on public.sync_runs;
create policy "sync_runs_select_authenticated" on public.sync_runs
  for select to authenticated using (true);

-- Tabelas por usuário: acesso total somente ao dono
drop policy if exists "favorites_owner_all" on public.favorites;
create policy "favorites_owner_all" on public.favorites
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "notes_owner_all" on public.notes;
create policy "notes_owner_all" on public.notes
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "reminders_owner_all" on public.reminders;
create policy "reminders_owner_all" on public.reminders
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "decisions_owner_all" on public.decisions;
create policy "decisions_owner_all" on public.decisions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "notifications_owner_all" on public.notifications;
create policy "notifications_owner_all" on public.notifications
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "ai_analyses_owner_all" on public.ai_analyses;
create policy "ai_analyses_owner_all" on public.ai_analyses
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Seed do perfil inicial EPN (dados da seção 0 do plano)
-- ---------------------------------------------------------------------------

create or replace function public.criar_perfil_inicial_epn(
  p_user_id uuid,
  p_email text,
  p_nome text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, nome, email)
  values (
    p_user_id,
    coalesce(nullif(btrim(p_nome), ''), split_part(p_email, '@', 1)),
    p_email
  )
  on conflict (id) do nothing;

  if not exists (
    select 1 from public.search_profiles where user_id = p_user_id
  ) then
    insert into public.search_profiles (
      user_id,
      nome,
      nicho,
      segmentos,
      produtos_servicos,
      palavras_chave,
      palavras_negativas,
      cnaes,
      catmat,
      catser,
      estados,
      municipios,
      abrangencia,
      valor_min,
      valor_max,
      ativo
    )
    values (
      p_user_id,
      'EPN Licita — perfil inicial',
      'Informática, áudio e vídeo, eletrônicos',
      array['Informática', 'Áudio e vídeo', 'Eletrônicos'],
      'produtos',
      array[
        'informática', 'hardware', 'periféricos', 'eletrônicos', 'áudio e vídeo',
        'computador', 'notebook', 'desktop', 'servidor', 'monitor', 'teclado',
        'mouse', 'impressora', 'scanner', 'toner', 'cartucho', 'projetor',
        'tela de projeção', 'câmera', 'microfone', 'caixa de som', 'amplificador',
        'mixer', 'mesa de som', 'headset', 'webcam', 'switch', 'roteador',
        'cabeamento estruturado', 'nobreak', 'tablet', 'HD externo', 'SSD',
        'pen drive', 'televisor', 'painel de LED', 'equipamento de videoconferência'
      ],
      array[
        'manutenção de veículos', 'obra', 'reforma', 'serviço de limpeza',
        'gêneros alimentícios', 'vigilância', 'mão de obra', 'locação de veículos'
      ],
      '{}',
      '{}',
      '{}',
      array['DF', 'TO', 'RS', 'SC', 'BA', 'GO', 'MS', 'MT', 'PR', 'RJ', 'SP', 'MG', 'ES'],
      '{}',
      'nacional',
      null,
      null,
      true
    );
  end if;
end;
$$;

-- Trigger em auth.users: todo usuário novo ganha perfil e perfil de busca EPN
create or replace function public.ao_criar_usuario()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.criar_perfil_inicial_epn(
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'nome', new.raw_user_meta_data ->> 'full_name', '')
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.ao_criar_usuario();

-- Permissões: só o trigger (via supabase_auth_admin) chama as funções de seed
revoke all on function public.criar_perfil_inicial_epn(uuid, text, text) from public, anon, authenticated;
revoke all on function public.ao_criar_usuario() from public, anon, authenticated;
grant execute on function public.ao_criar_usuario() to supabase_auth_admin;

-- Backfill: usuários que já existirem antes desta migração
do $$
declare
  u record;
begin
  for u in select id, email, raw_user_meta_data from auth.users loop
    perform public.criar_perfil_inicial_epn(
      u.id,
      u.email,
      coalesce(u.raw_user_meta_data ->> 'nome', u.raw_user_meta_data ->> 'full_name', '')
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permissões de tabela (a RLS acima limita o que cada papel pode ver/editar)
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from public, anon;
revoke all on all tables in schema public from authenticated;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage on schema public to authenticated, service_role;

alter default privileges in schema public revoke all on tables from public, anon;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant all on tables to service_role;
