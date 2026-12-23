-- ==============================================================
-- PLATAFORMA MULTI-TENANT — IPBA / Dashboard de Clientes
-- Idempotente. Rode uma única vez em um projeto Supabase novo.
-- Depois de rodado, o painel /dashboard fica disponível em:
--   http://localhost:5173/  (depois de criar o app/dashboard)
-- ==============================================================

-- 1. Tabela de igrejas (cada linha = uma igreja "tenant")
create table if not exists churches (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,                     -- ex: 'ipba', 'betel', 'fazenda-verde'
  name text not null,                          -- nome da igreja
  custom_domain text,                          -- domínio próprio (ex: 'igrejabetel.com.br')
  domain_mode text default 'subdomain',        -- 'subdomain' | 'custom'
  status text default 'provisioning',          -- provisioning|trial|active|past_due|blocked
  plan text default 'free',                    -- 'free' | 'pro' | 'enterprise'
  trial_days int default 14,                   -- quantos dias de trial
  trial_ends_at timestamptz,
  current_period_end timestamptz,              -- fecha o ciclo de cobrança
  price_cents int default 0,                   -- 0 = grátis
  supabase_url text,                           -- anon key do projeto da igreja
  supabase_anon_key text,
  asaas_customer_id text,
  asaas_subscription_id text,
  blocked_reason text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 2. RLS: apenas admin da plataforma consegue ler/escrever
alter table churches enable row level security;

-- Policy: leitura só para roles 'admin' na plataforma (via JWT claim)
-- Idempotente: remove a policy anterior se existir antes de criar.
drop policy if exists "Platform admins only" on churches;
create policy "Platform admins only" on churches
  for all
  using ((auth.jwt() ->> 'role') = 'admin')
  with check ((auth.jwt() ->> 'role') = 'admin');

-- 3. Inserir a igreja IPBA como cliente #1 (status ativo, free, domínio subdominial)
-- Esse insert só deve ser feito uma vez, após o schema ser aplicado.
-- Ajuste o slug e o domínio conforme o seu ambiente.
insert into churches (slug, name, custom_domain, domain_mode, status, plan, trial_days)
values (
  'ipba',
  'Igreja Presbiteriana de Aquarius',
  null,              -- usa subdominio ipba.seudominio.com
  'subdomain',
  'active',          -- já vem ativo (você vai administrar pessoalmente)
  'free',            -- sem cobrança automática
  0                -- sem trial
);

-- 4. View resumo para o dashboard (opcional, facilita consultas)
drop view if exists church_summary;
create view church_summary as
select
  id,
  slug,
  name,
  custom_domain,
  domain_mode,
  status,
  plan,
  case when status = 'trial' then date_trunc('day', trial_ends_at - timezone('utc', now())) else null end as trial_days_left,
  case when plan = 'free' then 'Sem cobrança' else 'Pago' end as plano_texto,
  created_at
from churches;

-- FIM. Rode este script no SQL Editor do novo projeto Supabase "platform".
-- Depois de rodado, o dashboard saberá quantas igrejas existem e quais são os status.