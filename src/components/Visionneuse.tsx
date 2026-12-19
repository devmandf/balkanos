import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { enregistrerFichier, slug } from '../lib/outils'
import type { ElementMedia } from '../types'
import Galerie from './Galerie'
import { IconeFermer, IconeTelecharger } from './Icones'
import MediaPlayer from './MediaPlayer'
import PleinEcranMobile from './PleinEcranMobile'
import { useTelephone } from '../lib/telephone'
import { useRetour } from '../lib/retour'

/** Télécharge le média affiché, en pleine qualité (tel qu'il est stocké sur le site). */
function BoutonTelecharger({ m, nom, mobile = false }: { m: ElementMedia; nom: string; mobile?: boolean }) {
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
      className={`${mobile ? '' : 'absolute left-3 top-3 z-10 '}flex h-10 items-center gap-1.5 rounded-full border border-white/12 bg-[rgba(10,10,12,0.6)] px-3.5 text-[13px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-[rgba(40,40,44,0.8)] disabled:opacity-70`}
    >
      <IconeTelecharger taille={15} />
      {etat === 'charge' ? 'Téléchargement…' : etat === 'erreur' ? 'Échec, réessayez' : 'Télécharger'}
    </button>
  )
}

/**
 * Les médias en grand, par-dessus la page : flèches, points, glisser, clavier ; Échap ou ✕ pour fermer.
 * Règle du site : cliquer sur une image l'ouvre ici.
 * `telechargement` : bouton « Télécharger » (pages du compte uniquement).
 */
export default function Visionneuse({
  titre,
  medias,
  depart,
  onFermer,
  telechargement = false,
}: {
  titre: string
  medias: ElementMedia[]
  depart: number | null
  onFermer: () => void
  telechargement?: boolean
}) {
  const telephone = useTelephone()
  // Bouton Retour du téléphone : ferme l'image / la vidéo en grand.
  useRetour(depart !== null, onFermer)
  useEffect(() => {
    if (depart === null || telephone) return
    const avant = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    // Échap ferme seulement la visionneuse (pas la publication ouverte derrière).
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
  }, [depart, onFermer, telephone])

  // Téléphone : plein écran au doigt, comme sur TikTok.
  if (telephone) {
    return createPortal(
      <AnimatePresence>
        {depart !== null && (
          <motion.div key="plein-ecran" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
            <PleinEcranMobile
              titre={titre}
              medias={medias}
              depart={depart}
              onFermer={onFermer}
              bouton={telechargement ? (i) => <BoutonTelecharger m={medias[i]} nom={`balkanos-${slug(titre)}-${i + 1}`} mobile /> : undefined}
            />
          </motion.div>
        )}
      </AnimatePresence>,
      document.body,
    )
  }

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
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label={titre}
        >
          <motion.div
            initial={{ scale: 0.96, y: 10 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.96, y: 10 }}
            transition={{ duration: 0.25, ease: [0.2, 0.7, 0.2, 1] }}
            // Fond uni (pas de dégradé) : la bande du haut et celle du titre ont exactement la même couleur.
            className="surface flex h-full w-full flex-col overflow-hidden rounded-2xl [background:var(--color-surface-haut)]"
          >
            {/* Bande du haut : points (au centre) et ✕ (à droite), au-dessus du média : rien ne recouvre l'image. */}
            {/* La visionneuse occupe toute la fenêtre (petite marge) ; le média prend toute la hauteur restante. */}
            <div className="relative flex min-h-0 flex-1 flex-col">
            <Galerie
              bande
              bandeClassName="min-h-0 flex-1"
              nombre={medias.length}
              premier={depart}
              clavier={(i) => medias[i].type !== 'video'}
              rendu={(i) => (
                <div key={i} className="relative h-full w-full">
                  <MediaPlayer type={medias[i].type} src={medias[i].url} titre={titre} onFermer={onFermer} boutonFermer={false} className="h-full w-full" />
                  {telechargement && <BoutonTelecharger m={medias[i]} nom={`balkanos-${slug(titre)}-${i + 1}`} />}
                </div>
              )}
              className="min-h-0 w-full flex-1"
            />
              <button
                type="button"
                onClick={onFermer}
                aria-label="Fermer"
                className="absolute right-2.5 top-2 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-white/12 bg-white/[0.06] text-white transition-colors hover:bg-white/[0.14]"
              >
                <IconeFermer taille={20} />
              </button>
            </div>
            <p className="truncate border-t border-trait px-4 py-2.5 text-[13px] font-semibold text-white">{titre}</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
