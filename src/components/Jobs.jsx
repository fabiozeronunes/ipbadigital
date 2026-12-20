import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import AppBar from './AppBar'
import { Icon } from './Icon'

/* ===== VAGAS DE EMPREGO/SERVIÇO =====
   Membro cadastra → pendente (admin aprova).
   Admin/líder vê tudo; admin também cadastra (entra aprovada). */

const LEADER_ROLES = ['admin', 'pastor', 'presbitero', 'diakono']

const emptyForm = {
  tipo_vaga: '',
  contratacao: '',
  local: '',
  horario: '',
  tipo_servico: '',
  beneficios: [], /* tags: ["Vale transporte", "Refeição"] */
  contato_whatsapp: '',
}

/* Texto salvo (coluna text) <-> tags */
const tagsToText = (tags) => tags.join(', ')
const textToTags = (text) =>
  String(text || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

/* Filtro da lista: tipo de vaga + tipo de contratação */
const FILTROS = [
  ['', 'Todas'],
  ['efetiva', 'Efetiva'],
  ['temporaria', 'Temporária'],
  ['clt', 'CLT'],
  ['prestacao', 'Prestação de serviços'],
]

const TIPOS_VAGA = [
  ['efetiva', 'Efetiva'],
  ['temporaria', 'Temporária'],
]

const CONTRATACOES = [
  ['clt', 'CLT'],
  ['prestacao', 'Prestação de serviços'],
]

/* Checkbox de escolha única: marca, desmarca (valor '') e troca */
const checkUnico = (valorAtual, val, setValor) => ({
  type: 'checkbox',
  checked: valorAtual === val,
  onChange: () => setValor(valorAtual === val ? '' : val),
})

const waLink = (phone) => {
  const digits = String(phone || '').replace(/\D/g, '')
  if (!digits) return null
  return `https://wa.me/${digits.startsWith('55') ? digits : `55${digits}`}`
}

const Jobs = () => {
  const navigate = useNavigate()
  const [jobs, setJobs] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(emptyForm)
  const [editId, setEditId] = useState(null)
  const [filtro, setFiltro] = useState('') /* '' = todas */
  const [tagDraft, setTagDraft] = useState('') /* digitação da tag de benefício */
  const [isLeader, setIsLeader] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  const [myMemberId, setMyMemberId] = useState(null)
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')

  /* Membro vê aprovadas + as próprias; líder vê tudo (RLS já garante) */
  const byRole = isLeader
    ? jobs
    : jobs.filter((j) => j.status === 'aprovado' || j.member_id === myMemberId)

  /* Filtro: efetiva/temporária casa no tipo_vaga; clt/prestacao na contratacao */
  const visibleJobs = filtro
    ? byRole.filter((j) =>
        filtro === 'efetiva' || filtro === 'temporaria'
          ? j.tipo_vaga === filtro
          : j.contratacao === filtro
      )
    : byRole

  const checkRole = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        navigate('/')
        return
      }
      const role = user.user_metadata?.function_role || ''
      setIsLeader(LEADER_ROLES.includes(role))
      setIsAdmin(role === 'admin')
      const { data: row } = await supabase
        .from('members')
        .select('id')
        .ilike('email', user.email)
        .maybeSingle()
      setMyMemberId(row?.id || null)
    } catch (e) {
      console.error('Erro ao carregar usuário:', e)
    }
  }

  const fetchJobs = async () => {
    try {
      const { data, error } = await supabase
        .from('jobs')
        .select('*, member:members(name)')
        .order('created_at', { ascending: false })

      if (error) throw error
      setJobs(data || [])
    } catch (err) {
      console.error('Erro ao carregar vagas:', err)
      setError(err?.message || 'Erro ao carregar vagas.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    checkRole()
    fetchJobs()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const jobError = (err, op) => {
    const msg = err?.message || String(err)
    if (msg.includes('relation "jobs"') || msg.includes('does not exist')) {
      setError('Tabela de vagas não existe. Rode CRIAR_VAGAS.sql no SQL Editor do Supabase.')
    } else if (msg.includes('row-level security') || msg.includes('RLS')) {
      setError(`Permissão negada (RLS) ao ${op}. Rode CRIAR_VAGAS.sql no Supabase.`)
    } else if (msg.includes('permission denied')) {
      setError(`Sem permissão de ${op} no banco. Rode: grant insert, update, delete on jobs to authenticated;`)
    } else {
      setError(`Erro ao ${op} vaga: ${msg}`)
    }
  }

  const submitJob = async (e) => {
    e.preventDefault()
    setError('')
    setOk('')

    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        setError('Faça login para cadastrar uma vaga.')
        return
      }

      /* Cadastro em members (mesma lógica dos pedidos de oração) */
      let memberId = myMemberId
      if (!memberId) {
        const { data: row } = await supabase
          .from('members')
          .select('id')
          .ilike('email', user.email)
          .maybeSingle()
        memberId = row?.id || null
      }
      if (!memberId) {
        setError(
          `Seu cadastro não foi encontrado na tabela de membros (email: ${user.email}). Procure o administrador.`
        )
        return
      }

      if (editId) {
        const { error } = await supabase
          .from('jobs')
          .update({ ...form, beneficios: tagsToText(form.beneficios) })
          .eq('id', editId)
        if (error) throw error
        setOk('Vaga atualizada.')
        setEditId(null)
      } else {
        /* Admin/líder cadastra já aprovado; membro fica pendente */
        const status = isLeader ? 'aprovado' : 'pendente'
        const { error } = await supabase
          .from('jobs')
          .insert([{ ...form, beneficios: tagsToText(form.beneficios), member_id: memberId, status }])
        if (error) throw error
        setOk(
          isLeader
            ? 'Vaga publicada.'
            : 'Vaga enviada. Aguarde a aprovação do administrador.'
        )
      }

      setForm(emptyForm)
      setTagDraft('')
      fetchJobs()
    } catch (err) {
      jobError(err, editId ? 'atualizar' : 'cadastrar')
    }
  }

  const approveJob = async (job) => {
    setError('')
    setOk('')
    try {
      const { error } = await supabase.from('jobs').update({ status: 'aprovado' }).eq('id', job.id)
      if (error) throw error
      setOk('Vaga aprovada e publicada.')
      fetchJobs()
    } catch (err) {
      jobError(err, 'aprovar')
    }
  }

  const removeJob = async (job) => {
    setError('')
    setOk('')
    if (!window.confirm('Excluir esta vaga?')) return
    try {
      const { error } = await supabase.from('jobs').delete().eq('id', job.id)
      if (error) throw error
      setOk('Vaga excluída.')
      fetchJobs()
    } catch (err) {
      jobError(err, 'excluir')
    }
  }

  const startEdit = (job) => {
    setError('')
    setOk('')
    setEditId(job.id)
    setForm({
      tipo_vaga: job.tipo_vaga || '',
      contratacao: job.contratacao || '',
      local: job.local || '',
      horario: job.horario || '',
      tipo_servico: job.tipo_servico || '',
      beneficios: textToTags(job.beneficios),
      contato_whatsapp: job.contato_whatsapp || '',
    })
    setTagDraft('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const cancelEdit = () => {
    setEditId(null)
    setForm(emptyForm)
    setTagDraft('')
  }

  /* Tags de benefício: Enter ou vírgula adiciona; × remove */
  const addTag = (raw) => {
    const t = String(raw || '').trim().replace(/,$/, '')
    if (!t) return
    setForm((f) =>
      f.beneficios.some((b) => b.toLowerCase() === t.toLowerCase())
        ? f
        : { ...f, beneficios: [...f.beneficios, t] }
    )
    setTagDraft('')
  }

  const removeTag = (i) => {
    setForm((f) => ({ ...f, beneficios: f.beneficios.filter((_, idx) => idx !== i) }))
  }

  return (
    <div className="app-shell">
      <AppBar title="Vagas" />

      <main className="page">
        <div className="page-head">
          <h2 className="page-title">Vagas de Emprego e Serviço</h2>
          <p className="page-sub">Cadastre e encontre vagas da comunidade</p>
        </div>

        {error && <div className="form-alert" role="alert">{error}</div>}
        {ok && <div className="form-ok" role="status">{ok}</div>}

        {/* ===== FORMULÁRIO ===== */}
        <form className="panel" onSubmit={submitJob}>
          <div className="panel-title">{editId ? 'Editar vaga' : 'Nova vaga'}</div>

          <div className="field">
            <label>Tipo de vaga</label>
            <div className="checkbox-list">
              {TIPOS_VAGA.map(([val, label]) => (
                <label key={val} className="checkbox-row">
                  <input {...checkUnico(form.tipo_vaga, val, (v) => setForm({ ...form, tipo_vaga: v }))} />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="field">
            <label>Tipo de contratação</label>
            <small className="field-hint" style={{ display: 'block', marginBottom: 6 }}>
              Independente do tipo de vaga — marque só o que a vaga exige.
            </small>
            <div className="checkbox-list">
              {CONTRATACOES.map(([val, label]) => (
                <label key={val} className="checkbox-row">
                  <input {...checkUnico(form.contratacao, val, (v) => setForm({ ...form, contratacao: v }))} />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="field">
            <label htmlFor="job-servico">Tipo de serviço</label>
            <input
              id="job-servico"
              type="text"
              placeholder="Ex: Faxina, Jardinagem, Enfermagem..."
              value={form.tipo_servico}
              onChange={(e) => setForm({ ...form, tipo_servico: e.target.value })}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="job-local">Local</label>
            <input
              id="job-local"
              type="text"
              placeholder="Endereço ou bairro do trabalho"
              value={form.local}
              onChange={(e) => setForm({ ...form, local: e.target.value })}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="job-horario">Horário</label>
            <input
              id="job-horario"
              type="text"
              placeholder="Ex: Seg a Sex, 8h às 17h"
              value={form.horario}
              onChange={(e) => setForm({ ...form, horario: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="job-beneficios">Benefícios (tags)</label>
            <small className="field-hint" style={{ display: 'block', marginBottom: 6 }}>
              Digite e aperte Enter ou vírgula para adicionar. Cada tag vira uma badge na vaga.
            </small>

            {form.beneficios.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                {form.beneficios.map((b, i) => (
                  <span
                    key={`${b}-${i}`}
                    className="badge badge-green"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4, paddingRight: 4 }}
                  >
                    {b}
                    <button
                      type="button"
                      onClick={() => removeTag(i)}
                      aria-label={`Remover benefício ${b}`}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: 'inherit',
                        cursor: 'pointer',
                        fontSize: 13,
                        lineHeight: 1,
                        padding: '0 2px',
                      }}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            <input
              id="job-beneficios"
              type="text"
              placeholder="Ex: Vale transporte"
              value={tagDraft}
              onChange={(e) => {
                const v = e.target.value
                if (v.endsWith(',')) addTag(v.slice(0, -1))
                else setTagDraft(v)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addTag(tagDraft)
                } else if (e.key === 'Backspace' && !tagDraft && form.beneficios.length > 0) {
                  removeTag(form.beneficios.length - 1)
                }
              }}
            />
          </div>

          <div className="field">
            <label htmlFor="job-contato">Contato (WhatsApp)</label>
            <input
              id="job-contato"
              type="tel"
              placeholder="Ex: (11) 99999-9999"
              value={form.contato_whatsapp}
              onChange={(e) => setForm({ ...form, contato_whatsapp: e.target.value })}
              required
            />
          </div>

          <div style={{ display: 'flex', gap: 12 }}>
            <button type="submit" className="btn btn-block">
              {editId ? 'Salvar alterações' : isLeader ? 'Publicar vaga' : 'Enviar vaga'}
            </button>
            {editId && (
              <button type="button" className="btn btn-ghost" onClick={cancelEdit}>
                Cancelar
              </button>
            )}
          </div>

          {!isLeader && !editId && (
            <small className="field-hint" style={{ display: 'block', marginTop: 8 }}>
              Sua vaga será enviada para aprovação do administrador antes de aparecer pra todos.
            </small>
          )}
        </form>

        {/* ===== FILTRO ===== */}
        <div className="panel">
          <div className="panel-title">Buscar vagas</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {FILTROS.map(([val, label]) => (
              <button
                key={val || 'todas'}
                type="button"
                className={`btn btn-small ${filtro === val ? '' : 'btn-ghost'}`}
                aria-pressed={filtro === val}
                onClick={() => setFiltro(val)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* ===== LISTA ===== */}
        <div className="panel">
          <div className="panel-title">
            Vagas ({visibleJobs.length}{filtro ? ` de ${byRole.length}` : ''})
          </div>

          {loading ? (
            <div className="empty"><h4>Carregando...</h4></div>
          ) : visibleJobs.length === 0 ? (
            <div className="empty">
              <h4>Nenhuma vaga</h4>
              <p>Cadastre a primeira usando o formulário acima.</p>
            </div>
          ) : (
            <div className="list">
              {visibleJobs.map((job) => (
                <article className="item" key={job.id}>
                  <div className="item-head">
                    <h4 className="item-title">{job.tipo_servico}</h4>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {job.status === 'pendente' && (
                        <span className="badge badge-amber" title="Aguardando aprovação do admin">
                          Pendente
                        </span>
                      )}
                      {job.tipo_vaga && (
                        <span className={`badge ${job.tipo_vaga === 'temporaria' ? 'badge-purple' : 'badge-blue'}`}>
                          {job.tipo_vaga === 'temporaria' ? 'Temporária' : 'Efetiva'}
                        </span>
                      )}
                      {job.contratacao && (
                        <span className="badge badge-green">
                          {CONTRATACOES.find(([v]) => v === job.contratacao)?.[1] || job.contratacao}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="item-desc">
                    {job.local && (
                      <div><Icon name="mapPin" width="13" height="13" /> {job.local}</div>
                    )}
                    {job.horario && <div>Horário: {job.horario}</div>}
                  </div>
                  {job.beneficios && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                      {textToTags(job.beneficios).map((b) => (
                        <span key={b} className="badge badge-green">{b}</span>
                      ))}
                    </div>
                  )}

                  <div className="item-meta">
                    <span>
                      {job.created_at
                        ? new Date(job.created_at).toLocaleDateString('pt-BR')
                        : ''}
                    </span>
                    {job.member?.name && <span>Por: {job.member.name}</span>}
                  </div>

                  <div className="item-actions">
                    {waLink(job.contato_whatsapp) && (
                      <a
                        className="btn btn-ghost btn-small"
                        href={waLink(job.contato_whatsapp)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Icon name="whatsapp" width="14" height="14" /> WhatsApp
                      </a>
                    )}
                    {(isLeader || job.member_id === myMemberId) && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-small"
                        onClick={() => startEdit(job)}
                      >
                        Editar
                      </button>
                    )}
                    {isLeader && job.status === 'pendente' && (
                      <button
                        type="button"
                        className="btn btn-small"
                        onClick={() => approveJob(job)}
                      >
                        Aprovar
                      </button>
                    )}
                    {(isLeader || job.member_id === myMemberId) && (
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-small"
                        onClick={() => removeJob(job)}
                      >
                        Excluir
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}

export default Jobs
