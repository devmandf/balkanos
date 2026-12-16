import { useLayoutEffect, useRef, useState } from 'react'
import { TEXTES } from '../../config'
import { datePublication } from '../../lib/outils'
import type { TypeMedia } from '../../types'
import Galerie from '../Galerie'
import { IconeTeleverser } from '../Icones'

/* Aperçus EN TAILLE RÉELLE de ce que la personne est en train de préparer.
   Tout reste dans le navigateur (adresse locale blob:), rien n'est envoyé. */

type Contenu = { src: string | null; type: TypeMedia | null; titre: string; description?: string }

export const TITRE_VIDE = 'Votre titre apparaîtra ici'

/** L'image ou la vidéo choisie, ou un emplacement en pointillés tant qu'aucun fichier n'est choisi. */
export function Visuel({
  src,
  type,
  ajuste,
  icone = 34,
}: {
  src: string | null
  type: TypeMedia | null
  /** « entier » : tout le média visible, les bords vides remplis par une copie floue (comme sur la page Medias). */
  ajuste: 'object-cover' | 'object-contain' | 'entier'
  icone?: number
}) {
  if (!src) {
    return (
      <span className="flex h-full w-full items-center justify-center border border-dashed border-white/25 bg-white/[0.04] text-white/55">
        <IconeTeleverser taille={icone} />
      </span>
    )
  }
  if (ajuste === 'entier') {
    return (
      <span className="relative block h-full w-full overflow-hidden">
        <span aria-hidden className="absolute inset-0 scale-110 opacity-60 blur-xl">
          <Visuel src={src} type={type} ajuste="object-cover" />
        </span>
        <span className="absolute inset-0">
          <Visuel src={src} type={type} ajuste="object-contain" />
        </span>
      </span>
    )
  }
  return type === 'video' ? (
    <video src={src} muted autoPlay loop playsInline className={`h-full w-full ${ajuste}`} />
  ) : (
    <img src={src} alt="" className={`h-full w-full ${ajuste}`} />
  )
}

/** La carte telle qu'elle apparaît dans la grille d'accueil. */
export function ApercuCarte({ src, type, titre }: Contenu) {
  const affiche = titre.trim() || TITRE_VIDE
  // Le titre dépasse-t-il de la carte ? (il est alors coupé par « … »)
  const ligne = useRef<HTMLSpanElement>(null)
  const [coupe, setCoupe] = useState(false)
  useLayoutEffect(() => {
    const el = ligne.current
    if (!el) return
    const mesurer = () => setCoupe(el.scrollWidth > el.clientWidth + 1)
    mesurer()
    const observateur = new ResizeObserver(mesurer)
    observateur.observe(el)
    return () => observateur.disconnect()
  }, [affiche])

  return (
    <div className="mx-auto w-full max-w-[340px]">
      <div className="surface overflow-hidden rounded-xl">
        <span className="block aspect-[16/10] w-full overflow-hidden bg-black">
          <Visuel src={src} type={type} ajuste="object-cover" />
        </span>
        <span className="flex h-8 w-full items-center border-t border-trait px-3">
          <span ref={ligne} className="truncate text-[12.5px] font-medium text-white">
            {affiche}
          </span>
        </span>
      </div>

      {coupe && (
        <p className="mt-2.5 text-center text-[11px] leading-relaxed text-gris">
          Titre long : il est coupé sur la carte, mais s'affiche en entier quand on l'ouvre.
        </p>
      )}
    </div>
  )
}

/** La carte une fois ouverte : média en grand, titre complet, description. */
export function ApercuAgrandi({ src, type, titre, description, medias }: Contenu & { medias?: { url: string; type: TypeMedia }[] }) {
  const liste = medias?.length ? medias : [{ url: src ?? '', type: type ?? 'image' }]
  return (
    <div className="surface overflow-hidden rounded-xl">
      {/* Comme sur le site : on fait défiler les photos. */}
      <Galerie
        nombre={liste.length}
        rendu={(i) => (
          <span className="block h-full w-full">
            <Visuel src={liste[i].url || null} type={liste[i].url ? liste[i].type : null} ajuste="object-contain" icone={48} />
          </span>
        )}
        className="aspect-video w-full"
      />
      <div className="border-t border-trait px-4 py-3.5">
        <p className="text-[19px] font-semibold leading-snug text-white [overflow-wrap:anywhere]">{titre.trim()}</p>
        {description?.trim() && <p className="mt-1.5 text-[13px] leading-relaxed text-texte/75 [overflow-wrap:anywhere]">{description.trim()}</p>}
        <p className="mt-2.5 font-jura text-[12px] text-gris">{datePublication(new Date().toISOString())}</p>
      </div>
    </div>
  )
}

/** La publicité dans l'Espace publicitaire : colonne (ordinateur) ou bandeau (téléphone). */
export function ApercuPub({ src, type, format }: Contenu & { format: 'ordinateur' | 'telephone' }) {
  const vide = <span className="font-jura text-[12px] tracking-[0.14em] text-gris/80">{TEXTES.pubVide}</span>
  return format === 'ordinateur' ? (
    <div className="mx-auto w-full max-w-[220px]">
      <div className="surface flex aspect-[1/2] w-full items-center justify-center overflow-hidden rounded-xl">
        {src ? <Visuel src={src} type={type} ajuste="object-cover" /> : vide}
      </div>
      <p className="mt-2.5 text-center text-[11px] leading-relaxed text-gris">
        Sur ordinateur : colonne à droite de la page. Un visuel <strong className="font-semibold text-texte">vertical</strong> (portrait) la remplit le
        mieux.
      </p>
    </div>
  ) : (
    <div className="mx-auto w-full max-w-[380px]">
      <div className="surface flex h-[72px] w-full items-center justify-center overflow-hidden rounded-xl">
        {src ? <Visuel src={src} type={type} ajuste="object-cover" /> : vide}
      </div>
      <p className="mt-2.5 text-center text-[11px] leading-relaxed text-gris">
        Sur téléphone et tablette : bandeau sous l'en-tête. Seule la bande centrale du visuel est visible : placez-y l'essentiel.
      </p>
    </div>
  )
}
