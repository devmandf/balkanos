import { motion } from 'motion/react'
import { useRef, useState } from 'react'
import { asset, datePublication } from '../lib/outils'
import { useTelephone } from '../lib/telephone'
import type { Media } from '../types'
import Commentaires from './Commentaires'
import Galerie from './Galerie'
import MediaPlayer from './MediaPlayer'
import { TRANSITION_CARTE } from './NewsCard'
import VignetteVideo from './VignetteVideo'
import { IconeFermer, IconeLecture } from './Icones'
import Visionneuse from './Visionneuse'

/** Carte agrandie dans la zone centrale : média + titre + description + commentaires. */
export default function MediaDetail({ media, onFermer }: { media: Media; onFermer: () => void }) {
  const elements = [{ type: media.type, src: media.src }, ...(media.galerie ?? [])]
  // Règle du site : cliquer sur une image l'ouvre en grand.
  const [enGrand, setEnGrand] = useState<number | null>(null)
  // Téléphone : un aperçu sans boutons ; un toucher ouvre le média en plein écran (photo ou vidéo).
  const telephone = useTelephone()
  const toucher = useRef<{ x: number; y: number; t: number } | null>(null)

  // Couverture + autres médias : on les fait défiler.
  const galerie = (
    <Galerie
      bande={telephone}
      nombre={elements.length}
      clavier={(i) => elements[i].type !== 'video'}
      rendu={(i) =>
        telephone ? (
          // Pas un vrai <button> : la galerie ignore les glissés qui commencent sur un bouton.
          <div
            key={i}
            role="button"
            tabIndex={0}
            // Ouverture au lever du doigt s'il n'a presque pas bougé (sans attendre le « clic » du téléphone,
            // qui ne suit pas toujours un glissé). Le clic ne sert qu'au clavier (Entrée / Espace).
            onPointerDown={(e) => (toucher.current = { x: e.clientX, y: e.clientY, t: performance.now() })}
            onPointerUp={(e) => {
              const t = toucher.current
              toucher.current = null
              if (t && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 10 && performance.now() - t.t < 600) setEnGrand(i)
            }}
            onPointerCancel={() => (toucher.current = null)}
            onClick={(e) => {
              if (e.detail === 0) setEnGrand(i)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                setEnGrand(i)
              }
            }}
            aria-label="Voir en plein écran"
            data-ouvre-media
            className="relative block h-full w-full cursor-pointer"
          >
            {elements[i].type === 'video' ? (
              <>
                {i === 0 && media.poster ? (
                  <img src={asset(media.poster)} alt="" draggable={false} className="h-full w-full object-cover" />
                ) : (
                  <VignetteVideo src={asset(elements[i].src)} className="h-full w-full object-cover" />
                )}
                <span className="absolute inset-0 flex items-center justify-center">
                  <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm">
                    <IconeLecture taille={28} />
                  </span>
                </span>
              </>
            ) : (
              <img src={asset(elements[i].src)} alt="" draggable={false} className="h-full w-full object-cover" />
            )}
          </div>
        ) : (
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
        )
      }
      className="aspect-video max-h-[42dvh] w-full shrink-0 lg:aspect-auto lg:h-full lg:max-h-none lg:w-auto lg:min-w-0 lg:flex-1"
    />
  )

  // Titre et description.
  const texte = (
    <div className={`shrink-0 px-5 py-4 xl:px-6 xl:py-5 ${telephone ? 'pb-5' : 'defile max-h-[45%] border-b border-trait'}`}>
      <h2 className="text-[clamp(16px,1.35vw,21px)] font-semibold leading-snug text-white [overflow-wrap:anywhere]">{media.titre}</h2>
      {media.texte && <p className="mt-2 text-[13px] leading-relaxed text-texte/75 [overflow-wrap:anywhere]">{media.texte}</p>}
      <p className="mt-2.5 font-jura text-[12px] text-gris">{datePublication(media.date)}</p>
    </div>
  )

  return (
    <motion.div
      layoutId={`carte-${media.id}`}
      transition={{ layout: TRANSITION_CARTE }}
      style={{ borderRadius: 12 }}
      role="dialog"
      aria-modal="true"
      aria-label={media.titre}
      className="surface fixed inset-0 z-50 overflow-hidden overscroll-none fit:absolute fit:z-20"
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.14, duration: 0.25 }}
        className="flex h-full w-full flex-col lg:flex-row"
      >
        {telephone ? (
          <>
            {/* Téléphone : le média, le titre et toute la description défilent ensemble ;
                les boutons des commentaires restent en bas, hors de la zone qui défile. */}
            <div className="defile min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {/* Bande du haut (points + ✕) au-dessus de l'image ; elle défile avec l'image. */}
              <div className="relative">
                {galerie}
                <button
                  type="button"
                  onClick={onFermer}
                  aria-label="Fermer"
                  className="absolute right-3 top-2 z-30 flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.08] text-white"
                >
                  <IconeFermer taille={20} />
                </button>
              </div>
              <div className="border-t border-trait">{texte}</div>
            </div>
            <Commentaires mediaId={media.id} />
          </>
        ) : (
          <>
            {galerie}
            <div className="flex min-h-0 flex-1 flex-col border-t border-trait lg:w-[40%] lg:flex-none xl:w-[38%] lg:border-l lg:border-t-0">
              {texte}
              <Commentaires mediaId={media.id} />
            </div>
          </>
        )}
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
