import { motion } from 'motion/react'
import { useState } from 'react'
import { datePublication } from '../lib/outils'
import type { Media } from '../types'
import Commentaires from './Commentaires'
import Galerie from './Galerie'
import MediaPlayer from './MediaPlayer'
import { TRANSITION_CARTE } from './NewsCard'
import Visionneuse from './Visionneuse'

/** Carte agrandie dans la zone centrale : média + titre + description + commentaires. */
export default function MediaDetail({ media, onFermer }: { media: Media; onFermer: () => void }) {
  const elements = [{ type: media.type, src: media.src }, ...(media.galerie ?? [])]
  // Règle du site : cliquer sur une image l'ouvre en grand.
  const [enGrand, setEnGrand] = useState<number | null>(null)

  return (
    <motion.div
      layoutId={`carte-${media.id}`}
      transition={{ layout: TRANSITION_CARTE }}
      style={{ borderRadius: 12 }}
      role="dialog"
      aria-modal="true"
      aria-label={media.titre}
      className="surface fixed inset-0 z-50 overflow-hidden fit:absolute fit:z-20"
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.14, duration: 0.25 }}
        className="flex h-full w-full flex-col lg:flex-row"
      >
        {/* Couverture + autres médias : on les fait défiler. */}
        <Galerie
          nombre={elements.length}
          clavier={(i) => elements[i].type !== 'video'}
          rendu={(i) => (
            <MediaPlayer
              key={i}
              type={elements[i].type}
              src={elements[i].src}
              poster={i === 0 ? media.poster : undefined}
              titre={media.titre}
              onFermer={onFermer}
              onAgrandir={elements[i].type === 'image' ? () => setEnGrand(i) : undefined}
              className="h-full w-full"
            />
          )}
          className="aspect-video max-h-[42dvh] w-full shrink-0 lg:aspect-auto lg:h-full lg:max-h-none lg:w-auto lg:min-w-0 lg:flex-1"
        />

        <div className="flex min-h-0 flex-1 flex-col border-t border-trait lg:w-[40%] lg:flex-none xl:w-[38%] lg:border-l lg:border-t-0">
          {/* Titre et description */}
          <div className="defile max-h-[45%] shrink-0 border-b border-trait px-5 py-4 xl:px-6 xl:py-5">
            <h2 className="text-[clamp(16px,1.35vw,21px)] font-semibold leading-snug text-white [overflow-wrap:anywhere]">{media.titre}</h2>
            {media.texte && <p className="mt-2 text-[13px] leading-relaxed text-texte/75 [overflow-wrap:anywhere]">{media.texte}</p>}
            <p className="mt-2.5 font-jura text-[12px] text-gris">{datePublication(media.date)}</p>
          </div>

          <Commentaires mediaId={media.id} />
        </div>
      </motion.div>

      <Visionneuse
        titre={media.titre}
        medias={elements.map((e) => ({ url: e.src, type: e.type }))}
        depart={enGrand}
        onFermer={() => setEnGrand(null)}
      />
    </motion.div>
  )
}
