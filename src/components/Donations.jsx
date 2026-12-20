import { useState, useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import AppBar from './AppBar'
import { Icon } from './Icon'

const Donations = () => {
  const location = useLocation()
  /* ?gestao=1 (vem do Painel de Controle) = esconde gestão de categorias no menu */
  const gestao = new URLSearchParams(location.search).get('gestao') === '1'
  const [donations, setDonations] = useState([])
  const [loading, setLoading] = useState(true)
  const [newDonation, setNewDonation] = useState({
    category: '',
    product_name: '',
    validity_date: '',
    donor_phone: '',
    donor_name: '',
    photo_url: '',
    availability: 'disponivel',
  })
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')

  /* Categorias de doação (banco; fallback nas padrões) */
  const DEFAULT_CATEGORIES = ['alimento', 'vestuário', 'financeiro', 'outro']
  const [categories, setCategories] = useState(
    DEFAULT_CATEGORIES.map((name, i) => ({ id: `default-${i}`, name }))
  )
  const [isLeader, setIsLeader] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  const [catName, setCatName] = useState('')
  const [editingCat, setEditingCat] = useState(null) /* {id, name} */
  const [editDon, setEditDon] = useState(null) /* doação em edição */

  useEffect(() => {
    fetchDonations()
    fetchCategories()
    checkRole()
  }, [])

  const fallbackCategories = () =>
    setCategories(DEFAULT_CATEGORIES.map((name, i) => ({ id: `default-${i}`, name })))

  const fetchCategories = async () => {
    try {
      const { data, error } = await supabase
        .from('donation_categories')
        .select('id, name')
        .order('name')
      if (error || !data || data.length === 0) {
        fallbackCategories()
        return
      }
      setCategories(data)
    } catch {
      fallbackCategories()
    }
  }

  const checkRole = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser()
      const role = user?.user_metadata?.function_role || ''
      setIsLeader(['admin', 'pastor', 'presbitero', 'diakono'].includes(role))
      setIsAdmin(role === 'admin')
    } catch {
      setIsLeader(false)
      setIsAdmin(false)
    }
  }

  const fetchDonations = async () => {
    try {
      const { data, error } = await supabase
        .from('donations')
        .select('*')
        .order('created_at', { ascending: false })

      if (error) {
        console.error('Erro ao buscar doações:', error)
        setError('Erro ao carregar doações. Tente novamente mais tarde.')
        setLoading(false)
        return
      }

      setDonations(data || [])
      setLoading(false)
    } catch (err) {
      console.error('Erro inesperado ao buscar doações:', err)
      setError('Erro inesperado. Tente novamente mais tarde.')
      setLoading(false)
    }
  }

  const handlePhotoChange = async (e) => {
    const file = e.target.files[0]
    if (!file) return

    const formData = new FormData()
    formData.append('image', file)

    try {
      const { data, error } = await supabase.storage
        .from('imagens-evento')
        .upload(`doacoes/${Date.now()}_${file.name}`, file, {
          cacheControl: 'max-age=31536000',
          upsert: false,
        })

      if (error) throw error

      const { data: pub } = supabase.storage
        .from('imagens-evento')
        .getPublicUrl(data.path)

      setNewDonation({ ...newDonation, photo_url: pub.publicUrl })
    } catch (err) {
      console.error('Erro no upload da imagem:', err)
      const msg = err?.message || String(err)
      setError(`Erro ao fazer upload da imagem: ${msg}`)
    }
  }

  const addDonation = async (e) => {
    e.preventDefault()
    setError('')
    setOk('')

    const { data: { user} } = await supabase.auth.getUser()
    if (!user) {
      setError('Faça login para registrar uma doação.')
      return
    }

    try {
      const { error } = await supabase
        .from('donations')
        .insert([{
          ...newDonation,
          donor_id: user.id,
          /* Membro: aguarda aprovação de líder. Líder: entra confirmada. */
          status: isLeader ? 'confirmado' : 'pendente',
        }])
      if (error) throw error

      setNewDonation({
        category: '',
        product_name: '',
        validity_date: '',
        donor_phone: '',
        donor_name: '',
        photo_url: '',
        availability: 'disponivel',
      })
      setOk(isLeader
        ? 'Doação registrada.'
        : 'Doação registrada — aguardando aprovação do cadastro de doação.')
      fetchDonations()
    } catch (err) {
      console.error('Erro ao registrar doação:', err)
      const msg = err?.message || String(err)
      if (msg.includes('foreign key') || msg.includes('donor_id')) {
        setError('Seu usuário não possui cadastro na tabela de membros. Peça a um líder cadastrar seu membro.')
      } else if (msg.includes('row-level security') || msg.includes('RLS')) {
        setError('Permissão negada (RLS). Rode CRIAR_DONATIONS.sql no Supabase.')
      } else if (msg.includes('availability')) {
        setError('Coluna "availability" não existe. Rode o SQL de disponibilidade no Supabase (enviado).')
      } else {
        setError(`Erro ao registrar doação: ${msg}`)
      }
    }
  }

  /* ===== Aprovação de doação de membro (líderes) ===== */
  const approveDonation = async (don) => {
    setError('')
    setOk('')
    try {
      const { error } = await supabase
        .from('donations')
        .update({ status: 'confirmado' })
        .eq('id', don.id)
      if (error) throw error
      setOk(`Doação "${don.product_name}" aprovada.`)
      fetchDonations()
    } catch (err) {
      const msg = err?.message || String(err)
      if (msg.includes('row-level security') || msg.includes('RLS')) {
        setError('Permissão negada (RLS) ao aprovar. Rode a policy de UPDATE de donations no Supabase.')
      } else {
        setError(`Erro ao aprovar doação: ${msg}`)
      }
    }
  }

  /* ===== Edição/exclusão de doação (líderes) ===== */
  const donOpError = (err, op) => {
    const msg = err?.message || String(err)
    if (msg.includes('row-level security') || msg.includes('RLS')) {
      setError(`Permissão negada (RLS) ao ${op}. Rode CRIAR_DONATIONS.sql no Supabase.`)
    } else if (msg.includes('permission denied')) {
      setError(`Sem permissão de ${op} no banco. Rode: grant update, delete on donations to authenticated;`)
    } else {
      setError(`Erro ao ${op} doação: ${msg}`)
    }
  }

  const startEditDon = (don) => {
    setError('')
    setOk('')
    setEditDon({
      id: don.id,
      product_name: don.product_name || '',
      category: don.category || '',
      validity_date: don.validity_date || '',
      donor_phone: don.donor_phone || '',
      donor_name: don.donor_name || '',
      availability: don.availability || 'disponivel',
      status: don.status === 'confirmado' ? 'confirmado' : 'pendente',
      photo_url: don.photo_url || '',
    })
  }

  const saveEditDon = async (e) => {
    e.preventDefault()
    const { id, ...updates } = editDon
    try {
      const { error } = await supabase
        .from('donations')
        .update(updates)
        .eq('id', id)
      if (error) throw error
      setEditDon(null)
      setOk('Doação atualizada.')
      fetchDonations()
    } catch (err) {
      donOpError(err, 'atualizar')
    }
  }

  const deleteDon = async (don) => {
    if (!window.confirm(`Excluir a doação "${don.product_name}"?\nEssa ação não pode ser desfeita.`)) return
    setError('')
    setOk('')
    try {
      const { error } = await supabase
        .from('donations')
        .delete()
        .eq('id', don.id)
      if (error) throw error
      setOk('Doação excluída.')
      fetchDonations()
    } catch (err) {
      donOpError(err, 'excluir')
    }
  }

  /* ===== CRUD de categorias (líderes) ===== */
  const catError = (error) =>
    error.code === '42P01' || error.message?.includes('donation_categories')
      ? 'Tabela não existe. Rode CRIAR_DONATION_CATEGORIES.sql no Supabase.'
      : `Erro: ${error.message}`

  const addCategory = async (e) => {
    e.preventDefault()
    const name = catName.trim()
    if (!name) return
    const { error } = await supabase
      .from('donation_categories')
      .insert([{ name }])
    if (error) {
      setError(catError(error))
      return
    }
    setCatName('')
    setOk('Categoria adicionada.')
    fetchCategories()
  }

  const saveCategory = async () => {
    const name = (editingCat?.name || '').trim()
    if (!name || !editingCat?.id) return
    const { error } = await supabase
      .from('donation_categories')
      .update({ name })
      .eq('id', editingCat.id)
    if (error) {
      setError(catError(error))
      return
    }
    setEditingCat(null)
    setOk('Categoria atualizada.')
    fetchCategories()
  }

  const deleteCategory = async (cat) => {
    const okDelete = window.confirm(
      `Excluir categoria "${cat.name}"?\nDoações já registradas mantêm o texto.`
    )
    if (!okDelete) return
    const { error } = await supabase
      .from('donation_categories')
      .delete()
      .eq('id', cat.id)
    if (error) {
      setError(catError(error))
      return
    }
    setOk('Categoria excluída.')
    fetchCategories()
  }

  /* Membro só enxerga doações confirmadas; pendentes ficam pra líderes */
  const visibleDonations = isLeader
    ? donations
    : donations.filter((d) => d.status === 'confirmado')

  return (
    <div className="app-shell">
      <AppBar title="Doações" />

      <main className="page">
        <div className="page-head">
          <h2 className="page-title">Doações</h2>
          <p className="page-sub">Registro de doações de produtos</p>
        </div>

        {error && <div className="form-alert" role="alert">{error}</div>}
        {ok && <div className="form-ok" role="status">{ok}</div>}

        {editDon && (
          <form className="panel" onSubmit={saveEditDon}>
            <div className="panel-title">Editar doação</div>

            <div className="field-row">
              <div className="field">
                <label htmlFor="edit-don-product">Nome do Produto</label>
                <input
                  id="edit-don-product"
                  type="text"
                  value={editDon.product_name}
                  onChange={(e) => setEditDon({ ...editDon, product_name: e.target.value })}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="edit-don-category">Categoria</label>
                <select
                  id="edit-don-category"
                  value={editDon.category}
                  onChange={(e) => setEditDon({ ...editDon, category: e.target.value })}
                >
                  <option value="">Sem categoria</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.name}>{cat.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="field-row">
              <div className="field">
                <label htmlFor="edit-don-validity">Validade</label>
                <input
                  id="edit-don-validity"
                  type="date"
                  value={editDon.validity_date || ''}
                  onChange={(e) => setEditDon({ ...editDon, validity_date: e.target.value })}
                />
              </div>

              <div className="field">
                <label htmlFor="edit-don-phone">Telefone do Doador</label>
                <input
                  id="edit-don-phone"
                  type="tel"
                  value={editDon.donor_phone}
                  onChange={(e) => setEditDon({ ...editDon, donor_phone: e.target.value })}
                  maxLength="15"
                />
              </div>
            </div>

            <div className="field-row">
              <div className="field">
                <label htmlFor="edit-don-donor">Nome do Doador</label>
                <input
                  id="edit-don-donor"
                  type="text"
                  value={editDon.donor_name}
                  onChange={(e) => setEditDon({ ...editDon, donor_name: e.target.value })}
                />
              </div>

              <div className="field">
                <label htmlFor="edit-don-availability">Disponibilidade</label>
                <select
                  id="edit-don-availability"
                  value={editDon.availability}
                  onChange={(e) => setEditDon({ ...editDon, availability: e.target.value })}
                >
                  <option value="disponivel">Disponível</option>
                  <option value="indisponivel">Indisponível</option>
                </select>
              </div>
            </div>

            <div className="field">
              <label htmlFor="edit-don-status">Status</label>
              <select
                id="edit-don-status"
                value={editDon.status}
                onChange={(e) => setEditDon({ ...editDon, status: e.target.value })}
              >
                <option value="pendente">Pendente (aguardando aprovação)</option>
                <option value="confirmado">Confirmado</option>
              </select>
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="btn">Salvar</button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setEditDon(null)}
              >
                Cancelar
              </button>
            </div>
          </form>
        )}

        <form className="panel" onSubmit={addDonation}>
          <div className="panel-title">
            Nova doação
            {!isLeader && (
              <span style={{ fontWeight: 400, fontSize: 12, color: '#666', display: 'block' }}>
                Doações de membros entram como <strong>pendente</strong> e são aprovadas por um líder.
              </span>
            )}
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="don-category">Categoria</label>
              <select
                id="don-category"
                value={newDonation.category}
                onChange={(e) => setNewDonation({ ...newDonation, category: e.target.value })}
              >
                <option value="">Selecione uma categoria</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.name}>{cat.name}</option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="don-product">Nome do Produto</label>
              <input
                id="don-product"
                type="text"
                placeholder="Ex: Cesta básica, Roupas, etc."
                value={newDonation.product_name}
                onChange={(e) => setNewDonation({ ...newDonation, product_name: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="don validity">Validade</label>
              <input
                id="don validity"
                type="date"
                value={newDonation.validity_date}
                onChange={(e) => setNewDonation({ ...newDonation, validity_date: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="don-phone">Telefone do Doador</label>
              <input
                id="don-phone"
                type="tel"
                placeholder="(XX) 9XXXX-XXXX"
                value={newDonation.donor_phone}
                onChange={(e) => setNewDonation({ ...newDonation, donor_phone: e.target.value })}
                maxLength="15"
                required
              />
              <small>Formato: (XX) 9XXXX-XXXX</small>
            </div>
          </div>

          <div className="field">
            <label htmlFor="don-availability">Disponibilidade do item</label>
            <select
              id="don-availability"
              value={newDonation.availability}
              onChange={(e) => setNewDonation({ ...newDonation, availability: e.target.value })}
            >
              <option value="disponivel">Disponível</option>
              <option value="indisponivel">Indisponível</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="don-donor">Nome do Doador</label>
            <input
              id="don-donor"
              type="text"
              placeholder="Nome completo"
              value={newDonation.donor_name}
              onChange={(e) => setNewDonation({ ...newDonation, donor_name: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="don-photo">Foto do Produto</label>
            <input
              id="don-photo"
              type="file"
              accept="image/*"
              onChange={handlePhotoChange}
            />
            {newDonation.photo_url && (
              <div className="photo-preview">
                <img src={newDonation.photo_url} alt="Preview" style={{ maxWidth: '100%', height: 'auto', borderRadius: 4 }} />
                <button
                  type="button"
                  className="btn btn-ghost small"
                  onClick={() => setNewDonation({ ...newDonation, photo_url: '' })}
                >
                  Remover
                </button>
              </div>
            )}
          </div>

          <button type="submit" className="btn btn-block">Registrar Doação</button>
        </form>

        {isAdmin && gestao && (
          <div className="panel">
            <div className="panel-title">Categorias de doação</div>

            <form className="field-row" onSubmit={addCategory}>
              <div className="field" style={{ flex: 1 }}>
                <label htmlFor="cat-name">Nova categoria</label>
                <input
                  id="cat-name"
                  type="text"
                  placeholder="Ex: Móveis, Medicamentos..."
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                />
              </div>
              <div className="field" style={{ display: 'flex', alignItems: 'flex-end' }}>
                <button type="submit" className="btn">Adicionar</button>
              </div>
            </form>

            <div className="list" style={{ marginTop: 8 }}>
              {categories
                .filter((cat) => !String(cat.id).startsWith('default-'))
                .map((cat) => (
                  <article className="item" key={cat.id}>
                    {editingCat?.id === cat.id ? (
                      <div className="item-head">
                        <input
                          type="text"
                          value={editingCat.name}
                          onChange={(e) => setEditingCat({ ...editingCat, name: e.target.value })}
                          style={{ flex: 1 }}
                          autoFocus
                        />
                        <button type="button" className="btn small" onClick={saveCategory}>
                          Salvar
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost small"
                          onClick={() => setEditingCat(null)}
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <div className="item-head">
                        <h4 className="item-title">{cat.name}</h4>
                        <button
                          type="button"
                          className="btn btn-ghost small"
                          onClick={() => setEditingCat({ id: cat.id, name: cat.name })}
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost small"
                          onClick={() => deleteCategory(cat)}
                        >
                          Excluir
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              {categories.every((cat) => String(cat.id).startsWith('default-')) && (
                <div className="empty">
                  <p>Nenhuma categoria no banco — rode CRIAR_DONATION_CATEGORIES.sql no Supabase.</p>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="panel">
          <div className="panel-title">
            Total de Doações ({visibleDonations.length})
            {isLeader && (
              <>
                {' '}— Pendente:{' '}
                {visibleDonations.filter((d) => d.status === 'pendente').length}
              </>
            )}
          </div>

          {loading && !error && !ok ? (
            <div className="empty"><h4>Carregando...</h4></div>
          ) : visibleDonations.length === 0 ? (
            <div className="empty">
              <h4>Nenhuma doação registrada</h4>
              <p>Use o formulário acima para registrar a primeira.</p>
            </div>
          ) : (
            <div className="list">
              {visibleDonations.map((don) => (
                <article className="item" key={don.id}>
                  <div className="item-head">
                    <div className="don-main">
                      {don.photo_url && (
                        <img
                          className="don-thumb"
                          src={don.photo_url}
                          alt={don.product_name}
                        />
                      )}
                      <h4 className="item-title">{don.product_name}</h4>
                    </div>
                    <span className={`badge ${don.status === 'pendente' ? 'badge-amber' : don.status === 'confirmado' ? 'badge-green' : 'badge-gray'}`}>
                      {don.status}
                    </span>
                  </div>
                  <div className="item-meta">
                    <span>Categoria: {don.category || '—'}</span>
                    <span>Validade: {don.validity_date || '—'}</span>
                    <span>{don.donor_name || '—'}</span>
                    {don.availability && (
                      <span
                        style={{
                          fontWeight: 600,
                          color: don.availability === 'indisponivel' ? '#b45309' : '#15803d',
                        }}
                      >
                        {don.availability === 'indisponivel' ? 'Indisponível' : 'Disponível'}
                      </span>
                    )}
                  </div>
                  {don.donor_phone && (
                    <a
                      className="don-whatsapp"
                      href={`https://wa.me/${don.donor_phone.replace(/\D/g, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Icon name="whatsapp" width="16" height="16" />
                      <span>WhatsApp: {don.donor_phone}</span>
                    </a>
                  )}
                  {isLeader && (
                    <div className="item-actions">
                      {don.status === 'pendente' && (
                        <button
                          type="button"
                          className="btn btn-small"
                          onClick={() => approveDonation(don)}
                        >
                          Aprovar doação
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost btn-small"
                        onClick={() => startEditDon(don)}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-small"
                        onClick={() => deleteDon(don)}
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

export default Donations