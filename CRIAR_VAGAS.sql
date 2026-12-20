-- ==============================================================
-- VAGAS DE EMPREGO/SERVIÇO — SQL Editor do Supabase
-- Idempotente (pode rodar de novo).
-- Membro cadastra → status 'pendente'; admin aprova → 'aprovado'.
-- ==============================================================

create table if not exists jobs (
  id uuid primary key default gen_random_uuid(),
  member_id uuid references members(id) on delete set null,
  tipo_vaga text not null default 'efetiva',   -- temporaria | efetiva
  contratacao text not null default 'clt',     -- clt | prestacao
  local text,
  horario text,
  tipo_servico text,
  beneficios text,
  contato_whatsapp text,
  status text not null default 'pendente',     -- pendente | aprovado
  created_at timestamptz not null default now()
);

alter table jobs enable row level security;

-- Coluna nova pra quem já criou a tabela antes
alter table jobs add column if not exists contratacao text not null default 'clt';

grant select, insert, update, delete on jobs to authenticated;

-- Leitura: aprovadas pra todos; pendentes pro autor e pra líderes
drop policy if exists "Jobs select" on jobs;
create policy "Jobs select" on jobs
  for select using (
    status = 'aprovado'
    or member_id = (select id from members where email = public.app_email())
    or public.is_leader()
  );

-- Escrita: só o próprio membro cadastra pra si
drop policy if exists "Jobs insert" on jobs;
create policy "Jobs insert" on jobs
  for insert with check (
    member_id = (select id from members where email = public.app_email())
  );

-- Edição/exclusão: autor ou líder (aprovar, corrigir, remover)
drop policy if exists "Jobs update" on jobs;
create policy "Jobs update" on jobs
  for update using (
    member_id = (select id from members where email = public.app_email())
    or public.is_leader()
  );

drop policy if exists "Jobs delete" on jobs;
create policy "Jobs delete" on jobs
  for delete using (
    member_id = (select id from members where email = public.app_email())
    or public.is_leader()
  );

-- Recarrega o cache do PostgREST (some "column not found in schema cache")
notify pgrst, 'reload schema';

-- FIM. Tela Vagas no menu: cadastro com aprovação do admin.
