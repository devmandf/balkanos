import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as PE } from 'react'

/** Position de l'image dans le cadre : zoom (1 = l'image remplit juste le cadre) et glissement (0 → 1). */
/** Proportions des cadres : carte de la grille (16:9) et publicité (9:16). */
export const FORMAT_CARTE = 16 / 9
export const FORMAT_PUB = 9 / 16

export type Cadrage = { zoom: number; x: number; y: number }
export const CADRAGE_DEPART: Cadrage = { zoom: 1, x: 0.5, y: 0.5 }
const ZOOM_MAX = 4

type Props = {
  src: string
  /** Largeur / hauteur du cadre (16/9 pour une carte, 9/16 pour une publicité). */
  format: number
  cadrage: Cadrage
  onChange: (c: Cadrage) => void
  /** Bouton « Changer », posé sur la photo. */
  onChanger?: () => void
}

const borne = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** Calcule la zone de l'image (en pixels de l'image) visible dans le cadre. */
function zone(iw: number, ih: number, format: number, c: Cadrage) {
  // Cadre de référence : largeur 1, hauteur 1/format.
  const fw = 1
  const fh = 1 / format
  const s = Math.max(fw / iw, fh / ih) * c.zoom
  const dw = iw * s
  const dh = ih * s
  const ox = c.x * (fw - dw)
  const oy = c.y * (fh - dh)
  return { sx: -ox / s, sy: -oy / s, sw: fw / s, sh: fh / s }
}

/** Fabrique l'image recadrée (JPEG) telle qu'elle apparaît dans le cadre. */
export async function recadrer(src: string, format: number, c: Cadrage, nom: string): Promise<File> {
  const img = new Image()
  img.src = src
  await img.decode()
  const { sx, sy, sw, sh } = zone(img.naturalWidth, img.naturalHeight, format, c)
  const largeur = Math.round(Math.min(sw, format >= 1 ? 1920 : 1080))
  const hauteur = Math.round(largeur / format)
  const toile = document.createElement('canvas')
  toile.width = largeur
  toile.height = hauteur
  const ctx = toile.getContext('2d')!
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, largeur, hauteur)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, largeur, hauteur)
  const blob = await new Promise<Blob>((ok, ko) => toile.toBlob((b) => (b ? ok(b) : ko(new Error('Recadrage impossible.'))), 'image/jpeg', 0.9))
  return new File([blob], `${nom.replace(/\.[^.]+$/, '') || 'image'}.jpg`, { type: 'image/jpeg' })
}

/**
 * Guide de cadrage : l'image entière est visible, assombrie hors du cadre.
 * On la fait glisser avec le doigt ou la souris, et on zoome avec − / + (ou la molette, ou deux doigts).
 */
export default function Recadreur({ src, format, cadrage, onChange, onChanger }: Props) {
  const scene = useRef<HTMLDivElement>(null)
  const [taille, setTaille] = useState({ l: 0, h: 0 })
  const [img, setImg] = useState({ l: 0, h: 0 })
  const doigts = useRef(new Map<number, { x: number; y: number }>())
  const ecartDepart = useRef<{ ecart: number; zoom: number } | null>(null)

  useEffect(() => {
    const i = new Image()
    i.onload = () => setImg({ l: i.naturalWidth, h: i.naturalHeight })
    i.src = src
  }, [src])

  useLayoutEffect(() => {
    const el = scene.current
    if (!el) return
    const mesurer = () => setTaille({ l: el.clientWidth, h: el.clientHeight })
    mesurer()
    const o = new ResizeObserver(mesurer)
    o.observe(el)
    return () => o.disconnect()
  }, [])

  // Le cadre occupe 80 % de la scène, dans la bonne proportion.
  let fw = taille.l * 0.8
  let fh = fw / format
  if (fh > taille.h * 0.8) {
    fh = taille.h * 0.8
    fw = fh * format
  }
  const fx = (taille.l - fw) / 2
  const fy = (taille.h - fh) / 2
  const s = img.l ? Math.max(fw / img.l, fh / img.h) * cadrage.zoom : 0
  const dw = img.l * s
  const dh = img.h * s
  const left = fx + cadrage.x * (fw - dw)
  const top = fy + cadrage.y * (fh - dh)

  const deplacer = (dx: number, dy: number) => {
    // Un glissement de dx pixels change x de dx / (fw − dw) (fw − dw est négatif ou nul).
    const nx = fw - dw < 0 ? borne(cadrage.x + dx / (fw - dw), 0, 1) : 0.5
    const ny = fh - dh < 0 ? borne(cadrage.y + dy / (fh - dh), 0, 1) : 0.5
    onChange({ ...cadrage, x: nx, y: ny })
  }
  const zoomer = (z: number) => onChange({ ...cadrage, zoom: borne(z, 1, ZOOM_MAX) })

  const appui = (e: PE<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    doigts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (doigts.current.size === 2) {
      const [a, b] = [...doigts.current.values()]
      ecartDepart.current = { ecart: Math.hypot(a.x - b.x, a.y - b.y), zoom: cadrage.zoom }
    }
  }
  const glisse = (e: PE<HTMLDivElement>) => {
    const avant = doigts.current.get(e.pointerId)
    if (!avant) return
    doigts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (doigts.current.size === 2 && ecartDepart.current) {
      const [a, b] = [...doigts.current.values()]
      zoomer((ecartDepart.current.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / ecartDepart.current.ecart)
    } else if (doigts.current.size === 1) {
      deplacer(e.clientX - avant.x, e.clientY - avant.y)
    }
  }
  const lacher = (e: PE<HTMLDivElement>) => {
    doigts.current.delete(e.pointerId)
    if (doigts.current.size < 2) ecartDepart.current = null
  }
  // Molette : zoom (écouteur « non passif » pour que la page ne défile pas en même temps).
  const dernierZoom = useRef(zoomer)
  dernierZoom.current = zoomer
  const zoomActuel = useRef(cadrage.zoom)
  zoomActuel.current = cadrage.zoom
  useEffect(() => {
    const el = scene.current
    if (!el) return
    const molette = (e: globalThis.WheelEvent) => {
      e.preventDefault()
      dernierZoom.current(zoomActuel.current * (e.deltaY < 0 ? 1.1 : 1 / 1.1))
    }
    el.addEventListener('wheel', molette, { passive: false })
    return () => el.removeEventListener('wheel', molette)
  }, [])

  const bouton = 'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[20px] leading-none text-white/80 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-30'

  return (
    <div className="flex flex-col gap-1.5">
      <div
        ref={scene}
        onPointerDown={appui}
        onPointerMove={glisse}
        onPointerUp={lacher}
        onPointerCancel={lacher}
        className={`relative w-full cursor-grab touch-none select-none overflow-hidden rounded-2xl bg-black active:cursor-grabbing ${format >= 1 ? 'aspect-[16/9]' : 'h-[min(46dvh,420px)]'}`}
      >
        {s > 0 && (
          <img
            src={src}
            alt=""
            draggable={false}
            className="pointer-events-none absolute max-w-none"
            style={{ left, top, width: dw, height: dh }}
          />
        )}
        {/* Hors du cadre : assombri. Le cadre : ce qui sera vu. */}
        <span
          aria-hidden
          className="pointer-events-none absolute rounded-lg border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.68)]"
          style={{ left: fx, top: fy, width: fw, height: fh }}
        >
          <span className="absolute inset-y-0 left-1/3 w-px bg-white/25" />
          <span className="absolute inset-y-0 left-2/3 w-px bg-white/25" />
          <span className="absolute inset-x-0 top-1/3 h-px bg-white/25" />
          <span className="absolute inset-x-0 top-2/3 h-px bg-white/25" />
        </span>
      </div>

      <div className="flex items-center gap-2 px-1">
        <button type="button" aria-label="Dézoomer" onClick={() => zoomer(cadrage.zoom / 1.25)} disabled={cadrage.zoom <= 1} className={bouton}>
          −
        </button>
        <input
          type="range"
          aria-label="Zoom"
          min={1}
          max={ZOOM_MAX}
          step={0.01}
          value={cadrage.zoom}
          onChange={(e) => zoomer(Number(e.target.value))}
          className="curseur-rouge min-w-0 flex-1"
        />
        <button type="button" aria-label="Zoomer" onClick={() => zoomer(cadrage.zoom * 1.25)} disabled={cadrage.zoom >= ZOOM_MAX} className={bouton}>
          +
        </button>
      </div>

      {onChanger && (
        <button
          type="button"
          onClick={onChanger}
          className="h-8 self-center rounded-lg border border-rouge/45 bg-rouge/15 px-3.5 text-[14px] font-medium text-white transition-colors hover:bg-rouge/30"
        >
          Changer l’image
        </button>
      )}
    </div>
  )
}
