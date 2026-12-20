import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import AppBar from './AppBar'
import { Icon } from './Icon'
import { navItems } from './BottomNav'
import { DEFAULT_SETTINGS, fetchAppSettings, applyHeaderBg } from '../settings'

/* Funções (linhas da matriz "Telas por função") */
const ROLE_OPTIONS = [
  ['admin', 'Administrador'],
  ['pastor', 'Pastor'],
  ['presbitero', 'Presbítero'],
  ['diakono', 'Diácono'],
  ['lider_celula', 'Líder de Célula'],
  ['membro', 'Membro'],
  ['visitante', 'Visitante'],
]

/* Administração de todas as telas — clique no ícone e abre a tela */
const tiles = [
  { key: 'prayer', icon: 'prayer', label: 'Oração', desc: 'Pedidos de oração', path: '/admin/prayer' },
  { key: 'services', icon: 'calendar', label: 'Cultos', desc: 'Cultos e vídeos', path: '/admin/cults' },
  { key: 'events', icon: 'event', label: 'Eventos', desc: 'Criar, editar e excluir', path: '/admin/events' },
  { key: 'studies', icon: 'cross', label: 'Estudos', desc: 'Estudos bíblicos e vídeos', path: '/admin/studies' },
  { key: 'ebd', icon: 'book', label: 'EBD', desc: 'Aulas, temas e presença', path: '/ebd' },
  { key: 'verses', icon: 'cross', label: 'Versículo', desc: 'Versículo do dia na Home', path: '/admin/verses' },
  { key: 'cells', icon: 'grid', label: 'Células', desc: 'Grupos e líderes', path: '/admin/cells' },
  { key: 'contributions', icon: 'money', label: 'Dízimos', desc: 'Ofertas e contribuições', path: '/contributions' },
  { key: 'donations', icon: 'gift', label: 'Doações', desc: 'Produtos e categorias', path: '/donations?gestao=1' },
  { key: 'vagas', icon: 'vagas', label: 'Vagas', desc: 'Vagas de emprego e serviço', path: '/vagas' },
  { key: 'announcements', icon: 'megaphone', label: 'Informativos', desc: 'Publicar informativos', path: '/admin/announcements' },
  { key: 'profile', icon: 'user', label: 'Meu Perfil', desc: 'Dados, email e senha', path: '/profile' },
  { key: 'members', icon: 'users', label: 'Membros', desc: 'Cadastro e gerenciamento de membros', path: '/members' },
].sort((a, b) => a.label.localeCompare(b.label, 'pt-BR')) /* ordem alfabética */

/* Badges da Home — seção "Badges da Home" do painel */
const homeWidgets = [
  { key: 'videos', label: 'Vídeos de Culto' },
  { key: 'versiculos', label: 'Versículo do dia' },
  { key: 'eventos', label: 'Eventos' },
  { key: 'informativos', label: 'Informativos' },
  { key: 'doacoes', label: 'Doações' },
  { key: 'vagas', label: 'Vagas' },
]

const AdminPanel = () => {
  const navigate = useNavigate()
  const [allowed, setAllowed] = useState(false)
  const [vis, setVis] = useState({}) /* screen_key -> bool */
  const [visMsg, setVisMsg] = useState('')
  const [roleVis, setRoleVis] = useState({}) /* role -> {screen_key: bool} */
  const [selRole, setSelRole] = useState('membro')
  const [rvMsg, setRvMsg] = useState('')
  const [widgets, setWidgets] = useState({}) /* widget_key -> bool (Home) */
  const [wOrder, setWOrder] = useState(
    homeWidgets.map((w) => w.key)
  ) /* ordem das caixas na Home */
  const [wMsg, setWMsg] = useState('')
  const [banners, setBanners] = useState({}) /* section_key -> row */
  const [bMsg, setBMsg] = useState('')
  const [appSet, setAppSet] = useState({ ...DEFAULT_SETTINGS }) /* logo + cor + igreja */
  const [asMsg, setAsMsg] = useState('')
  const [logoUploading, setLogoUploading] = useState(false)

  useEffect(() => {
    const check = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        navigate('/home')
        return
      }
      const myRole = user.user_metadata?.function_role || 'membro'
      /* Administrador sempre entra */
      if (myRole === 'admin') {
        setAllowed(true)
        return
      }
      /* Demais: regra "Telas por função" ou permissão individual do membro */
      try {
        const [{ data: rv }, { data: mem }] = await Promise.all([
          supabase
            .from('role_screen_visibility')
            .select('visible')
            .eq('role', myRole)
            .eq('screen_key', 'admin')
            .maybeSingle(),
          supabase
            .from('members')
            .select('permissions')
            .eq('id', user.id)
            .maybeSingle(),
        ])
        if (rv?.visible || mem?.permissions?.admin) {
          setAllowed(true)
          return
        }
      } catch {
        /* tabela ausente = sem regra = sem acesso */
      }
      navigate('/home')
    }
    check()
  }, [navigate])

  /* Carrega toggles de telas visíveis */
  useEffect(() => {
    if (!allowed) return
    const load = async () => {
      const { data, error } = await supabase
        .from('screen_visibility')
        .select('screen_key, visible')
      if (!error && data) {
        const map = {}
        data.forEach((r) => { map[r.screen_key] = r.visible })
        setVis(map)
      }

      /* Telas por função */
      const rres = await supabase
        .from('role_screen_visibility')
        .select('role, screen_key, visible')
      if (!rres.error && rres.data) {
        const rmap = {}
        rres.data.forEach((r) => {
          if (!rmap[r.role]) rmap[r.role] = {}
          rmap[r.role][r.screen_key] = r.visible
        })
        setRoleVis(rmap)
      }

      /* Badges da Home */
      const wres = await supabase.from('home_widgets').select('widget_key, visible')
      if (!wres.error && wres.data) {
        const wmap = {}
        wres.data.forEach((r) => { wmap[r.widget_key] = r.visible })
        setWidgets(wmap)
      }

      /* Ordem das caixas (sort_order; coluna ausente = ordem padrão) */
      try {
        const ores = await supabase.from('home_widgets').select('widget_key, sort_order')
        if (!ores.error && ores.data && ores.data.length > 0) {
          const def = homeWidgets.map((w) => w.key)
          const sorted = [...ores.data].sort(
            (a, b) =>
              (a.sort_order ?? 0) - (b.sort_order ?? 0) ||
              def.indexOf(a.widget_key) - def.indexOf(b.widget_key)
          )
          const keys = sorted.map((r) => r.widget_key)
          def.forEach((k) => { if (!keys.includes(k)) keys.push(k) })
          setWOrder(keys)
        }
      } catch { /* coluna sort_order pode não existir ainda */ }

      /* Banners da Home */
      const bres = await supabase
        .from('home_banners')
        .select('section_key, image_url, link_url, active')
      if (!bres.error && bres.data) {
        const bmap = {}
        bres.data.forEach((r) => { bmap[r.section_key] = r })
        setBanners(bmap)
      }

      /* Ajustes da app (logo, cor do cabeçalho, dados da igreja) */
      const s = await fetchAppSettings()
      setAppSet(s)
    }
    load()
  }, [allowed])

  const toggleScreen = async (key, checked) => {
    setVisMsg('')
    const prev = vis[key]
    setVis({ ...vis, [key]: checked })
    const { error } = await supabase
      .from('screen_visibility')
      .upsert(
        { screen_key: key, visible: checked, updated_at: new Date().toISOString() },
        { onConflict: 'screen_key' }
      )
    if (error) {
      setVis({ ...vis, [key]: prev })
      setVisMsg(
        error.code === '42P01' || (error.message || '').includes('screen_visibility')
          ? 'Rode CRIAR_SCREEN_VISIBILITY.sql no Supabase.'
          : `Erro: ${error.message}`
      )
      return
    }
    setVisMsg('Salvo.')
  }

  /* Telas por função: marca/desmarca tela pra uma função */
  const toggleRoleScreen = async (screenKey, checked) => {
    setRvMsg('')
    const prev = roleVis[selRole]?.[screenKey]
    setRoleVis({
      ...roleVis,
      [selRole]: { ...(roleVis[selRole] || {}), [screenKey]: checked },
    })
    const { error } = await supabase
      .from('role_screen_visibility')
      .upsert(
        { role: selRole, screen_key: screenKey, visible: checked, updated_at: new Date().toISOString() },
        { onConflict: 'role,screen_key' }
      )
    if (error) {
      setRoleVis({
        ...roleVis,
        [selRole]: { ...(roleVis[selRole] || {}), [screenKey]: prev },
      })
      setRvMsg(
        error.code === '42P01' || (error.message || '').includes('role_screen_visibility')
          ? 'Rode CRIAR_ROLE_SCREEN_VISIBILITY.sql no Supabase.'
          : `Erro: ${error.message}`
      )
      return
    }
    setRvMsg('Salvo.')
  }

  const toggleWidget = async (key, checked) => {
    setWMsg('')
    const prev = widgets[key]
    setWidgets({ ...widgets, [key]: checked })
    const { error } = await supabase
      .from('home_widgets')
      .upsert(
        { widget_key: key, visible: checked, updated_at: new Date().toISOString() },
        { onConflict: 'widget_key' }
      )
    if (error) {
      setWidgets({ ...widgets, [key]: prev })
      setWMsg(
        error.code === '42P01' || (error.message || '').includes('home_widgets')
          ? 'Rode CRIAR_HOME_WIDGETS.sql no Supabase.'
          : `Erro: ${error.message}`
      )
      return
    }
    setWMsg('Salvo.')
  }

  /* Mover badge pra cima/baixo (ordem na Home) */
  const moveWidget = async (key, dir) => {
    setWMsg('')
    const i = wOrder.indexOf(key)
    const j = i + dir
    if (i === -1 || j < 0 || j >= wOrder.length) return
    const next = [...wOrder]
    ;[next[i], next[j]] = [next[j], next[i]]
    const prev = wOrder
    setWOrder(next)
    const { error } = await supabase.from('home_widgets').upsert(
      next.map((k, idx) => ({
        widget_key: k,
        sort_order: idx,
        updated_at: new Date().toISOString(),
      })),
      { onConflict: 'widget_key' }
    )
    if (error) {
      setWOrder(prev)
      setWMsg(
        error.code === '42703' || (error.message || '').includes('sort_order')
          ? 'Rode o SQL de ordem das badges (home_widgets.sort_order) no Supabase.'
          : `Erro: ${error.message}`
      )
      return
    }
    setWMsg('Ordem salva.')
  }

  /* ===== Banners da Home (imagem de chamada por seção) ===== */
  const bannerErr = (msg) =>
    (msg || '').includes('home_banners')
      ? 'Tabela não existe. Rode CRIAR_HOME_BANNERS.sql no Supabase.'
      : (msg || '').includes('row-level security') || (msg || '').includes('policy')
        ? 'Permissão negada. Rode CRIAR_HOME_BANNERS.sql (tabela + policies + storage) no Supabase.'
        : `Erro: ${msg}`

  const uploadHomeBanner = async (key, file) => {
    if (!file) return
    setBMsg('')
    try {
      const { data, error } = await supabase.storage
        .from('imagens-evento')
        .upload(`home-banners/${Date.now()}_${file.name}`, file, {
          cacheControl: 'max-age=31536000',
          upsert: false,
        })
      if (error) throw error

      const { data: pub } = supabase.storage
        .from('imagens-evento')
        .getPublicUrl(data.path)

      const { error: upErr } = await supabase
        .from('home_banners')
        .upsert(
          { section_key: key, image_url: pub.publicUrl, active: true, updated_at: new Date().toISOString() },
          { onConflict: 'section_key' }
        )
      if (upErr) throw upErr

      setBanners({
        ...banners,
        [key]: { ...(banners[key] || {}), section_key: key, image_url: pub.publicUrl, active: true },
      })
      setBMsg('Banner salvo.')
    } catch (err) {
      setBMsg(bannerErr(err?.message || String(err)))
    }
  }

  const toggleHomeBanner = async (key, active) => {
    setBMsg('')
    const prev = banners[key]
    setBanners({ ...banners, [key]: { ...(prev || { section_key: key }), section_key: key, active } })
    const { error } = await supabase
      .from('home_banners')
      .upsert({ section_key: key, active, updated_at: new Date().toISOString() }, { onConflict: 'section_key' })
    if (error) {
      if (prev) setBanners({ ...banners, [key]: prev })
      else setBanners((b) => { const c = { ...b }; delete c[key]; return c })
      setBMsg(bannerErr(error.message))
      return
    }
    setBMsg('Salvo.')
  }

  const saveHomeBannerLink = async (key, url) => {
    const clean = (url || '').trim()
    if (clean === (banners[key]?.link_url || '')) return
    setBMsg('')
    const { error } = await supabase
      .from('home_banners')
      .upsert({ section_key: key, link_url: clean || null, updated_at: new Date().toISOString() }, { onConflict: 'section_key' })
    if (error) {
      setBMsg(bannerErr(error.message))
      return
    }
    setBanners({
      ...banners,
      [key]: { ...(banners[key] || { active: true }), section_key: key, link_url: clean || null },
    })
    setBMsg('Link salvo.')
  }

  const removeHomeBanner = async (key) => {
    if (!window.confirm('Remover o banner desta seção da Home?')) return
    setBMsg('')
    const { error } = await supabase.from('home_banners').delete().eq('section_key', key)
    if (error) {
      setBMsg(bannerErr(error.message))
      return
    }
    setBanners((b) => {
      const c = { ...b }
      delete c[key]
      return c
    })
    setBMsg('Banner removido.')
  }

  /* ===== AJUSTES DA APP: logo, cor do cabeçalho, dados da igreja ===== */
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
      <AppBar title="Painel Admin" />

      <main className="page">
        <div className="page-head">
          <h2 className="page-title">Painel de Controle</h2>
          <p className="page-sub">Toque no ícone para administrar cada área</p>
        </div>

        <div className="admin-grid">
          {tiles.map((tile) => (
            <button
              key={tile.key}
              type="button"
              className="admin-tile"
              onClick={() => navigate(tile.path)}
            >
              <span className="admin-tile-icon">
                <Icon name={tile.icon} />
              </span>
              <span className="admin-tile-label">{tile.label}</span>
              <span className="admin-tile-desc">{tile.desc}</span>
            </button>
          ))}
        </div>

        <div className="panel" style={{ marginTop: 16 }}>
          <div className="panel-title">Telas visíveis para membros</div>
          <p style={{ margin: '0 0 10px', fontSize: 13, color: '#666' }}>
            Desmarque para ocultar a tela do menu inferior de membros e líderes.
            Admin sempre vê tudo. Salva automaticamente.
          </p>
          {visMsg && (
            <div className={visMsg === 'Salvo.' ? 'form-ok' : 'form-alert'} role="status">
              {visMsg}
            </div>
          )}
          {navItems
            .filter((item) => item.key !== 'home')
            .map((item) => (
              <label
                key={item.key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 0',
                  borderBottom: '1px solid #f2f2f2',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={vis[item.key] !== false}
                  onChange={(e) => toggleScreen(item.key, e.target.checked)}
                />
                <span style={{ fontWeight: 600, fontSize: 14 }}>{item.label}</span>
                <span style={{ fontSize: 12, color: '#999', marginLeft: 'auto' }}>{item.path}</span>
              </label>
            ))}
        </div>

        <div className="panel" style={{ marginTop: 16 }}>
          <div className="panel-title">Telas por função</div>
          <p style={{ margin: '0 0 10px', fontSize: 13, color: '#666' }}>
            Escolha a função e marque as telas que ela vê no menu inferior —
            incluindo o Painel de Controle. Vale pra todos os membros daquela função.
            Salva automaticamente.
          </p>
          {rvMsg && (
            <div className={rvMsg === 'Salvo.' ? 'form-ok' : 'form-alert'} role="status">
              {rvMsg}
            </div>
          )}

          <div className="field" style={{ marginBottom: 8 }}>
            <label htmlFor="rv-role">Função</label>
            <select
              id="rv-role"
              value={selRole}
              onChange={(e) => { setSelRole(e.target.value); setRvMsg('') }}
            >
              {ROLE_OPTIONS.map(([r, label]) => (
                <option key={r} value={r}>{label}</option>
              ))}
            </select>
          </div>

          {navItems
            .filter((item) => item.key !== 'home')
            .map((item) => (
              <label
                key={item.key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 0',
                  borderBottom: '1px solid #f2f2f2',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={roleVis[selRole]?.[item.key] ?? item.requires.includes(selRole)}
                  onChange={(e) => toggleRoleScreen(item.key, e.target.checked)}
                />
                <span style={{ fontWeight: 600, fontSize: 14 }}>{item.label}</span>
                <span style={{ fontSize: 12, color: '#999', marginLeft: 'auto' }}>{item.path}</span>
              </label>
            ))}
          <p style={{ margin: '10px 0 0', fontSize: 12, color: '#999' }}>
            Home fica fixa (sempre visível). Marcar Painel Admin libera o Painel de Controle
            praquela função — sem regra, só Administrador entra.
          </p>
        </div>

        <div className="panel" style={{ marginTop: 16 }}>
          <div className="panel-title">Badges da Home</div>
          <p style={{ margin: '0 0 10px', fontSize: 13, color: '#666' }}>
            Desmarque para esconder a caixa da tela Home. Use ↑ ↓ para mudar a ordem.
            Salva automaticamente.
          </p>
          {wMsg && (
            <div className={wMsg === 'Salvo.' || wMsg === 'Ordem salva.' ? 'form-ok' : 'form-alert'} role="status">
              {wMsg}
            </div>
          )}
          {wOrder.map((key, idx) => {
            const w = homeWidgets.find((x) => x.key === key)
            if (!w) return null
            return (
              <div
                key={w.key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 0',
                  borderBottom: '1px solid #f2f2f2',
                }}
              >
                <input
                  type="checkbox"
                  checked={widgets[w.key] !== false}
                  onChange={(e) => toggleWidget(w.key, e.target.checked)}
                />
                <span style={{ fontWeight: 600, fontSize: 14, flex: 1 }}>{w.label}</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  aria-label={`Mover ${w.label} para cima`}
                  disabled={idx === 0}
                  style={{ padding: '2px 8px', opacity: idx === 0 ? 0.35 : 1 }}
                  onClick={() => moveWidget(w.key, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  aria-label={`Mover ${w.label} para baixo`}
                  disabled={idx === wOrder.length - 1}
                  style={{ padding: '2px 8px', opacity: idx === wOrder.length - 1 ? 0.35 : 1 }}
                  onClick={() => moveWidget(w.key, 1)}
                >
                  ↓
                </button>
              </div>
            )
          })}
        </div>

        <div className="panel" style={{ marginTop: 16 }}>
          <div className="panel-title">Banners da Home</div>
          <p style={{ margin: '0 0 10px', fontSize: 13, color: '#666' }}>
            Imagem de chamada no topo de cada caixa da Home (ex.: banner de doações).
            Opcional: defina um link ao tocar e ative/desative. Salva por seção.
          </p>
          {bMsg && (
            <div className={bMsg === 'Salvo.' || bMsg.includes('salvo') || bMsg.includes('removido') || bMsg.includes('Link') ? 'form-ok' : 'form-alert'} role="status">
              {bMsg}
            </div>
          )}
          {homeWidgets.map((w) => {
            const b = banners[w.key]
            return (
              <div key={w.key} style={{ padding: '10px 0', borderBottom: '1px solid #f2f2f2' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 600, fontSize: 14, flex: 1, minWidth: 110 }}>{w.label}</span>
                  <label className="btn btn-ghost btn-small" style={{ cursor: 'pointer', margin: 0 }}>
                    Escolher arquivo
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        uploadHomeBanner(w.key, e.target.files[0])
                        e.target.value = ''
                      }}
                    />
                  </label>
                  {b?.image_url && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-small"
                      onClick={() => removeHomeBanner(w.key)}
                    >
                      Remover
                    </button>
                  )}
                </div>

                {b?.image_url && (
                  <img
                    src={b.image_url}
                    alt={`Banner ${w.label}`}
                    style={{
                      display: 'block',
                      maxWidth: 180,
                      borderRadius: 6,
                      marginTop: 8,
                      border: '1px solid #ececec',
                    }}
                  />
                )}

                <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    type="url"
                    placeholder="Link ao tocar no banner (opcional)"
                    defaultValue={b?.link_url || ''}
                    onBlur={(e) => saveHomeBannerLink(w.key, e.target.value)}
                    style={{ flex: 1, minWidth: 160 }}
                  />
                  {b?.image_url && (
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}>
                      <input
                        type="checkbox"
                        checked={b.active !== false}
                        onChange={(e) => toggleHomeBanner(w.key, e.target.checked)}
                      />
                      Ativo
                    </label>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        {/* ===== AJUSTES DA APP: LOGO + CABEÇALHO ===== */}
        <div className="panel" style={{ marginTop: 16 }}>
          <div className="panel-title">Logomarca e Cabeçalho</div>
          <p style={{ margin: '0 0 10px', fontSize: 13, color: '#666' }}>
            A logo aparece no topo da Home e a cor no cabeçalho de todas as telas.
          </p>
          {asMsg && (
            <div className={asMsg.includes('Erro') || asMsg.includes('Rode') ? 'form-alert' : 'form-ok'} role="status">
              {asMsg}
            </div>
          )}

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

          <button type="button" className="btn" onClick={saveAppSettings}>
            Salvar ajustes
          </button>
        </div>

        {/* ===== AJUSTES DA APP: DADOS DA IGREJA ===== */}
        <div className="panel" style={{ marginTop: 16 }}>
          <div className="panel-title">Dados da Igreja</div>
          <p style={{ margin: '0 0 10px', fontSize: 13, color: '#666' }}>
            Aparecem no rodapé da Home.
          </p>
          {asMsg && (
            <div className={asMsg.includes('Erro') || asMsg.includes('Rode') ? 'form-alert' : 'form-ok'} role="status">
              {asMsg}
            </div>
          )}

          {/* Dados da igreja */}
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

export default AdminPanel