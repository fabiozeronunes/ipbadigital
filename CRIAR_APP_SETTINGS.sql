-- ==============================================================
-- AJUSTES DA APP (logomarca, cor do cabeçalho, dados da igreja)
-- SQL Editor do Supabase. Idempotente (pode rodar de novo).
-- ==============================================================

create table if not exists app_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz default now()
);

alter table app_settings enable row level security;

grant select, insert, update, delete on app_settings to authenticated;

-- Leitura: todos os logados (a Home mostra dados da igreja)
drop policy if exists "Settings read" on app_settings;
create policy "Settings read" on app_settings
  for select using (true);

-- Escrita: só administrador
drop policy if exists "Settings admin write" on app_settings;
create policy "Settings admin write" on app_settings
  for all
  using ((auth.jwt() -> 'user_metadata' ->> 'function_role') = 'admin')
  with check ((auth.jwt() -> 'user_metadata' ->> 'function_role') = 'admin');

-- Recarrega o cache do PostgREST (some "column not found in schema cache")
notify pgrst, 'reload schema';

-- FIM. Painel de Controle ganha: logomarca, cor do cabeçalho e dados da igreja.
