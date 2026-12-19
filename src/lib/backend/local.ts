/* ==========================================================================
   MODE DÉMO — tout est enregistré dans CE navigateur (localStorage + IndexedDB).
   Rien ne part sur Internet, rien n'est partagé avec d'autres visiteurs.
   Sert à essayer tout le parcours (compte, envoi, validation, commentaires)
   tant que Supabase n'est pas branché. Ce n'est PAS une vraie sécurité.
   ========================================================================== */

import { DUREE_AFFICHAGE_JOURS, DUREE_PUBLICITE_JOURS, LIMITES, NOM_SITE, PAR_PAGE_COMMENTAIRES } from '../../config'
import {
  MAX_EPINGLES,
  PREFERENCES_DEFAUT,
  type Commentaire,
  type Demande,
  type ElementMedia,
  type Media,
  type MediaEdite,
  type ModificationDemande,
  type Preferences,
  type PubPubliee,
  type Role,
  type Utilisateur,
} from '../../types'
import { encoreAffiche, identifiant, type Backend } from './types'

const CLE = 'balkanos-demo-v1'
const EMAIL_ADMIN_DEMO = 'admin@demo.local'

type CompteDemo = { id: string; email: string; pseudo: string; empreinte: string; role: Role; preferences: Preferences }
type CommentaireDemo = Omit<Commentaire, 'aMoi'> & { userId: string }
/** Dans `demandes`, `urlMedia` contient la clé du fichier rangé dans IndexedDB. */
type Etat = { comptes: CompteDemo[]; session: string | null; demandes: Demande[]; commentaires: CommentaireDemo[] }

const VIDE: Etat = { comptes: [], session: null, demandes: [], commentaires: [] }

function lire(): Etat {
  try {
    return { ...VIDE, ...(JSON.parse(localStorage.getItem(CLE) ?? '{}') as Partial<Etat>) }
  } catch {
    return { ...VIDE }
  }
}

function ecrire(etat: Etat) {
  localStorage.setItem(CLE, JSON.stringify(etat))
}

/* ------------------------------------------------- fichiers (IndexedDB) */

function base(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const ouverture = indexedDB.open('balkanos-demo', 1)
    ouverture.onupgradeneeded = () => ouverture.result.createObjectStore('medias')
    ouverture.onsuccess = () => resolve(ouverture.result)
    ouverture.onerror = () => reject(ouverture.error)
  })
}

async function operation<T>(mode: IDBTransactionMode, action: (magasin: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const bdd = await base()
  return new Promise<T>((resolve, reject) => {
    const requete = action(bdd.transaction('medias', mode).objectStore('medias'))
    requete.onsuccess = () => resolve(requete.result)
    requete.onerror = () => reject(requete.error)
  })
}

const adresses = new Map<string, string>()

async function fichier(cle: string): Promise<Blob> {
  const blob = await operation<Blob | undefined>('readonly', (m) => m.get(cle))
  if (!blob) throw new Error('Fichier introuvable dans ce navigateur.')
  return blob
}

/** Adresse locale (blob:) d'un fichier rangé dans IndexedDB. */
async function adresse(cle: string): Promise<string> {
  const connue = adresses.get(cle)
  if (connue) return connue
  try {
    const url = URL.createObjectURL(await fichier(cle))
    adresses.set(cle, url)
    return url
  } catch {
    return ''
  }
}

async function avecAdresse(d: Demande): Promise<Demande> {
  return {
    ...d,
    urlMedia: await adresse(d.urlMedia),
    galerie: await Promise.all((d.galerie ?? []).map(async (e) => ({ url: await adresse(e.url), type: e.type }))),
  }
}

/** Retrouve la clé IndexedDB d'une adresse locale (blob:) affichée, sinon la valeur telle quelle. */
function cleDe(url: string): string {
  for (const [cle, u] of adresses) if (u === url) return cle
  return url
}

/** Range les nouveaux fichiers dans IndexedDB ; les médias déjà rangés gardent leur clé. */
async function ranger(medias: MediaEdite[]): Promise<ElementMedia[]> {
  const liste: ElementMedia[] = []
  for (const m of medias) {
    if (m.fichier) {
      const cle = identifiant()
      await operation('readwrite', (mg) => mg.put(m.fichier!, cle))
      liste.push({ url: cle, type: m.type })
    } else {
      liste.push({ url: cleDe(m.url), type: m.type })
    }
  }
  return liste
}

async function effacer(cles: string[]) {
  for (const cle of cles) {
    await operation('readwrite', (m) => m.delete(cle))
    const url = adresses.get(cle)
    if (url) URL.revokeObjectURL(url)
    adresses.delete(cle)
  }
}

const clesDe = (d: Demande) => [d.urlMedia, ...(d.galerie ?? []).map((e) => e.url)]

/** Modifie une demande (proprietaire = null : l'admin). Comme en vrai, un membre la renvoie en vérification. */
async function modifier(id: string, m: ModificationDemande, proprietaire: string | null) {
  const avant = lire().demandes.find((x) => x.id === id && (!proprietaire || x.userId === proprietaire))
  if (!avant) throw new Error('Demande introuvable.')
  const liste = m.medias ? await ranger(m.medias) : null
  if (liste && !liste.length) throw new Error('Gardez au moins une photo ou une vidéo.')
  const etat = lire()
  const d = etat.demandes.find((x) => x.id === id)
  if (!d) throw new Error('Demande introuvable.')
  const anciennes = clesDe(d)
  d.titre = m.titre.trim()
  d.description = m.description.trim()
  d.lien = d.formule === 'publicite' ? m.lien.trim() : ''
  if (liste) {
    d.urlMedia = liste[0].url
    d.typeMedia = liste[0].type
    d.galerie = liste.slice(1)
  }
  if (proprietaire) {
    d.statut = 'en_attente'
    d.motifRefus = ''
    d.epingle = false
    d.datePublication = null
    d.modifieeLe = new Date().toISOString()
  }
  ecrire(etat)
  if (liste) await effacer(anciennes.filter((c) => !clesDe(d).includes(c)))
}

async function supprimer(id: string, proprietaire: string | null) {
  const etat = lire()
  const d = etat.demandes.find((x) => x.id === id && (!proprietaire || x.userId === proprietaire))
  if (!d) throw new Error('Demande introuvable.')
  etat.demandes = etat.demandes.filter((x) => x.id !== id)
  etat.commentaires = etat.commentaires.filter((c) => c.mediaId !== `pub-${id}`)
  ecrire(etat)
  await effacer(clesDe(d))
}

/* ------------------------------------------------------------- comptes */

async function empreinte(texte: string): Promise<string> {
  if (crypto.subtle) {
    const octets = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`balkanos:${texte}`))
    return Array.from(new Uint8Array(octets), (b) => b.toString(16).padStart(2, '0')).join('')
  }
  let h = 5381
  for (const c of texte) h = ((h << 5) + h + c.charCodeAt(0)) | 0
  return `x${h}`
}

function versUtilisateur(c: CompteDemo): Utilisateur {
  return { id: c.id, email: c.email, pseudo: c.pseudo, role: c.role, preferences: { ...PREFERENCES_DEFAUT, ...c.preferences } }
}

function connecte(etat = lire()): CompteDemo | null {
  return etat.comptes.find((c) => c.id === etat.session) ?? null
}

function exigerCompte(): CompteDemo {
  const c = connecte()
  if (!c) throw new Error('Connectez-vous pour continuer.')
  return c
}

function exigerAdmin(): CompteDemo {
  const c = exigerCompte()
  if (c.role !== 'admin') throw new Error("Réservé à l'administration.")
  return c
}

const ecouteurs = new Set<(u: Utilisateur | null) => void>()
function prevenir() {
  const c = connecte()
  ecouteurs.forEach((rappel) => rappel(c ? versUtilisateur(c) : null))
}

const recuperations = new Set<() => void>()

const parDateDesc = <T extends { date: string }>(a: T, b: T) => b.date.localeCompare(a.date)

/* -------------------------------------------------------------- backend */

export function creerBackendLocal(): Backend {
  return {
    mode: 'demo',

    async sessionInitiale() {
      const c = connecte()
      return c ? versUtilisateur(c) : null
    },

    ecouterSession(rappel) {
      ecouteurs.add(rappel)
      return () => ecouteurs.delete(rappel)
    },

    async inscrire(email, motDePasse, pseudo) {
      const etat = lire()
      const adresseMail = email.trim().toLowerCase()
      if (etat.comptes.some((c) => c.email === adresseMail)) throw new Error('Un compte existe déjà avec cet e-mail.')
      const compte: CompteDemo = {
        id: identifiant(),
        email: adresseMail,
        pseudo: pseudo.trim(),
        empreinte: await empreinte(motDePasse),
        role: 'membre',
        preferences: PREFERENCES_DEFAUT,
      }
      ecrire({ ...etat, comptes: [...etat.comptes, compte], session: compte.id })
      prevenir()
      return { confirmationRequise: false }
    },

    async connecter(email, motDePasse) {
      const etat = lire()
      const adresseMail = email.trim().toLowerCase()
      const marque = await empreinte(motDePasse)
      const compte = etat.comptes.find((c) => c.email === adresseMail && c.empreinte === marque)
      if (!compte) throw new Error('E-mail ou mot de passe incorrect.')
      ecrire({ ...etat, session: compte.id })
      prevenir()
    },

    async connecterAdminDemo() {
      const etat = lire()
      let admin = etat.comptes.find((c) => c.email === EMAIL_ADMIN_DEMO)
      if (!admin) {
        admin = { id: identifiant(), email: EMAIL_ADMIN_DEMO, pseudo: NOM_SITE, empreinte: '', role: 'admin', preferences: PREFERENCES_DEFAUT }
        etat.comptes = [...etat.comptes, admin]
      }
      ecrire({ ...etat, session: admin.id })
      prevenir()
    },

    async deconnecter() {
      ecrire({ ...lire(), session: null })
      prevenir()
    },

    // Démo : aucun e-mail n'est envoyé ; on simule le clic sur le lien en ouvrant directement l'écran du nouveau mot de passe.
    async demanderNouveauMotDePasse(email) {
      const etat = lire()
      const compte = etat.comptes.find((c) => c.email === email.trim().toLowerCase())
      if (!compte) return // comme en vrai : on ne dit pas si l'adresse existe
      ecrire({ ...etat, session: compte.id })
      prevenir()
      setTimeout(() => recuperations.forEach((r) => r()), 1200)
    },

    ecouterRecuperation(rappel) {
      recuperations.add(rappel)
      return () => recuperations.delete(rappel)
    },

    async changerMotDePasse(motDePasse) {
      const etat = lire()
      const moi = connecte(etat)
      if (!moi) throw new Error('Le lien a expiré. Redemandez un e-mail « Mot de passe oublié ».')
      moi.empreinte = await empreinte(motDePasse)
      ecrire(etat)
    },

    async majProfil(champs) {
      const etat = lire()
      const moi = connecte(etat)
      if (!moi) throw new Error('Connectez-vous pour continuer.')
      if (champs.pseudo !== undefined) moi.pseudo = champs.pseudo.trim()
      if (champs.preferences) moi.preferences = champs.preferences
      ecrire(etat)
      prevenir()
      return versUtilisateur(moi)
    },

    async creerDemande(n) {
      const moi = exigerCompte()
      const [couverture, ...galerie] = await ranger(n.medias)
      if (!couverture) throw new Error('Ajoutez une photo ou une vidéo.')
      const etat = lire()
      etat.demandes.push({
        id: identifiant(),
        userId: moi.id,
        formule: n.formule,
        nom: n.nom,
        telephone: n.telephone,
        email: n.email,
        titre: n.titre,
        description: n.description,
        lien: n.lien,
        urlMedia: couverture.url,
        typeMedia: couverture.type,
        galerie,
        montant: n.montant,
        operateur: n.operateur,
        refTransaction: n.refTransaction,
        statut: 'en_attente',
        motifRefus: '',
        date: new Date().toISOString(),
        datePublication: null,
        epingle: false,
        modifieeLe: null,
      })
      ecrire(etat)
    },

    async mesDemandes() {
      const moi = exigerCompte()
      return Promise.all(lire().demandes.filter((d) => d.userId === moi.id).sort(parDateDesc).map(avecAdresse))
    },

    async toutesLesDemandes() {
      exigerAdmin()
      return Promise.all(lire().demandes.sort(parDateDesc).map(avecAdresse))
    },

    async changerStatut(id, statut, motif = '') {
      exigerAdmin()
      const etat = lire()
      const d = etat.demandes.find((x) => x.id === id)
      if (!d) throw new Error('Demande introuvable.')
      if (statut === 'publie' && d.statut !== 'publie') d.datePublication = new Date().toISOString()
      d.statut = statut
      d.motifRefus = statut === 'refuse' ? motif.trim() : ''
      if (statut !== 'publie') d.epingle = false
      ecrire(etat)
    },

    async epingler(id, oui) {
      exigerAdmin()
      const etat = lire()
      const d = etat.demandes.find((x) => x.id === id)
      if (!d) throw new Error('Demande introuvable.')
      if (oui && !d.epingle && etat.demandes.filter((x) => x.epingle && x.statut === 'publie').length >= MAX_EPINGLES) {
        throw new Error('Déjà 8 médias épinglés. Détachez-en un avant d’en épingler un autre.')
      }
      d.epingle = oui && d.statut === 'publie'
      ecrire(etat)
    },

    async supprimerDemande(id) {
      exigerAdmin()
      await supprimer(id, null)
    },

    async modifierDemande(id, m) {
      exigerAdmin()
      await modifier(id, m, null)
    },

    async modifierMaDemande(id, m) {
      const moi = exigerCompte()
      await modifier(id, m, moi.id)
    },

    async supprimerMaDemande(id) {
      const moi = exigerCompte()
      await supprimer(id, moi.id)
    },

    async publierDirect(p) {
      const moi = exigerAdmin()
      const [couverture, ...galerie] = await ranger(p.medias)
      if (!couverture) throw new Error('Ajoutez une photo ou une vidéo.')
      const maintenant = new Date().toISOString()
      const etat = lire()
      etat.demandes.push({
        id: identifiant(),
        userId: moi.id,
        formule: p.formule,
        nom: NOM_SITE,
        telephone: '',
        email: '',
        titre: p.titre,
        description: p.description,
        lien: p.lien,
        urlMedia: couverture.url,
        typeMedia: couverture.type,
        galerie,
        montant: 0,
        operateur: '',
        refTransaction: '',
        statut: 'publie',
        motifRefus: '',
        date: maintenant,
        datePublication: maintenant,
        epingle: false,
        modifieeLe: null,
      })
      ecrire(etat)
    },
    async telechargerMedia(d) {
      const origine = lire().demandes.find((x) => x.id === d.id)
      if (!origine) throw new Error('Demande introuvable.')
      return fichier(origine.urlMedia)
    },

    async contenusPublies() {
      const publiees = lire()
        .demandes.filter((d) => d.statut === 'publie' && d.datePublication)
        .sort((a, b) => b.datePublication!.localeCompare(a.datePublication!))

      const medias: Media[] = []
      let pub: PubPubliee | null = null
      const comptes = lire().comptes
      for (const d of publiees) {
        // Envoyé par un membre → temporaire ; publié par l'admin → sans date de fin.
        const temporaire = comptes.find((c) => c.id === d.userId)?.role !== 'admin'
        if (d.formule === 'publicite') {
          if (!pub && encoreAffiche(d.datePublication!, temporaire, DUREE_PUBLICITE_JOURS)) {
            pub = { type: d.typeMedia, src: await adresse(d.urlMedia), lien: d.lien, titre: d.titre }
          }
        } else if (encoreAffiche(d.datePublication!, temporaire, DUREE_AFFICHAGE_JOURS)) {
          medias.push({
            id: `pub-${d.id}`,
            titre: d.titre,
            categorie: temporaire ? 'Annonce' : 'Actualité',
            date: d.datePublication!,
            type: d.typeMedia,
            src: await adresse(d.urlMedia),
            texte: d.description,
            epingle: Boolean(d.epingle),
            galerie: await Promise.all((d.galerie ?? []).map(async (e) => ({ type: e.type, src: await adresse(e.url) }))),
          })
        }
      }
      return { medias, pub }
    },

    async commentaires(mediaId, apres) {
      const moi = connecte()
      const tous = lire()
        .commentaires.filter((c) => c.mediaId === mediaId)
        .sort((a, b) => parDateDesc(a, b) || b.id.localeCompare(a.id))
      const debut = apres ? tous.findIndex((c) => c.id === apres.id) + 1 : 0
      return {
        total: tous.length,
        liste: tous.slice(debut, debut + PAR_PAGE_COMMENTAIRES).map(({ userId, ...c }) => ({ ...c, aMoi: userId === moi?.id })),
      }
    },

    async commenter(mediaId, texte) {
      const moi = exigerCompte()
      const propre = texte.trim().slice(0, LIMITES.commentaire)
      if (!propre) throw new Error('Écrivez un message.')
      const nouveau: CommentaireDemo = {
        id: identifiant(),
        mediaId,
        pseudo: moi.pseudo,
        texte: propre,
        date: new Date().toISOString(),
        userId: moi.id,
      }
      const etat = lire()
      etat.commentaires.push(nouveau)
      ecrire(etat)
      const { userId: _auteur, ...public_ } = nouveau
      return { ...public_, aMoi: true }
    },

    async supprimerCommentaire(id) {
      const moi = exigerCompte()
      const etat = lire()
      const c = etat.commentaires.find((x) => x.id === id)
      if (!c) return
      if (c.userId !== moi.id && moi.role !== 'admin') throw new Error('Suppression non autorisée.')
      etat.commentaires = etat.commentaires.filter((x) => x.id !== id)
      ecrire(etat)
    },
  }
}
