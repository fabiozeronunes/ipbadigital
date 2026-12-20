import { useState, useEffect, useRef } from 'react'
import { supabase } from '../supabaseClient'
import AppBar from './AppBar'
import { Icon } from './Icon'

/* ===== EBD — Escola Bíblica Dominical ===== */

/* Gestão da EBD (cadastrar, editar, marcar realizada, presença): só admin */
const LEADER_ROLES = ['admin']

/* Labels de função do membro (mesmos da tela Membros) */
const roleLabels = {
  admin: 'Administrador',
  pastor: 'Pastor',
  membro: 'Membro',
  lider_celula: 'Líder de Célula',
  presbitero: 'Presbítero',
  diakono: 'Diácono',
  visitante: 'Visitante',
}

const emptyDraft = () => ({
  lesson_number: '',
  title: '',
  topic: '',
  text_ref: '',
  notes: '',
  lesson_date: '',
  attachment_url: '',
  attachments: [], /* [{ url, kind: 'image'|'file'|'audio', name }] */
})

const EBD = () => {
  const [lessons, setLessons] = useState([])
  const [total, setTotal] = useState(0)
  const [members, setMembers] = useState([]) /* id, name (chamada) */
  const [attendance, setAttendance] = useState({}) /* lesson_id -> {member_id: bool} */
  const [openLesson, setOpenLesson] = useState(null) /* lesson_id com lista de presença aberta */
  const [expandedLessons, setExpandedLessons] = useState({}) /* lesson_id -> bool (expand/recolher) */
  const [memberQuery, setMemberQuery] = useState('') /* busca na chamada */
  const [loading, setLoading] = useState(true)
  const mounted = useRef(true)
  const [isLeader, setIsLeader] = useState(false)
  const [draft, setDraft] = useState(emptyDraft())
  const [editId, setEditId] = useState(null)
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')
  const [totalInput, setTotalInput] = useState('')
  const [uploading, setUploading] = useState(false)
  const [recording, setRecording] = useState(null) /* lesson_id gravando ou null */
  const recorderRef = useRef(null)

  const load = async () => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!mounted.current) return
    setIsLeader(LEADER_ROLES.includes(user?.user_metadata?.function_role))

    const lres = await supabase
      .from('ebd_lessons')
      .select('*')
      .order('lesson_number', { ascending: true })
    if (!mounted.current) return
    if (lres.error) {
      setError(
        lres.error.code === '42P01' || (lres.error.message || '').includes('ebd_lessons')
          ? 'Rode CRIAR_EBD.sql no Supabase.'
          : `Erro: ${lres.error.message}`
      )
    } else {
      setLessons(lres.data || [])
    }

    const cres = await supabase.from('ebd_course').select('total_lessons').eq('id', 1).maybeSingle()
    if (!mounted.current) return
    if (!cres.error && cres.data) {
      setTotal(cres.data.total_lessons || 0)
      setTotalInput(String(cres.data.total_lessons || 0))
    }

    /* Membros (chamada da aula) */
    const mres = await supabase.from('members').select('id, name, function_role').order('name')
    if (!mounted.current) return
    if (!mres.error && mres.data) setMembers(mres.data)

    /* Presenças marcadas */
    const ares = await supabase.from('ebd_attendance').select('lesson_id, member_id, present')
    if (!mounted.current) return
    if (!ares.error && ares.data) {
      const map = {}
      ares.data.forEach((r) => {
        if (!map[r.lesson_id]) map[r.lesson_id] = {}
        map[r.lesson_id][r.member_id] = r.present
      })
      setAttendance(map)
    } else if (ares.error && ares.error.code !== '42P01' && !(ares.error.message || '').includes('ebd_attendance')) {
      setError(`Erro: ${ares.error.message}`)
    }
    setLoading(false)
  }

  useEffect(() => {
    mounted.current = true
    load()
    return () => {
      mounted.current = false
      const rec = recorderRef.current
      if (rec && rec.state !== 'inactive') {
        rec.onstop = null /* não faz upload se sair da tela gravando */
        rec.stream?.getTracks().forEach((t) => t.stop())
        rec.stop()
      }
      recorderRef.current = null
    }
  }, [])

  const saveTotal = async (e) => {
    e.preventDefault()
    setError('')
    setOk('')
    const n = Math.max(0, Number(totalInput) || 0)
    const { error } = await supabase
      .from('ebd_course')
      .upsert({ id: 1, total_lessons: n, updated_at: new Date().toISOString() })
    if (error) {
      setError(
        error.code === '42P01' || (error.message || '').includes('ebd_course')
          ? 'Rode CRIAR_EBD.sql no Supabase.'
          : `Erro: ${error.message}`
      )
      return
    }
    setTotal(n)
    setOk('Número de aulas salvo.')
  }

  const saveLesson = async (e) => {
    e.preventDefault()
    setError('')
    setOk('')
    if (!isLeader) {
      setError('Apenas o admin cadastra aulas.')
      return
    }
    const num = Number(draft.lesson_number)
    if (!num || num < 1) {
      setError('Informe o número da aula.')
      return
    }
    const payload = {
      lesson_number: num,
      title: draft.title.trim(),
      topic: draft.topic.trim(),
      text_ref: draft.text_ref.trim(),
      notes: draft.notes.trim(),
      lesson_date: draft.lesson_date || null,
      attachment_url: draft.attachment_url || null,
      attachments: draft.attachments || [],
    }
    const { error } = editId
      ? await supabase.from('ebd_lessons').update(payload).eq('id', editId)
      : await supabase.from('ebd_lessons').insert([payload])
    if (error) {
      setError(
        error.code === '23505'
          ? `Já existe aula com o número ${num}. Edite a aula existente.`
          : `Erro: ${error.message}`
      )
      return
    }
    setOk(editId ? 'Aula atualizada.' : 'Aula cadastrada.')
    setDraft(emptyDraft())
    setEditId(null)
    load()
  }

  const toggleDone = async (lesson) => {
    setError('')
    setOk('')
    const done = !lesson.done
    const { error } = await supabase
      .from('ebd_lessons')
      .update({ done, done_at: done ? new Date().toISOString() : null })
      .eq('id', lesson.id)
    if (error) {
      setError(`Erro: ${error.message}`)
      return
    }
    setOk(done ? `Aula ${lesson.lesson_number} marcada como realizada.` : `Aula ${lesson.lesson_number} voltou pra pendente.`)
    load()
  }

  const removeLesson = async (lesson) => {
    setError('')
    setOk('')
    if (!window.confirm(`Excluir a aula ${lesson.lesson_number}?`)) return
    const { error } = await supabase.from('ebd_lessons').delete().eq('id', lesson.id)
    if (error) {
      setError(`Erro: ${error.message}`)
      return
    }
    if (editId === lesson.id) {
      setEditId(null)
      setDraft(emptyDraft())
    }
    setOk('Aula excluída.')
    load()
  }

  /* Presença: toca no nome do membro → marca/desmarca */
  const togglePresence = async (lesson, memberId) => {
    if (!isLeader) return
    const current = !!attendance[lesson.id]?.[memberId]
    const present = !current
    const { error } = await supabase
      .from('ebd_attendance')
      .upsert(
        {
          lesson_id: lesson.id,
          member_id: memberId,
          present,
          marked_at: new Date().toISOString(),
        },
        { onConflict: 'lesson_id,member_id' }
      )
    if (error) {
      setError(
        error.code === '42P01' || (error.message || '').includes('ebd_attendance')
          ? 'Rode CRIAR_EBD_ATTENDANCE.sql no Supabase.'
          : `Erro: ${error.message}`
      )
      return
    }
    setAttendance({
      ...attendance,
      [lesson.id]: { ...(attendance[lesson.id] || {}), [memberId]: present },
    })
  }

  const presentCount = (lesson) =>
    Object.values(attendance[lesson.id] || {}).filter(Boolean).length

  /* Anexos da aula: imagem, arquivo ou áudio → bucket imagens-evento/pasta ebd */
  const KIND_ACCEPT = {
    image: 'image/*',
    file: '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip',
    audio: 'audio/*',
  }

  /* Upload p/ bucket imagens-evento/pasta ebd — devolve {url, kind, name} */
  const uploadToStorage = async (file, kind) => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) throw new Error('Faça login para enviar o anexo.')

    const { data, error } = await supabase.storage
      .from('imagens-evento')
      .upload(`ebd/${Date.now()}_${kind}_${file.name}`, file, {
        cacheControl: '3600',
        upsert: false,
      })
    if (error) throw error

    const { data: pub } = supabase.storage
      .from('imagens-evento')
      .getPublicUrl(data.path)

    return { url: pub.publicUrl, kind, name: file.name }
  }

  /* Anexo do form (fica no draft até salvar a aula) */
  const sendFile = async (file, kind) => {
    setError('')
    setOk('')
    setUploading(true)
    try {
      const att = await uploadToStorage(file, kind)
      setDraft((d) => ({
        ...d,
        attachments: [...(d.attachments || []), att],
      }))
      setOk(`${kind === 'image' ? 'Imagem' : kind === 'audio' ? 'Áudio' : 'Arquivo'} enviado. Salve a aula pra ficar salvo nele.`)
    } catch (err) {
      const msg = err?.message || String(err)
      setError(
        msg.includes('row-level security') || msg.includes('policy')
          ? 'Permissão negada. Rode CRIAR_EBD_ATTACHMENT.sql (coluna + pasta ebd) no Supabase.'
          : `Erro no upload: ${msg}`
      )
    } finally {
      setUploading(false)
    }
  }

  const uploadAttachment = async (e, kind) => {
    const file = e.target.files?.[0]
    if (!file) return
    await sendFile(file, kind)
    e.target.value = ''
  }

  /* ===== GRAVAÇÃO DE ÁUDIO POR AULA ===== */
  const startRecording = async (lesson) => {
    setError('')
    setOk('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const rec = new MediaRecorder(stream)
      const chunks = []
      rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data) }
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        try {
          const ext = (rec.mimeType || '').includes('mp4') ? 'm4a' : 'webm'
          const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' })
          const file = new File([blob], `aula${lesson.lesson_number}_gravacao_${Date.now()}.${ext}`, { type: blob.type })
          setUploading(true)
          const att = await uploadToStorage(file, 'audio')
          /* Grava direto na aula (append no attachments) */
          const next = [...(lesson.attachments || []), att]
          const { error } = await supabase
            .from('ebd_lessons')
            .update({ attachments: next })
            .eq('id', lesson.id)
          if (error) throw error
          setOk(`Áudio gravado e salvo na aula ${lesson.lesson_number}.`)
          await load()
        } catch (err) {
          const msg = err?.message || String(err)
          setError(
            msg.includes('row-level security') || msg.includes('policy')
              ? 'Permissão negada. Rode CRIAR_EBD_ATTACHMENT.sql no Supabase.'
              : `Erro ao salvar gravação: ${msg}`
          )
        } finally {
          setUploading(false)
        }
      }
      rec.start()
      recorderRef.current = rec
      setRecording(lesson.id)
    } catch (err) {
      setError(
        err?.name === 'NotAllowedError'
          ? 'Permissão de microfone negada. Libere o mic no navegador.'
          : `Erro ao gravar: ${err?.message || err}`
      )
    }
  }

  const stopRecording = () => {
    const rec = recorderRef.current
    if (rec && rec.state !== 'inactive') rec.stop()
    setRecording(null)
    recorderRef.current = null
  }

  const removeAttachment = (idx) => {
    setDraft((d) => ({
      ...d,
      attachments: (d.attachments || []).filter((_, i) => i !== idx),
    }))
  }

  /* Adicionar mais anexo (imagem, arquivo, áudio) a uma aula já cadastrada */
  const attachToLesson = async (lesson, kind, file) => {
    if (!file || !isLeader) return
    setError('')
    setOk('')
    setUploading(true)
    try {
      const att = await uploadToStorage(file, kind)
      const next = [...(lesson.attachments || []), att]
      const { error } = await supabase
        .from('ebd_lessons')
        .update({ attachments: next })
        .eq('id', lesson.id)
      if (error) throw error
      setOk(`Anexo adicionado à aula ${lesson.lesson_number}.`)
      load()
    } catch (err) {
      const msg = err?.message || String(err)
      setError(
        msg.includes('row-level security') || msg.includes('policy')
          ? 'Permissão negada. Rode CRIAR_EBD_ATTACHMENT.sql no Supabase.'
          : `Erro no upload: ${msg}`
      )
    } finally {
      setUploading(false)
    }
  }

  /* Excluir anexo gravado na aula (imagem, arquivo ou áudio) */  const deleteAttachment = async (lesson, idx) => {
    if (!isLeader) return
    const att = (lesson.attachments || [])[idx]
    if (!att) return
    if (!window.confirm(`Excluir ${att.name || 'este anexo'} da aula ${lesson.lesson_number}?`)) return
    const next = (lesson.attachments || []).filter((_, i) => i !== idx)
    const { error } = await supabase
      .from('ebd_lessons')
      .update({ attachments: next })
      .eq('id', lesson.id)
    if (error) {
      setError(`Erro ao excluir: ${error.message}`)
      return
    }
    setOk('Anexo excluído.')
    load()
  }

  /* Excluir anexo legado (attachment_url) */
  const deleteLegacyAttachment = async (lesson) => {
    if (!isLeader) return
    if (!window.confirm(`Excluir o anexo da aula ${lesson.lesson_number}?`)) return
    const { error } = await supabase
      .from('ebd_lessons')
      .update({ attachment_url: null })
      .eq('id', lesson.id)
    if (error) {
      setError(`Erro ao excluir: ${error.message}`)
      return
    }
    setOk('Anexo excluído.')
    load()
  }

  const isImageUrl = (url) => /\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(url)
  const isAudioUrl = (url) => /\.(mp3|wav|ogg|m4a|aac|flac)(\?|$)/i.test(url)

  /* Ordem de exibição: imagem → arquivo → áudio (mantém índice original p/ excluir) */
  const kindRank = (a) => (a.kind === 'image' || isImageUrl(a.url) ? 0 : a.kind === 'audio' || isAudioUrl(a.url) ? 2 : 1)
  const sortAttachments = (list) =>
    (list || []).map((a, i) => ({ a, i })).sort((x, y) => kindRank(x.a) - kindRank(y.a))

  /* Download de anexo (imagem, arquivo ou áudio) — blob pra funcionar em domínio externo */
  const downloadAttachment = async (url, name) => {
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const blob = await res.blob()
      const href = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = href
      a.download = name || url.split('/').pop() || 'anexo'
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(href), 5000)
    } catch {
      /* fallback: abre em nova aba (salvar manualmente) */
      window.open(url, '_blank', 'noopener')
    }
  }

  const startEdit = (lesson) => {
    setEditId(lesson.id)
    setDraft({
      lesson_number: String(lesson.lesson_number),
      title: lesson.title || '',
      topic: lesson.topic || '',
      text_ref: lesson.text_ref || '',
      notes: lesson.notes || '',
      lesson_date: lesson.lesson_date || '',
      attachment_url: lesson.attachment_url || '',
      attachments: lesson.attachments && lesson.attachments.length
        ? lesson.attachments
        : lesson.attachment_url
          ? [{ url: lesson.attachment_url, kind: 'file', name: 'anexo' }]
          : [],
    })
    setError('')
    setOk('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  /* Próximo número livre */
  const nextNumber = () => {
    const used = new Set(lessons.map((l) => l.lesson_number))
    let n = 1
    while (used.has(n)) n++
    return String(n)
  }

  /* Lista 1..total (com aulas cadastradas fora do total também) */
  const maxNumber = Math.max(total, ...lessons.map((l) => l.lesson_number), 0)
  const byNumber = {}
  lessons.forEach((l) => { byNumber[l.lesson_number] = l })
  const rows = []
  for (let n = 1; n <= maxNumber; n++) rows.push({ number: n, lesson: byNumber[n] || null })

  const doneCount = lessons.filter((l) => l.done).length

  const toggleExpanded = (id) => setExpandedLessons((prev) => ({ ...prev, [id]: !prev[id] }))
  const isExpanded = (id) => !!expandedLessons[id]

  const fmtDate = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR') : '—')

  return (
    <div className="app-shell">
      <AppBar title="EBD" />

      <main className="page">
        <div className="page-head">
          <h2 className="page-title">EBD — Escola Bíblica Dominical</h2>
          <p className="page-sub">
            Aulas do curso: {doneCount} realizadas de {lessons.length} cadastradas
            {total > 0 ? ` (curso de ${total} aulas)` : ''}
          </p>
        </div>

        {error && <div className="form-alert" role="alert">{error}</div>}
        {ok && <div className="form-ok" role="status">{ok}</div>}

        {loading ? (
          <div className="empty"><h4>Carregando...</h4></div>
        ) : (
          <>
            {/* ===== NÚMERO DE AULAS DO CURSO ===== */}
            <form className="panel" onSubmit={saveTotal}>
              <div className="panel-title">Número de aulas do curso</div>
              {isLeader ? (
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                  <div className="field" style={{ flex: '0 0 140px' }}>
                    <label htmlFor="ebd-total">Total de aulas</label>
                    <input
                      id="ebd-total"
                      type="number"
                      min="0"
                      inputMode="numeric"
                      value={totalInput}
                      onChange={(e) => setTotalInput(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="btn btn-small">Salvar</button>
                </div>
              ) : (
                <p style={{ margin: 0, fontSize: 13, color: '#666' }}>
                  {total > 0 ? `Curso com ${total} aulas.` : 'Ainda não definido.'}
                </p>
              )}
            </form>

            {/* ===== CADASTRAR / EDITAR AULA ===== */}
            {isLeader && (
              <form className="panel" style={{ marginTop: 16 }} onSubmit={saveLesson}>
                <div className="panel-title">{editId ? `Editar aula ${draft.lesson_number}` : 'Nova aula da semana'}</div>

                <div className="field-row">
                  <div className="field">
                    <label htmlFor="ebd-number">Número da aula</label>
                    <input
                      id="ebd-number"
                      type="number"
                      min="1"
                      inputMode="numeric"
                      placeholder={nextNumber()}
                      value={draft.lesson_number}
                      onChange={(e) => setDraft({ ...draft, lesson_number: e.target.value })}
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="ebd-date">Data da aula</label>
                    <input
                      id="ebd-date"
                      type="date"
                      value={draft.lesson_date}
                      onChange={(e) => setDraft({ ...draft, lesson_date: e.target.value })}
                    />
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="ebd-title">Tema</label>
                  <input
                    id="ebd-title"
                    type="text"
                    placeholder="Ex.: A fé de Abraão"
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  />
                </div>

                <div className="field-row">
                  <div className="field">
                    <label htmlFor="ebd-topic">Tópico</label>
                    <input
                      id="ebd-topic"
                      type="text"
                      placeholder="Ex.: Gênesis 12-15"
                      value={draft.topic}
                      onChange={(e) => setDraft({ ...draft, topic: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="ebd-text">Texto</label>
                    <input
                      id="ebd-text"
                      type="text"
                      placeholder="Ex.: João 3:16"
                      value={draft.text_ref}
                      onChange={(e) => setDraft({ ...draft, text_ref: e.target.value })}
                    />
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="ebd-notes">Observações</label>
                  <textarea
                    id="ebd-notes"
                    rows="3"
                    placeholder="Materiais, recados, dever de casa..."
                    value={draft.notes}
                    onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                  />
                </div>

                <div className="field">
                  <label>Anexos — imagem, arquivo ou áudio</label>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <label className="btn btn-ghost btn-small" style={{ cursor: 'pointer', margin: 0 }}>
                      {uploading ? 'Enviando...' : 'Enviar imagem'}
                      <input
                        type="file"
                        accept={KIND_ACCEPT.image}
                        style={{ display: 'none' }}
                        disabled={uploading}
                        onChange={(e) => uploadAttachment(e, 'image')}
                      />
                    </label>
                    <label className="btn btn-ghost btn-small" style={{ cursor: 'pointer', margin: 0 }}>
                      {uploading ? 'Enviando...' : 'Enviar arquivo'}
                      <input
                        type="file"
                        accept={KIND_ACCEPT.file}
                        style={{ display: 'none' }}
                        disabled={uploading}
                        onChange={(e) => uploadAttachment(e, 'file')}
                      />
                    </label>
                    <label className="btn btn-ghost btn-small" style={{ cursor: 'pointer', margin: 0 }}>
                      {uploading ? 'Enviando...' : 'Enviar áudio'}
                      <input
                        type="file"
                        accept={KIND_ACCEPT.audio}
                        style={{ display: 'none' }}
                        disabled={uploading}
                        onChange={(e) => uploadAttachment(e, 'audio')}
                      />
                    </label>
                  </div>

                  {(draft.attachments || []).length > 0 && (
                    <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {sortAttachments(draft.attachments).map(({ a, i: idx }) => (
                        <div
                          key={`${a.url}-${idx}`}
                          style={{
                            border: '1px solid #ececec',
                            borderRadius: 8,
                            padding: 8,
                            background: '#fafbfc',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                            <span style={{ fontSize: 12, color: '#555', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {a.kind === 'image' ? '📷' : a.kind === 'audio' ? '🎧' : '📄'} {a.name || 'anexo'}
                            </span>
                            <button
                              type="button"
                              className="btn btn-ghost btn-small"
                              onClick={() => removeAttachment(idx)}
                            >
                              Remover
                            </button>
                          </div>
                          {a.kind === 'image' || isImageUrl(a.url) ? (
                            <img
                              src={a.url}
                              alt={a.name || 'anexo'}
                              style={{ maxWidth: '100%', maxHeight: 180, borderRadius: 6, display: 'block' }}
                              onError={(e) => { e.currentTarget.style.display = 'none' }}
                            />
                          ) : a.kind === 'audio' || isAudioUrl(a.url) ? (
                            <audio src={a.url} controls style={{ width: '100%' }} />
                          ) : (
                            <a href={a.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13 }}>
                              Abrir {a.name || 'arquivo'}
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="submit" className="btn">
                    {editId ? 'Salvar alterações' : 'Cadastrar aula'}
                  </button>
                  {editId && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => { setEditId(null); setDraft(emptyDraft()) }}
                    >
                      Cancelar
                    </button>
                  )}
                </div>
              </form>
            )}

            {/* ===== AULAS (1..total) ===== */}
            <div className="panel" style={{ marginTop: 16 }}>
              <div className="panel-title">Aulas do curso ({rows.length})</div>

              {rows.length === 0 ? (
                <div className="empty">
                  <h4>Nenhuma aula ainda</h4>
                  <p>Defina o número de aulas do curso e cadastre a primeira aula.</p>
                </div>
              ) : (
                <div className="list">
                  {rows.map(({ number, lesson }) => {
                    const expanded = isExpanded(lesson?.id || number)
                    return (
                      <article className="item" key={number} style={{ overflow: 'hidden' }}>
                        <button
                          type="button"
                          className="item-head"
                          onClick={() => lesson && toggleExpanded(lesson.id)}
                          aria-expanded={expanded}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            width: '100%',
                            padding: 0,
                            margin: 0,
                            background: 'none',
                            border: 'none',
                            cursor: lesson ? 'pointer' : 'default',
                            textAlign: 'left',
                          }}
                        >
                          <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                            <span className="item-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                width: 18,
                                height: 18,
                                border: '2px solid #1156A0',
                                borderRadius: '50%',
                                fontSize: 10,
                                color: '#1156A0',
                                fontWeight: 700,
                                flexShrink: 0,
                              }}>
                                {lesson ? (expanded ? '−' : '+') : ''}
                              </span>
                              Aula {number}
                              {lesson?.title ? ` — ${lesson.title}` : ''}
                            </span>
                            {lesson && (lesson.topic || lesson.text_ref) && (
                              <span style={{ fontSize: 12, color: '#888', paddingLeft: 26 }}>
                                {[lesson.topic, lesson.text_ref].filter(Boolean).join(' · ')}
                              </span>
                            )}
                          </span>
                          <span className={`badge ${lesson?.done ? 'badge-green' : 'badge-amber'}`}>
                            {lesson?.done ? 'realizada' : 'pendente'}
                          </span>
                        </button>

                      {expanded && (
                        <>
                          {lesson && (lesson.topic || lesson.text_ref || lesson.notes || lesson.lesson_date) && (
                            <div className="item-meta" style={{ flexWrap: 'wrap' }}>
                              {lesson.topic && <span>Tópico: {lesson.topic}</span>}
                              {lesson.text_ref && <span>Texto: {lesson.text_ref}</span>}
                              {lesson.lesson_date && <span>Data: {fmtDate(lesson.lesson_date)}</span>}
                            </div>
                          )}

                          {lesson?.notes && (
                            <p className="item-desc" style={{ margin: '6px 0 0' }}>{lesson.notes}</p>
                          )}

                          {isLeader && lesson && (
                            <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                              <label className="btn btn-ghost btn-small" style={{ cursor: 'pointer', margin: 0 }}>
                                {uploading ? 'Enviando...' : '＋ Imagem'}
                                <input
                                  type="file"
                                  accept="image/*"
                                  style={{ display: 'none' }}
                                  disabled={uploading}
                                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; attachToLesson(lesson, 'image', f) }}
                                />
                              </label>
                              <label className="btn btn-ghost btn-small" style={{ cursor: 'pointer', margin: 0 }}>
                                {uploading ? 'Enviando...' : '＋ Arquivo'}
                                <input
                                  type="file"
                                  accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"
                                  style={{ display: 'none' }}
                                  disabled={uploading}
                                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; attachToLesson(lesson, 'file', f) }}
                                />
                              </label>
                              <label className="btn btn-ghost btn-small" style={{ cursor: 'pointer', margin: 0 }}>
                                {uploading ? 'Enviando...' : '＋ Áudio'}
                                <input
                                  type="file"
                                  accept="audio/*"
                                  style={{ display: 'none' }}
                                  disabled={uploading}
                                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; attachToLesson(lesson, 'audio', f) }}
                                />
                              </label>
                            </div>
                          )}

                          {(lesson?.attachments || []).length > 0 || lesson?.attachment_url ? (
                            <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
                              {sortAttachments(lesson.attachments).map(({ a, i: idx }) => (
                                <div key={`${a.url}-${idx}`}>
                                  {a.kind === 'image' || isImageUrl(a.url) ? (
                                    <img
                                      src={a.url}
                                      alt={a.name || `Anexo da aula ${number}`}
                                      style={{
                                        maxWidth: '100%',
                                        maxHeight: 160,
                                        borderRadius: 8,
                                        border: '1px solid #ececec',
                                        display: 'block',
                                      }}
                                      onError={(e) => { e.currentTarget.style.display = 'none' }}
                                    />
                                  ) : null}
                                  {a.kind === 'audio' || isAudioUrl(a.url) ? (
                                    <audio src={a.url} controls style={{ width: '100%' }} />
                                  ) : a.kind !== 'image' && !isImageUrl(a.url) ? (
                                    <a href={a.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13 }}>
                                      {a.name || `Ver anexo da aula ${number}`}
                                    </a>
                                  ) : null}
                                  <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-small"
                                      onClick={() => downloadAttachment(a.url, a.name || `aula-${number}-anexo`)}
                                    >
                                      ⬇ Baixar {a.kind === 'image' || isImageUrl(a.url) ? 'imagem' : a.kind === 'audio' || isAudioUrl(a.url) ? 'áudio' : 'arquivo'}
                                    </button>
                                    {isLeader && (
                                      <button
                                        type="button"
                                        className="btn btn-ghost btn-small"
                                        style={{ color: '#c0392b', borderColor: '#e8c4c0' }}
                                        onClick={() => deleteAttachment(lesson, idx)}
                                        aria-label={`Excluir ${a.name || 'anexo'} da aula ${number}`}
                                      >
                                        🗑 Excluir
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ))}
                              {!lesson.attachments?.length && lesson.attachment_url && (
                                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                                  <a href={lesson.attachment_url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13 }}>
                                    Ver anexo da aula {number}
                                  </a>
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-small"
                                    style={{ marginTop: 6, alignSelf: 'flex-start' }}
                                    onClick={() => downloadAttachment(lesson.attachment_url, `aula-${number}-anexo`)}
                                  >
                                    ⬇ Baixar anexo
                                  </button>
                                  {isLeader && (
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-small"
                                      style={{ color: '#c0392b', borderColor: '#e8c4c0', marginTop: 6 }}
                                      onClick={() => deleteLegacyAttachment(lesson)}
                                      aria-label={`Excluir anexo da aula ${number}`}
                                    >
                                      🗑 Excluir
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          ) : null}

                          {isLeader && (
                            <div className="item-actions">
                              {lesson ? (
                                <>
                                  <button
                                    type="button"
                                    className={`btn btn-small ${lesson.done ? 'btn-ghost' : ''}`}
                                    onClick={() => toggleDone(lesson)}
                                  >
                                    {lesson.done ? 'Desmarcar' : 'Marcar realizada'}
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-small"
                                    onClick={() => setOpenLesson(openLesson === lesson.id ? null : lesson.id)}
                                  >
                                    Presença ({presentCount(lesson)})
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-small"
                                    onClick={() => startEdit(lesson)}
                                  >
                                    Editar
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-small"
                                    style={{
                                      background: recording === lesson.id ? '#c0392b' : undefined,
                                      borderColor: recording === lesson.id ? '#c0392b' : undefined,
                                    }}
                                    disabled={uploading && recording !== lesson.id}
                                    onClick={() => (recording === lesson.id ? stopRecording() : startRecording(lesson))}
                                  >
                                    {recording === lesson.id
                                      ? '⏹ Parar gravação'
                                      : uploading
                                        ? 'Enviando...'
                                        : '🎙 Gravar áudio'}
                                  </button>
                                  {recording === lesson.id && (
                                    <span style={{ fontSize: 12, color: '#c0392b', fontWeight: 700, alignSelf: 'center' }}>
                                      ● Gravando...
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-small"
                                    onClick={() => removeLesson(lesson)}
                                    aria-label={`Excluir aula ${number}`}
                                  >
                                    <Icon name="trash" width={14} height={14} />
                                  </button>
                                </>
                              ) : (
                                <span style={{ fontSize: 12, color: '#999' }}>Aula não cadastrada</span>
                              )}
                            </div>
                          )}

                          {/* ===== CHAMADA (presença) ===== */}
                          {isLeader && lesson && openLesson === lesson.id && (
                            <div
                              style={{
                                marginTop: 10,
                                padding: '10px 12px',
                                background: '#f7f9fb',
                                border: '1px solid #ececec',
                                borderRadius: 10,
                              }}
                            >
                              <div style={{ fontSize: 12, fontWeight: 700, color: '#173541', marginBottom: 8 }}>
                                Escolha o membro e marque presença
                              </div>
                              {members.length === 0 ? (
                                <span style={{ fontSize: 12, color: '#999' }}>Nenhum membro cadastrado.</span>
                              ) : (
                                <>
                                  <input
                                    type="search"
                                    placeholder="Buscar membro pelo nome..."
                                    value={memberQuery}
                                    onChange={(e) => setMemberQuery(e.target.value)}
                                    style={{
                                      width: '100%',
                                      maxWidth: 260,
                                      padding: '6px 10px',
                                      borderRadius: 8,
                                      border: '1px solid #d5dce3',
                                      fontSize: 13,
                                      marginBottom: 8,
                                    }}
                                  />
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                    {members
                                      .filter((m) =>
                                        (m.name || '')
                                          .toLowerCase()
                                          .includes(memberQuery.trim().toLowerCase())
                                      )
                                      .map((m) => {
                                    const present = !!attendance[lesson.id]?.[m.id]
                                    return (
                                      <button
                                        key={m.id}
                                        type="button"
                                        onClick={() => togglePresence(lesson, m.id)}
                                        aria-pressed={present}
                                        style={{
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: 8,
                                          width: '100%',
                                          padding: '9px 12px',
                                          borderRadius: 8,
                                          border: present ? '1px solid #2f9e6e' : '1px solid #d5dce3',
                                          background: present ? '#e6f6ee' : '#ffffff',
                                          color: present ? '#1c7a4f' : '#444',
                                          fontSize: 14,
                                          fontWeight: present ? 700 : 500,
                                          cursor: 'pointer',
                                          textAlign: 'left',
                                        }}
                                      >
                                        <span style={{
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                          width: 18,
                                          height: 18,
                                          borderRadius: '50%',
                                          border: present ? '1px solid #2f9e6e' : '1px solid #c3ccd6',
                                          background: present ? '#2f9e6e' : '#fff',
                                          color: '#fff',
                                          fontSize: 12,
                                          lineHeight: 1,
                                          flexShrink: 0,
                                        }}>
                                          {present ? '✓' : ''}
                                        </span>
                                        <span style={{ flex: 1, minWidth: 0 }}>
                                          {m.name}
                                          {m.function_role ? ` — ${roleLabels[m.function_role] || m.function_role}` : ''}
                                        </span>
                                      </button>
                                    )
                                  })}
                                  </div>
                                </>
                              )}
                            </div>
                          )}
                        </>
                      )}
                      </article>
                    )
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  )
}

export default EBD
