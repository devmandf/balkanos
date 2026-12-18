import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { asset, duree } from '../lib/outils'
import type { ElementMedia } from '../types'
import Chargement from './Chargement'
import VignetteVideo from './VignetteVideo'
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

type Zoom = { s: number; x: number; y: number }
const SANS_ZOOM: Zoom = { s: 1, x: 0, y: 0 }
const ZOOM_MAX = 5

/**
 * Téléphone : les médias en plein écran, comme sur TikTok.
 * - Glisser à gauche / à droite : média suivant / précédent (le média suit le doigt).
 * - Toucher la vidéo : pause / lecture ; la barre du bas fait avancer / reculer.
 * - Image : pincer pour zoomer / dézoomer, double-toucher pour zoomer ; zoomée, on la déplace au doigt.
 * - Vidéo : pincer pour zoomer / dézoomer (pas de double-toucher : un toucher = pause tout de suite).
 * - Glisser vers le bas : fermer. Juste ✕, les points (où l'on est) et le titre.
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
  const [temps, setTemps] = useState(0)
  const [total, setTotal] = useState(0)
  const [zoom, setZoom] = useState<Zoom>(SANS_ZOOM)
  const [zoomAnime, setZoomAnime] = useState(false)
  const videos = useRef(new Map<number, HTMLVideoElement>())
  const piste = useRef<HTMLDivElement>(null)
  const vignettes = useRef(new Map<number, HTMLButtonElement>())
  // Hauteur du bandeau du bas (titre, barre, aperçus) : une vidéo s'arrête juste au-dessus.
  const bas = useRef<HTMLDivElement>(null)
  const [hauteurBas, setHauteurBas] = useState(0)
  useEffect(() => {
    const el = bas.current
    if (!el) return
    // On retire le dégradé du haut du bandeau (pt-14 = 56 px), qui n'a pas de contenu.
    const mesurer = () => setHauteurBas(Math.max(0, el.offsetHeight - 56))
    mesurer()
    const ro = new ResizeObserver(mesurer)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const geste = useRef<{ x: number; y: number; t: number; axe: 'x' | 'y' | 'deplace' | null; id: number; zoom: Zoom } | null>(null)
  // Doigts posés sur l'écran (pour le pincer).
  const doigts = useRef(new Map<number, { x: number; y: number }>())
  const pince = useRef<{ d: number; mx: number; my: number; zoom: Zoom } | null>(null)
  const dernierToucher = useRef({ t: 0, x: 0, y: 0 })
  const zoomActuel = useRef(zoom)
  zoomActuel.current = zoom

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

  // Un seul média joue : celui affiché. Les autres sont arrêtés et remis au début. Le zoom repart de zéro.
  useEffect(() => {
    videos.current.forEach((v, n) => {
      if (n === i) return
      v.pause()
      v.currentTime = 0
    })
    const v = videos.current.get(i)
    if (v) lancer(v)
    else setEnPause(false)
    setTemps(v?.currentTime ?? 0)
    setTotal(v && Number.isFinite(v.duration) ? v.duration : 0)
    setZoom(SANS_ZOOM)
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

  // La vignette du média affiché reste visible dans la bande du bas.
  // On fait défiler la bande seule (scrollIntoView ferait aussi glisser tout l'écran, qui se décalerait).
  useEffect(() => {
    const v = vignettes.current.get(i)
    const bande = v?.parentElement
    if (!v || !bande) return
    bande.scrollTo({ left: v.offsetLeft - (bande.clientWidth - v.offsetWidth) / 2, behavior: 'smooth' })
  }, [i])

  /* ------------------------------------------------------------------ zoom */

  /** Zone où s'affiche le média : tout l'écran pour une image, au-dessus du titre pour une vidéo. */
  const zone = () => {
    const h = window.innerHeight - (medias[i]?.type === 'video' ? hauteurBas : 0)
    return { w: window.innerWidth, h }
  }

  /** Garde le média zoomé dans sa zone (on ne peut pas le faire sortir). */
  const borner = (z: Zoom): Zoom => {
    const s = Math.min(Math.max(z.s, 1), ZOOM_MAX)
    const { w, h } = zone()
    const mx = ((s - 1) * w) / 2
    const my = ((s - 1) * h) / 2
    return { s, x: Math.min(Math.max(z.x, -mx), mx), y: Math.min(Math.max(z.y, -my), my) }
  }

  /** Zoom autour d'un point de l'écran (px, py) : ce point reste sous le doigt. */
  const zoomAutour = (depart: Zoom, s: number, px: number, py: number, qx = px, qy = py): Zoom => {
    const { w, h } = zone()
    const cx = w / 2
    const cy = h / 2
    // Point de l'image (sans zoom) qui était sous (px, py)…
    const ix = (px - cx - depart.x) / depart.s
    const iy = (py - cy - depart.y) / depart.s
    // … placé sous (qx, qy) avec le nouveau zoom.
    return borner({ s, x: qx - cx - ix * s, y: qy - cy - iy * s })
  }

  const imageActive = medias[i]?.type === 'image'
  const zoome = zoom.s > 1.01
  // Image zoomée : on cache l'interface pour mieux voir. Vidéo zoomée : on la garde (contrôle de la lecture).
  const cacheParZoom = zoome && imageActive

  /* --------------------------------------------------------------- toucher */

  const toucher = (x: number, y: number) => {
    const v = videos.current.get(i)
    if (!v) {
      // Image : double-toucher = zoom ×2,5 à cet endroit (ou retour à la normale).
      const maintenant = performance.now()
      const avant = dernierToucher.current
      if (maintenant - avant.t < 300 && Math.hypot(x - avant.x, y - avant.y) < 30) {
        dernierToucher.current = { t: 0, x: 0, y: 0 }
        setZoomAnime(true)
        setZoom(zoome ? SANS_ZOOM : zoomAutour(SANS_ZOOM, 2.5, x, y))
        return
      }
      dernierToucher.current = { t: maintenant, x, y }
      if (!zoome) setInterfaceVisible((vu) => !vu)
      return
    }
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

  /* ------------------------------------------------------------- le doigt */

  const appui = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button,[data-barre]')) return
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* doigt déjà relâché : rien à suivre */
    }
    doigts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (doigts.current.size === 2) {
      // Deux doigts (image ou vidéo) : on pince (on oublie le glissé commencé).
      const [a, b] = [...doigts.current.values()]
      pince.current = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, zoom: zoomActuel.current }
      geste.current = null
      setGlisse(false)
      setZoomAnime(false)
      setDx(0)
      setDy(0)
      return
    }
    if (doigts.current.size > 1) return
    geste.current = { x: e.clientX, y: e.clientY, t: performance.now(), axe: null, id: e.pointerId, zoom: zoomActuel.current }
  }

  const bouge = (e: PointerEvent<HTMLDivElement>) => {
    if (!doigts.current.has(e.pointerId)) return
    doigts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })

    const p = pince.current
    if (p && doigts.current.size >= 2) {
      const [a, b] = [...doigts.current.values()]
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1
      const s = Math.min(Math.max((p.zoom.s * d) / p.d, 0.8), ZOOM_MAX)
      const z = zoomAutour(p.zoom, s, p.mx, p.my, (a.x + b.x) / 2, (a.y + b.y) / 2)
      setZoom({ ...z, s })
      return
    }

    const g = geste.current
    if (!g || g.id !== e.pointerId) return
    const mx = e.clientX - g.x
    const my = e.clientY - g.y
    if (!g.axe) {
      if (Math.hypot(mx, my) < 10) return
      // Image zoomée : un doigt déplace l'image au lieu de changer de média.
      g.axe = g.zoom.s > 1.01 ? 'deplace' : Math.abs(mx) > Math.abs(my) ? 'x' : 'y'
      setGlisse(true)
      setZoomAnime(false)
    }
    if (g.axe === 'deplace') setZoom(borner({ s: g.zoom.s, x: g.zoom.x + mx, y: g.zoom.y + my }))
    else if (g.axe === 'x') {
      // Au premier ou au dernier média, ça résiste (effet élastique).
      const bord = (i === 0 && mx > 0) || (i === nombre - 1 && mx < 0)
      setDx(bord ? mx * 0.3 : mx)
    } else setDy(Math.max(0, my))
  }

  const lache = (e: PointerEvent<HTMLDivElement>) => {
    doigts.current.delete(e.pointerId)
    if (pince.current) {
      if (doigts.current.size < 2) {
        pince.current = null
        // Fin du pincer : en dessous de la taille normale, on revient à la normale.
        setZoomAnime(true)
        setZoom((z) => (z.s < 1.05 ? SANS_ZOOM : borner(z)))
      }
      return
    }
    const g = geste.current
    geste.current = null
    if (!g || g.id !== e.pointerId) return
    const mx = e.clientX - g.x
    const my = e.clientY - g.y
    const tempsGeste = Math.max(1, performance.now() - g.t)
    setGlisse(false)
    setDx(0)
    setDy(0)
    if (!g.axe) {
      if (tempsGeste < 500) toucher(e.clientX, e.clientY)
      return
    }
    if (g.axe === 'x') {
      const largeur = window.innerWidth
      const vite = Math.abs(mx) / tempsGeste > 0.45
      if (Math.abs(mx) > largeur * 0.18 || (vite && Math.abs(mx) > 30)) aller(mx < 0 ? i + 1 : i - 1)
    } else if (g.axe === 'y' && (my > 110 || (my > 50 && my / tempsGeste > 0.5))) onFermer()
  }

  const annule = (e: PointerEvent<HTMLDivElement>) => {
    doigts.current.delete(e.pointerId)
    if (doigts.current.size < 2) pince.current = null
    geste.current = null
    setGlisse(false)
    setDx(0)
    setDy(0)
  }

  /* ------------------------------------------- barre d'avancement (vidéo) */

  const chercher = (x: number) => {
    const v = videos.current.get(i)
    const p = piste.current
    if (!v || !p || !Number.isFinite(v.duration)) return
    const r = p.getBoundingClientRect()
    const part = Math.min(Math.max((x - r.left) / r.width, 0), 1)
    v.currentTime = part * v.duration
    setTemps(v.currentTime)
  }

  /* --------------------------------------------------------------- rendu */

  const actif = medias[i]
  const videoActive = actif?.type === 'video'
  const fondu = Math.max(0.35, 1 - dy / 500)
  const transition = glisse ? 'none' : 'transform 320ms cubic-bezier(0.2, 0.7, 0.2, 1)'
  const avance = total > 0 ? Math.min(temps / total, 1) : 0

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={titre}
      className="fixed inset-0 z-[70] touch-none select-none verrou"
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
            <div
              key={n}
              className="relative flex h-full w-full shrink-0 items-center justify-center verrou"
              // Vidéo : elle s'affiche en entier entre le haut de l'écran et le titre (rien ne la cache).
              style={m.type === 'video' ? { paddingBottom: hauteurBas, transition: 'padding 250ms ease' } : undefined}
            >
              {proche &&
                (m.type === 'video' ? (
                  // Le cadre coupe la vidéo zoomée au-dessus du titre.
                  <div className="relative h-full w-full verrou">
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
                      onLoadedMetadata={(e) => n === i && setTotal(e.currentTarget.duration)}
                      onDurationChange={(e) => n === i && Number.isFinite(e.currentTarget.duration) && setTotal(e.currentTarget.duration)}
                      onTimeUpdate={(e) => n === i && setTemps(e.currentTarget.currentTime)}
                      style={
                        n === i
                          ? {
                              transform: `translate3d(${zoom.x}px, ${zoom.y}px, 0) scale(${zoom.s})`,
                              transition: zoomAnime ? 'transform 260ms cubic-bezier(0.2, 0.7, 0.2, 1)' : 'none',
                            }
                          : undefined
                      }
                      className="pointer-events-none h-full w-full object-contain will-change-transform"
                    />
                  </div>
                ) : (
                  <img
                    src={asset(m.url)}
                    alt=""
                    draggable={false}
                    onLoad={() => marquerPret(n)}
                    onError={() => marquerPret(n)}
                    style={
                      n === i
                        ? {
                            transform: `translate3d(${zoom.x}px, ${zoom.y}px, 0) scale(${zoom.s})`,
                            transition: zoomAnime ? 'transform 260ms cubic-bezier(0.2, 0.7, 0.2, 1)' : 'none',
                          }
                        : undefined
                    }
                    className="pointer-events-none h-full w-full object-contain will-change-transform"
                  />
                ))}
              {proche && <Chargement visible={!prets[n]} fond={false} />}
            </div>
          )
        })}
      </div>

      {/* Vidéo en pause : grand ▶ au milieu (on touche n'importe où pour reprendre). */}
      {videoActive && enPause && prets[i] && (
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-center" style={{ bottom: hauteurBas }}>
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-black/40 text-white/90 backdrop-blur-sm">
            <IconeLecture taille={34} />
          </span>
        </div>
      )}

      {/* Haut : les points (où l'on est) et ✕. */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between bg-gradient-to-b from-black/55 to-transparent px-3 pb-8 pt-[max(12px,env(safe-area-inset-top))] transition-opacity duration-300 ${
          interfaceVisible && !cacheParZoom ? 'opacity-100' : 'opacity-0'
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

      {/* Bas : son coupé, titre, pour une vidéo la barre pour avancer / reculer, puis l'aperçu des médias. */}
      <div
        ref={bas}
        className={`pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-4 pb-[max(10px,env(safe-area-inset-bottom))] pt-14 transition-opacity duration-300 ${
          interfaceVisible && !cacheParZoom ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {videoActive && sonBloque && (
          <span className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-black/50 px-3 py-1.5 text-[13px] font-medium text-white backdrop-blur-md">
            <IconeMuet taille={15} />
            Touchez la vidéo pour le son
          </span>
        )}
        <p className="line-clamp-2 text-[16px] font-semibold leading-snug text-white [overflow-wrap:anywhere] [text-shadow:0_1px_6px_rgba(0,0,0,0.6)]">{titre}</p>

        {videoActive && (
          <div className="pointer-events-auto mt-1">
            {/* Grande zone à toucher (44 px de haut) : facile d'attraper le rond. */}
            <div
              data-barre
              role="slider"
              aria-label="Avancer ou reculer la vidéo"
              aria-valuemin={0}
              aria-valuemax={Math.round(total)}
              aria-valuenow={Math.round(temps)}
              className="relative flex h-11 touch-none items-center"
              onPointerDown={(e) => {
                e.stopPropagation()
                e.currentTarget.setPointerCapture(e.pointerId)
                chercher(e.clientX)
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) chercher(e.clientX)
              }}
            >
              <div ref={piste} className="relative h-1 w-full rounded-full bg-white/25">
                <div className="absolute inset-y-0 left-0 rounded-full bg-rouge" style={{ width: `${avance * 100}%` }} />
                <div
                  className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-rouge bg-white shadow-[0_0_8px_rgba(0,0,0,0.5)]"
                  style={{ left: `${avance * 100}%` }}
                />
              </div>
            </div>
            <p className="-mt-1.5 flex justify-between font-jura text-[11px] tabular-nums text-white/70">
              <span>{duree(temps)}</span>
              <span>{duree(total)}</span>
            </p>
          </div>
        )}

        {/* Aperçu de tous les médias : on touche une vignette pour y aller. */}
        {nombre > 1 && (
          <div
            data-barre
            className={`relative -mx-4 mt-2 flex touch-pan-x gap-1.5 overflow-x-auto px-4 pb-0.5 pt-1 [scrollbar-width:none] ${
              interfaceVisible && !cacheParZoom ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          >
            {medias.map((m, n) => (
              <button
                key={n}
                ref={(el) => {
                  if (el) vignettes.current.set(n, el)
                  else vignettes.current.delete(n)
                }}
                type="button"
                onClick={() => aller(n)}
                aria-label={`Média ${n + 1} sur ${nombre}`}
                aria-current={n === i || undefined}
                className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-black transition-[opacity,box-shadow] duration-200 ${
                  n === i ? 'opacity-100 shadow-[0_0_0_2px_var(--color-rouge)]' : 'opacity-55 shadow-[0_0_0_1px_rgba(255,255,255,0.15)]'
                }`}
              >
                {m.type === 'video' ? (
                  <>
                    <VignetteVideo src={asset(m.url)} className="pointer-events-none h-full w-full object-cover" />
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-white/90 [filter:drop-shadow(0_0_3px_#000)]">
                      <IconeLecture taille={14} />
                    </span>
                  </>
                ) : (
                  <img src={asset(m.url)} alt="" draggable={false} loading="lazy" className="pointer-events-none h-full w-full object-cover" />
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
