import { useState, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import AppBar from './AppBar'
import { Icon } from './Icon'
import { annVisible, annIsScheduled, annAudienceLabels } from '../annVisibility'

const ROLES = ['admin', 'pastor', 'presbitero', 'diakono', 'lider_celula', 'membro', 'visitante']

const roleLabels = {
  admin: 'Administrador',
  pastor: 'Pastor',
  presbitero: 'Presbítero',
  diakono: 'Diácono',
  lider_celula: 'Líder de Célula',
  membro: 'Membro',
  visitante: 'Visitante',
}

const CARGOS_COMUNS = ['Membro', 'Pastor', 'Presbítero', 'Diácono', 'Líder de Célula']

const pad2 = (n) => String(n).padStart(2, '0')

const Announcements = ({ adminView = false }) => {
  const navigate = useNavigate()
  const location = useLocation()
  const [anns, setAnns] = useState([])
  const [newAnn, setNewAnn] = useState({ title: '', body: '', image_url: '' })
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')
  const [editing, setEditing] = useState(null)
  const [role, setRole] = useState('membro')
  const [pushAudience, setPushAudience] = useState('all') /* all | role | members */
  const [pushRole, setPushRole] = useState('membro')
  const [pushMembers, setPushMembers] = useState([]) /* emails selecionados */
  const [pushAnnId, setPushAnnId] = useState(null) /* informativo com painel push aberto */
  const [pushSending, setPushSending] = useState(false)
  const [pushMode, setPushMode] = useState('now') /* now | schedule */
  const [sendDate, setSendDate] = useState('')
  const [sendTime, setSendTime] = useState('')
  const [schedules, setSchedules] = useState([]) /* agendamentos pendentes */
  const [membersList, setMembersList] = useState([])

  /* Agendamento + imagem + audiência (função/cargo) */
  const [schedDate, setSchedDate] = useState('')
  const [schedTime, setSchedTime] = useState('')
  const [audRoles, setAudRoles] = useState([]) /* funções que veem */
  const [audCargos, setAudCargos] = useState([]) /* cargos que veem */
  const [cargosList, setCargosList] = useState([])
  const [imgUploading, setImgUploading] = useState(false)
  const [meCargo, setMeCargo] = useState('')
  const [showAll, setShowAll] = useState(false) /* lista completa só em "Ver todos" */

  /* Gestão de informativos: somente admin na área admin */
  const canManage = adminView && role === 'admin'

  /* Ao abrir/reabrir a tela: mostra só o último informativo */
  useEffect(() => {
    if (location.pathname === '/announcements' || adminView) setShowAll(false)
  }, [location.pathname, adminView])

  /* Clique no item do menu (mesma rota) → volta a mostrar só o último */
  useEffect(() => {
    const reset = () => setShowAll(false)
    window.addEventListener('ipba:menu-click', reset)
    return () => window.removeEventListener('ipba:menu-click', reset)
  }, [])

  /* Visibilidade: admin vê tudo; membro vê publicado + da sua função/cargo */
  const isAdmin = role === 'admin'
  const visibleAnns = anns.filter((a) =>
    annVisible(a, { function_role: role, cargo: meCargo }, isAdmin)
  )

  useEffect(() => {
    fetchAnns()
    fetchMembers()
    fetchSchedules()
    fetchCargos()
    const loadMe = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        setRole(user?.user_metadata?.function_role || 'membro')
        if (user) {
          try {
            const { data: row } = await supabase
              .from('members')
              .select('cargo')
              .eq('id', user.id)
              .maybeSingle()
            setMeCargo(row?.cargo || '')
          } catch {
            /* sem linha em members */
          }
        }
      } catch (err) {
        console.error('Erro ao carregar usuário:', err)
      }
    }
    loadMe()
  }, [])

  const fetchCargos = async () => {
    const { data, error } = await supabase.from('cargos').select('name').order('name')
    if (!error && data) setCargosList(data)
  }

  const fetchSchedules = async () => {
    const { data } = await supabase
      .from('push_scheduled')
      .select('*')
      .eq('status', 'pending')
      .order('send_at', { ascending: true })

    setSchedules(data || [])
  }

  const fetchMembers = async () => {
    const { data, error } = await supabase
      .from('members')
      .select('name, email, function_role')
      .order('name', { ascending: true })

    if (!error) setMembersList(data || [])
  }

  const fetchAnns = async () => {
    const { data, error } = await supabase
      .from('announcements')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) setError(error.message)
    else setAnns(data || [])
  }

  /* Upload de imagem do informativo → bucket imagens-evento/pasta anuncios */
  const uploadAnnImage = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setError('')
    setOk('')
    setImgUploading(true)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('Faça login para enviar a imagem.')
      const { data, error } = await supabase.storage
        .from('imagens-evento')
        .upload(`anuncios/${Date.now()}_${file.name}`, file, {
          cacheControl: '3600',
          upsert: false,
        })
      if (error) throw error
      const { data: pub } = supabase.storage
        .from('imagens-evento')
        .getPublicUrl(data.path)
      setNewAnn((n) => ({ ...n, image_url: pub.publicUrl }))
      setOk('Imagem enviada. Salve o informativo pra publicar.')
    } catch (err) {
      const msg = err?.message || String(err)
      setError(
        msg.includes('row-level security') || msg.includes('policy')
          ? 'Permissão negada pra upload. Rode as policies de storage do bucket imagens-evento.'
          : `Erro no upload: ${msg}`
      )
    } finally {
      setImgUploading(false)
      e.target.value = ''
    }
  }

  const resetForm = () => {
    setNewAnn({ title: '', body: '', image_url: '' })
    setSchedDate('')
    setSchedTime('')
    setAudRoles([])
    setAudCargos([])
    setEditing(null)
  }

  const cargoOptions = [...new Set([...CARGOS_COMUNS, ...cargosList.map((c) => c.name)])]

  const toggleAud = (list, setList, value) =>
    setList(list.includes(value) ? list.filter((v) => v !== value) : [...list, value])

  const saveAnn = async (e) => {
    e.preventDefault()
    setError('')
    setOk('')

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return

    /* Agendamento (opcional) */
    let scheduledAt = null
    if (schedDate && schedTime) {
      const d = new Date(`${schedDate}T${schedTime}`)
      if (isNaN(d.getTime())) {
        setError('Data/hora de agendamento inválida.')
        return
      }
      if (d.getTime() <= Date.now()) {
        setError('Agendamento deve ser data e hora no futuro.')
        return
      }
      scheduledAt = d.toISOString()
    }

    /* Audiência: nada marcado = todo mundo vê */
    const audience = audRoles.length || audCargos.length
      ? { roles: audRoles, cargos: audCargos }
      : null

    const payload = {
      title: newAnn.title,
      body: newAnn.body,
      image_url: newAnn.image_url || null,
      scheduled_at: scheduledAt,
      audience,
    }

    if (editing) {
      // Update existing
      const { error } = await supabase
        .from('announcements')
        .update(payload)
        .eq('id', editing.id)

      if (error) {
        setError(error.message)
      } else {
        setOk('Informativo atualizado.')
        resetForm()
        fetchAnns()
      }
    } else {
      // Create new
      const { error } = await supabase
        .from('announcements')
        .insert([{ ...payload, author_id: user.id }])

      if (error) {
        setError(error.message)
      } else {
        setOk(
          scheduledAt
            ? `Informativo agendado para ${new Date(scheduledAt).toLocaleString('pt-BR')}.`
            : audience
              ? 'Informativo publicado só para a função/cargo marcada.'
              : 'Informativo publicado.'
        )
        resetForm()
        fetchAnns()
      }
    }
  }

  const deleteAnn = async (id) => {
    setError('')
    const { error } = await supabase.from('announcements').delete().eq('id', id)

    if (error) {
      setError(error.message)
    } else {
      setOk('Informativo excluído.')
      fetchAnns()
    }
  }

  /* --- Push: enviar informativo já publicado --- */
  const togglePushPanel = (ann) => {
    setError('')
    setOk('')
    setPushAnnId(pushAnnId === ann.id ? null : ann.id)
    setPushAudience('all')
    setPushRole('membro')
    setPushMembers([])
    setPushMode('now')
    setSendDate('')
    setSendTime('')
    fetchSchedules()
  }

  const sendPush = async (ann) => {
    setError('')
    setOk('')
    setPushSending(true)

    try {
      const target =
        pushAudience === 'role'
          ? pushRole
          : pushAudience === 'members'
            ? pushMembers
            : undefined

      const { data: fnData, error: fnError } = await supabase.functions.invoke(
        'send-push',
        { body: { title: ann.title, body: ann.body, audience: pushAudience, target } }
      )

      if (fnError) {
        setError('Push não enviado (função send-push indisponível).')
      } else if (fnData?.sent > 0) {
        let msg = `Push enviado para ${fnData.sent} dispositivo(s).`
        if (fnData.failed > 0) msg += ` ${fnData.failed} falhou.`
        setOk(msg)
        setPushAnnId(null)
      } else {
        setError('Nenhum dispositivo inscrito para receber push.')
      }
    } catch (e) {
      console.error('Erro ao enviar push:', e)
      setError('Push não enviado (erro na função send-push).')
    } finally {
      setPushSending(false)
    }
  }

  /* --- Push agendado (pg_cron envia sozinho) --- */
  const schedulePush = async (ann) => {
    setError('')
    setOk('')

    if (!sendDate || !sendTime) {
      setError('Escolha a data e a hora do envio.')
      return
    }

    const sendAt = new Date(`${sendDate}T${sendTime}`)
    if (isNaN(sendAt.getTime())) {
      setError('Data/hora inválida.')
      return
    }
    if (sendAt.getTime() <= Date.now()) {
      setError('Escolha data e hora no futuro.')
      return
    }

    const target =
      pushAudience === 'role'
        ? pushRole
        : pushAudience === 'members'
          ? pushMembers
          : null

    const { error } = await supabase.from('push_scheduled').insert({
      ann_id: ann.id,
      title: ann.title,
      body: ann.body,
      audience: pushAudience,
      target,
      send_at: sendAt.toISOString(),
    })

    if (error) {
      setError(error.message)
    } else {
      setOk(`Envio agendado para ${sendAt.toLocaleString('pt-BR')}.`)
      setSendDate('')
      setSendTime('')
      setPushMode('now')
      fetchSchedules()
    }
  }

  const cancelSchedule = async (id) => {
    setError('')
    setOk('')

    const { error } = await supabase
      .from('push_scheduled')
      .delete()
      .eq('id', id)
      .eq('status', 'pending')

    if (error) {
      setError(error.message)
    } else {
      setOk('Agendamento cancelado.')
      fetchSchedules()
    }
  }

  /* Campos extras do formulário: imagem + agendamento + audiência */
  const annExtras = (
    <>
      {/* ===== IMAGEM ===== */}
      <div className="field">
        <label>Imagem (opcional)</label>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <label className="btn btn-ghost btn-small" style={{ cursor: 'pointer', margin: 0 }}>
            {imgUploading ? 'Enviando...' : newAnn.image_url ? 'Trocar imagem' : 'Enviar imagem'}
            <input
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              disabled={imgUploading}
              onChange={uploadAnnImage}
            />
          </label>
          {newAnn.image_url && (
            <>
              <img
                src={newAnn.image_url}
                alt="Prévia da imagem"
                style={{ maxHeight: 72, borderRadius: 6, border: '1px solid #ececec' }}
                onError={(e) => { e.currentTarget.style.display = 'none' }}
              />
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={() => setNewAnn((n) => ({ ...n, image_url: '' }))}
              >
                Remover
              </button>
            </>
          )}
        </div>
      </div>

      {/* ===== AGENDAR ===== */}
      <div className="field">
        <label>Agendar publicação (opcional)</label>
        <div className="field-row">
          <div className="field">
            <label htmlFor="an-sched-date">Data</label>
            <input
              id="an-sched-date"
              type="date"
              value={schedDate}
              onChange={(e) => setSchedDate(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="an-sched-time">Hora</label>
            <input
              id="an-sched-time"
              type="time"
              value={schedTime}
              onChange={(e) => setSchedTime(e.target.value)}
            />
          </div>
        </div>
        <small style={{ fontSize: '11px', color: '#666' }}>
          {schedDate && schedTime
            ? `Publica sozinho em ${new Date(`${schedDate}T${schedTime}`).toLocaleString('pt-BR')} — antes disso só o admin vê. `
            : 'Em branco = publica agora. '}
          {schedDate && schedTime && (
            <button
              type="button"
              className="btn-link"
              style={{ fontSize: 11 }}
              onClick={() => { setSchedDate(''); setSchedTime('') }}
            >
              limpar
            </button>
          )}
        </small>
      </div>

      {/* ===== AUDIÊNCIA: FUNÇÃO / CARGO ===== */}
      <div className="field">
        <label>Ver só para (opcional)</label>
        <small style={{ fontSize: '11px', color: '#666', display: 'block', marginBottom: 6 }}>
          Nada marcado = todos veem. Marque funções e/ou cargos pra restringir.
        </small>

        <div style={{ fontSize: 12, fontWeight: 700, color: '#173541', margin: '4px 0' }}>
          Função
        </div>
        <div className="checkbox-list">
          {ROLES.map((r) => (
            <label key={r} className="checkbox-row">
              <input
                type="checkbox"
                checked={audRoles.includes(r)}
                onChange={() => toggleAud(audRoles, setAudRoles, r)}
              />
              <span>{roleLabels[r]}</span>
            </label>
          ))}
        </div>

        <div style={{ fontSize: 12, fontWeight: 700, color: '#173541', margin: '10px 0 4px' }}>
          Cargo
        </div>
        <div className="checkbox-list">
          {cargoOptions.map((c) => (
            <label key={c} className="checkbox-row">
              <input
                type="checkbox"
                checked={audCargos.includes(c)}
                onChange={() => toggleAud(audCargos, setAudCargos, c)}
              />
              <span>{c}</span>
            </label>
          ))}
        </div>

        {(audRoles.length > 0 || audCargos.length > 0) && (
          <small style={{ fontSize: '11px', color: '#1c7a4f', display: 'block', marginTop: 8 }}>
            Só verão: {[...audRoles.map((r) => roleLabels[r]), ...audCargos].join(', ')}
          </small>
        )}
      </div>
    </>
  )

  const setEditingAnn = (ann) => {
    setEditing(ann)
    setNewAnn({
      title: ann.title,
      body: ann.body,
      image_url: ann.image_url || '',
    })
    const aud = ann.audience || {}
    setAudRoles(aud.roles || [])
    setAudCargos(aud.cargos || [])
    if (ann.scheduled_at) {
      const d = new Date(ann.scheduled_at)
      setSchedDate(`${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`)
      setSchedTime(`${pad2(d.getHours())}:${pad2(d.getMinutes())}`)
    } else {
      setSchedDate('')
      setSchedTime('')
    }
    setError('')
    setOk('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className="app-shell">
      <AppBar title="Informativos" />

      <main className="page">
        <div className="page-head">
          <h2 className="page-title">Informativos</h2>
          <p className="page-sub">Publicar na Home da igreja</p>
        </div>

        {error && <div className="form-alert">{error}</div>}

        {ok && <div className="form-alert" style={{ color: '#38a169' }}>{ok}</div>}

        {/* Formulário (somente admin na área admin) - novo ou editar */}
        {canManage && (
        <>
        {editing ? (
          <form
            className="panel panel-nested"
            onSubmit={() => saveAnn()}
            aria-label="Atualizar informativo"
          >
            <input
              type="hidden"
              value={editing.id}
              id="ann-id"
            />
            <div className="field">
              <label htmlFor="an-title">Título</label>
              <input
                id="an-title"
                type="text"
                placeholder="Título do informativo"
                value={newAnn.title}
                onChange={(e) => setNewAnn({ ...newAnn, title: e.target.value })}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="an-body">Corpo</label>
              <textarea
                id="an-body"
                placeholder="Conteúdo do informativo"
                value={newAnn.body}
                onChange={(e) => setNewAnn({ ...newAnn, body: e.target.value })}
                rows={4}
                required
              ></textarea>
            </div>

            {annExtras}

            <div style={{ display: 'flex', gap: '16px', marginTop: '12px' }}>
              <button
                type="submit"
                className="btn btn-block btn-save"
              >
                {editing ? 'Salvar alterações' : 'Publicar'}
              </button>
              <button
                type="button"
                className="btn btn-link"
                onClick={resetForm}
                aria-label="Cancelar"
                style={{ flex: 1 }}
              >
                Cancelar
              </button>
            </div>
          </form>
        ) : (
          <form
            className="panel panel-nested"
            onSubmit={saveAnn}
            aria-label="Publicar novo informativo"
          >
            <div className="field">
              <label htmlFor="an-title">Título</label>
              <input
                id="an-title"
                type="text"
                placeholder="Título do informativo"
                value={newAnn.title}
                onChange={(e) =>
                  setNewAnn({ ...newAnn, title: e.target.value })
                }
                required
              />
            </div>

            <div className="field">
              <label htmlFor="an-body">Corpo</label>
              <textarea
                id="an-body"
                placeholder="Conteúdo do informativo"
                value={newAnn.body}
                onChange={(e) => setNewAnn({ ...newAnn, body: e.target.value })}
                rows={4}
                required
              ></textarea>
            </div>

            {annExtras}

            <div style={{ display: 'flex', gap: '16px', marginTop: '12px' }}>
              <button
                type="submit"
                className="btn btn-block"
              >
                {schedDate && schedTime ? 'Agendar' : 'Publicar'}
              </button>
              <button
                type="button"
                className="btn btn-link"
                onClick={resetForm}
                aria-label="Cancelar"
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
        </>
        )}

        <section className="feed-section" aria-label="Informativos">
          <div className="feed-head">
            <h3 className="feed-title">Informativos</h3>
            {canManage && (
              <button
                type="button"
                className="btn-link"
                onClick={() => setEditing(null)}
                style={{ float: 'right', fontSize: '12px' }}
                aria-label="Fechar formulário"
              >
                Fechar
              </button>
            )}
          </div>

          {visibleAnns.length === 0 ? (
            <div className="empty">
              <h4>Nenhum informativo</h4>
              <p>{canManage ? 'Publice o primeiro usando o formulário acima.' : 'Volte em breve.'}</p>
            </div>
          ) : (
            <>
            <div className="list">
              {(showAll ? visibleAnns : visibleAnns.slice(0, 1)).map((ann) => (
                <article className="item" key={ann.id}>
                  <div className="item-head">
                    <h4 className="item-title">{ann.title}</h4>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      {annIsScheduled(ann) && (
                        <span className="badge badge-amber" title={`Publica em ${new Date(ann.scheduled_at).toLocaleString('pt-BR')}`}>
                          Agendado
                        </span>
                      )}
                      {annAudienceLabels(ann, roleLabels).length > 0 && (
                        <span className="badge badge-purple" title="Ver só para">
                          Só: {annAudienceLabels(ann, roleLabels).join(', ')}
                        </span>
                      )}
                      <span className="badge badge-blue">Informativo</span>
                    </div>
                  </div>
                  {ann.image_url && (
                    <img
                      src={ann.image_url}
                      alt=""
                      style={{
                        maxWidth: '100%',
                        maxHeight: 180,
                        borderRadius: 8,
                        border: '1px solid #ececec',
                        display: 'block',
                        marginTop: 6,
                      }}
                      onError={(e) => { e.currentTarget.style.display = 'none' }}
                    />
                  )}
                  {ann.body && <p className="item-desc">{ann.body}</p>}
                  <div className="item-meta">
                    <span>
                      {new Date(ann.created_at).toLocaleDateString('pt-BR')}
                    </span>
                    <div style={{ marginLeft: 'auto', display: 'flex', gap: '8px' }}>
                      {canManage && (
                        <>
                      <button
                        type="button"
                        className="btn btn-ghost btn-small"
                        onClick={() => setEditingAnn(ann)}
                        aria-label="Editar informativo"
                        style={{ padding: '4px 8px', fontSize: '12px' }}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-small"
                        onClick={() => deleteAnn(ann.id)}
                        aria-label="Excluir informativo"
                        style={{ padding: '4px 8px', fontSize: '12px', marginLeft: '4px' }}
                      >
                        Excluir
                      </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* ===== PUSH: botão + painel (somente admin) ===== */}
                  {canManage && (
                  <div className="item-actions" style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-small"
                      onClick={() => togglePushPanel(ann)}
                      aria-expanded={pushAnnId === ann.id}
                    >
                      {pushAnnId === ann.id ? 'Fechar push' : 'Publicar Push'}
                    </button>
                  </div>
                  )}

                  {canManage && pushAnnId === ann.id && (
                    <div className="edit-form">
                      <div className="field">
                        <label htmlFor={`push-aud-${ann.id}`}>Enviar push para</label>
                        <select
                          id={`push-aud-${ann.id}`}
                          value={pushAudience}
                          onChange={(e) => setPushAudience(e.target.value)}
                        >
                          <option value="all">Todos os membros</option>
                          <option value="role">Categoria (função)</option>
                          <option value="members">Membros específicos</option>
                        </select>
                      </div>

                      {pushAudience === 'role' && (
                        <div className="field">
                          <label htmlFor={`push-role-${ann.id}`}>Categoria</label>
                          <select
                            id={`push-role-${ann.id}`}
                            value={pushRole}
                            onChange={(e) => setPushRole(e.target.value)}
                          >
                            {ROLES.map((r) => (
                              <option key={r} value={r}>{roleLabels[r]}</option>
                            ))}
                          </select>
                        </div>
                      )}

                      {pushAudience === 'members' && (
                        <div className="field">
                          <label>Marque os membros que receberão</label>

                          <div className="checkbox-list">
                            {membersList.length === 0 ? (
                              <small style={{ fontSize: '11px', color: '#666' }}>
                                Nenhum membro carregado
                              </small>
                            ) : (
                              membersList.map((m) => (
                                <label key={m.email} className="checkbox-row">
                                  <input
                                    type="checkbox"
                                    checked={pushMembers.includes(m.email)}
                                    onChange={(e) =>
                                      setPushMembers((prev) =>
                                        e.target.checked
                                          ? [...prev, m.email]
                                          : prev.filter((em) => em !== m.email)
                                      )
                                    }
                                  />
                                  <span>
                                    {m.name} ({roleLabels[m.function_role] || m.function_role})
                                  </span>
                                </label>
                              ))
                            )}
                          </div>

                          <div className="edit-actions">
                            <button
                              type="button"
                              className="btn btn-ghost btn-small"
                              onClick={() =>
                                setPushMembers(membersList.map((m) => m.email))
                              }
                            >
                              Marcar todos
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-small"
                              onClick={() => setPushMembers([])}
                            >
                              Limpar
                            </button>
                          </div>

                          {pushMembers.length > 0 && (
                            <small style={{ fontSize: '11px', color: '#666' }}>
                              {pushMembers.length} membro(s) marcado(s)
                            </small>
                          )}
                        </div>
                      )}

                      <div className="edit-actions">
                        <button
                          type="button"
                          className="btn btn-small"
                          onClick={() => sendPush(ann)}
                          disabled={pushSending}
                        >
                          {pushSending ? 'Enviando...' : 'Enviar agora'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-small"
                          onClick={() => setPushMode(pushMode === 'schedule' ? 'now' : 'schedule')}
                        >
                          {pushMode === 'schedule' ? 'Voltar' : 'Agendar'}
                        </button>
                      </div>

                      {pushMode === 'schedule' && (
                        <>
                          <div className="field-row">
                            <div className="field">
                              <label htmlFor={`push-date-${ann.id}`}>Data</label>
                              <input
                                id={`push-date-${ann.id}`}
                                type="date"
                                value={sendDate}
                                onChange={(e) => setSendDate(e.target.value)}
                              />
                            </div>
                            <div className="field">
                              <label htmlFor={`push-time-${ann.id}`}>Hora</label>
                              <input
                                id={`push-time-${ann.id}`}
                                type="time"
                                value={sendTime}
                                onChange={(e) => setSendTime(e.target.value)}
                              />
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn btn-block btn-small"
                            onClick={() => schedulePush(ann)}
                          >
                            Agendar envio
                          </button>
                        </>
                      )}

                      {/* Agendamentos pendentes deste informativo */}
                      {schedules
                        .filter((s) => s.ann_id === ann.id)
                        .map((s) => (
                          <div
                            key={s.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                              marginTop: 8,
                              fontSize: '12px',
                              color: '#5f5f5f',
                            }}
                          >
                            <span>
                              <Icon name="calendar" />{' '}
                              Agendado: {new Date(s.send_at).toLocaleString('pt-BR')}
                            </span>
                            <button
                              type="button"
                              className="btn btn-danger-ghost btn-small"
                              onClick={() => cancelSchedule(s.id)}
                            >
                              Cancelar
                            </button>
                          </div>
                        ))}
                    </div>
                  )}
                </article>
              ))}
            </div>

            {visibleAnns.length > 1 && (
              <div style={{ marginTop: 14, textAlign: 'center' }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setShowAll((v) => !v)}
                >
                  {showAll ? 'Ver menos' : `Ver todos (${visibleAnns.length})`}
                </button>
              </div>
            )}
            </>
          )}
        </section>
      </main>
    </div>
  )
}

export default Announcements