import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { oublier, useEtatGarde } from '../../lib/memoire'
import { PAIEMENT_ACTIF } from '../../config'
import { backend } from '../../lib/backend'
import { useNavigation, useSession } from '../../lib/session'
import type { Formule, MediaEdite, TypeMedia } from '../../types'
import { IconeCoche } from '../Icones'
import AuthPanel from '../compte/AuthPanel'
import ContactForm from './ContactForm'
import PaymentStep from './PaymentStep'
import VignetteVideo from '../VignetteVideo'

export type Brouillon = {
  /** publication = carte dans la grille · publicite = visuel dans l'Espace publicitaire. */
  formule: Formule
  nom: string
  telephone: string
  email: string
  titre: string
  description: string
  /** Lien ouvert au clic (publicité uniquement, facultatif). */
  lien: string
  fichier: File | null
  /** Adresse locale (blob:) du fichier choisi : sert à l'aperçu, rien n'est envoyé. */
  apercu: string | null
  typeMedia: TypeMedia | null
  /** Tous les médias, recadrés (1er = couverture). fichier / apercu / typeMedia = le 1er. */
  medias: MediaEdite[]
  accepte: boolean
}

const VIDE: Brouillon = {
  formule: 'publication',
  nom: '',
  telephone: '',
  email: '',
  titre: '',
  description: '',
  lien: '',
  fichier: null,
  apercu: null,
  typeMedia: null,
  medias: [],
  accepte: false,
}

// Tant que tout est gratuit (PAIEMENT_ACTIF = false), l'étape « Paiement » n'existe pas.
type Etape = 'formulaire' | 'paiement' | 'merci'

const glisse = {
  initial: { opacity: 0, x: 16 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -16 },
  transition: { duration: 0.26, ease: [0.2, 0.7, 0.2, 1] as const },
}

/** Section Publier : formulaire + aperçus → (paiement par QR, si actif) → confirmation. */
export default function Contact() {
  const { utilisateur, pret } = useSession()
  const { aller } = useNavigation()
  // Gardés en mémoire tant que la page est ouverte : quitter « Publier » puis revenir ne vide plus le formulaire.
  const [etape, setEtape] = useEtatGarde<Etape>('publier-etape', 'formulaire')
  const [brouillon, setBrouillon] = useEtatGarde<Brouillon>('publier-brouillon', VIDE)
  const [resultat, setResultat] = useEtatGarde<{ mode: 'supabase' | 'demo'; reference: string } | null>('publier-resultat', null)
  const zone = useRef<HTMLDivElement>(null)
  const [envoi, setEnvoi] = useState(false)
  const [erreurEnvoi, setErreurEnvoi] = useState('')
  // Écran affiché dans l'assistant : la miniature apparaît floutée en fond sur « Titre et description ».
  const [ecranForm, setEcranForm] = useEtatGarde('publier-ecran-fond', 0)

  // (L'aperçu n'est plus libéré en quittant la section : le brouillon est gardé pour le retour.
  //  Il l'est en recommençant une nouvelle demande.)

  // L'e-mail du compte est proposé par défaut.
  useEffect(() => {
    if (utilisateur?.email && !utilisateur.email.endsWith('.local')) {
      setBrouillon((b) => (b.email ? b : { ...b, email: utilisateur.email }))
    }
  }, [utilisateur?.email])

  const changerEtape = (e: Etape) => {
    setEtape(e)
    zone.current?.scrollTo({ top: 0 })
  }

  /** Formulaire validé : étape de paiement si elle est active, sinon envoi immédiat (gratuit). */
  const valider = async (b: Brouillon) => {
    if (PAIEMENT_ACTIF) return changerEtape('paiement')
    if (!b.medias.length || envoi) return
    setEnvoi(true)
    setErreurEnvoi('')
    try {
      await backend.creerDemande({
        formule: b.formule,
        nom: b.nom.trim(),
        telephone: b.telephone.trim(),
        email: b.email.trim(),
        titre: b.titre.trim(),
        description: b.description.trim(),
        lien: b.formule === 'publicite' ? b.lien.trim() : '',
        medias: b.medias,
        montant: 0,
        operateur: '',
        refTransaction: '',
      })
      setResultat({ mode: backend.mode, reference: '' })
      changerEtape('merci')
    } catch (err) {
      setErreurEnvoi(err instanceof Error ? err.message : "L'envoi a échoué. Réessayez dans un instant.")
    } finally {
      setEnvoi(false)
    }
  }

  const recommencer = () => {
    if (brouillon.apercu) URL.revokeObjectURL(brouillon.apercu)
    // Nouvelle demande : on oublie aussi les photos et l'écran du formulaire précédent.
    oublier('publier-')
    setBrouillon({ ...VIDE, email: brouillon.email })
    setResultat(null)
    changerEtape('formulaire')
  }

  // Pas connecté : on propose tout de suite de créer un compte ou de se connecter.
  if (!pret) return <div className="surface rounded-xl p-6 text-sm text-gris fit:h-full">Chargement…</div>
  if (!utilisateur) {
    return (
      <div className="surface defile rounded-xl px-5 py-8 fit:h-full">
        <div className="mx-auto mb-6 max-w-sm text-center">
          <h2 className="text-[22px] font-semibold text-white">Publier sur Balkanos</h2>
          <p className="mt-1.5 text-[14px] text-gris">Créez un compte ou connectez-vous pour commencer.</p>
        </div>
        <AuthPanel inscriptionDabord />
      </div>
    )
  }

  return (
    <div className="surface relative isolate flex flex-col overflow-hidden rounded-xl fit:h-full">
      <h2 className="sr-only">Publier sur Balkanos</h2>

      {/* La miniature, très floutée, derrière le titre et la description (rien ne bouge). */}
      {brouillon.apercu && (
        <div
          aria-hidden
          className={`pointer-events-none absolute inset-0 overflow-hidden transition-opacity duration-700 ${
            etape === 'formulaire' && ecranForm === 2 ? 'opacity-100' : 'opacity-0'
          }`}
        >
          {brouillon.typeMedia === 'video' ? (
            <VignetteVideo src={brouillon.apercu} className="absolute inset-0 h-full w-full scale-125 object-cover blur-[38px] saturate-[1.3]" />
          ) : (
            <img src={brouillon.apercu} alt="" className="absolute inset-0 h-full w-full scale-125 object-cover blur-[38px] saturate-[1.3]" />
          )}
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(8,8,10,0.62)_0%,rgba(8,8,10,0.5)_45%,rgba(8,8,10,0.78)_100%)]" />
        </div>
      )}

      {/* Cette zone défile si le contenu est plus haut que l'écran. */}
      <div ref={zone} className="defile relative flex min-h-0 flex-1 flex-col p-4 xl:p-6">
        <AnimatePresence mode="wait">
          {etape === 'formulaire' && (
            <motion.div key="formulaire" {...glisse} className="flex flex-1 flex-col">
              <ContactForm brouillon={brouillon} onChange={setBrouillon} onValider={valider} envoi={envoi} erreurEnvoi={erreurEnvoi} onEcran={setEcranForm} />
            </motion.div>
          )}

          {etape === 'paiement' && (
            <motion.div key="paiement" {...glisse}>
              <PaymentStep
                brouillon={brouillon}
                onRetour={() => changerEtape('formulaire')}
                onEnvoye={(mode, reference) => {
                  setResultat({ mode, reference })
                  changerEtape('merci')
                }}
              />
            </motion.div>
          )}

          {etape === 'merci' && (
            <motion.div key="merci" {...glisse} className="mx-auto flex w-full max-w-[440px] flex-1 flex-col items-center justify-center gap-5 px-4 py-8 text-center">
              <motion.span
                initial={{ scale: 0.4, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 260, damping: 16, delay: 0.1 }}
                className="flex h-24 w-24 items-center justify-center rounded-full border-2 border-rouge text-white shadow-[0_0_40px_-6px_rgba(227,38,47,0.8)]"
              >
                <IconeCoche taille={46} />
              </motion.span>
              <p role="status" className="text-[26px] font-semibold text-white">
                C’est envoyé
              </p>
              {resultat?.reference && (
                <p className="text-sm text-gris">
                  Référence indiquée : <span className="font-jura font-semibold text-texte">{resultat.reference}</span>
                </p>
              )}
              {resultat?.mode === 'demo' && (
                <p className="max-w-md rounded-lg border border-trait bg-white/[0.03] px-3 py-2 text-xs leading-relaxed text-gris">
                  Mode démo : la demande est enregistrée uniquement dans ce navigateur. Pour la valider, ouvrez « Connexion » puis
                  « Entrer comme administratrice (démo) ».
                </p>
              )}
              <div className="mt-4 flex w-full flex-col gap-2">
                <button
                  type="button"
                  data-spark
                  onClick={recommencer}
                  className="h-14 w-full rounded-2xl bg-rouge text-[18px] font-semibold text-white shadow-[0_0_30px_-8px_rgba(227,38,47,0.8)] transition-[filter] duration-200 hover:brightness-110"
                >
                  Publier autre chose
                </button>
                <button type="button" onClick={() => aller('compte')} className="h-11 w-full text-[16px] font-medium text-gris transition-colors hover:text-white">
                  Suivre ma demande
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
