import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { backend } from '../../lib/backend'
import { useNavigation } from '../../lib/session'
import { IconeCoche, IconeOeil, IconeOeilBarre } from '../Icones'

/**
 * S'ouvre quand la personne arrive par le lien « Mot de passe oublié » reçu par e-mail :
 * elle choisit son nouveau mot de passe (deux fois), puis elle est connectée.
 */
export default function NouveauMotDePasse() {
  const id = useId()
  const { aller } = useNavigation()
  const [ouvert, setOuvert] = useState(false)
  const [mdp, setMdp] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [voir, setVoir] = useState(false)
  const [erreur, setErreur] = useState('')
  const [attente, setAttente] = useState(false)
  const [fait, setFait] = useState(false)

  useEffect(() => backend.ecouterRecuperation(() => setOuvert(true)), [])

  const fermer = () => {
    setOuvert(false)
    setMdp('')
    setConfirmation('')
    setErreur('')
    setFait(false)
  }

  const enregistrer = async (e: FormEvent) => {
    e.preventDefault()
    if (mdp.length < 8) return setErreur('Mot de passe : 8 caractères minimum.')
    if (mdp !== confirmation) return setErreur('Les deux mots de passe ne sont pas identiques.')
    setAttente(true)
    setErreur('')
    try {
      await backend.changerMotDePasse(mdp)
      setFait(true)
    } catch (err) {
      setErreur(err instanceof Error ? err.message : 'Une erreur est survenue.')
    } finally {
      setAttente(false)
    }
  }

  const champ = (valeur: string, changer: (v: string) => void, suffixe: string, etiquette: string) => (
    <div>
      <label htmlFor={`${id}-${suffixe}`} className="mb-1 block text-xs font-medium text-texte/85">
        {etiquette}
      </label>
      <div className="relative">
        <input
          id={`${id}-${suffixe}`}
          className="champ pr-12"
          type={voir ? 'text' : 'password'}
          value={valeur}
          maxLength={72}
          autoComplete="new-password"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => changer(e.target.value)}
        />
        <button
          type="button"
          onClick={() => setVoir((v) => !v)}
          aria-label={voir ? 'Cacher le mot de passe' : 'Afficher le mot de passe'}
          aria-pressed={voir}
          className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-white/60 transition-colors hover:bg-white/10 hover:text-white"
        >
          {voir ? <IconeOeilBarre taille={20} /> : <IconeOeil taille={20} />}
        </button>
      </div>
    </div>
  )

  return createPortal(
    <AnimatePresence>
      {ouvert && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Nouveau mot de passe"
            initial={{ y: 16, scale: 0.98 }}
            animate={{ y: 0, scale: 1 }}
            exit={{ y: 10, scale: 0.98 }}
            transition={{ duration: 0.25, ease: [0.2, 0.7, 0.2, 1] }}
            className="surface w-full max-w-sm rounded-2xl p-6"
          >
            {fait ? (
              <div className="flex flex-col items-center gap-3 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full border border-[#2ecc71]/70 text-[#4ee08a] shadow-[0_0_22px_-4px_rgba(46,204,113,0.7)]">
                  <IconeCoche taille={22} strokeWidth={2.6} />
                </span>
                <p className="text-[17px] font-semibold text-white">Mot de passe changé</p>
                <p className="text-[13px] leading-relaxed text-gris">Vous êtes connecté. La prochaine fois, utilisez ce nouveau mot de passe.</p>
                <button
                  type="button"
                  data-spark
                  onClick={() => {
                    fermer()
                    aller('compte')
                  }}
                  className="glare mt-2 h-11 w-full rounded-xl bg-white text-sm font-semibold text-black"
                >
                  Aller à mon compte
                </button>
              </div>
            ) : (
              <form onSubmit={enregistrer} noValidate className="flex flex-col gap-3">
                <div>
                  <p className="text-[17px] font-semibold text-white">Choisissez un nouveau mot de passe</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-gris">8 caractères minimum. Tapez-le deux fois pour éviter une faute de frappe.</p>
                </div>
                {champ(mdp, setMdp, 'nouveau', 'Nouveau mot de passe')}
                {champ(confirmation, setConfirmation, 'confirmation', 'Confirmez le mot de passe')}
                {erreur && (
                  <p role="alert" className="text-xs font-medium leading-relaxed text-[#ff6b72]">
                    {erreur}
                  </p>
                )}
                <button
                  type="submit"
                  data-spark
                  disabled={attente}
                  className="glare mt-1 h-11 rounded-xl bg-white text-sm font-semibold text-black shadow-[0_0_28px_-6px_rgba(255,255,255,0.55)] transition-[filter,opacity] duration-200 hover:brightness-110 disabled:opacity-60"
                >
                  {attente ? 'Patientez…' : 'Enregistrer le mot de passe'}
                </button>
                <button type="button" onClick={fermer} className="h-9 text-[13px] font-medium text-gris transition-colors hover:text-white">
                  Plus tard
                </button>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
