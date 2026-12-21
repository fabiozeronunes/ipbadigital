// ===== Edge Function: upload-image =====
// Função para upload de imagens com URL assinada
// Usage: POST with form-data 'file' (base64 or File object)
// Returns: { url: string, path: string }

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const supabase = createClient(supabaseUrl, supabaseKey)

  try {
    // Parse form data
    const contentType = req.headers.get('content-type') ?? ''
    const formData = await req.formData()
    const file = formData.get('file') as File | null

    if (!file) return json({ error: 'No file provided' }, 400)

    // Converter File para Buffer
    const bytes = await file.arrayBuffer()
    const buffer = Buffer.from(bytes)

    // Gerar nome único para o arquivo
    const fileExt = file.name.split('.').pop() || 'png'
    const fileName = `${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${fileExt}`
    const filePath = `event-banners/${fileName}`

    // Upload para o bucket 'imagens-evento'
    const { data, error } = await supabase.storage
      .from('imagens-evento')
      .upload(filePath, buffer, {
        cacheControl: 'public, max-age=31536000',
        contentType: file.type,
        upsert: false,
      })

    if (error) {
      console.error('Upload error:', error)
      return json({ error: error.message }, 500)
    }

    // Gerar URL pública (bucket é Público, usa getPublicUrl)
    // URL direta, funciona sem token JWT
    const { data: { publicUrl } } = supabase.storage
      .from('imagens-evento')
      .getPublicUrl(filePath);  // URL direta, funciona com bucket Público

    return json({
      url: publicUrl,
      path: filePath,
      key: data?.key ?? filePath,
    })
  } catch (err) {
    console.error('Erro no upload:', err)
    return json({ error: 'Erro interno do servidor' }, 500)
  }
})