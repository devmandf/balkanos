import { useCallback, useEffect, useRef, useState } from 'react'
import { LIMITES, NOM_SITE, OPERATEURS } from '../../config'
import { backend } from '../../lib/backend'
import { FORMATS_ACCEPTES, verifierFichier } from '../../lib/fichiers'
import { NOM_FORMULE, dateCourte, enregistrerFichier, lienPropre, prix, slug, tarif } from '../../lib/outils'
import { useNavigation } from '../../lib/session'
import { MAX_EPINGLES, type Demande, type Statut, type TypeMedia } from '../../types'
import Recadreur, { CADRAGE_DEPART, recadrer, type Cadrage } from '../contact/Recadreur'
import { IconeCoche, IconeCorbeille, IconeCrayon, IconeFermer, IconeHorloge, IconePunaise, IconeTelecharger } from '../Icones'

const JOUR = 24 * 60 * 60 * 1000

const STATUTS: Record<Statut | 'termine', { nom: string; classe: string; Icone: typeof IconeCoche }> = {
  en_attente: { nom: 'En attente', classe: 'border-rouge bg-rouge text-white', Icone: IconeHorloge },
  publie: { nom: 'En ligne', classe: 'border-[#2ecc71] bg-[#2ecc71]/15 text-[#4ee08a]', Icone: IconeCoche },
  refuse: { nom: 'Refusée', classe: 'border-white/20 text-gris', Icone: IconeFermer },
  termine: { nom: 'Terminée', classe: 'border-white/20 text-gris', Icone: IconeHorloge },
}

/** « Affichage terminé » : contenu accepté dont la durée d'affichage est passée. */
const termine = (d: Demande) => echeance(d) === 'Affichage terminé'

export function BadgeStatut({ d }: { d: Demande }) {
  const { nom, classe, Icone } = STATUTS[termine(d) ? 'termine' : d.statut]
  return (
    <span className={`inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold ${classe}`}>
      <Icone taille={12} strokeWidth={2.4} />
      {nom}
    </span>
  )
}

/** Contenu ajouté directement par l'admin (onglet « Publier un contenu ») : il n'a pas de date de fin. */
const directe = (d: Demande) => d.nom === NOM_SITE && !d.telephone

/** « En ligne jusqu'au 24 nov. 2026 » pour un contenu de membre accepté (payant ou gratuit). */
function echeance(d: Demande): string | null {
  if (d.statut !== 'publie' || !d.datePublication) return null
  if (directe(d)) return 'En ligne (sans date de fin)'
  const fin = new Date(d.datePublication).getTime() + tarif(d.formule).jours * JOUR
  return fin > Date.now() ? `En ligne jusqu'au ${dateCourte(new Date(fin).toISOString())}` : 'Affichage terminé'
}

function Vignette({ d, lecture = false }: { d: Demande; lecture?: boolean }) {
  return (
    <span className={`block shrink-0 overflow-hidden rounded-lg bg-black ${lecture ? 'h-28 w-full sm:w-44' : 'h-16 w-24'}`}>
      {!d.urlMedia ? null : d.typeMedia === 'video' ? (
        <video src={d.urlMedia} controls={lecture} muted playsInline preload="metadata" className="h-full w-full object-cover" />
      ) : (
        <img src={d.urlMedia} alt="" className="h-full w-full object-cover" />
      )}
    </span>
  )
}

function useDemandes(charge: () => Promise<Demande[]>) {
  const [demandes, setDemandes] = useState<Demande[] | null>(null)
  const [erreur, setErreur] = useState('')
  const recharger = useCallback(() => {
    charge()
      .then((l) => {
        setDemandes(l)
        setErreur('')
      })
      .catch((e: unknown) => setErreur(e instanceof Error ? e.message : 'Chargement impossible.'))
  }, [charge])
  useEffect(recharger, [recharger])
  return { demandes, erreur, setErreur, recharger }
}

const chargerLesMiennes = () => backend.mesDemandes()
const chargerToutes = () => backend.toutesLesDemandes()

const boutonSecondaire =
  'pilule flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-texte transition-[color,text-shadow] duration-300 hover:lueur'

/* ================================================================ Membre */

/** Tableau de bord du membre : où en est chaque demande. */
export function MesDemandes() {
  const { aller, rafraichir } = useNavigation()
  const { demandes, erreur, setErreur, recharger } = useDemandes(chargerLesMiennes)
  const [edition, setEdition] = useState<Edition | null>(null)
  const [aSupprimer, setASupprimer] = useState<string | null>(null)
  const [occupe, setOccupe] = useState<string | null>(null)

  const supprimer = async (id: string) => {
    setErreur('')
    setOccupe(id)
    try {
      await backend.supprimerMaDemande(id)
      recharger()
      rafraichir() // si elle était en ligne, elle disparaît du site
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'La suppression a échoué.')
    } finally {
      setOccupe(null)
      setASupprimer(null)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-gris">Suivez ici l'avancement de vos envois.</p>
        <div className="flex gap-2">
          <button type="button" onClick={recharger} className={boutonSecondaire}>
            Actualiser
          </button>
          <button type="button" data-spark onClick={() => aller('publier')} className="h-9 rounded-lg bg-white px-3 text-xs font-semibold text-black">
            Publier un contenu
          </button>
        </div>
      </div>

      {erreur && (
        <p role="alert" className="text-xs font-medium text-[#ff6b72]">
          {erreur}
        </p>
      )}
      {demandes === null && !erreur && <p className="text-sm text-gris">Chargement…</p>}
      {demandes?.length === 0 && (
        <p className="rounded-xl border border-dashed border-white/15 px-4 py-8 text-center text-sm text-gris">
          Vous n'avez encore rien envoyé. Cliquez sur « Publier un contenu » pour commencer.
        </p>
      )}

      <ul className="flex flex-col gap-2.5">
        {demandes?.map((d) => (
          <li key={d.id} className={`rounded-xl border border-trait bg-white/[0.025] p-3 transition-opacity ${occupe === d.id ? 'opacity-60' : ''}`}>
            <div className="flex gap-3">
              <Vignette d={d} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 text-sm font-semibold leading-snug text-white [overflow-wrap:anywhere]">{d.titre}</p>
                  <BadgeStatut d={d} />
                </div>
                {d.description && <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-texte/80 [overflow-wrap:anywhere]">{d.description}</p>}
                {d.statut === 'refuse' && d.motifRefus && <p className="mt-1 text-xs text-[#ff6b72]">Motif : {d.motifRefus}</p>}
              </div>
            </div>

            {edition?.id === d.id ? (
              <FormulaireModification
                d={d}
                membre
                edition={edition}
                onChange={setEdition}
                onFermer={() => setEdition(null)}
                onEnregistre={() => {
                  setEdition(null)
                  recharger()
                  rafraichir()
                }}
              />
            ) : aSupprimer === d.id ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-trait pt-3">
                <p className="flex-1 text-xs text-texte/85">Supprimer définitivement cette demande ?</p>
                <button
                  type="button"
                  disabled={occupe === d.id}
                  onClick={() => void supprimer(d.id)}
                  className="h-9 rounded-lg border border-rouge/70 px-3 text-xs font-semibold text-[#ff6b72] hover:bg-rouge/15"
                >
                  Oui, supprimer
                </button>
                <button type="button" onClick={() => setASupprimer(null)} className={boutonSecondaire}>
                  Annuler
                </button>
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-trait pt-3">
                <button
                  type="button"
                  disabled={occupe === d.id}
                  onClick={() => setEdition({ id: d.id, titre: d.titre, description: d.description, lien: d.lien, fichier: null })}
                  className={boutonSecondaire}
                >
                  <IconeCrayon taille={14} />
                  Modifier
                </button>
                <span className="flex-1" />
                <button
                  type="button"
                  disabled={occupe === d.id}
                  onClick={() => setASupprimer(d.id)}
                  aria-label="Supprimer ma demande"
                  title="Supprimer"
                  className="flex h-9 w-11 items-center justify-center rounded-lg border border-rouge/50 bg-rouge/15 text-[#ff6b72] transition-colors hover:bg-rouge hover:text-white disabled:opacity-50"
                >
                  <IconeCorbeille taille={20} />
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

/* ================================================================= Admin */

type Filtre = Statut | 'toutes' | 'epingles'
const FILTRES: { id: Filtre; nom: string }[] = [
  { id: 'en_attente', nom: 'En attente' },
  { id: 'publie', nom: 'En ligne' },
  { id: 'epingles', nom: 'Épinglés' },
  { id: 'refuse', nom: 'Refusées' },
  { id: 'toutes', nom: 'Toutes' },
]

/** Espace admin : voir, accepter, refuser, télécharger, supprimer les demandes reçues. */
export function DemandesRecues() {
  const { rafraichir } = useNavigation()
  const { demandes, erreur, setErreur, recharger } = useDemandes(chargerToutes)
  const [filtre, setFiltre] = useState<Filtre>('en_attente')
  const [refus, setRefus] = useState<{ id: string; motif: string } | null>(null)
  const [aSupprimer, setASupprimer] = useState<string | null>(null)
  const [occupe, setOccupe] = useState<string | null>(null)
  const [edition, setEdition] = useState<Edition | null>(null)

  const agir = async (id: string, action: () => Promise<void>, rechargerApres = true) => {
    setErreur('')
    setOccupe(id)
    try {
      await action()
      if (rechargerApres) {
        recharger()
        rafraichir() // met à jour la grille et l'espace publicitaire
      }
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Action impossible.')
    } finally {
      setOccupe(null)
    }
  }

  const telecharger = (d: Demande) =>
    agir(
      d.id,
      async () => {
        const blob = await backend.telechargerMedia(d)
        const extension = blob.type.split('/')[1]?.replace('jpeg', 'jpg') || (d.typeMedia === 'video' ? 'mp4' : 'jpg')
        enregistrerFichier(blob, `balkanos-${slug(d.titre)}.${extension}`)
      },
      false,
    )

  const dansFiltre = (d: Demande, f: Filtre) => f === 'toutes' || (f === 'epingles' ? d.epingle : d.statut === f)
  const compte = (f: Filtre) => (demandes ?? []).filter((d) => dansFiltre(d, f)).length
  const visibles = (demandes ?? []).filter((d) => dansFiltre(d, filtre))
  const nbEpingles = compte('epingles')

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Filtrer les demandes" className="flex flex-wrap gap-1.5">
          {FILTRES.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filtre === f.id}
              onClick={() => setFiltre(f.id)}
              className={`h-9 rounded-lg border px-3 text-xs font-semibold transition-colors duration-200 ${
                filtre === f.id ? 'border-white/55 bg-white/8 text-white' : 'border-trait text-gris hover:text-white'
              }`}
            >
              {f.nom}{' '}
              <span className="ml-1 font-jura tabular-nums opacity-70">
                {compte(f.id)}
                {f.id === 'epingles' && `/${MAX_EPINGLES}`}
              </span>
            </button>
          ))}
        </div>
        <button type="button" onClick={recharger} className={boutonSecondaire}>
          Actualiser
        </button>
      </div>

      {erreur && (
        <p role="alert" className="text-xs font-medium text-[#ff6b72]">
          {erreur}
        </p>
      )}
      {demandes === null && !erreur && <p className="text-sm text-gris">Chargement…</p>}
      {demandes && visibles.length === 0 && (
        <p className="rounded-xl border border-dashed border-white/15 px-4 py-8 text-center text-sm text-gris">Aucune demande dans cette liste.</p>
      )}

      <ul className="flex flex-col gap-3">
        {visibles.map((d) => (
          <li key={d.id} className={`rounded-xl border border-trait bg-white/[0.025] p-3 transition-opacity ${occupe === d.id ? 'opacity-60' : ''}`}>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Vignette d={d} lecture />

              <div className="min-w-0 flex-1 text-xs leading-relaxed text-texte/80">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 text-sm font-semibold leading-snug text-white [overflow-wrap:anywhere]">{d.titre}</p>
                  <span className="flex shrink-0 gap-1.5">
                    {d.epingle && (
                      <span className="inline-flex h-6 items-center gap-1 rounded-full border border-rouge/70 px-2.5 text-[11px] font-semibold text-white">
                        <IconePunaise taille={12} strokeWidth={2.2} />
                        Épinglé
                      </span>
                    )}
                    <BadgeStatut d={d} />
                  </span>
                </div>
                {d.modifieeLe && d.statut === 'en_attente' && (
                  <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-md border border-rouge/50 bg-rouge/10 px-2 py-0.5 text-[11px] font-semibold text-white">
                    <IconeCrayon taille={12} />
                    Modifiée par la personne le {dateCourte(d.modifieeLe)} : à revérifier
                  </p>
                )}
                {d.description && <p className="mt-1.5 [overflow-wrap:anywhere]">{d.description}</p>}
                {d.lien && (
                  <p className="mt-1 [overflow-wrap:anywhere]">
                    Lien :{' '}
                    <a href={d.lien} target="_blank" rel="noopener noreferrer" className="text-white underline decoration-white/40 underline-offset-2">
                      {d.lien}
                    </a>
                  </p>
                )}
                {!directe(d) ? (
                  <dl className="mt-2 grid gap-x-4 gap-y-0.5 rounded-lg bg-black/25 px-3 py-2 sm:grid-cols-2">
                    <div>
                      <dt className="inline text-gris">Nom : </dt>
                      <dd className="inline text-texte">{d.nom}</dd>
                    </div>
                    <div>
                      <dt className="inline text-gris">Téléphone : </dt>
                      <dd className="inline font-jura font-semibold text-texte">{d.telephone}</dd>
                    </div>
                    {d.montant > 0 && (
                    <>
                    <div>
                      <dt className="inline text-gris">Paiement : </dt>
                      <dd className="inline text-texte">
                        {prix(d.montant)} · {OPERATEURS.find((o) => o.id === d.operateur)?.nom ?? d.operateur}
                      </dd>
                    </div>
                    <div>
                      <dt className="inline text-gris">Référence : </dt>
                      <dd className="inline font-jura font-semibold text-white">{d.refTransaction}</dd>
                    </div>
                    </>
                    )}
                    {d.email && (
                      <div className="sm:col-span-2">
                        <dt className="inline text-gris">E-mail : </dt>
                        <dd className="inline text-texte [overflow-wrap:anywhere]">{d.email}</dd>
                      </div>
                    )}
                  </dl>
                ) : (
                  <p className="mt-1.5 text-gris">Contenu ajouté directement par l'administration.</p>
                )}
                {d.statut === 'refuse' && d.motifRefus && <p className="mt-1.5 text-[#ff6b72]">Motif du refus : {d.motifRefus}</p>}
                <p className="mt-2 font-jura text-gris">
                  {NOM_FORMULE[d.formule]} · {d.typeMedia === 'video' ? 'Vidéo' : 'Image'} · reçue le {dateCourte(d.date)}
                  {d.modifieeLe && ` · modifiée le ${dateCourte(d.modifieeLe)}`}
                  {echeance(d) && ` · ${echeance(d)}`}
                </p>
              </div>
            </div>

            {edition?.id === d.id ? (
              <FormulaireModification
                d={d}
                edition={edition}
                onChange={setEdition}
                onFermer={() => setEdition(null)}
                onEnregistre={() => {
                  setEdition(null)
                  recharger()
                  rafraichir() // met à jour la grille et l'espace publicitaire
                }}
              />
            ) : (
            /* Actions */
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-trait pt-3">
              {refus?.id === d.id ? (
                <>
                  <input
                    className="champ h-9 min-h-0 min-w-40 flex-1 text-xs"
                    placeholder="Motif du refus (facultatif, visible par la personne)"
                    maxLength={160}
                    autoFocus
                    value={refus.motif}
                    onChange={(e) => setRefus({ id: d.id, motif: e.target.value })}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const motif = refus.motif
                      setRefus(null)
                      void agir(d.id, () => backend.changerStatut(d.id, 'refuse', motif))
                    }}
                    className="h-9 rounded-lg border border-rouge/70 px-3 text-xs font-semibold text-[#ff6b72] hover:bg-rouge/15"
                  >
                    Confirmer le refus
                  </button>
                  <button type="button" onClick={() => setRefus(null)} className={boutonSecondaire}>
                    Annuler
                  </button>
                </>
              ) : aSupprimer === d.id ? (
                <>
                  <p className="flex-1 text-xs text-texte/85">Supprimer définitivement cette demande et son fichier ?</p>
                  <button
                    type="button"
                    onClick={() => {
                      setASupprimer(null)
                      void agir(d.id, () => backend.supprimerDemande(d.id))
                    }}
                    className="h-9 rounded-lg border border-rouge/70 px-3 text-xs font-semibold text-[#ff6b72] hover:bg-rouge/15"
                  >
                    Oui, supprimer
                  </button>
                  <button type="button" onClick={() => setASupprimer(null)} className={boutonSecondaire}>
                    Annuler
                  </button>
                </>
              ) : (
                <>
                  {d.statut !== 'publie' && (
                    <button
                      type="button"
                      data-spark
                      disabled={occupe === d.id}
                      onClick={() => void agir(d.id, () => backend.changerStatut(d.id, 'publie'))}
                      className="flex h-9 items-center gap-1.5 rounded-lg bg-white px-3.5 text-xs font-semibold text-black"
                    >
                      <IconeCoche taille={14} strokeWidth={2.6} />
                      Accepter
                    </button>
                  )}
                  {d.statut !== 'refuse' && (
                    <button type="button" disabled={occupe === d.id} onClick={() => setRefus({ id: d.id, motif: '' })} className={boutonSecondaire}>
                      <IconeFermer taille={13} />
                      {d.statut === 'publie' ? 'Retirer du site' : 'Refuser'}
                    </button>
                  )}
                  {d.statut !== 'en_attente' && (
                    <button type="button" disabled={occupe === d.id} onClick={() => void agir(d.id, () => backend.changerStatut(d.id, 'en_attente'))} className={boutonSecondaire}>
                      Remettre en attente
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={occupe === d.id}
                    onClick={() => {
                      setRefus(null)
                      setASupprimer(null)
                      setEdition({ id: d.id, titre: d.titre, description: d.description, lien: d.lien, fichier: null })
                    }}
                    className={boutonSecondaire}
                  >
                    <IconeCrayon taille={14} />
                    Modifier
                  </button>
                  {d.statut === 'publie' && d.formule === 'publication' && (
                    <button
                      type="button"
                      disabled={occupe === d.id || (!d.epingle && nbEpingles >= MAX_EPINGLES)}
                      title={!d.epingle && nbEpingles >= MAX_EPINGLES ? `Déjà ${MAX_EPINGLES} médias épinglés : détachez-en un d'abord.` : undefined}
                      onClick={() => void agir(d.id, () => backend.epingler(d.id, !d.epingle))}
                      className={`${boutonSecondaire} disabled:opacity-40`}
                    >
                      <IconePunaise taille={14} />
                      {d.epingle ? 'Détacher' : 'Épingler'}
                    </button>
                  )}
                  <span className="flex-1" />
                  <button type="button" disabled={occupe === d.id} onClick={() => void telecharger(d)} className={boutonSecondaire}>
                    <IconeTelecharger taille={14} />
                    Télécharger {d.typeMedia === 'video' ? 'la vidéo' : "l'image"}
                  </button>
                  <button
                    type="button"
                    disabled={occupe === d.id}
                    onClick={() => setASupprimer(d.id)}
                    aria-label="Supprimer la demande"
                    title="Supprimer"
                    className="flex h-9 w-11 items-center justify-center rounded-lg border border-rouge/50 bg-rouge/15 text-[#ff6b72] transition-colors hover:bg-rouge hover:text-white disabled:opacity-50"
                  >
                    <IconeCorbeille taille={20} />
                  </button>
                </>
              )}
            </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

/* ======================================================== Modification */

type Edition = {
  id: string
  titre: string
  description: string
  lien: string
  /** Nouveau média choisi (null = garder l'actuel). */
  fichier: { fichier: File; url: string; type: TypeMedia } | null
  /** Cadrage de la nouvelle image (comme à la publication). */
  cadrage?: Cadrage
}

/** Admin : modifier le titre, la description, le lien (publicité) et remplacer le média. */
function FormulaireModification({
  d,
  membre = false,
  edition,
  onChange,
  onFermer,
  onEnregistre,
}: {
  d: Demande
  /** Formulaire ouvert par la personne elle-même (et non par l'admin). */
  membre?: boolean
  edition: Edition
  onChange: (e: Edition) => void
  onFermer: () => void
  onEnregistre: () => void
}) {
  const selecteur = useRef<HTMLInputElement>(null)
  const [erreur, setErreur] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const pub = d.formule === 'publicite'
  const format = pub ? 9 / 16 : 16 / 9

  // Libère l'aperçu du nouveau fichier quand le formulaire se ferme.
  const apercu = useRef<string | null>(null)
  apercu.current = edition.fichier?.url ?? null
  useEffect(
    () => () => {
      if (apercu.current) URL.revokeObjectURL(apercu.current)
    },
    [],
  )

  const choisir = async (f: File | undefined) => {
    if (!f) return
    const url = URL.createObjectURL(f)
    const { type, erreur: refus } = await verifierFichier(f, url)
    if (refus || !type) {
      URL.revokeObjectURL(url)
      setErreur(refus ?? 'Fichier refusé.')
      return
    }
    if (edition.fichier) URL.revokeObjectURL(edition.fichier.url)
    setErreur('')
    onChange({ ...edition, fichier: { fichier: f, url, type }, cadrage: CADRAGE_DEPART })
  }

  const enregistrer = async () => {
    const titre = edition.titre.trim()
    if (titre.length < 3) return setErreur('Le titre doit faire au moins 3 caractères.')
    const lien = pub && edition.lien.trim() ? lienPropre(edition.lien) : ''
    if (pub && edition.lien.trim() && !lien) return setErreur('Lien incorrect. Exemple : https://monsite.sn')
    setEnvoi(true)
    setErreur('')
    try {
      // Nouvelle image : on envoie la partie choisie dans le cadre.
      const nouveau = edition.fichier
      const fichier =
        nouveau?.type === 'image' ? await recadrer(nouveau.url, format, edition.cadrage ?? CADRAGE_DEPART, nouveau.fichier.name) : nouveau?.fichier
      const modification = {
        titre,
        description: edition.description,
        lien,
        fichier,
        typeMedia: nouveau?.type,
      }
      await (membre ? backend.modifierMaDemande(d.id, modification) : backend.modifierDemande(d.id, modification))
      onEnregistre()
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'La modification a échoué.')
      setEnvoi(false)
    }
  }

  const etiquette = 'mb-1 flex items-baseline justify-between gap-3 text-xs font-medium text-texte/85'

  return (
    <div className="mt-3 flex flex-col gap-3 border-t border-trait pt-3">
      <p className="text-xs font-semibold text-white">
        {membre ? 'Modifier votre demande' : `Modifier ${d.statut === 'publie' ? 'la publication en ligne' : 'la demande'}`}
      </p>
      {membre && d.statut === 'publie' && (
        <p className="-mt-1.5 text-[11px] text-gris">Après l’envoi, elle quitte le site le temps que l’équipe la revérifie.</p>
      )}

      <div>
        <label htmlFor={`modif-titre-${d.id}`} className={etiquette}>
          <span>Titre</span>
          <span className="font-jura font-normal tabular-nums text-gris">
            {edition.titre.length}/{LIMITES.titre}
          </span>
        </label>
        <input
          id={`modif-titre-${d.id}`}
          className="champ"
          maxLength={LIMITES.titre}
          value={edition.titre}
          onChange={(e) => onChange({ ...edition, titre: e.target.value })}
        />
      </div>

      <div>
        <label htmlFor={`modif-description-${d.id}`} className={etiquette}>
          <span>Description</span>
          <span className="font-jura font-normal tabular-nums text-gris">
            {edition.description.length}/{LIMITES.description}
          </span>
        </label>
        <textarea
          id={`modif-description-${d.id}`}
          className="champ h-24 resize-none py-2.5 leading-relaxed"
          maxLength={LIMITES.description}
          value={edition.description}
          onChange={(e) => onChange({ ...edition, description: e.target.value })}
        />
      </div>

      {pub && (
        <div>
          <label htmlFor={`modif-lien-${d.id}`} className={etiquette}>
            <span>Lien ouvert au clic</span>
            <span className="font-normal text-gris">optionnel</span>
          </label>
          <input
            id={`modif-lien-${d.id}`}
            className="champ"
            type="url"
            inputMode="url"
            placeholder="https://…"
            maxLength={200}
            value={edition.lien}
            onChange={(e) => onChange({ ...edition, lien: e.target.value })}
          />
        </div>
      )}

      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium text-texte/85">{d.typeMedia === 'video' && !edition.fichier ? 'Vidéo' : 'Photo ou vidéo'}</span>
        <input
          ref={selecteur}
          type="file"
          accept={FORMATS_ACCEPTES}
          aria-label="Nouvelle image ou vidéo"
          onChange={(e) => void choisir(e.target.files?.[0])}
          className="sr-only"
          tabIndex={-1}
        />
        {edition.fichier?.type === 'image' ? (
          /* Nouvelle image : on la cadre, comme à la publication. */
          <div className={pub ? 'w-full max-w-xs' : 'w-full max-w-md'}>
            <Recadreur
              src={edition.fichier.url}
              format={format}
              cadrage={edition.cadrage ?? CADRAGE_DEPART}
              onChange={(c) => onChange({ ...edition, cadrage: c })}
              onChanger={() => selecteur.current?.click()}
            />
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <span className={`block shrink-0 overflow-hidden rounded-lg bg-black ${pub ? 'h-32 w-[72px]' : 'h-20 w-36'}`}>
              {(edition.fichier?.type ?? d.typeMedia) === 'video' ? (
                <video src={edition.fichier?.url ?? d.urlMedia} muted playsInline preload="metadata" className="h-full w-full object-cover" />
              ) : (
                <img src={d.urlMedia} alt="" className="h-full w-full object-cover" />
              )}
            </span>
            <button
              type="button"
              onClick={() => selecteur.current?.click()}
              className="h-9 rounded-lg border border-rouge/45 bg-rouge/15 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-rouge/30"
            >
              {edition.fichier ? 'Changer la vidéo' : 'Remplacer'}
            </button>
          </div>
        )}
        {edition.fichier && (
          <button
            type="button"
            onClick={() => {
              URL.revokeObjectURL(edition.fichier!.url)
              if (selecteur.current) selecteur.current.value = ''
              onChange({ ...edition, fichier: null })
            }}
            className="self-start text-[11px] text-gris underline underline-offset-2 hover:text-white"
          >
            Garder {d.typeMedia === 'video' ? 'la vidéo actuelle' : 'l’image actuelle'}
          </button>
        )}
      </div>

      {erreur && (
        <p role="alert" className="text-[11px] font-medium text-[#ff6b72]">
          {erreur}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          data-spark
          disabled={envoi}
          onClick={() => void enregistrer()}
          className="flex h-9 items-center gap-1.5 rounded-lg bg-white px-3.5 text-xs font-semibold text-black disabled:opacity-60"
        >
          <IconeCoche taille={14} strokeWidth={2.6} />
          {envoi ? 'Enregistrement…' : membre ? 'Envoyer la modification' : 'Enregistrer'}
        </button>
        <button type="button" disabled={envoi} onClick={onFermer} className={boutonSecondaire}>
          Annuler
        </button>
      </div>
    </div>
  )
}
