// churchResolver.ts
// Responsável: Detectar o "slug" da igreja a partir do hostname
// e expor o client Supabase adequado.
//
// Como usar no dashboard (exemplo):
//   import { detectTenant, setCurrentTenantClient } from './churchResolver'
//   const tenant = detectTenant() // retorna { slug, name, domain_mode } ou null
//   if (tenant) {
//     const client = createChurchClient(tenant.url, tenant.anonKey)
//     setCurrentTenantClient(client) // opcional: sobrescreve o client global
//   }
//
// No IPBA (cliente único): o client padrão 'supabase' continua funcionando.
// Se detectTenant() retornar null, usa-se o client padrão.

/*----------------------- Configurações estáticas -----------------------*/
// Mapeamento slug -> config do projeto Supabase da igreja.
// Preencher conforme churches table for criada no projeto "platform".
// As chaves aqui são somente para dev / teste; em produção o dashboard
// lerá do banco de dados (churches table) ao fazer bootstrap.
const TENANTS: Record<string, {
  slug: string
  name: string
  supabaseUrl: string
  supabaseAnonKey: string
  domainMode: 'subdomain' | 'custom'
  customDomain?: string // só usado quando domainMode = 'custom'
}> = {
  /* Exemplo (comentar/remover conforme necessário):
  ipba: {
    slug: 'ipba',
    name: 'Igreja Presbiteriana de Aquarius',
    supabaseUrl: 'https://qwbeumgbwknmzeoxnrvz.supabase.co',
    supabaseAnonKey: 'sb_publishable_lAylmI2BmXUYSkD1xK8hGA_3b7e33-5',
    domainMode: 'subdomain',
    // customDomain: 'ipba.meusite.com' // se domainMode = 'custom'
  */
}

/*---------------------- Detecção a partir do hostname -----------------------*/
/**
 * Tenta extrair o slug do hostname da URL atual.
 * Exemplo de hostnames esperados:
 *   ipba                 -> slug 'ipba' (usa client padrão)
 *   betel.ipba.app       -> slug 'betel'
 *   app.igrejabetel.com  -> slug 'betel' (domainMode custom)
 *
 * @returns Objeto com os dados do tenant ou null se não houver correspondência.
 */
export function detectTenant(): {
  slug: string
  name: string
  url: string
  anonKey: string
  domainMode: 'subdomain' | 'custom'
  customDomain?: string
} | null {
  if (typeof window === 'undefined') return null // só roda no browser

  const hostname = window.location.hostname.toLowerCase()
  const parts = hostname.split('.')

  // 1) Caso direto: localhost ou ipba (apenas o projeto IPBA)
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === 'ipba') {
    const t = TENANTS.ipba
    if (t) return {
      slug: t.slug,
      name: t.name,
      url: t.supabaseUrl,
      anonKey: t.supabaseAnonKey,
      domainMode: t.domainMode,
      customDomain: t.customDomain
    }
    return null
  }

  // 2) Subdomínio: *.ipba.app  (ex: betel.ipba.app)
  if (parts[parts.length - 2] === 'ipba' && parts[parts.length - 1] === 'app') {
    const slug = parts[0] // tudo antes de '.ipba.app'
    const t = TENANTS[slug]
    if (t) {
      // Para subdomínio, a URL do Supabase é sempre a do projeto platform/ipba
      // (não muda por igreja — apenas o contexto RLS muda via church_id ou policies)
      return {
        slug: t.slug,
        name: t.name,
        url: t.supabaseUrl,
        anonKey: t.supabaseAnonKey,
        domainMode: t.domainMode,
        customDomain: t.customDomain
      }
    }
    // Se o slug existir no mapping mas não mapeado -> usa client padrão
    if (slug) return { slug, name: slug, url: TENANTS['ipba']?.supabaseUrl || '', anonKey: TENANTS['ipba']?.supabaseAnonKey || '', domainMode: 'subdomain' }
    return null
  }

  // 3) Domínio personalizado: app.igrejabetel.com
  // Aqui seria necessário consultar o banco, mas como estamos sem DB no cliente,
  // fazemos uma busca simples pelo slug conhecido.
  // Em produção, o dashboard fará fetch /api/church no boot.
  for (const [k, t] of Object.entries(TENANTS)) {
    if (hostname === t.customDomain || hostname.endsWith('.' + t.customDomain)) {
      return {
        slug: t.slug,
        name: t.name,
        url: t.supabaseUrl,
        anonKey: t.supabaseAnonKey,
        domainMode: 'custom',
        customDomain: t.customDomain
      }
    }
  }

  return null
}

/*---------------------- Utilitário para o dashboard -----------------------*/
/** Define o client Supabase corrente no escopo global (window.$supabase corrente). */
let currentTenantClient: any = null
export function setCurrentTenantClient(client: any) {
  currentTenantClient = client
}
// Exporta o client corrente para imports como `import { getCurrentClient } from './churchResolver'`
export function getCurrentClient(): any {
  return currentTenantClient || (typeof window !== 'undefined' ? window.__supabaseDefault : null)
}

// Ponto de ancoragem para o index.tsx / App.jsx fazer o bootstrap:
//   window.__supabaseDefault = createChurchClient()
//   E depois, se houver tenant detectado:
//   window.__supabaseDefault = createChurchClient(tenant.url, tenant.anonKey)