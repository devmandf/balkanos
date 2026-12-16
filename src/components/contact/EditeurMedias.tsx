import { useRef, useState, type DragEvent } from 'react'
import { FORMATS_ACCEPTES, verifierFichier } from '../../lib/fichiers'
import { identifiant } from '../../lib/backend/types'
import { MAX_IMAGES, MAX_VIDEOS, type ElementMedia, type MediaEdite } from '../../types'
import { IconeFermer, IconeLecture, IconePlus } from '../Icones'
import { Visuel } from './Apercus'
import Recadreur, { CADRAGE_DEPART, recadrer, type Cadrage } from './Recadreur'

/**
 * Un média dans l'éditeur.
 * - Déjà en ligne : `url` seule (on peut le retirer ou le déplacer, pas le recadrer).
 * - Nouveau : `fichier` + `source` (la photo d'origine) + `cadrage`, recadré à la fin par `finaliser`.
 */
export type ElementEditeur = MediaEdite & { id: string; source?: string; cadrage?: Cadrage }

/** Les médias d'une demande existante, prêts pour l'éditeur. */
export function depuisDemande(couverture: ElementMedia, galerie: ElementMedia[]): ElementEditeur[] {
  return [couverture, ...galerie].map((e) => ({ id: identifiant(), url: e.url, type: e.type }))
}

/** Applique les recadrages : les nouvelles photos deviennent ce qui est dans le cadre. */
export async function finaliser(elements: ElementEditeur[], format: number): Promise<MediaEdite[]> {
  return Promise.all(
    elements.map(async (e): Promise<MediaEdite> => {
      if (e.fichier && e.type === 'image' && e.source) {
        const fichier = await recadrer(e.source, format, e.cadrage ?? CADRAGE_DEPART, e.fichier.name)
        return { url: URL.createObjectURL(fichier), type: 'image', fichier }
      }
      return { url: e.url, type: e.type, fichier: e.fichier }
    }),
  )
}

type Props = {
  elements: ElementEditeur[]
  onChange: (elements: ElementEditeur[]) => void
  /** Proportions du cadre : 16/9 (carte) ou 9/16 (publicité). */
  format: number
  /** Publicité : un seul visuel. */
  unSeul?: boolean
  onErreur: (message: string) => void
}

/**
 * Ajouter jusqu'à 5 photos et 1 vidéo (1 seul visuel pour une publicité).
 * La photo choisie s'affiche dans le cadre de recadrage ; en dessous, les vignettes (1 = couverture) et « + ».
 */
export default function EditeurMedias({ elements, onChange, format, unSeul = false, onErreur }: Props) {
  const selecteur = useRef<HTMLInputElement>(null)
  const [actifId, setActifId] = useState<string | null>(null)
  const [survol, setSurvol] = useState(false)

  const actif = elements.find((e) => e.id === actifId) ?? elements[0] ?? null
  const nbImages = elements.filter((e) => e.type === 'image').length
  const nbVideos = elements.filter((e) => e.type === 'video').length
  const peutAjouter = unSeul ? elements.length === 0 : nbImages < MAX_IMAGES || nbVideos < MAX_VIDEOS
  const vertical = format < 1

  const ajouter = async (fichiers: File[]) => {
    if (!fichiers.length) return
    let liste = unSeul ? [] : [...elements]
    let images = unSeul ? 0 : nbImages
    let videos = unSeul ? 0 : nbVideos
    let refus = ''
    let dernier: string | null = null
    for (const fichier of unSeul ? fichiers.slice(0, 1) : fichiers) {
      const url = URL.createObjectURL(fichier)
      const { type, erreur } = await verifierFichier(fichier, url)
      if (erreur || !type) {
        URL.revokeObjectURL(url)
        refus = erreur ?? 'Ce fichier ne convient pas.'
        continue
      }
      if (type === 'image' && images >= MAX_IMAGES) {
        URL.revokeObjectURL(url)
        refus = `${MAX_IMAGES} photos au maximum`
        continue
      }
      if (type === 'video' && videos >= MAX_VIDEOS) {
        URL.revokeObjectURL(url)
        refus = MAX_VIDEOS === 1 ? 'Une seule vidéo par publication' : `${MAX_VIDEOS} vidéos au maximum`
        continue
      }
      if (type === 'image') images++
      else videos++
      const id = identifiant()
      liste.push({ id, url, type, fichier, source: type === 'image' ? url : undefined, cadrage: type === 'image' ? CADRAGE_DEPART : undefined })
      dernier = id
    }
    if (unSeul && dernier) liste = liste.slice(-1)
    if (selecteur.current) selecteur.current.value = ''
    onChange(liste)
    if (dernier) setActifId(dernier)
    onErreur(refus)
  }

  const retirer = (id: string) => {
    const e = elements.find((x) => x.id === id)
    if (e?.fichier) URL.revokeObjectURL(e.url)
    onChange(elements.filter((x) => x.id !== id))
    if (actifId === id) setActifId(null)
    onErreur('')
  }

  const enCouverture = (id: string) => {
    const e = elements.find((x) => x.id === id)
    if (!e) return
    onChange([e, ...elements.filter((x) => x.id !== id)])
  }

  const changerCadrage = (c: Cadrage) => {
    if (!actif) return
    onChange(elements.map((x) => (x.id === actif.id ? { ...x, cadrage: c } : x)))
  }

  const depot = (e: DragEvent<HTMLElement>) => {
    e.preventDefault()
    setSurvol(false)
    void ajouter([...e.dataTransfer.files])
  }

  const ouvrir = () => selecteur.current?.click()

  const entree = (
    <input
      ref={selecteur}
      type="file"
      multiple={!unSeul}
      accept={FORMATS_ACCEPTES}
      onChange={(e) => void ajouter([...(e.target.files ?? [])])}
      className="sr-only"
      tabIndex={-1}
      aria-hidden
    />
  )

  // Rien encore : grande zone « + » (toucher ou déposer).
  if (!actif) {
    return (
      <>
        {entree}
        <button
          type="button"
          onClick={ouvrir}
          onDragOver={(e) => {
            e.preventDefault()
            setSurvol(true)
          }}
          onDragLeave={() => setSurvol(false)}
          onDrop={depot}
          className={`flex h-56 w-full flex-col items-center justify-center gap-3 rounded-2xl border-[1.5px] border-dashed text-[18px] text-gris transition-colors duration-200 ${
            survol ? 'border-white/60 bg-white/[0.07]' : 'border-white/20 bg-white/[0.025] hover:border-white/35'
          }`}
        >
          <IconePlus taille={46} className="text-white/70" />
          <span className="fit:hidden">Toucher ici</span>
          <span className="hidden fit:inline">Cliquer ici</span>
        </button>
      </>
    )
  }

  const recadrable = Boolean(actif.fichier && actif.type === 'image' && actif.source)
  const rang = elements.findIndex((x) => x.id === actif.id)

  return (
    <div className="flex flex-col gap-2.5" onDragOver={(e) => e.preventDefault()} onDrop={depot}>
      {entree}

      {/* Le média choisi : dans le cadre de recadrage si c'est une nouvelle photo. */}
      {recadrable ? (
        <Recadreur
          key={actif.id}
          src={actif.source!}
          format={format}
          cadrage={actif.cadrage ?? CADRAGE_DEPART}
          onChange={changerCadrage}
          onChanger={unSeul ? ouvrir : undefined}
        />
      ) : (
        <div className={`relative overflow-hidden rounded-2xl bg-black ${vertical ? 'mx-auto aspect-[9/16] h-[min(46dvh,420px)]' : 'aspect-video w-full'}`}>
          <Visuel src={actif.url} type={actif.type} ajuste="entier" />
          {unSeul && (
            <button
              type="button"
              onClick={ouvrir}
              className="absolute bottom-3 right-3 h-8 rounded-lg border border-rouge/45 bg-rouge/25 px-3.5 text-[14px] font-medium text-white backdrop-blur-sm transition-colors hover:bg-rouge/40"
            >
              Changer
            </button>
          )}
        </div>
      )}

      {/* Vignettes : 1 = couverture de la carte. */}
      {!unSeul && (
        <>
          <div className="flex items-center gap-2 overflow-x-auto pb-1 pl-0.5 pr-2 pt-2 [scrollbar-width:none]">
            {elements.map((e, i) => (
              <div key={e.id} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setActifId(e.id)}
                  aria-label={`Média ${i + 1}${i === 0 ? ' (couverture)' : ''}`}
                  aria-pressed={e.id === actif.id}
                  className={`relative block h-11 w-16 overflow-hidden rounded-lg bg-black transition-[box-shadow] ${
                    e.id === actif.id ? 'shadow-[0_0_0_2px_var(--color-rouge)]' : 'shadow-[0_0_0_1px_rgba(255,255,255,0.15)] hover:shadow-[0_0_0_1px_rgba(255,255,255,0.4)]'
                  }`}
                >
                  <Visuel src={e.url} type={e.type} ajuste="object-cover" />
                  <span className="absolute bottom-0.5 left-1 font-jura text-[10px] font-bold text-white [text-shadow:0_0_4px_#000]">{i + 1}</span>
                  {e.type === 'video' && (
                    <span className="absolute inset-0 flex items-center justify-center text-white/90">
                      <IconeLecture taille={14} />
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => retirer(e.id)}
                  aria-label={`Retirer le média ${i + 1}`}
                  className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-white/20 bg-[#1a1a1d] text-white/80 transition-colors hover:bg-rouge hover:text-white"
                >
                  <IconeFermer taille={11} />
                </button>
              </div>
            ))}
            {peutAjouter && (
              <button
                type="button"
                onClick={ouvrir}
                aria-label="Ajouter une photo ou une vidéo"
                className="flex h-11 w-16 shrink-0 items-center justify-center rounded-lg border border-dashed border-white/25 text-white/70 transition-colors hover:border-white/50 hover:text-white"
              >
                <IconePlus taille={22} />
              </button>
            )}
          </div>
          <div className="flex min-h-7 items-center justify-between gap-2 px-0.5">
            <span className="font-jura text-[12px] tabular-nums text-gris">
              {nbImages}/{MAX_IMAGES} photos · {nbVideos}/{MAX_VIDEOS} vidéo
            </span>
            {rang > 0 && (
              <button type="button" onClick={() => enCouverture(actif.id)} className="h-7 rounded-lg px-2.5 text-[13px] font-medium text-gris transition-colors hover:bg-white/8 hover:text-white">
                Mettre en 1ᵉʳ
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
