import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useEtatGarde } from '../../lib/memoire'
import { LIMITES, PAIEMENT_ACTIF } from '../../config'
import { lienPropre } from '../../lib/outils'
import { useSession } from '../../lib/session'
import type { Formule } from '../../types'
import { AuthModal } from '../compte/AuthPanel'
import { IconeMedias, IconePub } from '../Icones'
import { ApercuAgrandi, Visuel } from './Apercus'
import Conditions from './Conditions'
import EditeurMedias, { finaliser, type ElementEditeur } from './EditeurMedias'
import { FORMAT_CARTE, FORMAT_PUB } from './Recadreur'
import type { Brouillon } from './Contact'
import Telephone, { PAYS_DEPART, TROP_LONG, erreurNumero, numeroComplet } from './Telephone'
import type { CountryCode } from 'libphonenumber-js'

type Props = {
  brouillon: Brouillon
  onChange: (b: Brouillon) => void
  /** Appelé avec le contenu complet et vérifié (la personne est connectée). */
  onValider: (b: Brouillon) => void
  /** Envoi en cours (mode gratuit : le contenu est envoyé directement). */
  envoi?: boolean
  erreurEnvoi?: string
  /** Prévient le panneau de l'écran affiché (pour la miniature floue en fond). */
  onEcran?: (ecran: number) => void
}

/** Les 5 écrans de l'assistant : une seule question par écran. */
type Ecran = 0 | 1 | 2 | 3 | 4
const NB_ECRANS = 5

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

const champ = 'champ h-14 min-h-0 rounded-xl px-4 text-[17px]'

function Question({ children, compact = false }: { children: ReactNode; compact?: boolean }) {
  return <h3 className={`${compact ? 'mb-3' : 'mb-6'} text-center text-[22px] font-semibold leading-snug text-white sm:text-[26px]`}>{children}</h3>
}

/**
 * Publier : assistant de publication.
 * 1. Que publier ? · 2. Le fichier (recadré dans le cadre guide) · 3. Titre et description (pub : titre et lien)
 * 4. Nom et numéro · 5. La carte, puis « Envoyer ».
 */
export default function ContactForm({ brouillon, onChange, onValider, envoi = false, erreurEnvoi = '', onEcran }: Props) {
  const { utilisateur } = useSession()
  // Gardés en mémoire : on peut aller ailleurs sur le site et revenir sans rien perdre.
  const [ecran, setEcran] = useEtatGarde<Ecran>('publier-ecran', 0)
  const [erreur, setErreur] = useState('')
  const [conditionsOuvertes, setConditionsOuvertes] = useState(false)
  const [connexionOuverte, setConnexionOuverte] = useState(false)
  // Téléphone : pays choisi (indicatif automatique) et chiffres tapés, déjà mis en forme.
  const [pays, setPays] = useEtatGarde<CountryCode>('publier-pays', PAYS_DEPART)
  const [saisieTel, setSaisieTel] = useEtatGarde('publier-tel', '')
  const tropLong = erreurNumero(pays, saisieTel) === TROP_LONG
  // Contenu vérifié, gardé le temps que la personne se connecte.
  const verifie = useRef<Brouillon>(brouillon)

  const pub = brouillon.formule === 'publicite'
  const modifier = (champs: Partial<Brouillon>) => {
    setErreur('')
    onChange({ ...brouillon, ...champs })
  }

  useEffect(() => {
    setErreur('')
    onEcran?.(ecran)
  }, [ecran, onEcran])

  const aller = (e: number) => setEcran(Math.max(0, Math.min(NB_ECRANS - 1, e)) as Ecran)

  /* ------------------------------------------------------------- fichier */

  // Médias choisis (photos d'origine + leur cadrage). Recadrés en passant à l'écran suivant.
  const [elements, setElements] = useEtatGarde<ElementEditeur[]>('publier-medias', [])
  const [recadrage, setRecadrage] = useState(false)

  /** Applique les recadrages et range les médias dans le brouillon (le 1er = couverture). */
  const appliquerCadrage = async () => {
    setRecadrage(true)
    try {
      const medias = await finaliser(elements, pub ? FORMAT_PUB : FORMAT_CARTE)
      const [premier] = medias
      onChange({ ...brouillon, medias, fichier: premier?.fichier ?? null, apercu: premier?.url ?? null, typeMedia: premier?.type ?? null })
      return true
    } catch {
      setErreur('Cette photo ne peut pas être recadrée. Essayez-en une autre.')
      return false
    } finally {
      setRecadrage(false)
    }
  }
  /* -------------------------------------------------------- vérification */

  /** Ce qui manque sur l'écran affiché (message court), ou null si tout va bien. */
  const manque = (): string | null => {
    if (ecran === 1 && !elements.length) return pub ? 'Ajoutez votre visuel' : 'Ajoutez une photo ou une vidéo'
    if (ecran === 2) {
      if (brouillon.titre.trim().length < 3) return 'Écrivez un titre'
      if (pub && brouillon.lien.trim() && !lienPropre(brouillon.lien)) return 'Ce lien ne fonctionne pas'
    }
    if (ecran === 3) {
      if (brouillon.nom.trim().length < 2) return 'Écrivez votre nom'
      const probleme = erreurNumero(pays, saisieTel)
      if (probleme) return probleme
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

  const contenu = { src: brouillon.apercu, type: brouillon.typeMedia, titre: brouillon.titre, description: brouillon.description, medias: brouillon.medias }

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
            const choisi = brouillon.formule === id && elements.length > 0
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={brouillon.formule === id}
                data-spark
                onClick={() => {
                  onChange({ ...brouillon, formule: id })
                  // Une publicité n'a qu'un visuel : on garde le premier.
                  if (id === 'publicite' && elements.length > 1) setElements(elements.slice(0, 1))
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
        <Question compact>{pub ? 'Ajoutez votre visuel' : 'Ajoutez vos photos ou une vidéo'}</Question>
        <EditeurMedias
          elements={elements}
          onChange={setElements}
          format={pub ? FORMAT_PUB : FORMAT_CARTE}
          unSeul={pub}
          onErreur={setErreur}
        />
      </>
    )
  }
  if (ecran === 2) {
    const etiquette = 'mb-1.5 block text-[15px] font-medium text-texte/85'
    corps = (
      <>
        <Question>{pub ? 'Titre et lien' : 'Titre et description'}</Question>
        <div className="flex flex-col gap-5">
          <label>
            <span className={etiquette}>Titre</span>
            <input
              className={champ}
              autoFocus
              maxLength={LIMITES.titre}
              autoComplete="off"
              value={brouillon.titre}
              onChange={(e) => modifier({ titre: e.target.value })}
            />
          </label>
          {pub ? (
            <label>
              <span className={etiquette}>Lien de votre site</span>
              <input
                className={champ}
                type="url"
                inputMode="url"
                maxLength={200}
                value={brouillon.lien}
                onChange={(e) => modifier({ lien: e.target.value })}
              />
            </label>
          ) : (
            <label>
              <span className={`${etiquette} flex items-baseline justify-between`}>
                Description
                <span className="font-jura text-[13px] font-normal tabular-nums text-gris">
                  {brouillon.description.length}/{LIMITES.description}
                </span>
              </span>
              <textarea
                className="champ h-36 resize-none rounded-xl px-4 py-3 text-[17px] leading-relaxed"
                maxLength={LIMITES.description}
                value={brouillon.description}
                onChange={(e) => modifier({ description: e.target.value.slice(0, LIMITES.description) })}
              />
            </label>
          )}
        </div>
      </>
    )
  }

  if (ecran === 3) {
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
          <Telephone
            champ={champ}
            pays={pays}
            saisie={saisieTel}
            trop={tropLong}
            onChange={(p, s) => {
              setPays(p)
              setSaisieTel(s)
              modifier({ telephone: numeroComplet(p, s) })
              // Trop de chiffres : on le dit tout de suite, sans attendre « Suivant ».
              const probleme = erreurNumero(p, s)
              if (probleme === TROP_LONG) setErreur(probleme)
            }}
          />
        </div>
      </>
    )
  }

  if (ecran === 4) {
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
  // Écran photo : boutons plus compacts, pour que tout tienne sans défiler.
  const compact = ecran === 1

  return (
    <form onSubmit={suivant} noValidate className="mx-auto flex w-full max-w-[440px] flex-1 flex-col py-2">
      {/* Avancement : un trait par écran, rouges jusqu'à l'écran affiché. */}
      <div className={`flex justify-center gap-1.5 ${compact ? 'mb-4' : 'mb-7'}`} aria-label={`Étape ${ecran + 1} sur ${NB_ECRANS}`}>
        {Array.from({ length: NB_ECRANS }, (_, i) => (
          <span key={i} className={`h-1 w-8 rounded-full transition-colors duration-300 ${i <= ecran ? 'bg-rouge' : 'bg-white/12'}`} />
        ))}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={ecran} {...glisse} className="flex flex-col">
          {corps}
        </motion.div>
      </AnimatePresence>

      <div className={`mt-auto ${compact ? 'pt-2' : 'pt-6'}`}>
        <p role="alert" className={`min-h-5 text-center text-[15px] font-medium text-[#ff6b72] ${compact ? 'mb-1' : 'mb-2'}`}>
          {erreur || erreurEnvoi}
        </p>
        {ecran > 0 && (
          <button
            type="submit"
            data-spark
            disabled={envoi}
            className={`w-full bg-rouge font-semibold text-white shadow-[0_0_30px_-8px_rgba(227,38,47,0.8)] transition-[filter,opacity] duration-200 hover:brightness-110 disabled:opacity-60 ${
              compact ? 'h-11 rounded-xl text-[16px]' : 'h-14 rounded-2xl text-[18px]'
            }`}
          >
            {envoi ? 'Envoi…' : dernier ? (PAIEMENT_ACTIF ? 'Continuer' : 'Envoyer') : 'Suivant'}
          </button>
        )}
        {ecran > 0 && (
          <button
            type="button"
            onClick={() => aller(ecran - 1)}
            className={`w-full font-medium text-gris transition-colors hover:text-white ${compact ? 'mt-1 h-8 text-[14px]' : 'mt-2 h-11 text-[16px]'}`}
          >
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
