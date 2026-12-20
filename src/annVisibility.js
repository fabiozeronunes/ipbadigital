/* ===== Visibilidade de informativo =====
   Regras:
   - admin vê tudo (inclusive agendados e com audiência)
   - agendado ainda no futuro: ninguém fora do admin vê
   - sem audience (null/vazia): todo mundo vê
   - audience com roles/cargos: só vê quem casa por função OU cargo */

export const annAudienceLabels = (ann, roleLabels = {}) => {
  const aud = ann?.audience
  if (!aud) return []
  const labels = [
    ...(aud.roles || []).map((r) => roleLabels[r] || r),
    ...(aud.cargos || []),
  ]
  return labels
}

export const annIsScheduled = (ann) =>
  !!ann?.scheduled_at && new Date(ann.scheduled_at) > new Date()

export const annVisible = (ann, me, isAdmin) => {
  if (isAdmin) return true
  if (annIsScheduled(ann)) return false
  const aud = ann?.audience
  const roles = aud?.roles || []
  const cargos = aud?.cargos || []
  if (roles.length === 0 && cargos.length === 0) return true
  if (me?.function_role && roles.includes(me.function_role)) return true
  if (me?.cargo && cargos.includes(me.cargo)) return true
  return false
}
