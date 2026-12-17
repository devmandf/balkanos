import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Demande, ElementMedia } from '../../types'
import Galerie from '../Galerie'
import { enregistrerFichier, slug } from '../../lib/outils'
import { IconeLecture, IconeMedias, IconeTelecharger } from '../Icones'
import MediaPlayer from '../MediaPlayer'

/** Tous les médias d'une demande, dans l'ordre (1er = couverture). */
export const mediasDe = (d: Demande): ElementMedia[] => (d.urlMedia ? [{ url: d.urlMedia, type: d.typeMedia }, ...(d.galerie ?? [])] : [])

function Miniature({ m, className = '' }: { m: ElementMedia; className?: string }) {
  return m.type === 'video' ? (
    <>
      <video src={`${m.url}#t=0.1`} muted playsInline preload="metadata" className={`h-full w-full object-cover ${className}`} />
      <span className="absolute inset-0 flex items-center justify-center text-white/90">
        <IconeLecture taille={14} />
      </span>
    </>
  ) : (
    <img src={m.url} alt="" className={`h-full w-full object-cover ${className}`} />
  )
}

/**
 * Les médias d'une demande dans les listes du compte.
 * - Membre : la couverture (avec le nombre de médias).
 * - Admin (`tous`) : la couverture en grand + une vignette par média.
 * Un clic ouvre la visionneuse en grand, où l'on fait défiler tous les médias.
 */
export default function MediasDemande({ d, tous = false }: { d: Demande; tous?: boolean }) {
  const medias = mediasDe(d)
  const [ouvert, setOuvert] = useState<number | null>(null)
  if (!medias.length) return <span className={`block shrink-0 rounded-lg fond-media ${tous ? 'h-28 w-full sm:w-44' : 'h-16 w-24'}`} />

  return (
    <div className={`flex shrink-0 flex-col gap-1.5 ${tous ? 'w-full sm:w-44' : ''}`}>
      <button
        type="button"
        onClick={() => setOuvert(0)}
        aria-label={`Voir ${medias.length > 1 ? `les ${medias.length} médias` : 'le média'} en grand`}
        title="Voir en grand"
        className={`group/mini relative block overflow-hidden rounded-lg fond-media shadow-[0_0_0_1px_rgba(255,255,255,0.08)] transition-shadow hover:shadow-[0_0_0_1px_rgba(255,255,255,0.35)] ${
          tous ? 'h-28 w-full' : 'h-16 w-24'
        }`}
      >
        <Miniature m={medias[0]} className="transition-transform duration-500 group-hover/mini:scale-105" />
        {medias.length > 1 && (
          <span className="absolute right-1.5 top-1.5 flex h-5 items-center gap-1 rounded-full border border-white/15 bg-[rgba(10,10,12,0.65)] px-1.5 font-jura text-[10px] font-bold text-white backdrop-blur-sm">
            <IconeMedias taille={11} />
            {medias.length}
          </span>
        )}
      </button>

      {/* Admin : chaque média, pour repérer d'un coup d'œil une image ajoutée. */}
      {tous && medias.length > 1 && (
        <div className="grid grid-cols-6 gap-1">
          {medias.map((m, i) => (
            <button
              key={m.url}
              type="button"
              onClick={() => setOuvert(i)}
              aria-label={`Voir le média ${i + 1} en grand`}
              className="relative aspect-square overflow-hidden rounded-md fond-media shadow-[0_0_0_1px_rgba(255,255,255,0.08)] transition-shadow hover:shadow-[0_0_0_1px_var(--color-rouge)]"
            >
              <Miniature m={m} />
            </button>
          ))}
        </div>
      )}

      <Visionneuse titre={d.titre} medias={medias} depart={ouvert} onFermer={() => setOuvert(null)} />
    </div>
  )
}

/** Télécharge le média affiché, en pleine qualité (tel qu'il est stocké sur le site). */
function BoutonTelecharger({ m, nom }: { m: ElementMedia; nom: string }) {
  const [etat, setEtat] = useState<'repos' | 'charge' | 'erreur'>('repos')
  const telecharger = async () => {
    setEtat('charge')
    try {
      const reponse = await fetch(m.url)
      if (!reponse.ok) throw new Error()
      const blob = await reponse.blob()
      const extension = blob.type.split('/')[1]?.replace('jpeg', 'jpg') || (m.type === 'video' ? 'mp4' : 'jpg')
      enregistrerFichier(blob, `${nom}.${extension}`)
      setEtat('repos')
    } catch {
      setEtat('erreur')
      setTimeout(() => setEtat('repos'), 2500)
    }
  }
  return (
    <button
      type="button"
      onClick={() => void telecharger()}
      disabled={etat === 'charge'}
      className="absolute left-3 top-3 z-10 flex h-10 items-center gap-1.5 rounded-full border border-white/12 bg-[rgba(10,10,12,0.6)] px-3.5 text-[13px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-[rgba(40,40,44,0.8)] disabled:opacity-70"
    >
      <IconeTelecharger taille={15} />
      {etat === 'charge' ? 'Téléchargement…' : etat === 'erreur' ? 'Échec, réessayez' : 'Télécharger'}
    </button>
  )
}

/** Les médias en grand, par-dessus la page : flèches, points, glisser, clavier ; Échap ou ✕ pour fermer. */
function Visionneuse({ titre, medias, depart, onFermer }: { titre: string; medias: ElementMedia[]; depart: number | null; onFermer: () => void }) {
  useEffect(() => {
    if (depart === null) return
    const avant = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    const touche = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onFermer()
    }
    window.addEventListener('keydown', touche)
    return () => {
      document.documentElement.style.overflow = avant
      window.removeEventListener('keydown', touche)
    }
  }, [depart, onFermer])

  return createPortal(
    <AnimatePresence>
      {depart !== null && (
        <motion.div
          key="visionneuse"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onFermer()
          }}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-8"
          role="dialog"
          aria-modal="true"
          aria-label={titre}
        >
          <motion.div
            initial={{ scale: 0.96, y: 10 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.96, y: 10 }}
            transition={{ duration: 0.25, ease: [0.2, 0.7, 0.2, 1] }}
            className="surface flex w-full max-w-5xl flex-col overflow-hidden rounded-2xl"
          >
            <Galerie
              nombre={medias.length}
              premier={depart}
              clavier={(i) => medias[i].type !== 'video'}
              rendu={(i) => (
                <div key={i} className="relative h-full w-full">
                  <MediaPlayer type={medias[i].type} src={medias[i].url} titre={titre} onFermer={onFermer} className="h-full w-full" />
                  <BoutonTelecharger m={medias[i]} nom={`balkanos-${slug(titre)}-${i + 1}`} />
                </div>
              )}
              className="aspect-video max-h-[78dvh] w-full"
            />
            <p className="truncate border-t border-trait px-4 py-2.5 text-[13px] font-semibold text-white">
              {titre}
              <span className="ml-2 font-jura text-[11px] font-normal text-gris">
                {medias.length} média{medias.length > 1 ? 's' : ''}
              </span>
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
