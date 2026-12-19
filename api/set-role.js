// ==============================================================
// POST /api/set-role — sincroniza function_role do membro na conta Auth
// (edição no painel muda members.function_role; o menu/gates leem
// auth.user_metadata.function_role → precisam ficar iguais).
// Protegido: só líderes logados (admin/pastor/presbítero/diácono).
// Usa SUPABASE_SERVICE_ROLE_KEY só no servidor (nunca no bundle).
// ==============================================================

import { createClient } from '@supabase/supabase-js'

const LEADER_ROLES = ['admin', 'pastor', 'presbitero', 'diakono']
const VALID_ROLES = [
  'admin', 'pastor', 'presbitero', 'diakono', 'lider_celula', 'membro', 'visitante',
]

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

  const callerRole = caller.user_metadata?.function_role || 'membro'
  if (!LEADER_ROLES.includes(callerRole)) {
    return res.status(403).json({ error: 'Apenas líderes podem alterar funções.' })
  }

  const { email, function_role: fnRole } = req.body || {}
  if (!email || !fnRole) {
    return res.status(400).json({ error: 'Email e função são obrigatórios.' })
  }
  if (!VALID_ROLES.includes(fnRole)) {
    return res.status(400).json({ error: `Função inválida: ${fnRole}` })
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

  /* Membro sem conta de acesso: nada a sincronizar */
  if (!target) {
    return res.status(200).json({ ok: true, found: false })
  }

  /* Preserva os demais campos do user_metadata */
  const { error: updErr } = await admin.auth.admin.updateUserById(target.id, {
    user_metadata: {
      ...(target.user_metadata || {}),
      function_role: fnRole,
    },
  })
  if (updErr) {
    return res.status(500).json({ error: updErr.message })
  }

  return res.status(200).json({ ok: true, found: true })
}
