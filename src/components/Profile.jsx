import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import AppBar from './AppBar'

const roleLabels = {
  admin: 'Administrador',
  pastor: 'Pastor',
  membro: 'Membro',
  lider_celula: 'Líder de Célula',
  presbitero: 'Presbítero',
  diakono: 'Diácono',
  visitante: 'Visitante',
}

const Profile = () => {
  const navigate = useNavigate()
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  /* Dados */
  const [name, setName] = useState('')
  const [role, setRole] = useState('membro')
  const [memberCode, setMemberCode] = useState('')
  const [memberCargo, setMemberCargo] = useState('')
  const [dataMsg, setDataMsg] = useState(null)

  /* Email */
  const [newEmail, setNewEmail] = useState('')
  const [emailMsg, setEmailMsg] = useState(null)

  /* Senha */
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passMsg, setPassMsg] = useState(null)

  /* Exclusão */
  const [deleteConfirm, setDeleteConfirm] = useState('')
  const [deleteMsg, setDeleteMsg] = useState(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    const load = async () => {
      const { data: { user: currentUser } } = await supabase.auth.getUser()
      if (!currentUser) {
        navigate('/')
        return
      }
      setUser(currentUser)
      setName(currentUser.user_metadata?.name || '')
      setRole(currentUser.user_metadata?.function_role || 'membro')
      setNewEmail(currentUser.email || '')

      /* Código e cargo do membro (linha em members com id = user.id) */
      try {
        const { data: row } = await supabase
          .from('members')
          .select('code, cargo')
          .eq('id', currentUser.id)
          .maybeSingle()
        if (row?.code) setMemberCode(row.code)
        if (row?.cargo) setMemberCargo(row.cargo)
      } catch (e) {
        /* silencioso: pode não ter linha em members */
      }

      setLoading(false)
    }
    load()
  }, [navigate])

  /* ===== Dados ===== */
  const saveData = async (e) => {
    e.preventDefault()
    setDataMsg(null)

    const { error } = await supabase.auth.updateUser({
      data: { ...user.user_metadata, name },
    })

    if (error) {
      setDataMsg({ type: 'error', text: error.message })
      return
    }

    /* Espelha na tabela members, se existir linha do usuário */
    try {
      await supabase.from('members').update({ name }).eq('id', user.id)
    } catch (e) {
      /* silencioso: tabela members pode não ter linha do usuário */
    }

    setDataMsg({ type: 'ok', text: 'Dados atualizados com sucesso.' })
  }

  /* ===== Email ===== */
  const changeEmail = async (e) => {
    e.preventDefault()
    setEmailMsg(null)

    if (!newEmail) {
      setEmailMsg({ type: 'error', text: 'Informe o novo email.' })
      return
    }
    if (newEmail === user.email) {
      setEmailMsg({ type: 'error', text: 'O novo email é igual ao atual.' })
      return
    }

    const { error } = await supabase.auth.updateUser({ email: newEmail })

    if (error) {
      setEmailMsg({ type: 'error', text: error.message })
    } else {
      setEmailMsg({
        type: 'ok',
        text: 'Confirmação enviada para o NOVO email. Clique no link para concluir a troca.',
      })
    }
  }

  /* ===== Senha ===== */
  const changePassword = async (e) => {
    e.preventDefault()
    setPassMsg(null)

    if (newPassword.length < 6) {
      setPassMsg({ type: 'error', text: 'A senha precisa de no mínimo 6 caracteres.' })
      return
    }
    if (newPassword !== confirmPassword) {
      setPassMsg({ type: 'error', text: 'As senhas não coincidem.' })
      return
    }

    const { error } = await supabase.auth.updateUser({ password: newPassword })

    if (error) {
      setPassMsg({ type: 'error', text: error.message })
    } else {
      setPassMsg({ type: 'ok', text: 'Senha alterada com sucesso.' })
      setNewPassword('')
      setConfirmPassword('')
    }
  }

  /* ===== Excluir conta ===== */
  const deleteAccount = async () => {
    setDeleteMsg(null)

    if (deleteConfirm !== user.email) {
      setDeleteMsg({ type: 'error', text: 'Digite seu email exatamente para confirmar.' })
      return
    }

    if (!window.confirm('Isso apaga sua conta e TODOS os seus dados. Confirmar?')) {
      return
    }

    setDeleting(true)
    const { error } = await supabase.rpc('delete_my_account')

    if (error) {
      setDeleteMsg({
        type: 'error',
        text: 'Não foi possível excluir: ' + error.message + ' (função delete_my_account precisa existir no banco)',
      })
      setDeleting(false)
    } else {
      await supabase.auth.signOut()
      navigate('/')
    }
  }

  if (loading) {
    return (
      <div className="app-shell">
        <main className="page">
          <div className="empty"><h4>Carregando...</h4></div>
        </main>
      </div>
    )
  }

  return (
    <div className="app-shell">
      <AppBar title="Perfil" />

      <main className="page">
        <div className="page-head">
          <h2 className="page-title">Meu Perfil</h2>
          <p className="page-sub">Gerencie seus dados, email, senha e conta</p>
        </div>

        {/* ===== CABEÇALHO ===== */}
        <div className="panel profile-head">
          <div className="profile-avatar" aria-hidden="true">
            {(name || user.email || '?').charAt(0).toUpperCase()}
          </div>
          <div>
            <div className="profile-name">{name || 'Sem nome'}</div>
            <div className="profile-email">{user.email}</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
              <span className="badge badge-blue">
                {roleLabels[role] || role}
              </span>
              {memberCargo && (
                <span className="badge badge-gray" title="Seu cargo">
                  {memberCargo}
                </span>
              )}
              {memberCode && (
                <span className="badge badge-purple" title="Seu código de membro">
                  {memberCode}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* ===== DADOS ===== */}
        <form className="panel" onSubmit={saveData}>
          <div className="panel-title">Meus dados</div>

          {dataMsg && (
            <div className={dataMsg.type === 'error' ? 'form-alert' : 'form-ok'} role={dataMsg.type === 'error' ? 'alert' : 'status'}>
              {dataMsg.text}
            </div>
          )}

          <div className="field">
            <label htmlFor="pf-name">Nome</label>
            <input
              id="pf-name"
              type="text"
              placeholder="Seu nome"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="pf-role">Função (somente admin altera)</label>
            <input id="pf-role" type="text" value={roleLabels[role] || role} disabled />
            <small style={{ fontSize: '11px', color: '#666' }}>
              Para trocar, o admin altera em Painel → Membros → Editar
            </small>
          </div>

          <div className="field">
            <label htmlFor="pf-cargo">Cargo (somente admin altera)</label>
            <input
              id="pf-cargo"
              type="text"
              value={memberCargo || 'Nenhum'}
              disabled
            />
            <small style={{ fontSize: '11px', color: '#666' }}>
              Presbítero, Diácono, Pastor... ficam aqui — a Função é só Administrador ou Membro
            </small>
          </div>

          <button type="submit" className="btn btn-block">Salvar Dados</button>
        </form>

        {/* ===== EMAIL ===== */}
        <form className="panel" onSubmit={changeEmail}>
          <div className="panel-title">Alterar email</div>

          {emailMsg && (
            <div className={emailMsg.type === 'error' ? 'form-alert' : 'form-ok'} role={emailMsg.type === 'error' ? 'alert' : 'status'}>
              {emailMsg.text}
            </div>
          )}

          <div className="field">
            <label htmlFor="pf-email">Email atual</label>
            <input id="pf-email" type="email" value={user.email} disabled />
          </div>

          <div className="field">
            <label htmlFor="pf-newemail">Novo email</label>
            <input
              id="pf-newemail"
              type="email"
              placeholder="novoemail@exemplo.com"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              required
            />
          </div>

          <button type="submit" className="btn btn-block">Enviar Confirmação</button>
        </form>

        {/* ===== SENHA ===== */}
        <form className="panel" onSubmit={changePassword}>
          <div className="panel-title">Alterar senha</div>

          {passMsg && (
            <div className={passMsg.type === 'error' ? 'form-alert' : 'form-ok'} role={passMsg.type === 'error' ? 'alert' : 'status'}>
              {passMsg.text}
            </div>
          )}

          <div className="field">
            <label htmlFor="pf-pass">Nova senha</label>
            <input
              id="pf-pass"
              type="password"
              autoComplete="new-password"
              placeholder="Mínimo 6 caracteres"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="pf-pass2">Confirmar nova senha</label>
            <input
              id="pf-pass2"
              type="password"
              autoComplete="new-password"
              placeholder="Repita a nova senha"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>

          <button type="submit" className="btn btn-block">Alterar Senha</button>
        </form>

        {/* ===== EXCLUIR CONTA ===== */}
        <div className="panel panel-danger">
          <div className="panel-title">Excluir conta</div>

          <p className="item-desc">
            A exclusão é permanente: apaga seu login, seus pedidos de oração, contribuições
            e cadastro de membro. Não pode ser desfeita.
          </p>

          {deleteMsg && (
            <div className={deleteMsg.type === 'error' ? 'form-alert' : 'form-ok'} role={deleteMsg.type === 'error' ? 'alert' : 'status'} style={{ marginTop: 12 }}>
              {deleteMsg.text}
            </div>
          )}

          <div className="field" style={{ marginTop: 12 }}>
            <label htmlFor="pf-delete">Digite seu email para confirmar</label>
            <input
              id="pf-delete"
              type="email"
              placeholder={user.email}
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value)}
              disabled={deleting}
            />
          </div>

          <button
            type="button"
            className="btn btn-danger btn-block"
            onClick={deleteAccount}
            disabled={deleting}
          >
            {deleting ? 'Excluindo...' : 'Excluir Minha Conta'}
          </button>
        </div>
      </main>
    </div>
  )
}

export default Profile
