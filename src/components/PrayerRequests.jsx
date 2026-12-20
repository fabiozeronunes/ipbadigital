import { useState, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import AppBar from './AppBar'

const statusBadge = {
  aberto: 'badge-amber',
  respondido: 'badge-green',
  fechado: 'badge-gray',
}

const friendly = (err) => {
  if (err.code === 'PGRST204') {
    return 'Coluna nova (data/bairro/cidade/estado) não existe no banco. Rode o PEDIDOS_ORACAO_COLUNAS.sql no SQL Editor do Supabase.'
  }
  if (err.code === 'PGRST205') {
    return 'Tabela de pedidos não existe no banco. Rode o arquivo RODAR_NO_SUPABASE.sql no SQL Editor do Supabase.'
  }
  return err.message
}

/* Acha o cadastro em members pelo email (ou id do auth) */
const findMyMember = async (email, userId) => {
  const byEmail = await supabase
    .from('members')
    .select('id, name')
    .ilike('email', email)
    .maybeSingle()
  if (byEmail.data) return byEmail.data

  if (userId) {
    const byId = await supabase
      .from('members')
      .select('id, name')
      .eq('id', userId)
      .maybeSingle()
    if (byId.data) return byId.data
  }
  return null
}

const PrayerRequests = ({ adminView = false }) => {
  const navigate = useNavigate()
  const location = useLocation()
  const [isAdmin, setIsAdmin] = useState(false)

  /* Gestão de pedidos: somente admin na área admin */
  const canManage = adminView && isAdmin

  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [myMemberId, setMyMemberId] = useState(null) /* cadastro em members do logado */

  /* Cada usuário vê os públicos + os próprios; na área admin o admin vê todos.
     RLS já esconde reservados alheios — aqui é reforço. */
  const visibleRequests = adminView
    ? requests
    : requests.filter((r) => r.visibility !== 'admin' || r.member_id === myMemberId)
  const [newRequest, setNewRequest] = useState({
    author_name: '',
    description: '',
    visibility: 'publico',
    request_date: new Date().toISOString().slice(0, 10),
    bairro: '',
    city: '',
    state: '',
  })
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')
  const [editId, setEditId] = useState(null)
  const [draft, setDraft] = useState(null)

  useEffect(() => {
    const locationState = location.state || {}
    const { editing, request } = locationState

    // Se veio do modo edição, popula o formulário
    if (editing && request) {
      setEditId(request.id)
      setDraft({
        title: request.title || '',
        author_name: request.author_name || '',
        description: request.description || '',
        visibility: request.visibility || 'publico',
      })
    }

    fetchRequests()
    const loadMe = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return
        setIsAdmin(user.user_metadata?.function_role === 'admin')
        const me = await findMyMember(user.email, user.id)
        setMyMemberId(me?.id || null)
        /* Nome do membro pré-preenchido no formulário */
        const nomeInicial = me?.name || user.user_metadata?.name || ''
        if (nomeInicial) {
          setNewRequest((r) => ({ ...r, author_name: r.author_name || nomeInicial }))
        }
      } catch (err) {
        console.error('Erro ao carregar usuário:', err)
      }
    }
    loadMe()
  }, [location])  // <-- mudou de [] para [location] para reagir quando a URL muda (ao clicar em editar)

  const fetchRequests = async () => {
    try {
      const { data, error } = await supabase
        .from('prayer_requests')
        .select('*')
        .order('created_at', { ascending: false })

      setLoading(false)
      if (error) setError(friendly(error))
      else setRequests(data || [])
    } catch (err) {
      console.error('Erro crítico ao carregar pedidos de oração:', err)
      setError('Erro ao carregar pedidos. Tente recarregar a página.')
      setLoading(false)
    }
  }

  const fetchRequestsAdmin = async () => {
    const { data, error } = await supabase
      .from('prayer_requests')
      .select('*, member:members(name, email)')
      .order('created_at', { ascending: false })

    setLoading(false)
    if (error) setError(friendly(error))
    else setRequests(data || [])
  }

  const addRequest = async (e) => {
    e.preventDefault()
    setError('')
    setOk('')

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      setError('Faça login para enviar um pedido.')
      return
    }

    /* member_id referencia members(id) — acha o cadastro (email ou id) */
    const member = await findMyMember(user.email, user.id)

    if (!member) {
      setError(
        'Seu cadastro não foi encontrado na tabela de membros (email: ' +
        user.email +
        '). Rode o SQL de conferência no Dashboard ou procure o administrador.'
      )
      return
    }

    /* Sem campo Título: título sai da primeira linha do texto do pedido */
    const primeiraLinha = (newRequest.description || '').trim().split('\n')[0]
    const titulo = primeiraLinha.slice(0, 60) || 'Pedido de oração'

    const { error } = await supabase
      .from('prayer_requests')
      .insert([{ ...newRequest, title: titulo, member_id: member.id, status: 'aberto' }])

    if (error) {
      setError(friendly(error))
    } else {
      setNewRequest({
        author_name: newRequest.author_name,
        description: '',
        visibility: 'publico',
        request_date: new Date().toISOString().slice(0, 10),
        bairro: '',
        city: '',
        state: '',
      })
      setOk('Pedido enviado. A igreja estará orando por você.')
      fetchRequests()
    }
  }

  const startEdit = (req) => {
    setError('')
    setOk('')
    setEditId(req.id)
    setDraft({
      title: req.title || '',
      author_name: req.author_name || '',
      description: req.description || '',
      visibility: req.visibility || 'publico',
    })
    // Admin navega para /admin/prayer para o formulário de edição aparecer
    const path = isAdmin ? '/admin/prayer' : '/prayer'
    navigate(path, { state: { editing: true, request: req } })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const cancelEdit = () => {
    setEditId(null)
    setDraft(null)
    navigate('/prayer', { state: { editing: false } })
  }

  const saveEdit = async (e) => {
    e.preventDefault()
    setError('')
    setOk('')

    if (!draft.title || !draft.author_name || !draft.description) {
      setError('Preencha todos os campos.')
      return
    }

    const { error } = await supabase
      .from('prayer_requests')
      .update({
        title: draft.title,
        author_name: draft.author_name,
        description: draft.description,
        visibility: draft.visibility,
      })
      .eq('id', editId)

    if (error) {
      setError(friendly(error))
    } else {
      setOk('Pedido atualizado.')
      setEditId(null)
      setDraft(null)
      fetchRequests()
      navigate('/prayer', { state: { editing: false } })
    }
  }

  const removeRequest = async (req) => {
    setError('')
    const confirmed = window.confirm(
      `Excluir o pedido de oração "${req.title}"?`
    )
    if (!confirmed) return

    const { error } = await supabase.from('prayer_requests').delete().eq('id', req.id)

    if (error) setError(friendly(error))
    else {
      setOk('Pedido excluído.')
      fetchRequests()
    }
  }

  return (
    <div className="app-shell">
      <AppBar title="Oração" />

      <main className="page">
        <div className="page-head">
          <h2 className="page-title">Pedidos de Oração</h2>
          <p className="page-sub">Compartilhe pedidos e ore pelos irmãos</p>
        </div>

        {error && <div className="form-alert" role="alert">{error}</div>}
        {ok && <div className="form-ok" role="status">{ok}</div>}

        {/* Formulário de envio (sempre visível) */}
        <form className="panel" onSubmit={addRequest}>
          <div className="panel-title">Novo pedido</div>

          <div className="field">
            <label htmlFor="pr-name">Nome do membro</label>
            <input
              id="pr-name"
              type="text"
              placeholder="Nome de quem será orado (ou o seu)"
              value={newRequest.author_name}
              onChange={(e) => setNewRequest({ ...newRequest, author_name: e.target.value })}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="pr-desc">Texto do pedido</label>
            <textarea
              id="pr-desc"
              placeholder="Conte o pedido de oração"
              value={newRequest.description}
              onChange={(e) => setNewRequest({ ...newRequest, description: e.target.value })}
              rows={4}
              required
            />
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="pr-date">Data</label>
              <input
                id="pr-date"
                type="date"
                value={newRequest.request_date || ''}
                onChange={(e) => setNewRequest({ ...newRequest, request_date: e.target.value })}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="pr-bairro">Bairro</label>
              <input
                id="pr-bairro"
                type="text"
                placeholder="Bairro"
                value={newRequest.bairro}
                onChange={(e) => setNewRequest({ ...newRequest, bairro: e.target.value })}
              />
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="pr-city">Cidade</label>
              <input
                id="pr-city"
                type="text"
                placeholder="Cidade"
                value={newRequest.city}
                onChange={(e) => setNewRequest({ ...newRequest, city: e.target.value })}
              />
            </div>
            <div className="field" style={{ maxWidth: 120 }}>
              <label htmlFor="pr-state">Estado</label>
              <input
                id="pr-state"
                type="text"
                placeholder="UF"
                maxLength={2}
                value={newRequest.state}
                onChange={(e) =>
                  setNewRequest({ ...newRequest, state: e.target.value.toUpperCase() })
                }
              />
            </div>
          </div>

          <div className="field">
            <label>Visibilidade</label>
            <div className="perm-grid">
              <label className="perm-item">
                <input
                  type="radio"
                  name="pr-visibility"
                  checked={newRequest.visibility === 'publico'}
                  onChange={() => setNewRequest({ ...newRequest, visibility: 'publico' })}
                />
                <span>Público</span>
              </label>
              <label className="perm-item">
                <input
                  type="radio"
                  name="pr-visibility"
                  checked={newRequest.visibility === 'admin'}
                  onChange={() => setNewRequest({ ...newRequest, visibility: 'admin' })}
                />
                <span>Particular (só o pastor)</span>
              </label>
            </div>
            <small className="field-hint">
              Público: toda a igreja vê e ora. Particular: só a pastoral recebe (pastor,
              presbíteros, diáconos e administrador).
            </small>
          </div>

          <button type="submit" className="btn btn-block">{editId ? 'Atualizar' : 'Enviar Pedido'}</button>
        </form>

        {/* Área de edição administrativa (somente admin na área admin) */}
        {canManage && editId && (
          <div className="panel">
            <div className="panel-title">Editar Pedido #{editId}</div>

            <form className="panel" onSubmit={saveEdit}>
              <div className="field">
                <label htmlFor="pr-title">Título</label>
                <input
                  id="pr-title"
                  type="text"
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="pr-name">Nome</label>
                <input
                  id="pr-name"
                  type="text"
                  value={draft.author_name}
                  onChange={(e) => setDraft({ ...draft, author_name: e.target.value })}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="pr-desc">Descrição</label>
                <textarea
                  id="pr-desc"
                  placeholder="Detalhes do pedido"
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  rows={3}
                  required
                />
              </div>

              <div className="field">
                <label>Visibilidade</label>
                <div className="perm-grid">
                  <label className="perm-item">
                    <input
                      type="radio"
                      name="pr-visibility"
                      checked={draft.visibility === 'publico'}
                      onChange={() => setDraft({ ...draft, visibility: 'publico' })}
                    />
                    <span>Público</span>
                  </label>
                  <label className="perm-item">
                    <input
                      type="radio"
                      name="pr-visibility"
                      checked={draft.visibility === 'admin'}
                      onChange={() => setDraft({ ...draft, visibility: 'admin' })}
                    />
                    <span>Só pastoral/admin</span>
                  </label>
                </div>
                <small className="field-hint">
                  Público: toda a igreja vê. Reservado: apenas pastores, presbíteros, diáconos e administrador.
                </small>
              </div>

              <div className="field">
                <button type="submit" className="btn">Salvar Alterações</button>
                <button type="button" className="btn btn-ghost" onClick={cancelEdit}>
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Lista de pedidos */}
        <div className="panel">
          <div className="panel-title">
            {adminView ? 'Todos os Pedidos' : 'Pedidos de Oração'} ({visibleRequests.length})
          </div>

          {loading ? (
            <div className="empty"><h4>Carregando...</h4></div>
          ) : visibleRequests.length === 0 ? (
            <div className="empty">
              <h4>{adminView ? 'Nenhum pedido de oração' : 'Nenhum pedido de oração'}</h4>
              <p>{adminView ? 'Os pedidos enviados aparecem aqui.' : 'Use o formulário acima para enviar o seu.'}</p>
            </div>
          ) : (
            <div className="list">
              {visibleRequests.map((req) => (
                <article className="item" key={req.id}>
                  <div className="item-head">
                    <h4 className="item-title">{req.title}</h4>
                    <span className={`badge ${req.visibility === 'admin' ? 'badge-purple' : 'badge-blue'}`}>
                      {req.visibility === 'admin' ? 'Particular' : 'Público'}
                    </span>
                  </div>
                  {req.author_name && (
                    <p className="item-author">Nome: {req.author_name}</p>
                  )}
                  {req.description && <p className="item-desc">{req.description}</p>}
                  <div className="item-meta">
                    <span>
                      {req.request_date
                        ? new Date(`${req.request_date}T12:00:00`).toLocaleDateString('pt-BR')
                        : req.created_at
                          ? new Date(req.created_at).toLocaleDateString('pt-BR')
                          : ''}
                    </span>
                    {[req.bairro, req.city, req.state].filter(Boolean).length > 0 && (
                      <span>
                        {[req.bairro, req.city, req.state].filter(Boolean).join(' - ')}
                      </span>
                    )}
                    <span className={`badge ${statusBadge[req.status] || 'badge-gray'}`}>
                      {req.status}
                    </span>
                  </div>
                  {canManage && (
                    <div className="item-actions">
                      <button
                        type="button"
                        className="btn btn-ghost btn-small"
                        onClick={() => startEdit(req)}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-small"
                        onClick={() => removeRequest(req)}
                      >
                        Excluir
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}

export default PrayerRequests