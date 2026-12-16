import { useEffect, useMemo, useRef, useState } from 'react'
import { sansAccents } from '../lib/outils'
import { MAX_EPINGLES, type Media } from '../types'
import { IconeFermer, IconePrecedent, IconeRecherche, IconeSuivant } from './Icones'
import NewsCard from './NewsCard'

type Props = {
  /** Tous les médias publiés (images et vidéos), du plus récent au plus ancien. */
  items: Media[]
  onOuvrir: (m: Media) => void
  delaiBase?: number
  inactive?: boolean
}

/** Médias par page dans la liste du dessous (3 rangées de 4). */
const PAR_PAGE = 12
/** Nombre maximal de numéros de page visibles : « ‹ 1 2 3 4 › ». */
const PAGES_VISIBLES = 4

/**
 * Grille des cartes. Sur ordinateur, une rangée a la même hauteur que dans l'ancienne grille 4 × 3
 * (un tiers de la zone visible) : les 8 épinglés occupent donc les 2 premiers tiers de l'écran.
 */
const GRILLE =
  'grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 fit:gap-[clamp(10px,1.7dvh,18px)] fit:auto-rows-[calc((100cqh-2*clamp(10px,1.7dvh,18px))/3)]'

function CaseVide() {
  return (
    <div aria-hidden className="surface hidden min-h-0 flex-col overflow-hidden rounded-xl opacity-40 fit:flex">
      <span className="min-h-0 flex-1 bg-black/40" />
      <span className="h-8 shrink-0 border-t border-trait" />
    </div>
  )
}

/**
 * Page « Medias » :
 *  1. la recherche, en haut ;
 *  2. les 8 médias épinglés par l'admin ;
 *  3. tous les autres médias, 12 par page, avec ‹ 1 2 3 4 › en bas.
 * Sur ordinateur, seule cette colonne défile : le header, la navigation et la pub restent en place.
 */
export default function Medias({ items, onOuvrir, delaiBase = 0, inactive }: Props) {
  const [page, setPage] = useState(1)
  const [recherche, setRecherche] = useState('')
  const debutListe = useRef<HTMLDivElement>(null)
  const pagePrecedente = useRef(1)

  const enRecherche = recherche.trim() !== ''

  const epingles = useMemo(() => items.filter((m) => m.epingle).slice(0, MAX_EPINGLES), [items])

  const liste = useMemo(() => {
    const mots = sansAccents(recherche).split(/\s+/).filter(Boolean)
    // Sans recherche : les médias non épinglés. Avec recherche : tous les médias qui correspondent.
    if (mots.length === 0) return items.filter((m) => !epingles.includes(m))
    return items.filter((m) => {
      const texte = sansAccents(`${m.titre} ${m.texte ?? ''} ${m.categorie ?? ''}`)
      return mots.every((mot) => texte.includes(mot))
    })
  }, [items, epingles, recherche])

  const pages = Math.max(1, Math.ceil(liste.length / PAR_PAGE))
  const courante = Math.min(page, pages)
  const visibles = liste.slice((courante - 1) * PAR_PAGE, courante * PAR_PAGE)

  // Une nouvelle recherche ramène à la page 1, tout en haut.
  useEffect(() => setPage(1), [recherche])

  // Changement de page : on remonte au début de la liste (pas tout en haut de la page).
  useEffect(() => {
    if (courante === pagePrecedente.current) return
    pagePrecedente.current = courante
    debutListe.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [courante])

  // Fenêtre glissante de 4 numéros autour de la page courante.
  const premier = Math.min(Math.max(1, courante - 1), Math.max(1, pages - PAGES_VISIBLES + 1))
  const numeros = Array.from({ length: Math.min(PAGES_VISIBLES, pages) }, (_, i) => premier + i)

  const bouton =
    'flex h-10 min-w-10 items-center justify-center rounded-[10px] px-2 text-[13px] font-semibold transition-[color,text-shadow,opacity] duration-200 max-md:h-11 max-md:min-w-11'

  const total = enRecherche ? liste.length : items.length

  return (
    <div
      inert={inactive}
      className="flex flex-col gap-4 fit:h-full fit:overflow-y-auto fit:pr-2 fit:[container-type:size] [scrollbar-color:rgba(255,255,255,0.16)_transparent] [scrollbar-width:thin]"
    >
      {/* 1. Recherche, en haut */}
      <div className="flex shrink-0 items-center justify-between gap-3">
        <div role="search" className="relative w-full max-w-md">
          <IconeRecherche taille={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gris" />
          <input
            type="search"
            className="champ h-10 min-h-0 pl-9 pr-10 text-[13px] [&::-webkit-search-cancel-button]:hidden"
            placeholder="Rechercher un média…"
            aria-label="Rechercher dans les médias"
            maxLength={60}
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setRecherche('')
            }}
          />
          {recherche && (
            <button
              type="button"
              onClick={() => setRecherche('')}
              aria-label="Effacer la recherche"
              className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-gris transition-colors hover:text-white"
            >
              <IconeFermer taille={14} />
            </button>
          )}
        </div>
        <p aria-live="polite" className="shrink-0 whitespace-nowrap font-jura text-xs text-gris">
          {total} média{total > 1 ? 's' : ''}
        </p>
      </div>

      {/* 2. Les 8 épinglés (cachés pendant une recherche) */}
      {!enRecherche && (epingles.length > 0 || items.length === 0) && (
        <div className={`${GRILLE} shrink-0`} aria-label="Médias épinglés">
          {epingles.map((m, i) => (
            <NewsCard key={m.id} media={m} index={i} delaiBase={delaiBase} onOuvrir={onOuvrir} limiterA9={false} />
          ))}
          {Array.from({ length: MAX_EPINGLES - epingles.length }, (_, i) => (
            <CaseVide key={`vide-${i}`} />
          ))}
        </div>
      )}

      {/* 3. Les autres médias, 12 par page */}
      <div ref={debutListe} className="scroll-mt-2" />
      {items.length === 0 ? (
        <p className="surface flex min-h-40 shrink-0 items-center justify-center rounded-xl px-6 text-center text-sm text-gris fit:hidden">
          Aucun média pour le moment.
        </p>
      ) : enRecherche && liste.length === 0 ? (
        <p className="surface flex min-h-40 shrink-0 items-center justify-center rounded-xl px-6 text-center text-sm text-gris">
          Aucun média ne correspond à « {recherche} ».
        </p>
      ) : (
        liste.length > 0 && (
          <>
            {!enRecherche && epingles.length > 0 && (
              <p className="flex shrink-0 items-center gap-3 font-jura text-xs uppercase tracking-[0.2em] text-gris">
                Autres medias
                <span className="h-px flex-1 bg-trait" />
              </p>
            )}
            {/* key = page + recherche : les cartes rejouent leur apparition à chaque changement. */}
            <div key={`${courante}-${recherche}`} className={`${GRILLE} shrink-0`}>
              {visibles.map((m, i) => (
                <NewsCard
                  key={m.id}
                  media={m}
                  index={i}
                  delaiBase={epingles.length > 0 && !enRecherche ? delaiBase + 0.2 : delaiBase}
                  onOuvrir={onOuvrir}
                  limiterA9={false}
                />
              ))}
            </div>

            {/* Pagination : ‹ 1 2 3 4 › */}
            {pages > 1 && (
              <nav aria-label="Pages des médias" className="flex shrink-0 items-center justify-center gap-1 pb-1">
                <button
                  type="button"
                  onClick={() => setPage(courante - 1)}
                  disabled={courante <= 1}
                  aria-label="Page précédente"
                  className={`pilule text-texte/85 hover:lueur disabled:pointer-events-none disabled:opacity-35 ${bouton}`}
                >
                  <IconePrecedent taille={17} />
                </button>
                {numeros.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setPage(n)}
                    aria-label={`Page ${n}`}
                    aria-current={n === courante ? 'page' : undefined}
                    className={`font-jura ${bouton} ${n === courante ? 'lueur border border-white/50 bg-white/8' : 'border border-transparent text-gris hover:text-white'}`}
                  >
                    {n}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setPage(courante + 1)}
                  disabled={courante >= pages}
                  aria-label="Page suivante"
                  className={`pilule text-texte/85 hover:lueur disabled:pointer-events-none disabled:opacity-35 ${bouton}`}
                >
                  <IconeSuivant taille={17} />
                </button>
              </nav>
            )}
          </>
        )
      )}
    </div>
  )
}
