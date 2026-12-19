-- ==============================================================
-- EDIÇÃO DO PRÓPRIO PERFIL — SQL Editor do Supabase
-- Permite ao membro editar os próprios dados de cadastro
-- (celular, nascimento, CEP, endereço) na tela Perfil.
-- Trava de segurança: membro comum NÃO consegue mudar própria
-- função, permissões, status, código ou email.
-- Idempotente. Usa helpers do RODAR_NO_SUPABASE.sql.
-- ==============================================================

-- 1) Membro atualiza o próprio registro ------------------------
drop policy if exists "Members can update own profile" on members;
create policy "Members can update own profile" on members
  for update using (email = public.app_email())
  with check (email = public.app_email());

-- 2) Guarda: sensíveis só por líder/admin ----------------------
create or replace function public.members_guard_own_update()
returns trigger
language plpgsql
as $$
begin
  if auth.uid() is not null
     and auth.uid() = old.id
     and not public.is_leader() then
    if new.function_role is distinct from old.function_role
       or new.permissions   is distinct from old.permissions
       or new.status        is distinct from old.status
       or new.code          is distinct from old.code
       or new.email         is distinct from old.email then
      raise exception 'Sem permissão: só o admin altera função, permissões, status, código ou email.';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists members_guard_own_update_trg on members;
create trigger members_guard_own_update_trg
  before update on members
  for each row execute function public.members_guard_own_update();

-- FIM. Tela Perfil passa a salvar celular, nascimento e endereço.
