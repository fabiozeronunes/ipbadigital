import { useState, useEffect } from 'react'
import { supabase } from '../supabaseClient'
import AppBar from './AppBar'
import { Icon } from './Icon'

const roleLabels = {
  admin: 'Administrador',
  pastor: 'Pastor',
  membro: 'Membro',
  lider_celula: 'Líder de Célula',
  presbitero: 'Presbítero',
  diakono: 'Diácono',
  visitante: 'Visitante',
}

const roleBadge = {
  admin: 'badge-red',
  pastor: 'badge-amber',
  membro: 'badge-blue',
  lider_celula: 'badge-green',
  presbitero: 'badge-purple',
  diakono: 'badge-purple',
  visitante: 'badge-gray',
}

/* Função: no cadastro/edição só administrador ou membro */
const ROLE_OPTIONS = ['admin', 'membro']

/* Cargos que sempre aparecem no select (mesmo sem seed no banco) */
const CARGOS_COMUNS = ['Membro', 'Pastor', 'Presbítero', 'Diácono', 'Líder de Célula']

const LEADER_ROLES = ['admin', 'pastor', 'presbitero', 'diakono']

const emptyMember = {
  name: '',
  email: '',
  password: '',
  cpf: '',
  rg: '',
  cellphone: '',
  function_role: 'membro',
  birth_date: '',
  member_since: '',
  ministry: '',
  cargo: '',
  cep: '',
  rua: '',
  numero: '',
  bairro: '',
  cidade: '',
  estado: 'RJ',
}

const ESTADOS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS',
  'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC',
  'SP', 'SE', 'TO',
]

/* Máscara de CEP: 12345-678 */
const fmtCep = (v) => {
  const d = String(v).replace(/\D/g, '').slice(0, 8)
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d
}

/* Remove valores vazios do patch do ViaCEP */
const cleanPatch = (p) => Object.fromEntries(Object.entries(p).filter(([, v]) => v))

/* Busca endereço no ViaCEP */
const fetchCep = async (rawCep) => {
  const digits = String(rawCep).replace(/\D/g, '')
  if (digits.length !== 8) return { status: 'error' }
  try {
    const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`)
    const data = await res.json()
    if (data.erro) return { status: 'notfound' }
    return {
      status: 'ok',
      patch: {
        rua: data.logradouro,
        bairro: data.bairro,
        cidade: data.localidade,
        estado: data.uf,
        cep: data.cep || digits,
      },
    }
  } catch (e) {
    console.error('Error fetching CEP:', e)
    return { status: 'error' }
  }
}

const PERM_KEYS = [
  ['prayer', 'Oração'],
  ['services', 'Cultos'],
  ['cells', 'Células'],
  ['events', 'Eventos'],
  ['contributions', 'Dízimos'],
  ['members', 'Membros'],
  ['admin', 'Painel Admin'],
]

const defaultPerms = (role) => ({
  prayer: true,
  services: true,
  cells: ['admin', 'pastor', 'presbitero', 'diakono', 'lider_celula'].includes(role),
  events: true,
  contributions: ['admin', 'pastor', 'presbitero', 'diakono', 'membro'].includes(role),
  members: ['admin', 'pastor', 'presbitero', 'diakono'].includes(role),
  admin: role === 'admin',
})

const Members = () => {
  const [members, setMembers] = useState([])
  const [loading, setLoading] = useState(true)
  const [me, setMe] = useState(null)
  const [newMember, setNewMember] = useState({ ...emptyMember })
  const [cepStatus, setCepStatus] = useState('') /* '', loading, ok, notfound, error */
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')

  /* Ministérios e cadastro auxiliar */
  const [ministries, setMinistries] = useState([])
  const [cargos, setCargos] = useState([])
  const [lookupErr, setLookupErr] = useState('')
  const [minName, setMinName] = useState('')
  const [cargoName, setCargoName] = useState('')

  /* Edição */
  const [editId, setEditId] = useState(null)
  const [draft, setDraft] = useState(null)
  const [cepEditStatus, setCepEditStatus] = useState('')

  const myRole = me?.user_metadata?.function_role || 'membro'
  const isLeader = LEADER_ROLES.includes(myRole)

  useEffect(() => {
    fetchMembers()
    fetchLookups()
    const loadMe = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        setMe(user)
      } catch (err) {
        console.error('Erro ao carregar usuário:', err)
      }
    }
    loadMe()
  }, [])

  const fetchMembers = async () => {
    try {
      const { data, error } = await supabase
        .from('members')
        .select('*')

      setLoading(false)
      if (error) {
        console.error('Erro ao buscar membros:', error)
        setError(error.message)
      } else {
        setMembers(data || [])
      }
    } catch (err) {
      console.error('Erro inesperado ao buscar membros:', err)
      setError('Erro ao carregar membros. Verifique a conexão.')
      setLoading(false)
    }
  }

  /* --- Ministérios e cargos (alimentam os selects do form) --- */
  const fetchLookups = async () => {
    const [mi, ca] = await Promise.all([
      supabase.from('ministries').select('id, name').order('name'),
      supabase.from('cargos').select('id, name').order('name'),
    ])
    const e = mi.error || ca.error
    if (e) {
      setLookupErr(
        e.code === '42P01' || /ministries|cargos/.test(e.message || '')
          ? 'Rode CRIAR_MEMBER_MINISTRY_CARGO.sql no Supabase.'
          : e.message
      )
      return
    }
    setMinistries(mi.data || [])
    setCargos(ca.data || [])
  }

  const addMinistry = async (e) => {
    e.preventDefault()
    setLookupErr('')
    const name = minName.trim()
    if (!name) return
    const { error } = await supabase.from('ministries').insert([{ name }])
    if (error) setLookupErr(error.message)
    else {
      setMinName('')
      fetchLookups()
    }
  }

  const addCargo = async (e) => {
    e.preventDefault()
    setLookupErr('')
    const name = cargoName.trim()
    if (!name) return
    const { error } = await supabase.from('cargos').insert([{ name }])
    if (error) setLookupErr(error.message)
    else {
      setCargoName('')
      fetchLookups()
    }
  }

  const removeLookup = async (table, item) => {
    if (!window.confirm(`Excluir "${item.name}"?`)) return
    setLookupErr('')
    const { error } = await supabase.from(table).delete().eq('id', item.id)
    if (error) setLookupErr(error.message)
    else fetchLookups()
  }

  /* --- CEP --- */
  const lookupCep = async (rawCep) => {
    setCepStatus('loading')
    const r = await fetchCep(rawCep)
    setCepStatus(r.status)
    if (r.patch) setNewMember((m) => ({ ...m, ...cleanPatch(r.patch) }))
  }

  const onCepChange = (value) => {
    const formatted = fmtCep(value)
    setNewMember((m) => ({ ...m, cep: formatted }))
    setCepStatus('')
    if (formatted.replace(/\D/g, '').length === 8) lookupCep(formatted)
  }

  const onDraftCep = (value) => {
    const formatted = fmtCep(value)
    setDraft((d) => ({ ...d, cep: formatted }))
    setCepEditStatus('')
    if (formatted.replace(/\D/g, '').length === 8) {
      setCepEditStatus('loading')
      fetchCep(formatted).then((r) => {
        setCepEditStatus(r.status)
        if (r.patch) setDraft((d) => ({ ...d, ...cleanPatch(r.patch) }))
      })
    }
  }

  const addMember = async (e) => {
    e.preventDefault()
    setError('')
    setOk('')

    const password = (newMember.password || '').trim()
    if (password.length < 6) {
      setError('A senha deve ter pelo menos 6 caracteres.')
      return
    }

    try {
      /* 1) Cria conta de acesso SEM confirmação de email (API admin) */
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch('/api/create-member', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token || ''}`,
        },
        body: JSON.stringify({
          email: newMember.email.trim(),
          password,
          function_role: newMember.function_role,
          name: newMember.name,
        }),
      })
      const result = await res.json().catch(() => ({}))
      let linkedExisting = false
      if (!res.ok) {
        if (res.status === 409) {
          /* Conta Auth já existe (ex.: tentativa anterior que falhou antes
             do insert em members) → vincula o cadastro à conta existente */
          const email = newMember.email.trim()
          const { data: existing, error: selErr } = await supabase
            .from('members')
            .select('id')
            .eq('email', email)
            .maybeSingle()
          if (selErr) {
            setError('Falha ao verificar cadastro existente: ' + selErr.message)
            return
          }
          if (existing) {
            setError('Este email já está cadastrado no painel de membros.')
            return
          }
          linkedExisting = true
        } else {
          setError(
            [result.error, result.detail].filter(Boolean).join(' — ') ||
            `Falha ao criar a conta de acesso (${res.status}).`
          )
          return
        }
      }

      /* 2) Cadastro na tabela members (senha fica só no Auth) */
      const { password: _pw, ...row } = newMember
      const { error } = await supabase
        .from('members')
        .insert([{
          ...row,
          email: newMember.email.trim(),
          status: 'ativo',
          birth_date: row.birth_date || null,
          member_since: row.member_since || null,
          ministry: row.ministry || null,
          cargo: row.cargo || null,
        }])

      if (error) {
        setError(
          (linkedExisting ? 'Conta já existia, mas falha ao salvar o cadastro: ' : 'Conta criada, mas falha ao salvar o cadastro: ') +
          error.message
        )
      } else {
        setNewMember({ ...emptyMember })
        setCepStatus('')
        /* Conta já existia → função antiga pode continuar no Auth; sincroniza */
        let roleErr = ''
        if (linkedExisting) {
          roleErr = await syncAuthRole(newMember.email, newMember.function_role)
        }
        setOk((linkedExisting
          ? 'Cadastro vinculado à conta de acesso existente — membro já pode entrar.'
          : 'Membro adicionado. Conta liberada para login — sem confirmação de email.') +
          (roleErr ? ` Atenção: função no acesso não sincronizou — ${roleErr}` : ''))
        fetchMembers()
      }
    } catch (err) {
      console.error('Erro ao adicionar membro:', err)
      setError('Erro ao adicionar membro. Tente novamente.')
    }
  }

  /* ===== Editar ===== */
  const startEdit = (m) => {
    setError('')
    setOk('')
    setEditId(m.id)
    setCepEditStatus('')
    setDraft({
      name: m.name || '',
      email: m.email || '',
      cellphone: m.cellphone || '',
      function_role: m.function_role || 'membro',
      status: m.status || 'ativo',
      birth_date: m.birth_date || '',
      member_since: m.member_since || '',
      ministry: m.ministry || '',
      cargo: m.cargo || '',
      permissions: m.permissions || defaultPerms(m.function_role || 'membro'),
      cep: m.cep || '',
      rua: m.rua || '',
      numero: m.numero || '',
      bairro: m.bairro || '',
      cidade: m.cidade || '',
      estado: m.estado || 'RJ',
      novaSenha: '',
    })
  }

  const cancelEdit = () => {
    setEditId(null)
    setDraft(null)
  }

  /* Sincroniza function_role na conta Auth — menu e gates leem
     auth.user_metadata.function_role, não a tabela members */
  const syncAuthRole = async (email, fnRole) => {
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch('/api/set-role', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token || ''}`,
        },
        body: JSON.stringify({ email: String(email).trim(), function_role: fnRole }),
      })
      if (!res.ok) {
        const result = await res.json().catch(() => ({}))
        return (
          [result.error, result.detail].filter(Boolean).join(' — ') ||
          `Falha ao sincronizar função (${res.status}).`
        )
      }
      return ''
    } catch (err) {
      return `Falha ao sincronizar função: ${err.message}`
    }
  }

  const saveEdit = async (e) => {
    e.preventDefault()
    setError('')
    setOk('')

    try {
      const hasNewPassword = draft.novaSenha && draft.novaSenha.trim().length > 0
      const { error } = await supabase
        .from('members')
        .update({
          name: draft.name,
          email: draft.email,
          cellphone: draft.cellphone,
          function_role: draft.function_role,
          status: draft.status,
          birth_date: draft.birth_date || null,
          member_since: draft.member_since || null,
          ministry: draft.ministry || null,
          cargo: draft.cargo || null,
          permissions: draft.permissions,
          cep: draft.cep,
          rua: draft.rua,
          numero: draft.numero,
          bairro: draft.bairro,
          cidade: draft.cidade,
          estado: draft.estado,
        })
        .eq('id', editId)

      if (error) {
        setError(error.message)
      } else {
        /* Função nova → sincroniza na conta Auth (senão menu continua antigo) */
        const roleErr = await syncAuthRole(draft.email, draft.function_role)

        if (hasNewPassword) {
          /* Senha nova → aplica direto na conta Auth via API admin */
          const { data: { session } } = await supabase.auth.getSession()
          const res = await fetch('/api/reset-password', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${session?.access_token || ''}`,
            },
            body: JSON.stringify({
              email: draft.email.trim(),
              password: draft.novaSenha.trim(),
            }),
          })
          const result = await res.json().catch(() => ({}))
          if (!res.ok) {
            setError(
              [result.error, result.detail].filter(Boolean).join(' — ') ||
                `Falha ao redefinir a senha (${res.status}).`
            )
            return
          }
          setOk(
            `Dados atualizados e senha de ${draft.name} redefinida com sucesso.` +
            (roleErr ? ` Atenção: função no acesso não sincronizou — ${roleErr}` : '')
          )
          cancelEdit()
          fetchMembers()
        } else {
          setOk(
            roleErr
              ? `Dados atualizados, mas a função no acesso não sincronizou — ${roleErr}`
              : 'Dados do membro atualizados e função sincronizada no acesso.'
          )
          cancelEdit()
          fetchMembers()
        }
      }
    } catch (err) {
      console.error('Erro ao salvar edição:', err)
      setError('Erro ao salvar alterações. Tente novamente.')
    }
  }

  const togglePerm = (key) => {
    setDraft({
      ...draft,
      permissions: { ...draft.permissions, [key]: !draft.permissions[key] },
    })
  }

  /* ===== Excluir ===== */
  const removeMember = async (m) => {
    setError('')
    setOk('')

    // Confirmar exclusão do membro
    const confirmed = window.confirm(
      `Excluir o cadastro de "${m.name}"?\n\n` +
      'Isso remove o cadastro dele da igreja.\n' +
      'PEDIDOS DE ORAÇÃO ASSOCIADOS NÃO SERÃO removidos automaticamente.\n' +
      'Para excluir, primeiro exclua os pedidos de oração deste membro no painel do Supabase ou entre em contato com o administrador.'
    )
    if (!confirmed) return

    // Deletar o membro
    try {
      const { error } = await supabase.from('members').delete().eq('id', m.id)

      if (error) {
        // Erro de foreign key = ainda há dados referenciando este membro
        if (error.code && error.code.includes('foreign key constraint')) {
          setError(
            'Não é possível excluir este membro porque existem dados referenciando-o (ex: pedidos de oração).\n' +
            'Exclua os pedidos de oração deste membro primeiro no SQL Editor do Supabase, ou entre em contato com o administrador.'
          )
        } else {
          setError(error.message)
        }
      } else {
        setOk('Cadastro excluído.')
        if (editId === m.id) cancelEdit()
        fetchMembers()
      }
    } catch (err) {
      console.error('Erro ao excluir membro:', err)
      setError('Erro ao excluir membro. Tente novamente.')
    }
  }

  return (
    <div className="app-shell">
      <AppBar title="Membros" />

      <main className="page">
        <div className="page-head">
          <h2 className="page-title">Cadastro de Membros</h2>
          <p className="page-sub">Adicione, edite, defina acessos e exclua membros</p>
        </div>

        {error && <div className="form-alert" role="alert">{error}</div>}
        {ok && <div className="form-ok" role="status">{ok}</div>}

        <form className="panel" onSubmit={addMember}>
          <div className="panel-title">Novo membro</div>

          <div className="field">
            <label htmlFor="m-name">Nome</label>
            <input
              id="m-name"
              type="text"
              placeholder="Nome completo"
              value={newMember.name}
              onChange={(e) => setNewMember({ ...newMember, name: e.target.value })}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="m-email">Email</label>
            <input
              id="m-email"
              type="email"
              placeholder="email@exemplo.com"
              value={newMember.email}
              onChange={(e) => setNewMember({ ...newMember, email: e.target.value })}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="m-pass">Senha</label>
            <input
              id="m-pass"
              type="password"
              placeholder="Senha de acesso (mín. 6 caracteres)"
              value={newMember.password}
              onChange={(e) => setNewMember({ ...newMember, password: e.target.value })}
              minLength={6}
              required
            />
            <small style={{ fontSize: '11px', color: '#666' }}>
              O membro entra no app com este email e senha
            </small>
          </div>

          <div className="field">
            <label htmlFor="m-cellphone">Celular / WhatsApp</label>
            <input
              id="m-cellphone"
              type="text"
              placeholder="(xx) 9xxxx-xxxx"
              value={newMember.cellphone}
              onChange={(e) => setNewMember({ ...newMember, cellphone: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="m-cpf">CPF</label>
            <input
              id="m-cpf"
              type="text"
              placeholder="000.000.000-00"
              value={newMember.cpf}
              onChange={(e) => setNewMember({ ...newMember, cpf: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="m-rg">RG</label>
            <input
              id="m-rg"
              type="text"
              placeholder="xx.xxx.xxx-xx"
              value={newMember.rg}
              onChange={(e) => setNewMember({ ...newMember, rg: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="m-role">Função</label>
            <select
              id="m-role"
              value={newMember.function_role}
              onChange={(e) => setNewMember({ ...newMember, function_role: e.target.value })}
            >
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>{roleLabels[r]}</option>
              ))}
            </select>
            <small style={{ fontSize: '11px', color: '#666' }}>
              Cargos como Pastor, Presbítero e Diácono são definidos no campo Cargo
            </small>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="m-birth">Data de Nascimento</label>
              <input
                id="m-birth"
                type="date"
                value={newMember.birth_date}
                onChange={(e) => setNewMember({ ...newMember, birth_date: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="m-since">Membro desde</label>
              <input
                id="m-since"
                type="date"
                value={newMember.member_since}
                onChange={(e) => setNewMember({ ...newMember, member_since: e.target.value })}
              />
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="m-ministry">Ministério</label>
              <select
                id="m-ministry"
                value={newMember.ministry}
                onChange={(e) => setNewMember({ ...newMember, ministry: e.target.value })}
              >
                <option value="">Nenhum</option>
                {ministries.map((m) => (
                  <option key={m.id} value={m.name}>{m.name}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="m-cargo">Cargo</label>
              <select
                id="m-cargo"
                value={newMember.cargo}
                onChange={(e) => setNewMember({ ...newMember, cargo: e.target.value })}
              >
                <option value="">Nenhum</option>
                {[...new Set([...CARGOS_COMUNS, ...cargos.map((c) => c.name)])].map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </div>
          </div>

          {/* ===== ENDEREÇO COM CEP ===== */}
          <div className="field">
            <label htmlFor="m-cep">CEP</label>
            <div style={{ position: 'relative' }}>
              <input
                id="m-cep"
                type="text"
                inputMode="numeric"
                placeholder="00000-000"
                maxLength={9}
                value={fmtCep(newMember.cep)}
                onChange={(e) => onCepChange(e.target.value)}
                style={{ width: '100%', paddingRight: '60px' }}
              />
              {cepStatus === 'loading' && (
                <span style={{ position: 'absolute', right: 10 }}>Carregando...</span>
              )}
              {cepStatus === 'notfound' && (
                <span style={{ position: 'absolute', right: 10, color: 'red' }}>CEP não encontrado.</span>
              )}
              {cepStatus === 'error' && (
                <span style={{ position: 'absolute', right: 10, color: 'red' }}>Erro ao buscar CEP.</span>
              )}
            </div>
            <small style={{ fontSize: '11px', color: '#666' }}>
              Digite o CEP para preencher rua, bairro, cidade e estado automaticamente
            </small>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="m-rua">Rua</label>
              <input
                id="m-rua"
                type="text"
                placeholder="Ex.: Rua 13 de Maio"
                value={newMember.rua}
                onChange={(e) => setNewMember({ ...newMember, rua: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="m-number">Número</label>
              <input
                id="m-number"
                type="number"
                placeholder="Ex.: 123"
                value={newMember.numero}
                onChange={(e) => setNewMember({ ...newMember, numero: e.target.value })}
              />
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="m-bairro">Bairro</label>
              <input
                id="m-bairro"
                type="text"
                placeholder="Ex.: Centro"
                value={newMember.bairro}
                onChange={(e) => setNewMember({ ...newMember, bairro: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="m-cidade">Cidade</label>
              <input
                id="m-cidade"
                type="text"
                placeholder="Ex.: Cabo Frio"
                value={newMember.cidade}
                onChange={(e) => setNewMember({ ...newMember, cidade: e.target.value })}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="m-estado">Estado</label>
            <select
              id="m-estado"
              value={newMember.estado}
              onChange={(e) => setNewMember({ ...newMember, estado: e.target.value })}
            >
              {ESTADOS.map((uf) => (
                <option key={uf} value={uf}>{uf}</option>
              ))}
            </select>
          </div>

          <button type="submit" className="btn btn-block">Adicionar Membro</button>
        </form>

        {/* ===== MINISTÉRIOS E CARGOS ===== */}
        <div className="panel">
          <div className="panel-title">Ministérios e Cargos</div>
          <p style={{ margin: '0 0 10px', fontSize: 13, color: '#666' }}>
            O que você cadastrar aqui aparece nos campos "Ministério" e "Cargo" do
            formulário de membros.
          </p>
          {lookupErr && <div className="form-alert" role="alert">{lookupErr}</div>}

          <div className="field-row">
            <form className="field" style={{ flex: 1 }} onSubmit={addMinistry}>
              <label htmlFor="min-name">Novo ministério</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  id="min-name"
                  type="text"
                  placeholder="Ex.: Louvor, Ação Social..."
                  value={minName}
                  onChange={(e) => setMinName(e.target.value)}
                  required
                  style={{ flex: 1, minWidth: 0 }}
                />
                <button type="submit" className="btn btn-small">Add</button>
              </div>
            </form>

            <form className="field" style={{ flex: 1 }} onSubmit={addCargo}>
              <label htmlFor="cargo-name">Novo cargo</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  id="cargo-name"
                  type="text"
                  placeholder="Ex.: Diácono, Presbítero..."
                  value={cargoName}
                  onChange={(e) => setCargoName(e.target.value)}
                  required
                  style={{ flex: 1, minWidth: 0 }}
                />
                <button type="submit" className="btn btn-small">Add</button>
              </div>
            </form>
          </div>

          <div className="field-row">
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#666', marginBottom: 6 }}>
                Ministérios ({ministries.length})
              </div>
              {ministries.length === 0 ? (
                <small style={{ color: '#999' }}>Nenhum cadastrado.</small>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {ministries.map((m) => (
                    <span
                      key={m.id}
                      className="badge badge-blue"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                    >
                      {m.name}
                      <button
                        type="button"
                        onClick={() => removeLookup('ministries', m)}
                        aria-label={`Excluir ministério ${m.name}`}
                        style={{ border: 0, background: 'transparent', color: 'inherit', cursor: 'pointer', padding: 0, fontSize: 14, lineHeight: 1 }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#666', marginBottom: 6 }}>
                Cargos ({cargos.length})
              </div>
              {cargos.length === 0 ? (
                <small style={{ color: '#999' }}>Nenhum cadastrado.</small>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {cargos.map((c) => (
                    <span
                      key={c.id}
                      className="badge badge-purple"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                    >
                      {c.name}
                      <button
                        type="button"
                        onClick={() => removeLookup('cargos', c)}
                        aria-label={`Excluir cargo ${c.name}`}
                        style={{ border: 0, background: 'transparent', color: 'inherit', cursor: 'pointer', padding: 0, fontSize: 14, lineHeight: 1 }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-title">Lista de Membros ({members.length})</div>

          {loading ? (
            <div className="empty"><h4>Carregando...</h4></div>
          ) : members.length === 0 ? (
            <div className="empty">
              <h4>Nenhum membro cadastrado</h4>
              <p>Use o formulário acima para adicionar o primeiro.</p>
            </div>
          ) : (
            <div className="list">
              {members.map((member) => (
                <div key={member.id}>
                  <article className="item">
                    <div className="item-head">
                      <h4 className="item-title">{member.name}</h4>
                      <span className={`badge ${roleBadge[member.function_role] || 'badge-gray'}`}>
                        {roleLabels[member.function_role] || member.function_role}
                      </span>
                    </div>

                    <div className="item-meta">
                      {member.code && (
                        <span className="badge badge-purple" title="Código do membro">
                          {member.code}
                        </span>
                      )}
                      <span>{member.email}</span>
                      {member.cellphone && waPhone(member.cellphone) && (
                        <a
                          className="wa-link"
                          href={`https://wa.me/${waPhone(member.cellphone)}`}
                          target="_blank"
                          rel="noreferrer"
                          title="Falar no WhatsApp"
                        >
                          <Icon name="whatsapp" /> {member.cellphone}
                        </a>
                      )}
                      {member.cellphone && !waPhone(member.cellphone) && (
                        <span>
                          <Icon name="whatsapp" /> {member.cellphone}
                        </span>
                      )}
                      <span className={`badge ${member.status === 'ativo' ? 'badge-green' : 'badge-gray'}`}>
                        {member.status}
                      </span>
                      <span className="badge badge-blue">
                        {countPerms(member.permissions, member.function_role)} acessos
                      </span>
                      {member.ministry && <span>Ministério: {member.ministry}</span>}
                      {member.cargo && <span>Cargo: {member.cargo}</span>}
                      {member.member_since && (
                        <span>
                          Membro desde{' '}
                          {new Date(`${member.member_since}T00:00:00`).toLocaleDateString('pt-BR')}
                        </span>
                      )}
                    </div>

                    {isLeader && editId !== member.id && (
                      <div className="item-actions">
                        <button
                          type="button"
                          className="btn btn-ghost btn-small"
                          onClick={() => startEdit(member)}
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger-ghost btn-small"
                          onClick={() => removeMember(member)}
                        >
                          Excluir
                        </button>
                      </div>
                    )}

                    {editId === member.id && draft && (
                      <form className="edit-form" onSubmit={saveEdit}>
                        <div className="field">
                          <label htmlFor={`e-name-${member.id}`}>Nome</label>
                          <input
                            id={`e-name-${member.id}`}
                            type="text"
                            value={draft.name}
                            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                            required
                          />
                        </div>

                        <div className="field">
                          <label htmlFor={`e-email-${member.id}`}>Email</label>
                          <input
                            id={`e-email-${member.id}`}
                            type="email"
                            value={draft.email}
                            onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                            required
                          />
                        </div>

                        {/* Mostrar campo de nova senha apenas para admin ou líder */}
                        {isLeader && (
                          <div className="field">
                            <label htmlFor={`e-password-${member.id}`}>Nova Senha (deixar em branco para manter a senha atual)</label>
                            <input
                              id={`e-password-${member.id}`}
                              type="password"
                              value={draft.novaSenha}
                              onChange={(e) => setDraft({ ...draft, novaSenha: e.target.value })}
                            />
                            <small style={{ color: '#666', fontSize: '11px' }}>
                              Senha atualizada no Supabase Auth. O membro receberá um email de confirmação.
                            </small>
                          </div>
                        )}

                        <div className="field">
                          <label htmlFor={`e-cell-${member.id}`}>Celular / WhatsApp</label>
                          <input
                            id={`e-cell-${member.id}`}
                            type="text"
                            placeholder="(xx) 9xxxx-xxxx"
                            value={draft.cellphone}
                            onChange={(e) => setDraft({ ...draft, cellphone: e.target.value })}
                          />
                        </div>

                        <div className="field">
                          <label htmlFor={`e-role-${member.id}`}>Função</label>
                          <select
                            id={`e-role-${member.id}`}
                            value={draft.function_role}
                            onChange={(e) => setDraft({ ...draft, function_role: e.target.value })}
                          >
                            {/* valor atual (ex.: role antiga) entra na lista pra não sumir do select */}
                            {!ROLE_OPTIONS.includes(draft.function_role) && (
                              <option value={draft.function_role}>
                                {roleLabels[draft.function_role] || draft.function_role}
                              </option>
                            )}
                            {ROLE_OPTIONS.map((r) => (
                              <option key={r} value={r}>{roleLabels[r]}</option>
                            ))}
                          </select>
                        </div>

                        <div className="field-row">
                          <div className="field">
                            <label htmlFor={`e-birth-${member.id}`}>Data de Nascimento</label>
                            <input
                              id={`e-birth-${member.id}`}
                              type="date"
                              value={draft.birth_date}
                              onChange={(e) => setDraft({ ...draft, birth_date: e.target.value })}
                            />
                          </div>
                          <div className="field">
                            <label htmlFor={`e-since-${member.id}`}>Membro desde</label>
                            <input
                              id={`e-since-${member.id}`}
                              type="date"
                              value={draft.member_since}
                              onChange={(e) => setDraft({ ...draft, member_since: e.target.value })}
                            />
                          </div>
                        </div>

                        <div className="field-row">
                          <div className="field">
                            <label htmlFor={`e-ministry-${member.id}`}>Ministério</label>
                            <select
                              id={`e-ministry-${member.id}`}
                              value={draft.ministry}
                              onChange={(e) => setDraft({ ...draft, ministry: e.target.value })}
                            >
                              <option value="">Nenhum</option>
                              {ministries.map((m) => (
                                <option key={m.id} value={m.name}>{m.name}</option>
                              ))}
                            </select>
                          </div>
                          <div className="field">
                            <label htmlFor={`e-cargo-${member.id}`}>Cargo</label>
                            <select
                              id={`e-cargo-${member.id}`}
                              value={draft.cargo}
                              onChange={(e) => setDraft({ ...draft, cargo: e.target.value })}
                            >
                              <option value="">Nenhum</option>
                              {/* cargo atual entra na lista mesmo se não estiver no banco */}
                              {draft.cargo && !CARGOS_COMUNS.includes(draft.cargo) && (
                                <option value={draft.cargo}>{draft.cargo}</option>
                              )}
                              {[...new Set([...CARGOS_COMUNS, ...cargos.map((c) => c.name)])].map((name) => (
                                <option key={name} value={name}>{name}</option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {/* ===== ENDEREÇO ===== */}
                        <div className="field">
                          <label htmlFor={`e-cep-${member.id}`}>CEP</label>
                          <div style={{ position: 'relative' }}>
                            <input
                              id={`e-cep-${member.id}`}
                              type="text"
                              inputMode="numeric"
                              placeholder="00000-000"
                              maxLength={9}
                              value={fmtCep(draft.cep)}
                              onChange={(e) => onDraftCep(e.target.value)}
                              style={{ width: '100%', paddingRight: '60px' }}
                            />
                            {cepEditStatus === 'loading' && (
                              <span style={{ position: 'absolute', right: 10 }}>Carregando...</span>
                            )}
                            {cepEditStatus === 'notfound' && (
                              <span style={{ position: 'absolute', right: 10, color: 'red' }}>CEP não encontrado.</span>
                            )}
                            {cepEditStatus === 'error' && (
                              <span style={{ position: 'absolute', right: 10, color: 'red' }}>Erro ao buscar CEP.</span>
                            )}
                          </div>
                        </div>

                        <div className="field-row">
                          <div className="field">
                            <label htmlFor={`e-rua-${member.id}`}>Rua</label>
                            <input
                              id={`e-rua-${member.id}`}
                              type="text"
                              value={draft.rua}
                              onChange={(e) => setDraft({ ...draft, rua: e.target.value })}
                            />
                          </div>
                          <div className="field">
                            <label htmlFor={`e-number-${member.id}`}>Número</label>
                            <input
                              id={`e-number-${member.id}`}
                              type="number"
                              value={draft.numero}
                              onChange={(e) => setDraft({ ...draft, numero: e.target.value })}
                            />
                          </div>
                        </div>

                        <div className="field-row">
                          <div className="field">
                            <label htmlFor={`e-bairro-${member.id}`}>Bairro</label>
                            <input
                              id={`e-bairro-${member.id}`}
                              type="text"
                              value={draft.bairro}
                              onChange={(e) => setDraft({ ...draft, bairro: e.target.value })}
                            />
                          </div>
                          <div className="field">
                            <label htmlFor={`e-cidade-${member.id}`}>Cidade</label>
                            <input
                              id={`e-cidade-${member.id}`}
                              type="text"
                              value={draft.cidade}
                              onChange={(e) => setDraft({ ...draft, cidade: e.target.value })}
                            />
                          </div>
                        </div>

                        <div className="field">
                          <label htmlFor={`e-estado-${member.id}`}>Estado</label>
                          <select
                            id={`e-estado-${member.id}`}
                            value={draft.estado}
                            onChange={(e) => setDraft({ ...draft, estado: e.target.value })}
                          >
                            {ESTADOS.map((uf) => (
                              <option key={uf} value={uf}>{uf}</option>
                            ))}
                          </select>
                        </div>

                        <div className="field">
                          <label htmlFor={`e-status-${member.id}`}>Status</label>
                          <select
                            id={`e-status-${member.id}`}
                            value={draft.status}
                            onChange={(e) => setDraft({ ...draft, status: e.target.value })}
                          >
                            <option value="ativo">Ativo</option>
                            <option value="inativo">Inativo</option>
                          </select>
                        </div>

                        <div className="edit-actions">
                          <button type="submit" className="btn btn-small">Salvar</button>
                          <button type="button" className="btn btn-ghost btn-small" onClick={cancelEdit}>
                            Cancelar
                          </button>
                        </div>
                      </form>
                    )}
                  </article>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}

const countPerms = (permissions, role) => {
  const perms = permissions || defaultPerms(role || 'membro')
  return PERM_KEYS.filter(([key]) => perms[key]).length
}

/* Telefone → link WhatsApp (com DDI 55) */
const waPhone = (phone) => {
  const d = String(phone || '').replace(/\D/g, '')
  if (d.length < 10) return null
  return d.startsWith('55') ? d : `55${d}`
}

export default Members