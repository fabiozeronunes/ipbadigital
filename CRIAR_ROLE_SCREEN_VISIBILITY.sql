-- ==============================================================
-- TELAS VISÍVEIS POR FUNÇÃO — SQL Editor do Supabase
-- Admin escolhe no Painel de Controle quais telas cada função
-- (admin, pastor, presbítero, diácono, líder de célula, membro,
-- visitante) vê no menu inferior.
-- Idempotente. Usa helpers do RODAR_NO_SUPABASE.sql (is_leader).
-- ==============================================================

create table if not exists role_screen_visibility (
  role text not null,
  screen_key text not null,
  visible boolean not null default true,
  updated_at timestamp with time zone default timezone('utc', now()),
  primary key (role, screen_key)
);

alter table role_screen_visibility enable row level security;

-- Leitura: todos logados (menu inferior precisa)
drop policy if exists "Everyone can view role screen visibility" on role_screen_visibility;
create policy "Everyone can view role screen visibility" on role_screen_visibility
  for select using (true);

-- Gerenciamento: apenas líderes
drop policy if exists "Leaders can manage role screen visibility" on role_screen_visibility;
create policy "Leaders can manage role screen visibility" on role_screen_visibility
  for all using (public.is_leader()) with check (public.is_leader());

grant select, insert, update, delete on role_screen_visibility to authenticated;

-- Sem seed: sem regra = comportamento padrão de cada função
-- (o Painel Admin mostra o padrão marcado e grava só o que mudar).

-- FIM. Painel Admin ganha seção "Telas por função".
