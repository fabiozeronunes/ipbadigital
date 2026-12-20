import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import AppBar from './AppBar'
import { DEFAULT_SETTINGS, fetchAppSettings, applyHeaderBg, applyFooterBg, applyFontColor } from '../settings'

/* ===== DADOS IGREJA (Painel de Controle → tile "Dados Igreja") =====
   Logomarca, cor do cabeçalho e dados da igreja (rodapé da Home). */

const ChurchSettings = () => {
  const navigate = useNavigate()
  const [allowed, setAllowed] = useState(false)
  const [appSet, setAppSet] = useState({ ...DEFAULT_SETTINGS })
  const [asMsg, setAsMsg] = useState('')
  const [logoUploading, setLogoUploading] = useState(false)

  useEffect(() => {
    const check = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        navigate('/home')
        return
      }
      if (user.user_metadata?.function_role !== 'admin') {
        navigate('/home')
        return
      }
      setAllowed(true)
      const s = await fetchAppSettings()
      setAppSet(s)
      applyHeaderBg(s.header_bg)
      applyFooterBg(s.footer_bg)
    }
    check()
  }, [navigate])

  /* Aplica cor da fonte sempre que mudar */
  useEffect(() => {
    applyFontColor(appSet.footer_font)
  }, [appSet.footer_font])

  /* Logo: sobe em imagens-evento/home-banners/ (policy já permite) */
  const uploadLogo = async (file) => {
    setLogoUploading(true)
    setAsMsg('')
    try {
      const path = 'home-banners/app-logo.png'
      const { error } = await supabase.storage
        .from('imagens-evento')
        .upload(path, file, { upsert: true })
      if (error) throw error
      const { data } = supabase.storage.from('imagens-evento').getPublicUrl(path)
      /* ?v= quebra o cache do navegador ao trocar a logo */
      setAppSet((s) => ({ ...s, logo_url: `${data.publicUrl}?v=${Date.now()}` }))
      setAsMsg('Logomarca carregada — clique em Salvar ajustes pra aplicar.')
    } catch (e) {
      setAsMsg(`Erro no upload da logo: ${e?.message || e}`)
    } finally {
      setLogoUploading(false)
    }
  }

  const saveAppSettings = async () => {
    setAsMsg('')
    try {
      const { error } = await supabase.from('app_settings').upsert(
        { key: 'app', value: appSet, updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      )
      if (error) {
        if (error.code === '42P01' || (error.message || '').includes('app_settings')) {
          setAsMsg('Tabela não existe. Rode CRIAR_APP_SETTINGS.sql no SQL Editor do Supabase.')
        } else if ((error.message || '').includes('row-level security')) {
          setAsMsg('Permissão negada (RLS). Rode CRIAR_APP_SETTINGS.sql no Supabase.')
        } else {
          setAsMsg(`Erro ao salvar: ${error.message}`)
        }
        return
      }
      applyHeaderBg(appSet.header_bg)
      applyFooterBg(appSet.footer_bg)
      applyFontColor(appSet.footer_font)
      /* Guardar versão no localStorage para o Home detectar mudança */
      localStorage.setItem('app_settings_v', String(Date.now()))
      setAsMsg('Ajustes salvos.')
    } catch (e) {
      setAsMsg(`Erro ao salvar: ${e?.message || e}`)
    }
  }

  if (!allowed) {
    return (
      <div className="app-shell">
        <main className="page">
          <div className="empty">
            <h4>Verificando acesso...</h4>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="app-shell">
      <AppBar title="Dados Igreja" />

      <main className="page">
        <div className="page-head">
          <h2 className="page-title">Dados Igreja</h2>
          <p className="page-sub">Logomarca, cabeçalho e dados que aparecem na Home</p>
        </div>

        {asMsg && (
          <div className={asMsg.includes('Erro') || asMsg.includes('Rode') ? 'form-alert' : 'form-ok'} role="status">
            {asMsg}
          </div>
        )}

        {/* ===== LOGOMARCA E CABEÇALHO ===== */}
        <div className="panel">
          <div className="panel-title">Logomarca, Cabeçalho e Rodapé</div>
          <p style={{ margin: '0 0 10px', fontSize: 13, color: '#666' }}>
            A logo aparece no topo da Home e a cor no cabeçalho de todas as telas.
          </p>

          {/* Logo */}
          <div className="field">
            <label>Logomarca (topo da Home)</label>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <label className="btn btn-ghost btn-small" style={{ cursor: 'pointer', margin: 0 }}>
                {logoUploading ? 'Enviando...' : 'Escolher arquivo'}
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  disabled={logoUploading}
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) uploadLogo(f)
                    e.target.value = ''
                  }}
                />
              </label>
              {(appSet.logo_url || '/logo.png') && (
                <img
                  src={appSet.logo_url || '/logo.png'}
                  alt="Prévia da logomarca"
                  style={{ height: 44, borderRadius: 6, border: '1px solid #ececec', background: '#fff', padding: '2px 6px' }}
                />
              )}
              {appSet.logo_url && (
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  onClick={() => setAppSet({ ...appSet, logo_url: '' })}
                >
                  Restaurar padrão
                </button>
              )}
            </div>
            <small className="field-hint">Vazio = logo padrão /logo.png.</small>
          </div>

          {/* Cor do cabeçalho */}
          <div className="field">
            <label htmlFor="as-bg">Cor de fundo do cabeçalho</label>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <input
                id="as-bg"
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(appSet.header_bg || '') ? appSet.header_bg : '#22373f'}
                onChange={(e) => setAppSet({ ...appSet, header_bg: e.target.value })}
                style={{ width: 52, height: 38, padding: 0, border: '1px solid #ececec', borderRadius: 6, background: '#fff', cursor: 'pointer' }}
              />
              <input
                type="text"
                value={appSet.header_bg || ''}
                onChange={(e) => setAppSet({ ...appSet, header_bg: e.target.value })}
                placeholder="#22373f"
                maxLength={7}
                style={{ maxWidth: 130 }}
              />
              <span
                style={{
                  width: 44,
                  height: 28,
                  borderRadius: 6,
                  background: /^#[0-9a-fA-F]{6}$/.test(appSet.header_bg || '') ? appSet.header_bg : '#22373f',
                  border: '1px solid #ececec',
                }}
                aria-label="Prévia da cor"
              />
            </div>
            <small className="field-hint">Padrão #22373f (azul escuro).</small>
          </div>

          {/* Cor do rodapé */}
          <div className="field">
            <label htmlFor="as-footer-bg">Cor de fundo do rodapé (Home)</label>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <input
                id="as-footer-bg"
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(appSet.footer_bg || '') ? appSet.footer_bg : '#ffffff'}
                onChange={(e) => setAppSet({ ...appSet, footer_bg: e.target.value })}
                style={{ width: 52, height: 38, padding: 0, border: '1px solid #ececec', borderRadius: 6, background: '#fff', cursor: 'pointer' }}
              />
              <input
                type="text"
                value={appSet.footer_bg || ''}
                onChange={(e) => setAppSet({ ...appSet, footer_bg: e.target.value })}
                placeholder="vazio = transparente"
                maxLength={7}
                style={{ maxWidth: 160 }}
              />
              <span
                style={{
                  width: 44,
                  height: 28,
                  borderRadius: 6,
                  background: /^#[0-9a-fA-F]{6}$/.test(appSet.footer_bg || '') ? appSet.footer_bg : 'transparent',
                  border: '1px dashed #bbb',
                }}
                aria-label="Prévia da cor do rodapé"
              />
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={() => setAppSet({ ...appSet, footer_bg: '' })}
              >
                Transparente
              </button>
            </div>
            <small className="field-hint">Vazio = sem cor (padrão). Mexe só no rodapé da Home.</small>
          </div>

          {/* Cor da fonte do cabeçalho e rodapé */}
          <div className="field">
            <label htmlFor="as-font-cor">Cor da fonte (cabeçalho e rodapé)</label>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <input
                id="as-font-cor"
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(appSet.footer_font || '') ? appSet.footer_font : '#ffffff'}
                onChange={(e) => setAppSet({ ...appSet, footer_font: e.target.value })}
                style={{ width: 52, height: 38, padding: 0, border: '1px solid #ececec', borderRadius: 6, background: '#fff', cursor: 'pointer' }}
              />
              <input
                type="text"
                value={appSet.footer_font || ''}
                onChange={(e) => setAppSet({ ...appSet, footer_font: e.target.value })}
                placeholder="#ffffff"
                maxLength={7}
                style={{ maxWidth: 130 }}
              />
              <span
                style={{
                  width: 44,
                  height: 28,
                  borderRadius: 6,
                  background: /^#[0-9a-fA-F]{6}$/.test(appSet.footer_font || '') ? appSet.footer_font : '#ffffff',
                  border: '1px solid #ececec',
                }}
                aria-label="Prévia da cor da fonte"
              />
            </div>
            <small className="field-hint">Afeta texto do cabeçalho e do rodapé da Home.</small>
          </div>

          <button type="button" className="btn" onClick={saveAppSettings}>
            Salvar ajustes
          </button>
        </div>

        {/* ===== DADOS DA IGREJA ===== */}
        <div className="panel" style={{ marginTop: 16 }}>
          <div className="panel-title">Dados da Igreja</div>
          <p style={{ margin: '0 0 10px', fontSize: 13, color: '#666' }}>
            Aparecem no rodapé da Home.
          </p>

          <div className="field-row">
            <div className="field">
              <label htmlFor="as-name">Nome da igreja</label>
              <input
                id="as-name"
                type="text"
                placeholder="Ex: Igreja Presbiteriana de ..."
                value={appSet.church_name}
                onChange={(e) => setAppSet({ ...appSet, church_name: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="as-cnpj">CNPJ</label>
              <input
                id="as-cnpj"
                type="text"
                placeholder="00.000.000/0000-00"
                value={appSet.church_cnpj}
                onChange={(e) => setAppSet({ ...appSet, church_cnpj: e.target.value })}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="as-address">Endereço</label>
            <input
              id="as-address"
              type="text"
              placeholder="Rua, número"
              value={appSet.church_address}
              onChange={(e) => setAppSet({ ...appSet, church_address: e.target.value })}
            />
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="as-neighborhood">Bairro</label>
              <input
                id="as-neighborhood"
                type="text"
                value={appSet.church_neighborhood}
                onChange={(e) => setAppSet({ ...appSet, church_neighborhood: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="as-city">Cidade</label>
              <input
                id="as-city"
                type="text"
                value={appSet.church_city}
                onChange={(e) => setAppSet({ ...appSet, church_city: e.target.value })}
              />
            </div>
            <div className="field" style={{ maxWidth: 110 }}>
              <label htmlFor="as-state">Estado</label>
              <input
                id="as-state"
                type="text"
                maxLength={2}
                placeholder="UF"
                value={appSet.church_state}
                onChange={(e) => setAppSet({ ...appSet, church_state: e.target.value.toUpperCase() })}
              />
            </div>
          </div>

          <button type="button" className="btn" onClick={saveAppSettings}>
            Salvar ajustes
          </button>
        </div>
      </main>
    </div>
  )
}

export default ChurchSettings
