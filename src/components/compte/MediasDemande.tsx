import { useState } from 'react'
import type { Demande, ElementMedia } from '../../types'
import { IconeLecture, IconeMedias } from '../Icones'
import Visionneuse from '../Visionneuse'
import VignetteVideo from '../VignetteVideo'
import Chargement from '../Chargement'

/** Tous les médias d'une demande, dans l'ordre (1er = couverture). */
export const mediasDe = (d: Demande): ElementMedia[] => (d.urlMedia ? [{ url: d.urlMedia, type: d.typeMedia }, ...(d.galerie ?? [])] : [])

function Miniature({ m, className = '' }: { m: ElementMedia; className?: string }) {
  // Animation de chargement tant que la miniature n'est pas affichée.
  const [pretPour, setPretPour] = useState<string | null>(null)
  const pret = pretPour === m.url
  const marquerPret = () => setPretPour(m.url)
  return m.type === 'video' ? (
    <>
      <VignetteVideo src={m.url} onPret={marquerPret} className={`h-full w-full object-cover ${className}`} />
      <Chargement visible={!pret} petit />
      <span className="absolute inset-0 z-[2] flex items-center justify-center text-white/90">
        <IconeLecture taille={14} />
      </span>
    </>
  ) : (
    <>
      <img src={m.url} alt="" onLoad={marquerPret} onError={marquerPret} className={`h-full w-full object-cover ${className}`} />
      <Chargement visible={!pret} petit />
    </>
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
          <span className="absolute right-1.5 top-1.5 z-[2] flex h-5 items-center gap-1 rounded-full border border-white/15 bg-[rgba(10,10,12,0.65)] px-1.5 font-jura text-[10px] font-bold text-white backdrop-blur-sm">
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

      <Visionneuse titre={d.titre} medias={medias} depart={ouvert} onFermer={() => setOuvert(null)} telechargement />
    </div>
  )
}
