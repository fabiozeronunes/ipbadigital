// ==============================================================
// POST /api/reset-password — redefine senha de membro direto
// (admin digita nova senha no form → aplica na conta Auth).
// Protegido: só líderes logados (admin/pastor/presbítero/diácono).
// Usa SUPABASE_SERVICE_ROLE_KEY só no servidor (nunca no bundle).
// ==============================================================

import { createClient } from '@supabase/supabase-js'

const LEADER_ROLES = ['admin', 'pastor', 'presbitero', 'diakono']

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido.' })
  }

  const url = process.env.SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) {
    return res
      .status(500)
      .json({ error: 'Servidor sem SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY.' })
  }

  /* Quem chamou? Token vem no header Authorization */
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  if (!token) return res.status(401).json({ error: 'Sessão ausente.' })

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } })

  const { data: { user: caller }, error: userErr } = await admin.auth.getUser(token)
  if (userErr || !caller) {
    return res.status(401).json({ error: 'Sessão inválida.' })
  }

  const role = caller.user_metadata?.function_role || 'membro'
  if (!LEADER_ROLES.includes(role)) {
    return res.status(403).json({ error: 'Apenas líderes podem redefinir senhas.' })
  }

  const { email, password } = req.body || {}
  if (!email || !password) {
    return res.status(400).json({ error: 'Email e senha são obrigatórios.' })
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'A senha deve ter pelo menos 6 caracteres.' })
  }

  /* Acha a conta Auth pelo email */
  const emailNorm = String(email).trim().toLowerCase()
  let target = null
  try {
    const { data: list, error: listErr } = await admin.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    })
    if (listErr) throw listErr
    target = (list?.users || []).find(
      (u) => (u.email || '').toLowerCase() === emailNorm
    )
  } catch (e) {
    return res.status(500).json({ error: `Falha ao listar usuários: ${e.message}` })
  }

  if (!target) {
    return res
      .status(404)
      .json({ error: 'Conta de acesso não encontrada para este email.' })
  }

  /* Aplica a nova senha */
  const { error: updErr } = await admin.auth.admin.updateUserById(target.id, {
    password: String(password),
  })
  if (updErr) {
    return res.status(500).json({ error: updErr.message })
  }

  return res.status(200).json({ ok: true })
}
