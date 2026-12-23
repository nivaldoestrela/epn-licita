-- Fase 6: bucket privado para a cópia local dos documentos prioritários (1 GB grátis).
-- A escrita é feita pelo coletor com service role; o painel lê pelas rotas autenticadas
-- no servidor. Sem acesso público.
insert into storage.buckets (id, name, public)
values ('documentos', 'documentos', false)
on conflict (id) do nothing;
