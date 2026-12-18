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

/** L'image dessinée est-elle (presque) toute noire ? (téléphone qui n'a pas vraiment décodé la vidéo) */
function estNoire(c: HTMLCanvasElement): boolean {
  const p = document.createElement('canvas')
  p.width = 24
  p.height = 24
  const ctx = p.getContext('2d')!
  ctx.drawImage(c, 0, 0, 24, 24)
  const d = ctx.getImageData(0, 0, 24, 24).data
  let somme = 0
  let max = 0
  for (let k = 0; k < d.length; k += 4) {
    const l = d[k] * 0.3 + d[k + 1] * 0.59 + d[k + 2] * 0.11
    somme += l
    if (l > max) max = l
  }
  return somme / (d.length / 4) < 4 && max < 16
}

function capturer(src: string): Promise<string | null> {
  return new Promise((resoudre) => {
    const v = document.createElement('video')
    v.crossOrigin = 'anonymous'
    v.muted = true
    v.playsInline = true
    v.preload = 'auto'
    // Sur téléphone, une vidéo hors de la page n'est parfois jamais « dessinée » (image noire) :
    // on la met dans la page, minuscule et invisible.
    Object.assign(v.style, { position: 'fixed', left: '-4px', top: '0', width: '2px', height: '2px', opacity: '0', pointerEvents: 'none' })
    document.body.appendChild(v)
    let fini = false
    let essai = 0
    const finir = (r: string | null) => {
      if (fini) return
      fini = true
      clearTimeout(minuterie)
      v.removeAttribute('src')
      v.load()
      v.remove()
      resoudre(r)
    }
    const minuterie = setTimeout(() => finir(null), 20000)
    // Moments essayés : un peu après le début (souvent noir à 0 s), puis plus loin.
    const moment = () => {
      const d = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 1
      return Math.min([0.6, 1.5, 3][essai] ?? 3, d * [0.15, 0.4, 0.7][essai])
    }
    v.addEventListener(
      'loadeddata',
      () => {
        v.currentTime = moment()
      },
      { once: true },
    )
    v.addEventListener('seeked', () => {
      // Petit délai : laisser le navigateur afficher l'image demandée avant de la copier.
      setTimeout(() => {
        try {
          const w = v.videoWidth
          const h = v.videoHeight
          if (!w || !h) return finir(null)
          const echelle = Math.min(1, 640 / w)
          const c = document.createElement('canvas')
          c.width = Math.round(w * echelle)
          c.height = Math.round(h * echelle)
          c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
          if (estNoire(c)) {
            essai++
            // Toujours noire après 3 essais : on abandonne (le lecteur vidéo de secours prend le relais).
            if (essai >= 3) return finir(null)
            v.currentTime = moment()
            return
          }
          finir(c.toDataURL('image/jpeg', 0.82))
        } catch {
          finir(null)
        }
      }, 80)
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
  // Capture en cours : rien (l'animation de chargement tourne), pour ne pas télécharger la vidéo deux fois.
  if (image === undefined) return <span className={`block bg-[#121216] ${className}`} />
  // La capture a échoué : l'ancien lecteur, sans son.
  return (
    <video
      src={`${adresseVignette(src)}#t=0.6`}
      muted
      playsInline
      preload="metadata"
      onLoadedData={onPret}
      onError={onPret}
      className={className}
    />
  )
}
