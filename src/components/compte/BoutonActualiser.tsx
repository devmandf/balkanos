import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'

type Etat = 'repos' | 'charge' | 'fait' | 'erreur'

/** Temps minimum de rotation, pour que l'on voie que quelque chose se passe. */
const ROTATION_MIN_MS = 700

/**
 * « Actualiser » : les flèches tournent pendant le chargement,
 * puis le bouton devient vert avec une coche « À jour » (ou rouge « Échec »).
 */
export default function BoutonActualiser({ onActualiser, className = '' }: { onActualiser: () => Promise<boolean>; className?: string }) {
  const [etat, setEtat] = useState<Etat>('repos')
  const retour = useRef<number | null>(null)

  useEffect(() => () => {
    if (retour.current !== null) window.clearTimeout(retour.current)
  }, [])

  const cliquer = async () => {
    if (etat === 'charge') return
    if (retour.current !== null) window.clearTimeout(retour.current)
    setEtat('charge')
    const [ok] = await Promise.all([onActualiser(), new Promise((r) => setTimeout(r, ROTATION_MIN_MS))])
    setEtat(ok ? 'fait' : 'erreur')
    retour.current = window.setTimeout(() => setEtat('repos'), 2000)
  }

  const couleurs =
    etat === 'fait'
      ? 'border-[#2ecc71]/70 text-[#4ee08a] shadow-[0_0_18px_-4px_rgba(46,204,113,0.7)]'
      : etat === 'erreur'
        ? 'border-rouge/70 text-[#ff6b72]'
        : 'border-transparent text-texte'

  return (
    <button
      type="button"
      onClick={() => void cliquer()}
      aria-busy={etat === 'charge'}
      className={`pilule relative flex h-9 min-w-[118px] items-center justify-center gap-1.5 overflow-hidden rounded-lg border px-3 text-xs font-semibold transition-[color,border-color,box-shadow] duration-300 hover:lueur ${couleurs} ${className}`}
    >
      {/* Petite vague verte au moment où c'est à jour. */}
      <AnimatePresence>
        {etat === 'fait' && (
          <motion.span
            key="vague"
            aria-hidden
            initial={{ scale: 0, opacity: 0.55 }}
            animate={{ scale: 2.6, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.7, ease: 'easeOut' }}
            className="pointer-events-none absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#2ecc71]"
          />
        )}
      </AnimatePresence>

      <span className="relative flex h-4 w-4 items-center justify-center">
        <AnimatePresence mode="wait" initial={false}>
          {etat === 'fait' ? (
            <motion.svg
              key="coche"
              viewBox="0 0 24 24"
              width="15"
              height="15"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.4, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 500, damping: 22 }}
            >
              <motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.35, delay: 0.05 }} />
            </motion.svg>
          ) : (
            <motion.svg
              key="fleches"
              viewBox="0 0 24 24"
              width="15"
              height="15"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
              initial={{ opacity: 0 }}
              animate={etat === 'charge' ? { opacity: 1, rotate: 360 } : { opacity: 1, rotate: 0 }}
              exit={{ opacity: 0 }}
              transition={etat === 'charge' ? { rotate: { duration: 0.7, ease: 'linear', repeat: Infinity }, opacity: { duration: 0.15 } } : { duration: 0.15 }}
            >
              <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" />
              <path d="M4 3v5h5" />
              <path d="M4 13a8 8 0 0 0 14.3 4.9L20 16" />
              <path d="M20 21v-5h-5" />
            </motion.svg>
          )}
        </AnimatePresence>
      </span>
      <span className="relative" aria-live="polite">
        {etat === 'charge' ? 'Actualisation…' : etat === 'fait' ? 'À jour' : etat === 'erreur' ? 'Échec' : 'Actualiser'}
      </span>
    </button>
  )
}
