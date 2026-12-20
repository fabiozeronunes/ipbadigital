import { useState, useEffect, useRef } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import { Icon } from './Icon'

/* ===== MENU INFERIOR COMPARTILHADO (todas as telas logadas) ===== */

const ALL_ROLES = ['admin', 'pastor', 'presbitero', 'diakono', 'lider_celula', 'membro', 'visitante']

export const navItems = [
  { key: 'home', path: '/home', icon: 'home', label: 'Home', requires: ALL_ROLES },
  { key: 'profile', path: '/profile', icon: 'user', label: 'Perfil', requires: ALL_ROLES },
  { key: 'donations', path: '/donations', icon: 'gift', label: 'Doações', requires: ['admin', 'pastor', 'presbitero', 'diakono', 'lider_celula', 'membro', 'visitante'] },
  { key: 'announcements', path: '/announcements', icon: 'megaphone', label: 'Informativos', requires: ['admin', 'pastor', 'presbitero', 'diakono', 'lider_celula', 'membro', 'visitante'] },
  { key: 'prayer', path: '/prayer', icon: 'prayer', label: 'Pedidos de Oração', requires: ALL_ROLES },
  { key: 'services', path: '/cults', icon: 'calendar', label: 'Cultos', requires: ['admin', 'pastor', 'presbitero', 'diakono', 'membro', 'visitante'] },
  { key: 'cells', path: '/cells', icon: 'grid', label: 'Células', requires: ALL_ROLES },
  { key: 'events', path: '/events', icon: 'event', label: 'Eventos', requires: ALL_ROLES },
  { key: 'vagas', path: '/vagas', icon: 'vagas', label: 'Vagas', requires: ALL_ROLES },
  { key: 'studies', path: '/studies', icon: 'cross', label: 'Estudos', requires: ALL_ROLES },
  { key: 'ebd', path: '/ebd', icon: 'book', label: 'EBD', requires: ALL_ROLES },
  { key: 'contributions', path: '/contributions', icon: 'money', label: 'Dízimos', requires: ['admin', 'pastor', 'presbitero', 'diakono', 'membro'] },
  { key: 'dashboard', path: '/dashboard', icon: 'chart', label: 'Dashboard', requires: ['admin'] },
  { key: 'admin', path: '/admin', icon: 'crown', label: 'Painel Admin', requires: ['admin'] },
]

const BottomNav = ({showNotificationBanner}) => {
  const navigate = useNavigate()
  const location = useLocation()
  const scrollerRef = useRef(null)
  const viewportRef = useRef(null)
  const hoverTimer = useRef(null)
  const hoverDir = useRef(0)

  /* null = carregando; 'none' = sem login */
  const [role, setRole] = useState(null)
  const [perms, setPerms] = useState(null)
  const [visibility, setVisibility] = useState({}) /* screen_key -> bool */
  const [roleVis, setRoleVis] = useState({}) /* role -> {screen_key: bool} */
  const [newAnn, setNewAnn] = useState(false) /* informativo novo não visto */
  const latestAnnRef = useRef(null)

  /* Informativo novo? Compara o mais recente com o último visto (localStorage).
     Sem registro anterior: assume visto (evita pulsar lista antiga na 1ª visita). */
  const checkNewAnnouncements = async () => {
    try {
      const { data, error } = await supabase
        .from('announcements')
        .select('id, created_at')
        .order('created_at', { ascending: false })
        .limit(1)
      if (error || !data || data.length === 0) {
        setNewAnn(false)
        return
      }
      latestAnnRef.current = data[0].id
      /* Já está na tela de Informativos → marca como visto na hora */
      if (window.location.pathname === '/announcements') {
        localStorage.setItem('ipba_last_ann_seen', data[0].id)
        setNewAnn(false)
        return
      }
      const seen = localStorage.getItem('ipba_last_ann_seen')
      /* Sem registro: pulsa (usuário ainda não abriu Informativos).
         Ao entrar na tela, marca como visto e para. */
      if (!seen) {
        setNewAnn(true)
        return
      }
      setNewAnn(seen !== data[0].id)
    } catch (e) {
      console.error('Error checking new announcements:', e)
    }
  }

  useEffect(() => {
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        setRole('none')
        return
      }
      setRole(user.user_metadata?.function_role || 'membro')
      try {
        const { data: row } = await supabase
          .from('members')
          .select('permissions')
          .eq('email', user.email)
          .maybeSingle()
        setPerms(row?.permissions || null)
      } catch (e) {
        console.error('Error fetching permissions:', e)
      }
    }
    load()
  }, [])

  /* Telas visíveis (Painel de Controle); tabela ausente = tudo visível.
     Re-fetch ao focar a janela: admin habilitou, membro volta à aba → menu atualiza. */
  const loadVisibility = async () => {
    try {
      const { data: rows, error } = await supabase
        .from('screen_visibility')
        .select('screen_key, visible')
      if (!error && rows) {
        const map = {}
        rows.forEach((r) => { map[r.screen_key] = r.visible })
        setVisibility(map)
      }
    } catch (e) {
      console.error('Error fetching screen visibility:', e)
    }

    /* Regras por função (Painel Admin → Telas por função) */
    try {
      const { data: rrows, error: rerr } = await supabase
        .from('role_screen_visibility')
        .select('role, screen_key, visible')
      if (!rerr && rrows) {
        const map = {}
        rrows.forEach((r) => {
          if (!map[r.role]) map[r.role] = {}
          map[r.role][r.screen_key] = r.visible
        })
        setRoleVis(map)
      }
    } catch (e) {
      console.error('Error fetching role screen visibility:', e)
    }
  }

  useEffect(() => {
    loadVisibility()
    checkNewAnnouncements()
    window.addEventListener('focus', loadVisibility)
    window.addEventListener('focus', checkNewAnnouncements)
    /* Polling: informativo criado com app aberto → detecta em até 15s */
    const poll = setInterval(checkNewAnnouncements, 15000)
    return () => {
      window.removeEventListener('focus', loadVisibility)
      window.removeEventListener('focus', checkNewAnnouncements)
      clearInterval(poll)
    }
  }, [])

  /* Entrou na tela de Informativos → para de pulsar; saiu → re-checa */
  useEffect(() => {
    if (location.pathname === '/announcements') {
      if (latestAnnRef.current) {
        localStorage.setItem('ipba_last_ann_seen', latestAnnRef.current)
      }
      setNewAnn(false)
    } else {
      checkNewAnnouncements()
    }
  }, [location.pathname])

  const isAllowed = (item) => {
    if (item.key === 'home') return true
    /* Regra por função (Painel Admin) tem prioridade — inclusive pro Painel de Controle */
    const rv = roleVis[role]?.[item.key]
    if (rv !== undefined) return rv
    /* Painel Admin: só administrador, salvo regra acima ou permissão do membro */
    if (item.key === 'admin') {
      if (perms && perms.admin !== undefined) return !!perms.admin
      return role === 'admin'
    }
    if (perms && perms[item.key] !== undefined) return !!perms[item.key]
    return item.requires.includes(role)
  }

  const items = role && role !== 'none'
    ? navItems.filter((item) => {
        if (item.key === 'home') return false
        /* Regra por função vence o toggle global (regra específica > geral) */
        const rv = roleVis[role]?.[item.key]
        if (rv !== undefined) return rv
        /* Admin sempre vê tudo; demais seguem o toggle do Painel */
        if (role !== 'admin' && visibility[item.key] === false) return false
        return isAllowed(item)
      })
    : []

  /* Tela ativa sempre visível no meio do menu */
  useEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    const active = el.querySelector('.tab-nav.active')
    if (!active) return
    el.scrollTo({
      left: active.offsetLeft - el.clientWidth / 2 + active.offsetWidth / 2,
      behavior: 'smooth',
    })
  }, [location.pathname, items.length])

  /* Hover desktop: encostar o mouse na borda do menu e ele rola sozinho */
  const stopHoverScroll = () => {
    if (hoverTimer.current) {
      clearInterval(hoverTimer.current)
      hoverTimer.current = null
    }
  }

  const startHoverScroll = (dir) => {
    stopHoverScroll()
    const step = () => {
      const el = scrollerRef.current
      if (!el) {
        stopHoverScroll()
        return
      }
      el.scrollLeft += dir * 5
      const atStart = dir < 0 && el.scrollLeft <= 1
      const atEnd = dir > 0 && el.scrollLeft + el.clientWidth >= el.scrollWidth - 1
      if (atStart || atEnd) {
        stopHoverScroll()
        hoverDir.current = 0
      }
    }
    hoverTimer.current = setInterval(step, 16)
    step()
  }

  const onHoverMove = (e) => {
    const el = viewportRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const x = e.clientX - rect.left
    const zone = 48
    let dir = 0
    if (x < zone) dir = -1
    else if (x > rect.width - zone) dir = 1
    if (dir !== hoverDir.current) {
      hoverDir.current = dir
      stopHoverScroll()
      if (dir !== 0) startHoverScroll(dir)
    }
  }

  const onHoverLeave = () => {
    hoverDir.current = 0
    stopHoverScroll()
  }

  useEffect(() => () => stopHoverScroll(), [])

  if (role === null || items.length === 0) return null

  const homeActive = location.pathname === '/home'

  return (
    <nav className="home-tabs" aria-label="Navegação principal">
      <div className="tabs-row">
        {/* Home fixo: nunca sai da tela */}
        <button
          type="button"
          className={homeActive ? 'tab-nav tab-nav--fixed active' : 'tab-nav tab-nav--fixed'}
          onClick={() => navigate('/home')}
          aria-current={homeActive ? 'page' : undefined}
        >
          <Icon name="home" />
          <span>Home</span>
        </button>

        <div
          className="tabs-viewport"
          ref={viewportRef}
          onMouseMove={onHoverMove}
          onMouseLeave={onHoverLeave}
        >
          <div className="tabs-scroller" ref={scrollerRef}>
            {items.map((item) => {
              const showBadge =
                (showNotificationBanner && (item.key === 'announcements' || item.key === 'donations'))
                || (item.key === 'announcements' && newAnn)
              return (
              <button
                key={item.key}
                type="button"
                className={
                  (location.pathname === item.path ? 'tab-nav active' : 'tab-nav')
                  + (showBadge ? ' tab-nav--pulse' : '')
                }
                onClick={() => {
                  navigate(item.path)
                  /* mesma rota não remonta: avisa a tela pra resetar "Ver todos" */
                  window.dispatchEvent(new Event('ipba:menu-click'))
                }}
                aria-current={location.pathname === item.path ? 'page' : undefined}
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
              </button>
              )
            })}
          </div>
        </div>
      </div>
    </nav>
  )
}

export default BottomNav
