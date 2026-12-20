-- ==============================================================
-- PEDIDOS DE ORAÇÃO — novas colunas do formulário
-- SQL Editor do Supabase. Idempotente (pode rodar de novo).
-- Campos: data, bairro, cidade, estado do pedido.
-- ==============================================================

alter table prayer_requests add column if not exists request_date date;
alter table prayer_requests add column if not exists bairro text;
alter table prayer_requests add column if not exists city text;
alter table prayer_requests add column if not exists state text;

-- Leitura das novas colunas pra membros (policies da tabela valem)
grant select on prayer_requests to authenticated;

-- Recarrega o cache do PostgREST (some "column not found in schema cache")
notify pgrst, 'reload schema';

-- FIM. Tela Pedidos de Oração ganha: data, bairro, cidade, estado.
