import { useId, useState, type FormEvent } from 'react'
import { useSession } from '../../lib/session'

/**
 * Préférences du compte : pseudo (affiché avec les commentaires).
 * Les vidéos démarrent toujours toutes seules, avec le son, pour tout le monde (pas d'option).
 */
export default function Preferences() {
  const id = useId()
  const { utilisateur, majProfil } = useSession()
  const [pseudo, setPseudo] = useState(utilisateur?.pseudo ?? '')
  const [message, setMessage] = useState<{ texte: string; erreur: boolean } | null>(null)
  const [envoi, setEnvoi] = useState(false)

  const enregistrer = async (e: FormEvent) => {
    e.preventDefault()
    if (pseudo.trim().length < 2) return setMessage({ texte: 'Le pseudo doit faire au moins 2 caractères.', erreur: true })
    setEnvoi(true)
    setMessage(null)
    try {
      await majProfil({ pseudo: pseudo.trim() })
      setMessage({ texte: 'Préférences enregistrées.', erreur: false })
    } catch (err) {
      setMessage({ texte: err instanceof Error ? err.message : "L'enregistrement a échoué.", erreur: true })
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <form onSubmit={enregistrer} noValidate className="flex max-w-xl flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-pseudo`} className="mb-1 block text-xs font-medium text-texte/85">
            Pseudo <span className="font-normal text-gris">(affiché avec vos commentaires)</span>
          </label>
          <input id={`${id}-pseudo`} className="champ" maxLength={30} value={pseudo} onChange={(e) => setPseudo(e.target.value)} />
        </div>
        <div>
          <label htmlFor={`${id}-email`} className="mb-1 block text-xs font-medium text-texte/85">
            E-mail du compte
          </label>
          <input id={`${id}-email`} className="champ opacity-60" value={utilisateur?.email ?? ''} readOnly />
        </div>
      </div>

      {message && (
        <p role="status" className={`text-xs font-medium ${message.erreur ? 'text-[#ff6b72]' : 'text-white'}`}>
          {message.texte}
        </p>
      )}

      <button
        type="submit"
        data-spark
        disabled={envoi}
        className="glare h-11 self-start rounded-xl bg-white px-6 text-sm font-semibold text-black shadow-[0_0_28px_-6px_rgba(255,255,255,0.55)] transition-[filter,opacity] duration-200 hover:brightness-110 disabled:opacity-60"
      >
        {envoi ? 'Enregistrement…' : 'Enregistrer'}
      </button>
    </form>
  )
}
