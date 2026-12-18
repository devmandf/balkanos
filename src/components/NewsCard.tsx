import { motion } from 'motion/react'
import { useState } from 'react'
import type { Media } from '../types'
import { asset } from '../lib/outils'
import { suivreSouris } from './bits/spotlight'
import { IconeLecture, IconeMedias } from './Icones'
import Chargement from './Chargement'
import VignetteVideo from './VignetteVideo'

type Props = {
  media: Media
  /** Position dans la grille : sert à l'apparition en cascade (40 ms entre deux cartes). */
  index: number
  delaiBase?: number
  onOuvrir: (m: Media) => void
  /** Grille 4 × 3 fixe : à 1024–1279 px (3 colonnes), les cartes au-delà de la 9e sont cachées. */
  limiterA9?: boolean
}

export const TRANSITION_CARTE = { duration: 0.34, ease: [0.2, 0.7, 0.2, 1] as const }

export default function NewsCard({ media, index, delaiBase = 0, onOuvrir, limiterA9 = true }: Props) {
  const delay = delaiBase + index * 0.04
  const estVideo = media.type === 'video'
  // Adresse de la miniature déjà affichée : tant qu'elle ne correspond pas, l'animation de chargement tourne.
  const adresse = asset(estVideo ? (media.poster ?? media.src) : media.src)
  const [pretPour, setPretPour] = useState<string | null>(null)
  const pret = pretPour === adresse
  const marquerPret = () => setPretPour(adresse)

  return (
    <motion.button
      type="button"
      layoutId={`carte-${media.id}`}
      data-ouvre-media
      onClick={() => onOuvrir(media)}
      onPointerMove={suivreSouris}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        opacity: { delay, duration: 0.4 },
        y: { delay, duration: 0.4, ease: [0.2, 0.7, 0.2, 1] },
        layout: TRANSITION_CARTE,
      }}
      style={{ borderRadius: 12 }}
      className={`surface spotlight group/carte relative flex min-h-0 min-w-0 flex-col overflow-hidden text-left ${limiterA9 ? 'lg:max-xl:nth-[n+10]:hidden' : ''}`}
    >
      {/* Vignette */}
      {/* Vidéo : elle remplit tout le cadre, sans fond flou.
          Image : affichée EN ENTIER (jamais rognée) ; les bords vides sont remplis par une copie floue. */}
      <span className="relative block aspect-video w-full overflow-hidden bg-black fit:aspect-auto fit:min-h-0 fit:flex-1">
        {(estVideo ? [false] : [true, false]).map((fond) =>
          estVideo && !media.poster ? (
            <VignetteVideo
              key={String(fond)}
              src={asset(media.src)}
              onPret={fond ? undefined : marquerPret}
              className={
                fond
                  ? 'absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-xl'
                  : `absolute inset-0 h-full w-full ${estVideo ? 'object-cover' : 'object-contain'} transition-transform duration-500 ease-out group-hover/carte:scale-[1.06]`
              }
            />
          ) : (
            <img
              key={String(fond)}
              src={asset(estVideo ? media.poster! : media.src)}
              alt=""
              decoding="async"
              onLoad={fond ? undefined : marquerPret}
              onError={fond ? undefined : marquerPret}
              className={
                fond
                  ? 'absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-xl'
                  : `absolute inset-0 h-full w-full ${estVideo ? 'object-cover' : 'object-contain'} transition-transform duration-500 ease-out group-hover/carte:scale-[1.06]`
              }
            />
          ),
        )}

        <Chargement visible={!pret} />

        {/* Plusieurs médias : leur nombre, en haut à droite. */}
        {(media.galerie?.length ?? 0) > 0 && (
          <span className="absolute right-2 top-2 z-[2] flex h-6 items-center gap-1 rounded-full border border-white/15 bg-[rgba(10,10,12,0.6)] px-2 font-jura text-[11px] font-bold text-white backdrop-blur-sm">
            <IconeMedias taille={12} />
            {1 + media.galerie!.length}
          </span>
        )}

        {estVideo && (
          <span className="absolute bottom-2 left-2 z-[2] flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-[rgba(10,10,12,0.6)] text-white backdrop-blur-sm">
            <IconeLecture taille={13} className="ml-px" />
          </span>
        )}
      </span>

      {/* Barre de légende : titre sur une ligne, tronqué avec « … » */}
      <span className="flex h-8 w-full shrink-0 items-center border-t border-trait px-3">
        <span className="truncate text-[12.5px] font-medium text-texte/80 transition-[color,text-shadow] duration-300 group-hover/carte:lueur group-focus-visible/carte:lueur">
          {media.titre}
        </span>
      </span>
    </motion.button>
  )
}
