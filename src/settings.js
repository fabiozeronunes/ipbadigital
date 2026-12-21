import { supabase } from './supabaseClient'

/* ===== AJUSTES GLOBAIS DA APP (tabela app_settings, row key='app') ===== */

export const DEFAULT_SETTINGS = {
  logo_url: '',
  header_bg: '#22373f',
  footer_bg: '',
  footer_font: '#ffffff',
  church_name: '',
  church_cnpj: '',
  church_address: '',
  church_neighborhood: '',
  church_city: '',
  church_state: '',
}

/* Lê os ajustes. Tabela ausente/erro = padrões (nunca quebra a tela). */
export const fetchAppSettings = async () => {
  try {
    const { data, error } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'app')
      .maybeSingle()
    if (error || !data) return { ...DEFAULT_SETTINGS }
    return { ...DEFAULT_SETTINGS, ...(data.value || {}) }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

/* Cor do cabeçalho vira variável CSS (--appbar-bg) */
export const applyHeaderBg = (color) => {
  const hex = /^#[0-9a-fA-F]{6}$/.test(color || '') ? color : '#22373f'
  document.documentElement.style.setProperty('--appbar-bg', hex)
}

/* Cor do rodapé da Home (--footer-bg); vazio = transparente */
export const applyFooterBg = (color) => {
  const hex = /^#[0-9a-fA-F]{6}$/.test(color || '') ? color : ''
  document.documentElement.style.setProperty('--footer-bg', hex || 'transparent')
}

export const initFooterFont = () => {
  const saved = localStorage.getItem('app_settings_v')
  if (saved) {
    const cachedColor = localStorage.getItem('app_font_color')
    document.documentElement.style.setProperty('--footer-font', cachedColor || '#ffffff')
  } else {
    /* Primeira vez: usa branco pra não ficar cinza */
    document.documentElement.style.setProperty('--footer-font', '#ffffff')
    localStorage.setItem('app_font_color', '#ffffff')
  }
}

/* Cor da fonte do rodapé/cabeçalho (--footer-font + cache p/ próxima carga) */
export const applyFontColor = (color) => {
  const hex = /^#[0-9a-fA-F]{6}$/.test(color || '') ? color : '#ffffff'
  document.documentElement.style.setProperty('--footer-font', hex)
  document.documentElement.style.setProperty('--appbar-font', hex)
  localStorage.setItem('app_font_color', hex)
}
