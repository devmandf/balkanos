import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import MaintenirPourConfirmer from './MaintenirPourConfirmer'
import { LIMITES } from '../config'
import { backend } from '../lib/backend'
import { ilYA } from '../lib/outils'
import { useNavigation, useSession } from '../lib/session'
import type { Commentaire } from '../types'
import { useRetour } from '../lib/retour'
import { useTelephone } from '../lib/telephone'
import { IconeCorbeille, IconeEnvoyer, IconeFermer } from './Icones'

/**
 * Commentaires d'une image ou d'une vidéo : messages très courts, le plus récent en haut.
 * Les 50 premiers s'affichent ; la suite se charge toute seule quand on descend en bas. Il faut être connecté pour écrire ; tout le monde peut lire.
 */
export default function Commentaires({ mediaId }: { mediaId: string }) {
  const id = useId()
  const { utilisateur } = useSession()
  const { aller } = useNavigation()
  const [liste, setListe] = useState<Commentaire[] | null>(null)
  // Nombre total de commentaires, et s'il en reste à charger plus bas.
  const [total, setTotal] = useState(0)
  const [reste, setReste] = useState(false)
  const [suite, setSuite] = useState(false)
  const bas = useRef<HTMLLIElement>(null)
  // Téléphone : panneau plein écran des commentaires (fermé par ✕ ou le bouton retour du téléphone).
  const telephone = useTelephone()
  const [panneau, setPanneau] = useState(false)
  useRetour(panneau, () => setPanneau(false))
  // Échap ferme d'abord le panneau (pas toute la publication).
  useEffect(() => {
    if (!panneau) return
    const touche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      e.preventDefault()
      setPanneau(false)
    }
    window.addEventListener('keydown', touche, true)
    return () => window.removeEventListener('keydown', touche, true)
  }, [panneau])
  const [texte, setTexte] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState('')

  useEffect(() => {
    let actif = true
    setListe(null)
    setReste(false)
    backend
      .commentaires(mediaId)
      .then((r) => {
        if (!actif) return
        setListe(r.liste)
        setTotal(r.total)
        setReste(r.liste.length < r.total)
      })
      .catch(() => actif && setListe([]))
    return () => {
      actif = false
    }
    // On recharge aussi quand la personne connectée change (pour savoir quels messages sont les siens).
  }, [mediaId, utilisateur?.id])

  // Arrivé en bas de la liste : on charge les commentaires suivants (plus anciens), tout seuls.
  useEffect(() => {
    const el = bas.current
    if (!el || !reste || suite || !liste?.length) return
    const dernier = liste[liste.length - 1]
    const obs = new IntersectionObserver(
      (entrees) => {
        if (!entrees.some((e) => e.isIntersecting)) return
        obs.disconnect()
        setSuite(true)
        backend
          .commentaires(mediaId, dernier)
          .then((r) => {
            setListe((l) => {
              const deja = new Set((l ?? []).map((c) => c.id))
              const tout = [...(l ?? []), ...r.liste.filter((c) => !deja.has(c.id))]
              setReste(r.liste.length > 0 && tout.length < r.total)
              return tout
            })
            setTotal(r.total)
          })
          .catch(() => setReste(false))
          .finally(() => setSuite(false))
      },
      // On commence un peu avant d'arriver tout en bas, pour que la suite soit déjà là.
      { root: el.closest('ul'), rootMargin: '0px 0px 300px 0px' },
    )
    obs.observe(el)
    return () => obs.disconnect()
    // `panneau` : sur téléphone, la liste n'existe qu'une fois le panneau ouvert.
  }, [liste, reste, suite, mediaId, panneau])

  const envoyer = async (e: FormEvent) => {
    e.preventDefault()
    if (!texte.trim() || envoi) return
    setEnvoi(true)
    setErreur('')
    try {
      const nouveau = await backend.commenter(mediaId, texte)
      setListe((l) => [nouveau, ...(l ?? [])]) // le plus récent en haut
      setTotal((t) => t + 1)
      setTexte('')
    } catch (err) {
      setErreur(err instanceof Error ? err.message : "L'envoi a échoué.")
    } finally {
      setEnvoi(false)
    }
  }

  const supprimer = async (c: Commentaire) => {
    setErreur('')
    try {
      await backend.supprimerCommentaire(c.id)
      setListe((l) => (l ?? []).filter((x) => x.id !== c.id))
      setTotal((t) => Math.max(0, t - 1))
    } catch (err) {
      setErreur(err instanceof Error ? err.message : 'Suppression impossible.')
    }
  }

  const peutSupprimer = (c: Commentaire) => c.aMoi || utilisateur?.role === 'admin'

  /** La liste (ordinateur : dans la colonne ; téléphone : dans le panneau). */
  const listeCommentaires = (
    <ul className="defile min-h-16 flex-1 overscroll-contain space-y-2.5 px-5 pb-3 xl:px-6">
      {liste === null && <li className="text-xs text-gris">Chargement…</li>}
      {liste?.length === 0 && (
        <li className="text-xs leading-relaxed text-gris">Aucun commentaire pour le moment. Soyez le premier à réagir.</li>
      )}
      {liste?.map((c) => (
        <li key={c.id} className="group/com rounded-lg border border-trait bg-white/[0.025] px-3 py-2">
          <p className="flex items-baseline gap-2 text-[11px]">
            <span className="truncate font-semibold text-white">{c.pseudo}</span>
            <span className="shrink-0 font-jura text-gris">{ilYA(c.date)}</span>
            {peutSupprimer(c) && (
              <MaintenirPourConfirmer
                onConfirme={() => void supprimer(c)}
                etiquette={`Supprimer le commentaire de ${c.pseudo}`}
                className="ml-auto flex h-6 w-6 shrink-0 items-center justify-center self-center rounded-full text-gris opacity-60 transition-[color,opacity] hover:text-white hover:opacity-100 active:opacity-100"
              >
                <IconeCorbeille taille={13} />
              </MaintenirPourConfirmer>
            )}
          </p>
          <p className="mt-0.5 text-[13px] leading-snug text-texte/90 [overflow-wrap:anywhere]">{c.texte}</p>
        </li>
      ))}
      {/* Repère du bas de la liste : quand il apparaît, la suite se charge. */}
      {reste && (
        <li ref={bas} className="py-2 text-center text-xs text-gris">
          {suite ? 'Chargement…' : '\u00a0'}
        </li>
      )}
    </ul>
  )

  /** Champ pour écrire (ou « Se connecter pour commenter »). `ou` distingue la page du panneau. */
  const saisie = (ou: string) => (
    <div className="shrink-0 border-t border-trait px-5 py-3 xl:px-6">
      {utilisateur ? (
        <form onSubmit={envoyer} className="flex items-center gap-2">
          <label htmlFor={`${id}-champ${ou}`} className="sr-only">
            Votre commentaire ({LIMITES.commentaire} caractères maximum)
          </label>
          <div className="relative min-w-0 flex-1">
            <input
              id={`${id}-champ${ou}`}
              className="champ pr-14"
              placeholder="Votre commentaire…"
              maxLength={LIMITES.commentaire}
              autoComplete="off"
              value={texte}
              onChange={(e) => setTexte(e.target.value)}
            />
            <span
              aria-hidden
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-jura text-[11px] tabular-nums text-gris"
            >
              {texte.length}/{LIMITES.commentaire}
            </span>
          </div>
          <button
            type="submit"
            data-spark
            disabled={envoi || !texte.trim()}
            aria-label="Envoyer le commentaire"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-white text-black transition-opacity disabled:opacity-40"
          >
            <IconeEnvoyer taille={18} />
          </button>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => {
            setPanneau(false)
            aller('compte')
          }}
          className="pilule glare h-11 w-full rounded-[10px] text-[13px] font-semibold text-texte transition-[color,text-shadow] duration-300 hover:lueur"
        >
          Se connecter pour commenter
        </button>
      )}
      {erreur && (
        <p role="alert" className="mt-1.5 text-[11px] font-medium text-[#ff6b72]">
          {erreur}
        </p>
      )}
    </div>
  )

  const titre = `Commentaires${liste && total > 0 ? ` · ${total}` : ''}`

  // Partout : un bouton « Commentaires · n » ouvre le panneau des commentaires (fermé par ✕, Échap ou le bouton retour).
  // Téléphone : panneau plein écran. Ordinateur : il recouvre la colonne de la publication.
  const panneauOuvert = (
    <AnimatePresence>
      {panneau && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby={`${id}-titre`}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.22, ease: [0.2, 0.7, 0.2, 1] }}
          className={`flex flex-col overscroll-none ${
            telephone ? 'surface fixed inset-0 z-[60]' : 'absolute inset-0 z-30 [background:var(--color-surface-haut)]'
          }`}
        >
          <div className="flex shrink-0 touch-none items-center justify-between border-b border-trait py-2 pl-5 pr-3 pt-[max(8px,env(safe-area-inset-top))] xl:pl-6">
            <h3 id={`${id}-titre`} className="font-jura text-[12px] font-semibold uppercase tracking-[0.2em] text-gris">
              {titre}
            </h3>
            <button
              type="button"
              onClick={() => setPanneau(false)}
              aria-label="Fermer les commentaires"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.06] text-white transition-colors hover:bg-white/[0.14]"
            >
              <IconeFermer taille={20} />
            </button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col pt-3">{listeCommentaires}</div>
          <div className="touch-none pb-[env(safe-area-inset-bottom)] [transform:translateZ(0)]">{saisie('-panneau')}</div>
        </motion.div>
      )}
    </AnimatePresence>
  )

  return (
    // touch-none : un glissé sur la bande du bas ne fait plus bouger la page (ni la barre d'adresse du téléphone,
    // qui décalait la bande et la laissait vide) ; les appuis sur les boutons marchent toujours.
    <section
      aria-label="Commentaires"
      // (Sur ordinateur, pas de « transform » ici : le panneau doit recouvrir toute la colonne, pas seulement cette bande.)
      className={`shrink-0 touch-none border-t border-trait pb-[env(safe-area-inset-bottom)] ${telephone ? '[transform:translateZ(0)]' : ''}`}
    >
      <div className="px-5 py-3 xl:px-6">
        <button
          type="button"
          onClick={() => setPanneau(true)}
          className="pilule glare h-11 w-full rounded-[10px] text-[13px] font-semibold text-texte transition-[color,text-shadow] duration-300 hover:lueur"
        >
          Commentaires · {liste === null ? '…' : total}
        </button>
      </div>
      {telephone ? createPortal(panneauOuvert, document.body) : panneauOuvert}
    </section>
  )
}
