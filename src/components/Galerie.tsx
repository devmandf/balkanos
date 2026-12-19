import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'

type Props = {
  nombre: number
  /** Affiche le média n° i. */
  rendu: (i: number) => ReactNode
  /** Les flèches du clavier changent de média (faux sur une vidéo : elles servent à avancer / reculer). */
  clavier?: (i: number) => boolean
  className?: string
  /** Média affiché en premier (0 = la couverture). */
  premier?: number
  /** Téléphone : bande au-dessus du média (les points y sont, et le parent y met le ✕) : rien ne recouvre l'image. */
  bande?: boolean
  /** Classes du bloc « bande + média » (ex. pour qu'il remplisse la hauteur disponible). */
  bandeClassName?: string
}

const fleche =
  // Sur téléphone, pas de flèches : on glisse du doigt.
  'absolute top-1/2 z-10 hidden md:flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/12 bg-[rgba(10,10,12,0.6)] text-white backdrop-blur-md transition-colors duration-200 hover:bg-[rgba(40,40,44,0.8)]'

/**
 * Faire défiler les médias d'une publication : flèches ‹ ›, glisser du doigt, flèches du clavier.
 * Les points en haut montrent où l'on est (le point rouge = le média affiché).
 */
export default function Galerie({ nombre, rendu, clavier = () => true, className = '', premier = 0, bande = false, bandeClassName = 'shrink-0' }: Props) {
  const [[i, sens], setPosition] = useState<[number, number]>([Math.min(Math.max(premier, 0), Math.max(nombre - 1, 0)), 0])
  const depart = useRef<{ x: number; y: number } | null>(null)
  const racine = useRef<HTMLDivElement>(null)
  // Après un glissé du doigt, on n'ouvre pas l'image en grand.
  const aGlisse = useRef(false)

  const aller = (n: number) => {
    if (nombre < 2) return
    const suivant = (n + nombre) % nombre
    setPosition([suivant, n > i ? 1 : -1])
  }

  const dernier = useRef({ aller, i, clavier })
  dernier.current = { aller, i, clavier }

  useEffect(() => {
    if (nombre < 2) return
    const touche = (e: KeyboardEvent) => {
      const cible = e.target instanceof HTMLElement ? e.target : null
      if (cible && (['INPUT', 'TEXTAREA', 'SELECT'].includes(cible.tagName) || cible.isContentEditable)) return
      const { aller: va, i: ici, clavier: permis } = dernier.current
      if (!permis(ici)) return
      // Une fenêtre est ouverte par-dessus (ex. la visionneuse) : c'est elle qui reçoit les flèches.
      const fenetres = document.querySelectorAll('[aria-modal="true"]')
      const dessus = fenetres[fenetres.length - 1]
      if (dessus && racine.current && !dessus.contains(racine.current)) return
      if (e.key === 'ArrowLeft') va(ici - 1)
      else if (e.key === 'ArrowRight') va(ici + 1)
    }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [nombre])

  /** Avec `bande` : une bande (h-14) au-dessus du média, qui reçoit `dessus` (les points). */
  const avecBande = (dessus: ReactNode, media: ReactNode) =>
    bande ? (
      <div className={`relative flex flex-col ${bandeClassName}`}>
        <div className="flex h-14 shrink-0 items-center justify-center">{dessus}</div>
        {media}
      </div>
    ) : (
      media
    )

  if (nombre < 2) return avecBande(null, <div className={`relative overflow-hidden fond-media ${className}`}>{rendu(0)}</div>)

  // Glisser du doigt (pas sur les commandes de la vidéo).
  const appui = (e: PointerEvent<HTMLDivElement>) => {
    // Nouveau contact du doigt : on oublie le glissé d'avant (sur téléphone, un glissé n'est suivi d'aucun « clic »,
    // sans ça le toucher suivant serait avalé et il faudrait toucher deux fois).
    aGlisse.current = false
    const cible = e.target as HTMLElement
    depart.current = cible.closest('[role=slider],input,button') ? null : { x: e.clientX, y: e.clientY }
  }
  const lacher = (e: PointerEvent<HTMLDivElement>) => {
    const d = depart.current
    depart.current = null
    if (!d) return
    const dx = e.clientX - d.x
    aGlisse.current = Math.abs(dx) > 10
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - d.y) * 1.5) aller(dx < 0 ? i + 1 : i - 1)
  }

  // Où l'on est : un point par média, le rouge = celui affiché.
  const pastille = (
    <div className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-[rgba(10,10,12,0.55)] px-2.5 py-1.5 backdrop-blur-md">
      {Array.from({ length: nombre }, (_, n) => (
        <button
          key={n}
          type="button"
          onClick={() => aller(n)}
          aria-label={`Média ${n + 1} sur ${nombre}`}
          aria-current={n === i || undefined}
          className={`h-1.5 rounded-full transition-all duration-300 ${n === i ? 'w-5 bg-rouge' : 'w-1.5 bg-white/45 hover:bg-white/80'}`}
        />
      ))}
    </div>
  )
  const points = (
    <div className="pointer-events-none absolute inset-x-0 top-4 z-10 flex justify-center">{pastille}</div>
  )

  return avecBande(
    pastille,
    <div
      ref={racine}
      onPointerDown={appui}
      onPointerUp={lacher}
      onPointerCancel={() => (depart.current = null)}
      onClickCapture={(e) => {
        if (!aGlisse.current) return
        aGlisse.current = false
        e.stopPropagation()
      }}
      // touch-pan-y : le navigateur garde le défilement vertical, nous gardons le glissé horizontal.
      className={`relative touch-pan-y overflow-hidden fond-media ${className}`}
    >
      <AnimatePresence initial={false} custom={sens} mode="popLayout">
        <motion.div
          key={i}
          custom={sens}
          variants={{
            entree: (s: number) => ({ x: s >= 0 ? '100%' : '-100%', opacity: 0.4 }),
            centre: { x: 0, opacity: 1 },
            sortie: (s: number) => ({ x: s >= 0 ? '-100%' : '100%', opacity: 0.4 }),
          }}
          initial="entree"
          animate="centre"
          exit="sortie"
          transition={{ duration: 0.32, ease: [0.2, 0.7, 0.2, 1] }}
          className="absolute inset-0 flex"
        >
          {rendu(i)}
        </motion.div>
      </AnimatePresence>

      <button type="button" onClick={() => aller(i - 1)} aria-label="Média précédent" className={`${fleche} left-3`}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m15 18-6-6 6-6" />
        </svg>
      </button>
      <button type="button" onClick={() => aller(i + 1)} aria-label="Média suivant" className={`${fleche} right-3`}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m9 18 6-6-6-6" />
        </svg>
      </button>

      {!bande && points}
    </div>,
  )
}
