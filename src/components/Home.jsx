import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import { Icon } from './Icon'
import AnnImage from '../AnnImage'
import { annVisible } from '../annVisibility'
import { fetchAppSettings, applyHeaderBg, applyFooterBg, applyFontColor, initFooterFont } from '../settings'

/* YouTube: extrai ID e thumbnail */
const ytId = (url) => {
  const m = String(url || '').match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/
  )
  return m ? m[1] : null
}

const ytThumb = (url) => `https://img.youtube.com/vi/${ytId(url)}/hqdefault.jpg`

/* Data 'YYYY-MM-DD' vale em UTC (não desloca um dia pra trás) */
const fmtDate = (s) => {
  if (!s) return ''
  const d = new Date(s)
  return /^\d{4}-\d{2}-\d{2}$/.test(String(s))
    ? d.toLocaleDateString('pt-BR', { timeZone: 'UTC' })
    : d.toLocaleDateString('pt-BR')
}

const Home = () => {
  const navigate = useNavigate()
  const [user, setUser] = useState(null)
  const [userName, setUserName] = useState('') /* nome do membro no topo */
  const [role, setRole] = useState('membro')
  const [loading, setLoading] = useState(true)

  /* Feed da home */
  const [anns, setAnns] = useState([])
  const [events, setEvents] = useState([])
  const [annDraft, setAnnDraft] = useState({ title: '', body: '' })
  const [showAnnForm, setShowAnnForm] = useState(false)
  const [playing, setPlaying] = useState(null)
  const [zoomImg, setZoomImg] = useState(null) /* imagem do evento ampliada */
  const [feedError, setFeedError] = useState('')
  const [shareCopy, setShareCopy] = useState('')
  const [verse, setVerse] = useState(null) /* versículo do dia */
  const [widgets, setWidgets] = useState({}) /* widget_key -> bool (Home) */
  const [banners, setBanners] = useState({}) /* section_key -> {image_url, link_url} */
  const [wOrder, setWOrder] = useState(
    ['versiculos', 'eventos', 'cultos', 'informativos', 'doacoes', 'vagas']
  ) /* ordem das caixas na Home (Painel → Badges da Home) */
  const [appSet, setAppSet] = useState(null) /* logomarca + dados da igreja */
  const [lastCult, setLastCult] = useState(null) /* último culto realizado */

  const isLeader = ['admin', 'pastor', 'presbitero', 'diakono'].includes(role)

  useEffect(() => {
    const checkAuth = async () => {
      const { data: { user: currentUser } } = await supabase.auth.getUser()
      if (!currentUser) {
        navigate('/')
        return
      }
      setUser(currentUser)
      setRole(currentUser.user_metadata?.function_role || 'membro')

      /* Nome do membro no topo: tabela members > metadata > email */
      let nome = currentUser.user_metadata?.name || ''
      try {
        const { data: row } = await supabase
          .from('members')
          .select('name')
          .eq('id', currentUser.id)
          .maybeSingle()
        if (row?.name) nome = row.name
      } catch { /* sem linha em members */ }
      if (!nome && currentUser.email) nome = currentUser.email.split('@')[0]
      setUserName(nome)

      setLoading(false)
      fetchFeed()
    }
    checkAuth()
  }, [navigate])

  /* Ajustes da app: logo + cor do cabeçalho + dados da igreja (footer) */
  useEffect(() => {
    /* Inicializa a fonte do rodapé (primeira carga ou recarregue após salvar) */
    initFooterFont()
    /* Sempre que a página carregar, busca do banco e aplica */
    fetchAppSettings().then((s) => {
      setAppSet(s)
      applyHeaderBg(s.header_bg)
      applyFooterBg(s.footer_bg)
      applyFontColor(s.footer_font)
    })
  }, [])  /* run on every mount (Ctrl+F5, novo navegador) */
  /* Ajustes da app: logo + cor do cabeçalho + dados da igreja (footer) */

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setPlaying(null)
        setZoomImg(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /* Informativos + eventos + versículo + último culto */
  const fetchFeed = async () => {
    try {
      const today = new Date().toISOString().slice(0, 10)
      const [an, ev, vs, cl] = await Promise.all([
        supabase.from('announcements')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(10),
        supabase.from('events')
          .select('*')
          .gte('event_date', new Date().toISOString())
          .order('event_date', { ascending: true })
          .limit(4),
        supabase.from('verse_of_day')
          .select('*')
          .lte('verse_date', today)
          .order('verse_date', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase.from('worship_services') /* últimos cultos realizados (badge Cultos) */
          .select('*')
          .lte('date', today)
          .order('date', { ascending: false })
          .limit(5),
      ])
      if (!an.error) {
        /* Filtra por agendamento + audiência (função/cargo) */
        let fr = 'membro'
        let cargo = ''
        try {
          const { data: { user: u } } = await supabase.auth.getUser()
          fr = u?.user_metadata?.function_role || 'membro'
          if (u) {
            const { data: row } = await supabase
              .from('members')
              .select('cargo')
              .eq('id', u.id)
              .maybeSingle()
            cargo = row?.cargo || ''
          }
        } catch {
          /* sem cargo */
        }
        const me = { function_role: fr, cargo }
        setAnns((an.data || []).filter((x) => annVisible(x, me, fr === 'admin')))
      }
      if (!ev.error) setEvents(ev.data || [])
      if (!vs.error) setVerse(vs.data || null)
      if (cl && !cl.error) {
        /* Prefere o último culto que tem vídeo; senão, o último realizado */
        const rows = cl.data || []
        setLastCult(rows.find((r) => r.video_url) || rows[0] || null)
      }
      if (an.error || ev.error) {
        setFeedError('Informativos/Eventos ainda não criados no banco: rode o arquivo RODAR_NO_SUPABASE.sql no SQL Editor do Supabase.')
      }
    } catch (e) {
      console.error('Error fetching feed:', e)
    }
  }

  /* Badges da Home (Painel de Controle → "Badges da Home").
     Tabela ausente/erro = tudo visível (fallback seguro). */
  const loadWidgets = async () => {
    try {
      const { data, error } = await supabase
        .from('home_widgets')
        .select('widget_key, visible')
      if (!error && data) {
        const map = {}
        data.forEach((r) => { map[r.widget_key] = r.visible })
        setWidgets(map)
      }
    } catch (e) {
      console.error('Error fetching home widgets:', e)
    }

    /* Ordem das caixas (sort_order; coluna ausente = ordem padrão) */
    try {
      const { data, error } = await supabase
        .from('home_widgets')
        .select('widget_key, sort_order')
      if (!error && data && data.length > 0) {
        const def = ['versiculos', 'eventos', 'cultos', 'informativos', 'doacoes', 'vagas']
        const sorted = [...data].sort(
          (a, b) =>
            (a.sort_order ?? 0) - (b.sort_order ?? 0) ||
            def.indexOf(a.widget_key) - def.indexOf(b.widget_key)
        )
        const keys = sorted.map((r) => r.widget_key).filter((k) => def.includes(k))
        def.forEach((k) => { if (!keys.includes(k)) keys.push(k) })
        setWOrder(keys)
      }
    } catch (e) {
      console.error('Error fetching widget order:', e)
    }

    /* Banners de chamada (Painel Admin → "Banners da Home") */
    try {
      const { data, error } = await supabase
        .from('home_banners')
        .select('section_key, image_url, link_url, active')
        .eq('active', true)
      if (!error && data) {
        const map = {}
        data.forEach((r) => { if (r.image_url) map[r.section_key] = r })
        setBanners(map)
      }
    } catch (e) {
      console.error('Error fetching home banners:', e)
    }
  }

  /* true salvo = visível; ausente = visível */
  const show = (key) => widgets[key] !== false

  /* Posição da caixa na Home conforme ordem do Painel */
  const homeOrder = (key) => {
    const i = wOrder.indexOf(key)
    return i === -1 ? 50 : i + 1
  }

  /* Eventos: opção do Painel ("retirar quando a data passar") some com a
     caixa quando não resta nenhum evento futuro. Ligada por padrão. */
  const autoHideEvents = widgets['eventos_expire'] !== false
  const upcomingEvents = events.filter((e) => {
    const s = String(e.event_date || '')
    const t = new Date(s).getTime()
    if (Number.isNaN(t)) return false
    /* data sem hora vale até o fim do dia */
    return (/^\d{4}-\d{2}-\d{2}$/.test(s) ? t + 86400000 - 1 : t) >= Date.now()
  })
  const showEventos = show('eventos') && (!autoHideEvents || upcomingEvents.length > 0)

  /* Badge Cultos entra na posição da caixa de Eventos quando ela some */
  const cultosOrder = showEventos ? homeOrder('cultos') : homeOrder('eventos')

  /* Banner de chamada no topo da seção (ex.: doações) */
  const renderBanner = (key) => {
    const b = banners[key]
    if (!b?.image_url) return null
    const img = (
      <img
        src={b.image_url}
        alt=""
        loading="lazy"
        style={{
          display: 'block',
          width: '100%',
          borderRadius: 10,
          marginBottom: 12,
          border: '1px solid #ececec',
        }}
      />
    )
    return b.link_url ? (
      <a href={b.link_url} target="_blank" rel="noopener noreferrer">
        {img}
      </a>
    ) : img
  }

  /* Compartilhar versículo (botão-ícone no badge) */
  const copyVerse = (text) => {
    if (!navigator.clipboard) {
      setShareCopy('API não suportada')
      return
    }
    navigator.clipboard.writeText(text)
      .then(() => setShareCopy('copiado'))
      .catch(() => setShareCopy('Erro ao copiar'))
  }

  const shareVerse = async () => {
    const text = `"${verse.verse_text}" — ${verse.reference}`
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Versículo do Dia IPBA',
          text,
          url: window.location.href,
        })
        setShareCopy('link enviado')
      } catch (e) {
        if (e?.name === 'AbortError') return /* usuário cancelou */
        console.warn('Share failed', e)
        copyVerse(text)
      }
    } else {
      copyVerse(text)
    }
  }

  useEffect(() => {
    loadWidgets()
    window.addEventListener('focus', loadWidgets)
    return () => window.removeEventListener('focus', loadWidgets)
  }, [])

  const addAnn = async (e) => {
    e.preventDefault()
    setFeedError('')
    const { error } = await supabase.from('announcements').insert([annDraft])
    if (error) setFeedError(error.message)
    else {
      setAnnDraft({ title: '', body: '' })
      setShowAnnForm(false)
      fetchFeed()
    }
  }

  const removeAnn = async (ann) => {
    if (!window.confirm(`Excluir o informativo "${ann.title}"?`)) return
    const { error } = await supabase.from('announcements').delete().eq('id', ann.id)
    if (error) setFeedError(error.message)
    else fetchFeed()
  }

  const openVideo = (v) => {
    if (ytId(v.video_url)) setPlaying(v)
    else window.open(v.video_url, '_blank', 'noopener')
  }

  if (loading) {
    return (
      <div className="app-shell">
        <main className="page">
          <div className="empty">
            <h4>Carregando...</h4>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="app-shell">
      {/* ===== HEADER ===== */}
      <header className="appbar">
        <div className="appbar-inner">
          <div className="brand">
            <img
              src={appSet?.logo_url || '/logo.png'}
              alt="Igreja Presbiteriana de Aquárius"
              className="brand-logo"
            />
          </div>

          <div className="appbar-user">
            <div className="appbar-avatar">
              <Icon name="user" />
            </div>
            {userName && (
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  color: '#ffffff',
                  textShadow: '0 1px 2px rgba(0,0,0,0.35)',
                  maxWidth: 140,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  flexShrink: 1,
                  minWidth: 0,
                }}
                title={userName}
              >
                {userName}
              </span>
            )}
            <span className="role-badge" style={{ background: getRoleColor(role) }}>
              {getRoleLabel(role)}
            </span>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={async () => {
                await supabase.auth.signOut()
                navigate('/')
              }}
              aria-label="Sair do app"
            >
              Sair
            </button>
          </div>
        </div>
      </header>

      {/* ===== CONTEÚDO ===== */}
      <main className="page page--home">
        {feedError && isLeader && (
          <div className="form-alert" role="alert">
            {feedError}
          </div>
        )}

      {/* ===== VERSÍCULO DO DIA ===== */}
      {show('versiculos') && verse && (
        <div style={{ order: homeOrder('versiculos') }}>
        {renderBanner('versiculos')}
        <div
          style={{
            background: '#173541',
            color: '#ffffff',
            borderRadius: 12,
            padding: '16px 46px 16px 18px',
            marginBottom: 16,
            marginTop: 12,
            position: 'relative',
          }}
        >
          <div
            style={{
              fontSize: 11,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              opacity: 0.75,
              marginBottom: 8,
            }}
          >
            Versículo do dia
          </div>
          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55 }}>
            “{verse.verse_text}”
          </p>
          <div style={{ marginTop: 10, fontSize: 13, fontWeight: 700 }}>
            — {verse.reference}
          </div>
          <button
            type="button"
            aria-label="Compartilhar versículo"
            title="Compartilhar"
            onClick={shareVerse}
            style={{
              position: 'absolute',
              top: 12,
              right: 12,
              width: 28,
              height: 28,
              padding: 0,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: '50%',
              border: 'none',
              background: 'rgba(255,255,255,0.15)',
              color: '#fff',
              cursor: 'pointer',
            }}
          >
            <Icon name="share" width={15} height={15} />
          </button>
          {shareCopy && (
            <small style={{ display: 'block', marginTop: 6, fontSize: 11, opacity: 0.85 }}>
              {shareCopy === 'copiado' ? 'Copiado!' : shareCopy}
            </small>
          )}
        </div>
        </div>
      )}

      {/* ===== EVENTOS ===== */}
        {showEventos && (
        <section className="feed-section" aria-label="Eventos" style={{ order: homeOrder('eventos') }}>
          <div className="feed-head">
            <h3 className="feed-title">Eventos</h3>
            <button type="button" className="btn-link" onClick={() => navigate('/events')}>
              Ver todos
            </button>
          </div>
          {renderBanner('eventos')}

          {upcomingEvents.length === 0 ? (
            <div className="empty">
              <h4>Nenhum evento marcado</h4>
              <p>Volte em breve — em breve teremos novidades.</p>
            </div>
          ) : (
            <div className="list">
              {upcomingEvents.map((ev) => {
                return (
                  <article className="item" key={ev.id}>
                    <div className="item-head" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', borderBottom: '1px solid #ececec' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <h4 className="item-title" style={{ margin: 0, fontSize: 13, color: '#173541' }}>
                          {ev.title}
                        </h4>
                        {ev.location && (
                          <div style={{ fontSize: 10, color: '#555' }}>
                            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: -1 }}>
                              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0Z" />
                              <circle cx="12" cy="10" r="3" />
                            </svg>{' '}
                            {ev.location}
                          </div>
                        )}
                      </div>
                      <span className="badge badge-green">Próximo</span>
                    </div>
                    {ev.location && (
                      <div className="item-actions">
                        <a
                          className="btn btn-ghost btn-small btn-map"
                          href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(ev.location)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Abrir rota até ${ev.location} no Google Maps`}
                        >
                          <Icon name="mapPin" />
                          Rota no Maps
                        </a>
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </section>
        )}

        {/* ===== CULTOS (última data realizada) ===== */}
        {show('cultos') && lastCult && (
        <section className="feed-section" aria-label="Cultos" style={{ order: cultosOrder }}>
          <div className="feed-head">
            <h3 className="feed-title">Cultos</h3>
            <button type="button" className="btn-link" onClick={() => navigate('/cults')}>
              Ver todos
            </button>
          </div>
          {renderBanner('cultos')}
          {lastCult.video_url ? (
            <div className="list">
              <button
                type="button"
                className="video-card"
                onClick={() => openVideo(lastCult)}
                aria-label={`Assistir: ${lastCult.title || 'Último culto'}`}
              >
                <span className="video-thumb">
                  {ytId(lastCult.video_url) ? (
                    <img src={ytThumb(lastCult.video_url)} alt="" loading="lazy" />
                  ) : (
                    <span className="video-thumb-fallback">
                      <Icon name="play" />
                    </span>
                  )}
                  <span className="video-play" aria-hidden="true">
                    <Icon name="play" />
                  </span>
                </span>
                <span className="video-info">
                  <span className="video-title">{lastCult.title || 'Último culto realizado'}</span>
                  <span className="video-meta">
                    {fmtDate(lastCult.date)}
                    {lastCult.type ? ` · ${lastCult.type}` : ''}
                  </span>
                </span>
              </button>
            </div>
          ) : (
            <div className="list">
              <article className="item">
                <div className="item-head" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', borderBottom: '1px solid #ececec' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <h4 className="item-title" style={{ margin: 0, fontSize: 13, color: '#173541' }}>
                      Último culto realizado
                    </h4>
                    <div style={{ fontSize: 10, color: '#555' }}>
                      {fmtDate(lastCult.date)}
                      {lastCult.type ? ` · ${lastCult.type}` : ''}
                    </div>
                  </div>
                  <span className="badge badge-blue">Realizado</span>
                </div>
              </article>
            </div>
          )}
        </section>
        )}

        {/* ===== INFORMATIVOS ===== */}
        {show('informativos') && (
        <section className="feed-section" aria-label="Informativos" style={{ order: homeOrder('informativos') }}>
          {renderBanner('informativos')}
          <div className="feed-head">
            <h3 className="feed-title">Informativos</h3>
          </div>

          {isLeader && showAnnForm && (
            <form className="panel panel-nested" onSubmit={addAnn}>
              <div className="field">
                <label htmlFor="an-title">Título</label>
                <input
                  id="an-title"
                  type="text"
                  placeholder="Ex.: Culto de domingo às 18h"
                  value={annDraft.title}
                  onChange={(e) => setAnnDraft({ ...annDraft, title: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="an-body">Mensagem</label>
                <textarea
                  id="an-body"
                  placeholder="Texto do informativo"
                  value={annDraft.body}
                  onChange={(e) => setAnnDraft({ ...annDraft, body: e.target.value })}
                  rows={3}
                  required
                />
              </div>
              <button type="submit" className="btn btn-block">Publicar</button>
            </form>
          )}

          {anns.length === 0 ? (
            <div className="empty">
              <h4>Nenhum informativo</h4>
              <p>{isLeader ? 'Publique o primeiro com "+ Novo".' : 'Volte em breve.'}</p>
            </div>
          ) : (
            <div className="list">
              {anns.map((ann) => (
                <article className="item" key={ann.id}>
                  <div className="item-head">
                    <h4 className="item-title">{ann.title}</h4>
                    <span className="badge badge-blue">Informativo</span>
                  </div>
                  {ann.image_url && (
                    <AnnImage src={ann.image_url} onZoom={setZoomImg} />
                  )}
                  {ann.body && <p className="item-desc">{ann.body}</p>}
                  <div className="item-meta">
                    <span>
                      {ann.created_at
                        ? new Date(ann.created_at).toLocaleDateString('pt-BR')
                        : ''}
                    </span>
                  </div>
                  {isLeader && (
                    <div className="item-actions">
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-small"
                        onClick={() => removeAnn(ann)}
                      >
                        Excluir
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
        )}

        {/* ===== DOAÇÕES ===== */}
        {show('doacoes') && (
        <section className="feed-section" aria-label="Doações" style={{ order: homeOrder('doacoes') }}>
          <div className="feed-head">
            <h3 className="feed-title">Doações</h3>
            <button type="button" className="btn-link" onClick={() => navigate('/donations')}>
              Ver todas
            </button>
          </div>
          {renderBanner('doacoes')}
          <div className="list">
            <article className="item">
              <div className="item-head">
                <h4 className="item-title">Precisamos da sua ajuda</h4>
                <span className="badge badge-green">Aberto</span>
              </div>
              <p className="item-desc">
                Doe produtos, medicamentos e itens para quem precisa. Veja o que já foi
                doado e fale com o doador pelo WhatsApp.
              </p>
              <div className="item-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  onClick={() => navigate('/donations')}
                >
                  Ver doações
                </button>
              </div>
            </article>
          </div>
        </section>
        )}

        {/* ===== VAGAS ===== */}
        {show('vagas') && (
        <section className="feed-section" aria-label="Vagas" style={{ order: homeOrder('vagas') }}>
          <div className="feed-head">
            <h3 className="feed-title">Vagas</h3>
          </div>
          {renderBanner('vagas')}
          <div className="list">
            <article className="item">
              <div className="item-head">
                <h4 className="item-title">Vagas de Emprego e Serviço</h4>
                <span className="badge badge-blue">Aberto</span>
              </div>
              <p className="item-desc">
                Veja as vagas de emprego e serviço da comunidade e cadastre a sua.
              </p>
              <div className="item-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  onClick={() => navigate('/vagas')}
                >
                  Ver vagas
                </button>
              </div>
            </article>
          </div>
        </section>
        )}

        {/* ===== RODAPÉ: DADOS DA IGREJA (Painel → Ajustes) ===== */}
        {appSet && (
          <footer
            style={{
              order: 999, /* sempre no fim — seções da Home usam order flex */
              marginTop: 28,
              paddingTop: 14,
              paddingBottom: 14,
              background: 'var(--footer-bg, transparent)',
              borderTop: '1px solid #ececec',
              textAlign: 'center',
              fontSize: 12,
              color: 'var(--footer-font, #666)',
              lineHeight: 1.7,
            }}
          >
            {appSet.church_name && (
              <div style={{ fontWeight: 700, fontSize: 13 }}>
                {appSet.church_name}
              </div>
            )}
            {appSet.church_cnpj && <div>CNPJ: {appSet.church_cnpj}</div>}
            {(appSet.church_address || appSet.church_neighborhood || appSet.church_city || appSet.church_state) && (
              <div>
                {[appSet.church_address, appSet.church_neighborhood].filter(Boolean).join(', ')}
                {appSet.church_city && ` - ${appSet.church_city}`}
                {appSet.church_state && `/${appSet.church_state}`}
              </div>
            )}
          </footer>
        )}
      </main>

      {/* ===== MODAL DE VÍDEO ===== */}
      {playing && (
        <div
          className="modal-overlay"
          onClick={() => setPlaying(null)}
          role="dialog"
          aria-modal="true"
          aria-label={playing.title}
        >
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-bar">
              <span className="modal-title">{playing.title}</span>
              <button
                type="button"
                className="modal-close"
                onClick={() => setPlaying(null)}
                aria-label="Fechar vídeo"
              >
                Fechar
              </button>
            </div>
            <div className="modal-frame">
              <iframe
                src={`https://www.youtube.com/embed/${ytId(playing.video_url)}?autoplay=1`}
                title={playing.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          </div>
        </div>
      )}

      {/* ===== MODAL DE IMAGEM (zoom ao toque) ===== */}
      {zoomImg && (
        <div
          className="modal-overlay"
          onClick={() => setZoomImg(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Imagem ampliada"
        >
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-bar">
              <span className="modal-title">Imagem do evento</span>
              <button type="button" className="modal-close" onClick={() => setZoomImg(null)}>
                Fechar
              </button>
            </div>
            <div style={{ padding: 12, textAlign: 'center', background: '#fff' }}>
              <img
                src={zoomImg}
                alt="Imagem do evento ampliada"
                style={{ maxWidth: '100%', maxHeight: '70vh', objectFit: 'contain' }}
              />
            </div>
          </div>
        </div>
      )}

      {/* ===== MENU INFERIOR: renderizado por BottomNav em App.jsx ===== */}
    </div>
  )
}

/* Labels e cores de role */
const getRoleLabel = (role) => {
  const roles = {
    admin: 'Administrador',
    pastor: 'Pastor',
    membro: 'Membro',
    lider_celula: 'Líder de Célula',
    presbitero: 'Presbítero',
    diakono: 'Diácono',
    visitante: 'Visitante',
  }
  return roles[role] || role
}

const getRoleColor = (role) => {
  const colors = {
    admin: '#e53935',
    pastor: '#b26a00',
    membro: '#3182ce',
    lider_celula: '#38a169',
    presbitero: '#6a3ab2',
    diakono: '#6a3ab2',
    visitante: '#5f5f5f',
  }
  return colors[role] || '#5f5f5f'
}

export default Home
