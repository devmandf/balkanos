import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { asset } from '../lib/outils'
import type { ElementMedia } from '../types'
import Chargement from './Chargement'
import { IconeFermer, IconeLecture, IconeMuet } from './Icones'

type Props = {
  titre: string
  medias: ElementMedia[]
  /** Média affiché en premier. */
  depart: number
  onFermer: () => void
  /** Bouton en plus, en haut à gauche (ex. « Télécharger » dans le compte). */
  bouton?: (i: number) => ReactNode
}

/**
 * Téléphone : les médias en plein écran, comme sur TikTok.
 * - Glisser à gauche / à droite : média suivant / précédent (l'image suit le doigt).
 * - Toucher la vidéo : pause / lecture. Toucher une image : masque / montre le titre.
 * - Glisser vers le bas : fermer. Pas de barre de boutons : juste ✕, les points et le titre.
 */
export default function PleinEcranMobile({ titre, medias, depart, onFermer, bouton }: Props) {
  const nombre = medias.length
  const [i, setI] = useState(() => Math.min(Math.max(depart, 0), Math.max(nombre - 1, 0)))
  const [dx, setDx] = useState(0)
  const [dy, setDy] = useState(0)
  const [glisse, setGlisse] = useState(false)
  const [enPause, setEnPause] = useState(false)
  const [sonBloque, setSonBloque] = useState(false)
  const [interfaceVisible, setInterfaceVisible] = useState(true)
  const [prets, setPrets] = useState<Record<number, boolean>>({})
  const videos = useRef(new Map<number, HTMLVideoElement>())
  const barre = useRef<HTMLDivElement>(null)
  const geste = useRef<{ x: number; y: number; t: number; axe: 'x' | 'y' | null; id: number } | null>(null)

  const marquerPret = (n: number) => setPrets((p) => (p[n] ? p : { ...p, [n]: true }))

  /** Lance la vidéo affichée ; si le navigateur refuse le son, on la lance sans le son. */
  const lancer = useCallback((v: HTMLVideoElement) => {
    v.play()
      .then(() => setEnPause(false))
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'NotAllowedError' && !v.muted) {
          v.muted = true
          setSonBloque(true)
          void v.play().then(() => setEnPause(false)).catch(() => setEnPause(true))
        } else setEnPause(true)
      })
  }, [])

  // Un seul média joue : celui affiché. Les autres sont arrêtés et remis au début.
  useEffect(() => {
    videos.current.forEach((v, n) => {
      if (n === i) return
      v.pause()
      v.currentTime = 0
    })
    const v = videos.current.get(i)
    if (v) lancer(v)
    else setEnPause(false)
    if (barre.current) barre.current.style.transform = 'scaleX(0)'
  }, [i, lancer])

  // Page bloquée derrière, Échap pour fermer.
  useEffect(() => {
    const avant = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    const touche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
      onFermer()
    }
    window.addEventListener('keydown', touche, true)
    return () => {
      document.documentElement.style.overflow = avant
      window.removeEventListener('keydown', touche, true)
    }
  }, [onFermer])

  const aller = (n: number) => setI(Math.min(Math.max(n, 0), nombre - 1))

  const toucher = () => {
    const v = videos.current.get(i)
    if (!v) return setInterfaceVisible((x) => !x)
    if (sonBloque) {
      // Premier toucher sur une vidéo lancée sans le son : on remet le son.
      v.muted = false
      setSonBloque(false)
      if (v.paused) lancer(v)
      return
    }
    if (v.paused || v.ended) lancer(v)
    else {
      v.pause()
      setEnPause(true)
    }
  }

  /* ------------------------------------------------------------ le doigt */

  const appui = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return
    geste.current = { x: e.clientX, y: e.clientY, t: performance.now(), axe: null, id: e.pointerId }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const bouge = (e: PointerEvent<HTMLDivElement>) => {
    const g = geste.current
    if (!g || g.id !== e.pointerId) return
    const mx = e.clientX - g.x
    const my = e.clientY - g.y
    if (!g.axe) {
      if (Math.hypot(mx, my) < 10) return
      g.axe = Math.abs(mx) > Math.abs(my) ? 'x' : 'y'
      setGlisse(true)
    }
    if (g.axe === 'x') {
      // Au premier ou au dernier média, ça résiste (effet élastique).
      const bord = (i === 0 && mx > 0) || (i === nombre - 1 && mx < 0)
      setDx(bord ? mx * 0.3 : mx)
    } else setDy(Math.max(0, my))
  }

  const lache = (e: PointerEvent<HTMLDivElement>) => {
    const g = geste.current
    geste.current = null
    if (!g || g.id !== e.pointerId) return
    const mx = e.clientX - g.x
    const my = e.clientY - g.y
    const temps = Math.max(1, performance.now() - g.t)
    setGlisse(false)
    setDx(0)
    setDy(0)
    if (!g.axe) {
      if (temps < 500) toucher()
      return
    }
    if (g.axe === 'x') {
      const largeur = window.innerWidth
      const vite = Math.abs(mx) / temps > 0.45
      if (Math.abs(mx) > largeur * 0.18 || (vite && Math.abs(mx) > 30)) aller(mx < 0 ? i + 1 : i - 1)
    } else if (my > 110 || (my > 50 && my / temps > 0.5)) onFermer()
  }

  const annule = () => {
    geste.current = null
    setGlisse(false)
    setDx(0)
    setDy(0)
  }

  /* --------------------------------------------------------------- rendu */

  const actif = medias[i]
  const videoActive = actif?.type === 'video'
  const fondu = Math.max(0.35, 1 - dy / 500)
  const transition = glisse ? 'none' : 'transform 320ms cubic-bezier(0.2, 0.7, 0.2, 1)'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={titre}
      className="fixed inset-0 z-[70] touch-none select-none overflow-hidden"
      style={{ background: `rgba(0,0,0,${fondu})` }}
      onPointerDown={appui}
      onPointerMove={bouge}
      onPointerUp={lache}
      onPointerCancel={annule}
    >
      {/* Les médias côte à côte ; la bande suit le doigt. */}
      <div
        className="flex h-full w-full"
        style={{
          transform: `translate3d(calc(${-i * 100}% + ${dx}px), ${dy}px, 0) scale(${1 - dy / 2500})`,
          transition,
        }}
      >
        {medias.map((m, n) => {
          const proche = Math.abs(n - i) <= 1
          return (
            <div key={n} className="relative flex h-full w-full shrink-0 items-center justify-center">
              {proche &&
                (m.type === 'video' ? (
                  <video
                    ref={(el) => {
                      if (el) videos.current.set(n, el)
                      else videos.current.delete(n)
                    }}
                    src={asset(m.url)}
                    playsInline
                    loop
                    preload={n === i ? 'auto' : 'metadata'}
                    onLoadedData={() => marquerPret(n)}
                    onError={() => marquerPret(n)}
                    onTimeUpdate={(e) => {
                      const v = e.currentTarget
                      if (n === i && barre.current && v.duration > 0) barre.current.style.transform = `scaleX(${v.currentTime / v.duration})`
                    }}
                    className="pointer-events-none h-full w-full object-contain"
                  />
                ) : (
                  <img
                    src={asset(m.url)}
                    alt=""
                    draggable={false}
                    onLoad={() => marquerPret(n)}
                    onError={() => marquerPret(n)}
                    className="pointer-events-none h-full w-full object-contain"
                  />
                ))}
              {proche && <Chargement visible={!prets[n]} fond={false} />}
            </div>
          )
        })}
      </div>

      {/* Vidéo en pause : grand ▶ au milieu (on touche n'importe où pour reprendre). */}
      {videoActive && enPause && prets[i] && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-black/40 text-white/90 backdrop-blur-sm">
            <IconeLecture taille={34} />
          </span>
        </div>
      )}

      {/* Haut : les points (où l'on est) et ✕. */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between bg-gradient-to-b from-black/55 to-transparent px-3 pb-8 pt-[max(12px,env(safe-area-inset-top))] transition-opacity duration-300 ${
          interfaceVisible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div className="pointer-events-auto min-w-10">{bouton?.(i)}</div>
        {nombre > 1 && (
          <div className="mt-4 flex items-center gap-1.5">
            {medias.map((_, n) => (
              <span key={n} className={`h-1.5 rounded-full transition-all duration-300 ${n === i ? 'w-5 bg-rouge' : 'w-1.5 bg-white/50'}`} />
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={onFermer}
          aria-label="Fermer"
          className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-md"
        >
          <IconeFermer taille={20} />
        </button>
      </div>

      {/* Bas : son coupé, titre, position et barre d'avancement de la vidéo. */}
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-4 pb-[max(14px,env(safe-area-inset-bottom))] pt-14 transition-opacity duration-300 ${
          interfaceVisible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {videoActive && sonBloque && (
          <span className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-black/50 px-3 py-1.5 text-[13px] font-medium text-white backdrop-blur-md">
            <IconeMuet taille={15} />
            Touchez la vidéo pour le son
          </span>
        )}
        <p className="line-clamp-2 text-[16px] font-semibold leading-snug text-white [overflow-wrap:anywhere] [text-shadow:0_1px_6px_rgba(0,0,0,0.6)]">{titre}</p>
        {nombre > 1 && (
          <p className="mt-1 font-jura text-[12px] text-white/70">
            {i + 1} / {nombre}
          </p>
        )}
      </div>
      {videoActive && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-white/15">
          <div ref={barre} className="h-full origin-left bg-rouge" style={{ transform: 'scaleX(0)' }} />
        </div>
      )}
    </div>
  )
}
