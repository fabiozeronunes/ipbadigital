import { useState, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import AppBar from './AppBar'
import AnnImage from '../AnnImage'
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
  const [zoomImg, setZoomImg] = useState(null) /* imagem ampliada (clique) */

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

  /* Esc fecha a imagem ampliada */
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') setZoomImg(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /* Visibilidade: admin vê tudo; membro vê publicado + da sua função/cargo */
  const isAdmin = role === 'admin'
  const visibleAnns = anns.filter((a) =>
    annVisible(a, { function_role: role, cargo: meCargo }, isAdmin)
  )

  useEffect(() => {
    fetchAnns()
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
                    <AnnImage src={ann.image_url} onZoom={setZoomImg} />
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

        {/* ===== IMAGEM AMPLIADA (clique fecha) ===== */}
        {zoomImg && (
          <div
            onClick={() => setZoomImg(null)}
            role="presentation"
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0,0,0,0.85)',
              zIndex: 10000,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 16,
              cursor: 'zoom-out',
            }}
          >
            <img
              src={zoomImg}
              alt=""
              style={{ maxWidth: '100%', maxHeight: '90vh', objectFit: 'contain', borderRadius: 8 }}
            />
          </div>
        )}
      </main>
    </div>
  )
}

export default Announcements