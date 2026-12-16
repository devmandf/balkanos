import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from 'react'
import { LIMITES, PAIEMENT_ACTIF } from '../../config'
import { FORMATS_ACCEPTES, verifierFichier } from '../../lib/fichiers'
import { lienPropre } from '../../lib/outils'
import { useSession } from '../../lib/session'
import type { Formule } from '../../types'
import { AuthModal } from '../compte/AuthPanel'
import { IconeMedias, IconePlus, IconePub } from '../Icones'
import { ApercuAgrandi, Visuel } from './Apercus'
import Conditions from './Conditions'
import Recadreur, { CADRAGE_DEPART, recadrer, type Cadrage } from './Recadreur'
import type { Brouillon } from './Contact'

type Props = {
  brouillon: Brouillon
  onChange: (b: Brouillon) => void
  /** Appelé avec le contenu complet et vérifié (la personne est connectée). */
  onValider: (b: Brouillon) => void
  /** Envoi en cours (mode gratuit : le contenu est envoyé directement). */
  envoi?: boolean
  erreurEnvoi?: string
}

/** Les 6 écrans de l'assistant : une seule question par écran. */
type Ecran = 0 | 1 | 2 | 3 | 4 | 5
const NB_ECRANS = 6

const CHOIX: { id: Formule; nom: string; Icone: typeof IconeMedias }[] = [
  { id: 'publication', nom: 'Une photo ou une vidéo', Icone: IconeMedias },
  { id: 'publicite', nom: 'Une publicité', Icone: IconePub },
]

const glisse = {
  initial: { opacity: 0, x: 24 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -24 },
  transition: { duration: 0.24, ease: [0.2, 0.7, 0.2, 1] as const },
}

/** Proportions du cadre guide : carte de la page Medias (16:9) et publicité (verticale 9:16). */
const FORMAT_CARTE = 16 / 9
const FORMAT_PUB = 9 / 16

const champ = 'champ h-14 min-h-0 rounded-xl px-4 text-[17px]'

function Question({ children }: { children: ReactNode }) {
  return <h3 className="mb-6 text-center text-[22px] font-semibold leading-snug text-white sm:text-[26px]">{children}</h3>
}

/**
 * Contact : assistant de publication.
 * 1. Que publier ? · 2. Le fichier · 3. Le titre · 4. La description (pub : le lien), facultative
 * 5. Nom et numéro · 6. La carte, puis « Envoyer ».
 */
export default function ContactForm({ brouillon, onChange, onValider, envoi = false, erreurEnvoi = '' }: Props) {
  const { utilisateur } = useSession()
  const selecteur = useRef<HTMLInputElement>(null)
  const [ecran, setEcran] = useState<Ecran>(0)
  const [erreur, setErreur] = useState('')
  const [survol, setSurvol] = useState(false)
  const [conditionsOuvertes, setConditionsOuvertes] = useState(false)
  const [connexionOuverte, setConnexionOuverte] = useState(false)
  // Contenu vérifié, gardé le temps que la personne se connecte.
  const verifie = useRef<Brouillon>(brouillon)

  const pub = brouillon.formule === 'publicite'
  const modifier = (champs: Partial<Brouillon>) => {
    setErreur('')
    onChange({ ...brouillon, ...champs })
  }

  useEffect(() => {
    setErreur('')
  }, [ecran])

  const aller = (e: number) => setEcran(Math.max(0, Math.min(NB_ECRANS - 1, e)) as Ecran)

  /* ------------------------------------------------------------- fichier */

  // Photo d'origine (jamais envoyée telle quelle) : on la recadre dans le cadre guide.
  const [source, setSource] = useState<{ fichier: File; url: string } | null>(null)
  const [cadrage, setCadrage] = useState<Cadrage>(CADRAGE_DEPART)
  const [recadrage, setRecadrage] = useState(false)
  const urlSource = useRef<string | null>(null)
  urlSource.current = source?.url ?? null
  useEffect(() => () => void (urlSource.current && URL.revokeObjectURL(urlSource.current)), [])

  const choisirFichier = async (fichier: File | undefined) => {
    if (!fichier) return
    const url = URL.createObjectURL(fichier)
    const { type, erreur: refus } = await verifierFichier(fichier, url)
    if (refus || !type) {
      URL.revokeObjectURL(url)
      setErreur(refus ?? 'Ce fichier ne convient pas.')
      return
    }
    if (brouillon.apercu && brouillon.apercu !== source?.url) URL.revokeObjectURL(brouillon.apercu)
    if (source) URL.revokeObjectURL(source.url)
    if (selecteur.current) selecteur.current.value = ''
    setSource(type === 'image' ? { fichier, url } : null)
    setCadrage(CADRAGE_DEPART)
    modifier({ fichier, apercu: url, typeMedia: type })
  }

  /** Remplace la photo par sa version recadrée (ce qui est dans le cadre). */
  const appliquerCadrage = async () => {
    if (!source || brouillon.typeMedia !== 'image') return true
    setRecadrage(true)
    try {
      const fichier = await recadrer(source.url, pub ? FORMAT_PUB : FORMAT_CARTE, cadrage, source.fichier.name)
      if (brouillon.apercu && brouillon.apercu !== source.url) URL.revokeObjectURL(brouillon.apercu)
      onChange({ ...brouillon, fichier, apercu: URL.createObjectURL(fichier) })
      return true
    } catch {
      setErreur('Cette photo ne peut pas être recadrée. Essayez-en une autre.')
      return false
    } finally {
      setRecadrage(false)
    }
  }

  const depot = (e: DragEvent<HTMLButtonElement>) => {
    e.preventDefault()
    setSurvol(false)
    void choisirFichier(e.dataTransfer.files[0])
  }

  /* -------------------------------------------------------- vérification */

  /** Ce qui manque sur l'écran affiché (message court), ou null si tout va bien. */
  const manque = (): string | null => {
    if (ecran === 1 && !brouillon.fichier) return pub ? 'Ajoutez votre visuel' : 'Ajoutez une photo ou une vidéo'
    if (ecran === 2 && brouillon.titre.trim().length < 3) return 'Écrivez un titre'
    if (ecran === 3 && pub && brouillon.lien.trim() && !lienPropre(brouillon.lien)) return 'Ce lien ne fonctionne pas'
    if (ecran === 4) {
      if (brouillon.nom.trim().length < 2) return 'Écrivez votre nom'
      const tel = brouillon.telephone.trim()
      if (!tel.startsWith('+') || tel.replace(/\D/g, '').length < 9) return 'Écrivez votre numéro, avec l’indicatif du pays'
    }
    return null
  }

  const suivant = async (e?: FormEvent) => {
    e?.preventDefault()
    if (recadrage) return
    const probleme = manque()
    if (probleme) return setErreur(probleme)
    if (ecran === 1 && !(await appliquerCadrage())) return
    if (ecran < NB_ECRANS - 1) return aller(ecran + 1)
    envoyer()
  }

  const envoyer = () => {
    if (envoi) return
    const final: Brouillon = { ...brouillon, accepte: true, lien: pub ? lienPropre(brouillon.lien) : '' }
    onChange(final)
    verifie.current = final
    // Un compte est nécessaire pour suivre sa demande : on le demande ici, sans rien perdre.
    if (!utilisateur) setConnexionOuverte(true)
    else onValider(final)
  }

  /* -------------------------------------------------------------- écrans */

  const contenu = { src: brouillon.apercu, type: brouillon.typeMedia, titre: brouillon.titre, description: brouillon.description }

  /** La carte telle qu'elle apparaît sur la page Medias (vide tant qu'il n'y a pas de titre). */
  const carte = (
    <div className="surface mx-auto w-full max-w-[300px] overflow-hidden rounded-xl">
      <span className="block aspect-video w-full overflow-hidden bg-black">
        <Visuel src={brouillon.apercu} type={brouillon.typeMedia} ajuste="entier" />
      </span>
      <span className="flex h-9 w-full items-center border-t border-trait px-3">
        <span className="truncate text-[13px] font-medium text-white">{brouillon.titre}</span>
      </span>
    </div>
  )

  /** Une publicité : visuel vertical, comme dans l'espace publicitaire. */
  const affichePub = (
    <div className="surface mx-auto flex aspect-[9/16] w-full max-w-[200px] items-center justify-center overflow-hidden rounded-xl">
      <Visuel src={brouillon.apercu} type={brouillon.typeMedia} ajuste="object-cover" />
    </div>
  )

  let corps: ReactNode = null

  if (ecran === 0) {
    corps = (
      <>
        <Question>Que voulez-vous publier ?</Question>
        <div role="radiogroup" aria-label="Que voulez-vous publier ?" className="flex flex-col gap-3">
          {CHOIX.map(({ id, nom, Icone }) => {
            // Le cadre rouge n'apparaît qu'une fois un choix fait (au retour sur cet écran).
            const choisi = brouillon.formule === id && Boolean(brouillon.fichier)
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={brouillon.formule === id}
                data-spark
                onClick={() => {
                  onChange({ ...brouillon, formule: id })
                  aller(1)
                }}
                className={`group flex h-[72px] items-center gap-4 rounded-2xl border px-4 text-left text-[18px] font-medium transition-colors duration-200 ${
                  choisi ? 'border-rouge/80 bg-white/[0.05] text-white' : 'border-trait bg-white/[0.025] text-texte hover:border-white/25'
                }`}
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/15">
                  <Icone taille={22} className="text-gris transition-colors group-hover:text-white" />
                </span>
                {nom}
              </button>
            )
          })}
        </div>
      </>
    )
  }

  if (ecran === 1) {
    corps = (
      <>
        <Question>{pub ? 'Ajoutez votre visuel' : 'Ajoutez votre photo ou vidéo'}</Question>
        <input
          ref={selecteur}
          type="file"
          accept={FORMATS_ACCEPTES}
          onChange={(e) => void choisirFichier(e.target.files?.[0])}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
        />
        {source && brouillon.typeMedia === 'image' ? (
          <>
            <Recadreur src={source.url} format={pub ? FORMAT_PUB : FORMAT_CARTE} cadrage={cadrage} onChange={setCadrage} />
            <button type="button" onClick={() => selecteur.current?.click()} className="mt-2 h-11 self-center px-4 text-[15px] font-medium text-gris transition-colors hover:text-white">
              Changer de photo
            </button>
          </>
        ) : (
        <button
          type="button"
          onClick={() => selecteur.current?.click()}
          onDragOver={(e) => {
            e.preventDefault()
            setSurvol(true)
          }}
          onDragLeave={() => setSurvol(false)}
          onDrop={depot}
          className={`relative flex w-full flex-col items-center justify-center gap-3 overflow-hidden rounded-2xl border-[1.5px] border-dashed text-[18px] text-gris transition-colors duration-200 ${
            brouillon.apercu ? 'aspect-video border-transparent' : 'h-56'
          } ${survol ? 'border-white/60 bg-white/[0.07]' : erreur ? 'border-rouge/70 bg-white/[0.02]' : 'border-white/20 bg-white/[0.025] hover:border-white/35'}`}
        >
          {brouillon.apercu ? (
            <>
              <Visuel src={brouillon.apercu} type={brouillon.typeMedia} ajuste="object-contain" />
              <span className="absolute bottom-3 right-3 rounded-lg bg-black/70 px-3 py-1.5 text-[14px] font-medium text-white backdrop-blur-sm">Changer</span>
            </>
          ) : (
            <>
              <IconePlus taille={46} className="text-white/70" />
              <span className="fit:hidden">Toucher ici</span>
              <span className="hidden fit:inline">Cliquer ici</span>
            </>
          )}
        </button>
        )}
      </>
    )
  }

  if (ecran === 2) {
    corps = (
      <>
        <Question>Donnez-lui un titre</Question>
        <input
          className={champ}
          aria-label="Titre"
          autoFocus
          maxLength={LIMITES.titre}
          autoComplete="off"
          value={brouillon.titre}
          onChange={(e) => modifier({ titre: e.target.value })}
        />
        <div className="pointer-events-none mt-6" aria-hidden>
          {pub ? affichePub : carte}
        </div>
      </>
    )
  }

  if (ecran === 3) {
    corps = pub ? (
      <>
        <Question>Avez-vous un site ?</Question>
        <input
          className={champ}
          type="url"
          inputMode="url"
          aria-label="Lien de votre site"
          placeholder="monsite.com"
          autoFocus
          maxLength={200}
          value={brouillon.lien}
          onChange={(e) => modifier({ lien: e.target.value })}
        />
      </>
    ) : (
      <>
        <Question>Ajoutez une description</Question>
        <textarea
          className="champ h-44 resize-none rounded-xl px-4 py-3 text-[17px] leading-relaxed"
          aria-label="Description"
          autoFocus
          maxLength={LIMITES.description}
          value={brouillon.description}
          onChange={(e) => modifier({ description: e.target.value })}
        />
      </>
    )
  }

  if (ecran === 4) {
    corps = (
      <>
        <Question>Comment vous joindre ?</Question>
        <div className="flex flex-col gap-3">
          <input
            className={champ}
            aria-label="Votre nom"
            placeholder="Votre nom"
            autoFocus
            autoComplete="name"
            maxLength={60}
            value={brouillon.nom}
            onChange={(e) => modifier({ nom: e.target.value })}
          />
          <input
            className={champ}
            type="tel"
            inputMode="tel"
            aria-label="Votre numéro"
            placeholder="+"
            autoComplete="tel"
            maxLength={20}
            value={brouillon.telephone}
            onChange={(e) => modifier({ telephone: e.target.value })}
            // Le numéro commence par l'indicatif du pays : « + » est posé dès qu'on touche le champ.
            onFocus={() => !brouillon.telephone && modifier({ telephone: '+' })}
            onBlur={() => brouillon.telephone.trim() === '+' && modifier({ telephone: '' })}
          />
        </div>
      </>
    )
  }

  if (ecran === 5) {
    corps = (
      <>
        <Question>{pub ? 'Voilà votre publicité' : 'Voilà votre carte'}</Question>
        {/* La carte telle qu'on la voit une fois ouverte : photo, titre et description. */}
        {pub ? affichePub : <ApercuAgrandi {...contenu} />}
        <p className="mt-5 text-center text-[14px] text-gris">
          En envoyant, vous acceptez les{' '}
          <button type="button" onClick={() => setConditionsOuvertes(true)} className="font-medium text-white underline decoration-white/40 underline-offset-4">
            règles
          </button>
        </p>
      </>
    )
  }

  const dernier = ecran === NB_ECRANS - 1
  // Écran facultatif laissé vide : le bouton dit « Passer ».
  const facultatifVide = ecran === 3 && !(pub ? brouillon.lien : brouillon.description).trim()

  return (
    <form onSubmit={suivant} noValidate className="mx-auto flex w-full max-w-[440px] flex-1 flex-col py-2">
      {/* Avancement : 5 traits, rouges jusqu'à l'écran affiché. */}
      <div className="mb-7 flex justify-center gap-1.5" aria-label={`Étape ${ecran + 1} sur ${NB_ECRANS}`}>
        {Array.from({ length: NB_ECRANS }, (_, i) => (
          <span key={i} className={`h-1 w-8 rounded-full transition-colors duration-300 ${i <= ecran ? 'bg-rouge' : 'bg-white/12'}`} />
        ))}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={ecran} {...glisse} className="flex flex-col">
          {corps}
        </motion.div>
      </AnimatePresence>

      <div className="mt-auto pt-6">
        <p role="alert" className="mb-2 min-h-5 text-center text-[15px] font-medium text-[#ff6b72]">
          {erreur || erreurEnvoi}
        </p>
        {ecran > 0 && (
          <button
            type="submit"
            data-spark
            disabled={envoi}
            className="h-14 w-full rounded-2xl bg-rouge text-[18px] font-semibold text-white shadow-[0_0_30px_-8px_rgba(227,38,47,0.8)] transition-[filter,opacity] duration-200 hover:brightness-110 disabled:opacity-60"
          >
            {envoi ? 'Envoi…' : dernier ? (PAIEMENT_ACTIF ? 'Continuer' : 'Envoyer') : facultatifVide ? 'Passer' : 'Suivant'}
          </button>
        )}
        {ecran > 0 && (
          <button type="button" onClick={() => aller(ecran - 1)} className="mt-2 h-11 w-full text-[16px] font-medium text-gris transition-colors hover:text-white">
            Retour
          </button>
        )}
      </div>

      <Conditions ouvert={conditionsOuvertes} onFermer={() => setConditionsOuvertes(false)} />
      <AuthModal
        ouvert={connexionOuverte}
        onFermer={() => setConnexionOuverte(false)}
        onSucces={() => {
          setConnexionOuverte(false)
          onValider(verifie.current)
        }}
        intro="Connectez-vous pour envoyer. Rien n’est perdu."
      />
    </form>
  )
}
