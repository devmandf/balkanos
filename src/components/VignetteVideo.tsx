import { useEffect, useState } from 'react'

/*
  Miniature d'une vidéo sans image d'aperçu.
  Un simple <video preload="metadata"> n'affiche pas toujours sa première image
  (Chrome / Opera, surtout quand la vidéo vient du cache) : le cadre reste noir.
  Ici, on capture UNE fois une image de la vidéo dans un canvas, on la garde
  en mémoire pour toute la visite, et on l'affiche comme une image normale.
  Si la capture échoue, on retombe sur l'ancien lecteur vidéo.
*/

const memoire = new Map<string, string | null>()
const enCours = new Map<string, Promise<string | null>>()

function capturer(src: string): Promise<string | null> {
  return new Promise((resoudre) => {
    const v = document.createElement('video')
    v.crossOrigin = 'anonymous'
    v.muted = true
    v.playsInline = true
    // « metadata » : on ne télécharge que le début, pour ne pas occuper la vidéo
    // pendant qu'un lecteur l'ouvre en même temps.
    v.preload = 'metadata'
    let fini = false
    const finir = (r: string | null) => {
      if (fini) return
      fini = true
      clearTimeout(minuterie)
      v.removeAttribute('src')
      v.load()
      resoudre(r)
    }
    const minuterie = setTimeout(() => finir(null), 20000)
    v.addEventListener('loadedmetadata', () => {
      const d = Number.isFinite(v.duration) ? v.duration : 1
      v.currentTime = Math.min(0.1, d / 2)
    })
    v.addEventListener('seeked', () => {
      try {
        const w = v.videoWidth
        const h = v.videoHeight
        if (!w || !h) return finir(null)
        const echelle = Math.min(1, 640 / w)
        const c = document.createElement('canvas')
        c.width = Math.round(w * echelle)
        c.height = Math.round(h * echelle)
        c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
        finir(c.toDataURL('image/jpeg', 0.82))
      } catch {
        finir(null)
      }
    })
    v.addEventListener('error', () => finir(null))
    v.src = src
  })
}

/*
  Chrome / Opera ne laissent qu'UN téléchargement à la fois par adresse de vidéo :
  si la miniature télécharge encore la vidéo quand on l'ouvre, le lecteur attend.
  La miniature utilise donc sa propre adresse (« ?vignette »), et le lecteur n'attend plus.
*/
export function adresseVignette(src: string): string {
  if (!/^https?:/.test(src)) return src
  return `${src}${src.includes('?') ? '&' : '?'}vignette`
}

function vignette(src: string): Promise<string | null> {
  let p = enCours.get(src)
  if (!p) {
    p = capturer(adresseVignette(src)).then((r) => {
      memoire.set(src, r)
      enCours.delete(src)
      return r
    })
    enCours.set(src, p)
  }
  return p
}

export default function VignetteVideo({
  src,
  className = '',
  onPret,
}: {
  src: string
  className?: string
  /** Appelé quand une image est visible (ou que le chargement a échoué) : l'animation peut s'arrêter. */
  onPret?: () => void
}) {
  const [image, setImage] = useState<string | null | undefined>(() => memoire.get(src))

  useEffect(() => {
    if (memoire.has(src)) {
      setImage(memoire.get(src))
      return
    }
    let actif = true
    setImage(undefined)
    vignette(src).then((r) => actif && setImage(r))
    return () => {
      actif = false
    }
  }, [src])

  if (image) return <img src={image} alt="" decoding="async" onLoad={onPret} onError={onPret} className={className} />
  // En attendant la capture (ou si elle a échoué) : l'ancien lecteur, sans son.
  return (
    <video
      src={`${adresseVignette(src)}#t=0.1`}
      muted
      playsInline
      preload="metadata"
      onLoadedData={onPret}
      onError={onPret}
      className={className}
    />
  )
}
