import { useState } from 'react'

/* ===== Imagem de informativo =====
   Moldura automática: 16:9 pra paisagem, 9:16 pra retrato (máx 220px de
   largura, centralizada). object-fit: cover = preenche a moldura sem distor.
   Clique amplia (onZoom recebe a URL). */

const AnnImage = ({ src, onZoom }) => {
  const [tall, setTall] = useState(false)

  return (
    <button
      type="button"
      onClick={() => onZoom && onZoom(src)}
      aria-label="Ampliar imagem"
      title="Clique pra ampliar"
      style={{
        display: 'block',
        padding: 0,
        margin: '6px auto 0',
        border: '1px solid #ececec',
        borderRadius: 8,
        overflow: 'hidden',
        cursor: 'zoom-in',
        background: '#f7f9fb',
        width: '100%',
        maxWidth: tall ? 220 : '100%',
        aspectRatio: tall ? '9 / 16' : '16 / 9',
      }}
    >
      <img
        src={src}
        alt=""
        onLoad={(e) => setTall(e.target.naturalHeight > e.target.naturalWidth)}
        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        onError={(e) => {
          if (e.currentTarget.parentElement) e.currentTarget.parentElement.style.display = 'none'
        }}
      />
    </button>
  )
}

export default AnnImage
