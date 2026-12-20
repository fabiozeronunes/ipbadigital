-- ==============================================================
-- INFORMATIVOS: AGENDAMENTO + IMAGEM + AUDIÊNCIA POR FUNÇÃO/CARGO
-- SQL Editor do Supabase. Idempotente.
-- 1) image_url    — imagem do informativo
-- 2) scheduled_at — publicação agendada (aparece quando chegar a hora)
-- 3) audience     — { "roles": ["presbitero"], "cargos": ["Diácono"] }
--                   null = todo mundo vê
-- ==============================================================

alter table announcements add column if not exists image_url text;
alter table announcements add column if not exists scheduled_at timestamptz;
alter table announcements add column if not exists audience jsonb;

-- Índice pra filtrar agendados com frequência
create index if not exists announcements_scheduled_at_idx
  on announcements (scheduled_at);

-- Garantir leitura das novas colunas pra membros (policies da tabela valem)
grant select on announcements to authenticated;

-- 4) Upload de imagem do informativo (pasta anuncios/ do bucket) ----
drop policy if exists "Authenticated upload donations photos" on storage.objects;
create policy "Authenticated upload donations photos"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'imagens-evento'
  and (storage.foldername(name))[1] in ('doacoes', 'event-banners', 'home-banners', 'ebd', 'anuncios')
);

-- FIM. Tela Informativos (admin) ganha: upload de imagem, data/hora de
-- publicação e seleção de funções/cargos que podem ver.

-- Recarrega o cache do PostgREST (some "column not found in schema cache")
notify pgrst, 'reload schema';
