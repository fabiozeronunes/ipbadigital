-- ==============================================================
-- MEMBROS: CÓDIGO SEQUENCIAL DO MEMBRO (IPBA-0001, IPBA-0002...)
-- SQL Editor do Supabase. Idempotente.
-- 1) coluna members.code
-- 2) backfill dos membros existentes (ordem por created_at)
-- 3) trigger: novos membros ganham código automático
-- ==============================================================

alter table members add column if not exists code text;

-- Backfill: membros sem código recebem IPBA-0001..N na ordem de cadastro
do $$
declare
  r record;
  n int;
begin
  select coalesce(max(nullif(split_part(code, '-', 2), '')::int), 0)
    into n from members where code like 'IPBA-%';

  for r in
    select id from members
    where code is null or code = ''
    order by created_at asc, id asc
  loop
    n := n + 1;
    update members set code = 'IPBA-' || lpad(n::text, 4, '0') where id = r.id;
  end loop;
end $$;

-- Índice único (código não pode repetir)
create unique index if not exists members_code_key on members (code);

-- Trigger: código automático em INSERT novo
create or replace function members_assign_code() returns trigger as $$
declare
  n int;
begin
  if new.code is null or new.code = '' then
    select coalesce(max(nullif(split_part(code, '-', 2), '')::int), 0)
      into n from members where code like 'IPBA-%';
    new.code := 'IPBA-' || lpad((n + 1)::text, 4, '0');
  end if;
  return new;
end $$ language plpgsql;

drop trigger if exists members_assign_code_trg on members;
create trigger members_assign_code_trg
  before insert on members
  for each row execute function members_assign_code();

grant select on members to authenticated;

-- FIM. Lista de membros e Perfil passam a exibir member.code.
