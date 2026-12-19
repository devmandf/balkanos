/* ==========================================================================
   MODE RÉEL — Supabase (offre gratuite) : comptes, demandes, médias, commentaires.

   Actif dès que `.env.local` contient VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY.
   Seule la clé publique « anon » est utilisée. Toute la sécurité est faite par
   les règles RLS de `supabase/schema.sql` (qui peut lire / écrire quoi).

   Essayé avec le compte admin sur le projet de test (voir README, partie 9).
   Le rôle « membre » simple reste à vérifier avec un second compte.
   ========================================================================== */

import type { SupabaseClient, User } from '@supabase/supabase-js'
import { DUREE_AFFICHAGE_JOURS, DUREE_PUBLICITE_JOURS, LIMITES, NOM_SITE, PAR_PAGE_COMMENTAIRES } from '../../config'
import {
  PREFERENCES_DEFAUT,
  type Commentaire,
  type Demande,
  type ElementMedia,
  type Formule,
  type Media,
  type MediaEdite,
  type Preferences,
  type PubPubliee,
  type Role,
  type Statut,
  type TypeMedia,
  type Utilisateur,
} from '../../types'
import { encoreAffiche, identifiant, type Backend } from './types'

const URL_PROJET = import.meta.env.VITE_SUPABASE_URL
const CLE_ANON = import.meta.env.VITE_SUPABASE_ANON_KEY

/** true si les réglages Supabase sont présents. */
export const SUPABASE_ACTIF = Boolean(URL_PROJET && CLE_ANON && !URL_PROJET.includes('xxxxxxxx'))

const SEAU = 'medias'

/** La page a été ouverte depuis le lien « Mot de passe oublié » de l'e-mail. */
const ARRIVEE_PAR_LIEN = typeof window !== 'undefined' && /type=recovery/.test(window.location.hash + window.location.search)

let promesse: Promise<SupabaseClient> | null = null
/** La bibliothèque Supabase n'est téléchargée que si elle sert vraiment. */
function client(): Promise<SupabaseClient> {
  promesse ??= import('@supabase/supabase-js').then(({ createClient }) => createClient(URL_PROJET!, CLE_ANON!))
  return promesse
}

/* ---------------------------------------------------------------- erreurs */

function messageAuth(brut: string): string {
  const m = brut.toLowerCase()
  if (m.includes('invalid login')) return 'E-mail ou mot de passe incorrect.'
  if (m.includes('already registered') || m.includes('already been registered')) return 'Un compte existe déjà avec cet e-mail.'
  if (m.includes('not confirmed')) return "Confirmez d'abord votre adresse : ouvrez le lien reçu par e-mail."
  if (m.includes('password')) return 'Mot de passe trop court (8 caractères minimum).'
  if (m.includes('rate limit') || m.includes('too many')) return 'Trop de tentatives. Patientez quelques minutes.'
  if (m.includes('security purposes')) return 'Patientez une minute avant de redemander un lien.'
  if (m.includes('not authorized') || m.includes('smtp') || m.includes('sending')) return "L'envoi d'e-mails n'est pas encore disponible pour cette adresse. Réessayez plus tard."
  if (m.includes('valid email') || m.includes('invalid email')) return 'Adresse e-mail incorrecte.'
  return 'Une erreur est survenue. Réessayez dans un instant.'
}

function echec(action: string): never {
  throw new Error(`${action} a échoué. Vérifiez votre connexion puis réessayez.`)
}

/* ------------------------------------------------------------ conversions */

type LigneProfil = { pseudo: string; role: Role; preferences: Partial<Preferences> | null }

async function versUtilisateur(sb: SupabaseClient, user: User): Promise<Utilisateur> {
  const { data } = await sb.from('profils').select('pseudo, role, preferences').eq('id', user.id).maybeSingle()
  const profil = data as LigneProfil | null
  return {
    id: user.id,
    email: user.email ?? '',
    pseudo: profil?.pseudo ?? (user.user_metadata?.pseudo as string | undefined) ?? 'Membre',
    role: profil?.role ?? 'membre',
    preferences: { ...PREFERENCES_DEFAUT, ...(profil?.preferences ?? {}) },
  }
}

type LigneDemande = {
  id: string
  user_id: string
  formule: Formule
  nom: string
  telephone: string
  email: string | null
  titre: string
  description: string
  lien: string | null
  url_media: string
  type_media: TypeMedia
  montant: number
  operateur: string | null
  ref_transaction: string | null
  statut: Statut
  motif_refus: string | null
  date: string
  date_publication: string | null
  epingle: boolean | null
  modifiee_le: string | null
  galerie: ElementMedia[] | null
}

const COLONNES_DEMANDE =
  'id, user_id, formule, nom, telephone, email, titre, description, lien, url_media, type_media, montant, operateur, ref_transaction, statut, motif_refus, date, date_publication, epingle, modifiee_le, galerie'

function versDemande(l: LigneDemande): Demande {
  return {
    id: l.id,
    userId: l.user_id,
    formule: l.formule,
    nom: l.nom,
    telephone: l.telephone,
    email: l.email ?? '',
    titre: l.titre,
    description: l.description,
    lien: l.lien ?? '',
    urlMedia: l.url_media,
    typeMedia: l.type_media,
    montant: l.montant,
    operateur: l.operateur ?? '',
    refTransaction: l.ref_transaction ?? '',
    statut: l.statut,
    motifRefus: l.motif_refus ?? '',
    date: l.date,
    datePublication: l.date_publication,
    epingle: Boolean(l.epingle),
    modifieeLe: l.modifiee_le ?? null,
    galerie: Array.isArray(l.galerie) ? l.galerie : [],
  }
}

type LignePubliee = {
  id: string
  formule: Formule
  titre: string
  description: string
  lien: string | null
  url_media: string
  type_media: TypeMedia
  /** Envoyé par un membre : expire après sa durée d'affichage. */
  temporaire: boolean
  date_publication: string
  epingle: boolean | null
  galerie: ElementMedia[] | null
}

type LigneCommentaire = { id: string; media_id: string; user_id: string; pseudo: string; texte: string; date: string }

/**
 * Envoie un fichier dans le stockage et renvoie son adresse publique.
 * Chaque personne envoie dans SON dossier (son identifiant) : c'est imposé par la base,
 * qui limite aussi le nombre d'envois par jour (voir schema.sql, partie 6).
 */
async function deposer(sb: SupabaseClient, fichier: File, type: TypeMedia): Promise<string> {
  const { data: auth } = await sb.auth.getSession()
  const moi = auth.session?.user.id
  if (!moi) throw new Error('Connectez-vous pour continuer.')
  const extension = fichier.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || (type === 'video' ? 'mp4' : 'jpg')
  const chemin = `${moi}/${identifiant()}.${extension}`
  const { error } = await sb.storage.from(SEAU).upload(chemin, fichier, { contentType: fichier.type, cacheControl: '3600', upsert: false })
  if (error) {
    if (/row-level security|policy/i.test(error.message)) {
      throw new Error("Limite d'envois atteinte pour aujourd'hui (30 fichiers par 24 h). Réessayez demain.")
    }
    echec("L'envoi du fichier")
  }
  return sb.storage.from(SEAU).getPublicUrl(chemin).data.publicUrl
}

/** Traduit les refus volontaires de la base (limites anti-abus) en message clair. */
function refusDeLaBase(message: string): string | null {
  if (message.includes('Trop de demandes')) return 'Vous avez déjà 5 demandes en attente. Attendez leur traitement avant d’en envoyer une autre.'
  if (message.includes('Trop de commentaires')) return 'Doucement : 5 commentaires par minute au maximum.'
  if (message.includes('Pseudo réservé')) return 'Ce pseudo est réservé. Choisissez-en un autre.'
  if (message.includes('soumissions_galerie')) return 'Une publication peut avoir 5 photos et 1 vidéo au maximum.'
  if (message.includes('Trop d epingles')) return 'Déjà 8 médias épinglés. Détachez-en un avant d’en épingler un autre.'
  return null
}

function cheminDepuisUrl(url: string): string | null {
  const repere = `/object/public/${SEAU}/`
  const i = url.indexOf(repere)
  return i === -1 ? null : decodeURIComponent(url.slice(i + repere.length))
}

/** Envoie les nouveaux fichiers (ceux qui ont `fichier`) et garde les autres tels quels. Tout ou rien. */
async function televerser(sb: SupabaseClient, medias: MediaEdite[]): Promise<{ liste: ElementMedia[]; envoyes: string[] }> {
  const liste: ElementMedia[] = []
  const envoyes: string[] = []
  try {
    for (const m of medias) {
      if (m.fichier) {
        const url = await deposer(sb, m.fichier, m.type)
        const chemin = cheminDepuisUrl(url)
        if (chemin) envoyes.push(chemin)
        liste.push({ url, type: m.type })
      } else {
        liste.push({ url: m.url, type: m.type })
      }
    }
  } catch (e) {
    if (envoyes.length) await sb.storage.from(SEAU).remove(envoyes)
    throw e
  }
  return { liste, envoyes }
}

/** Toutes les adresses de médias d'une demande (couverture + galerie). */
async function adressesDe(sb: SupabaseClient, id: string): Promise<string[]> {
  const { data } = await sb.from('soumissions').select('url_media, galerie').eq('id', id).maybeSingle()
  if (!data) return []
  const l = data as { url_media: string; galerie: ElementMedia[] | null }
  return [l.url_media, ...(l.galerie ?? []).map((e) => e.url)]
}

/** Efface du stockage les fichiers qui ne servent plus (présents avant, absents après). */
async function effacerFichiers(sb: SupabaseClient, avant: string[], apres: string[]) {
  const gardes = new Set(apres)
  const chemins = avant.filter((u) => !gardes.has(u)).map(cheminDepuisUrl).filter((c): c is string => Boolean(c))
  if (chemins.length) await sb.storage.from(SEAU).remove(chemins)
}

/* ---------------------------------------------------------------- backend */

export function creerBackendSupabase(): Backend {
  return {
    mode: 'supabase',

    async sessionInitiale() {
      const sb = await client()
      const { data } = await sb.auth.getSession()
      return data.session ? versUtilisateur(sb, data.session.user) : null
    },

    ecouterSession(rappel) {
      let arreter = () => {}
      let annule = false
      void client().then((sb) => {
        if (annule) return
        const { data } = sb.auth.onAuthStateChange((_evenement, session) => {
          // Jamais d'appel Supabase directement dans ce rappel (risque de blocage) : on diffère.
          setTimeout(() => {
            if (!session) rappel(null)
            else void versUtilisateur(sb, session.user).then(rappel)
          }, 0)
        })
        arreter = () => data.subscription.unsubscribe()
      })
      return () => {
        annule = true
        arreter()
      }
    },

    async inscrire(email, motDePasse, pseudo) {
      const sb = await client()
      const { data, error } = await sb.auth.signUp({
        email: email.trim(),
        password: motDePasse,
        options: { data: { pseudo: pseudo.trim() }, emailRedirectTo: window.location.origin + import.meta.env.BASE_URL },
      })
      if (error) throw new Error(messageAuth(error.message))
      // Adresse déjà utilisée : Supabase répond sans erreur mais sans identité.
      if (data.user && data.user.identities?.length === 0) throw new Error('Un compte existe déjà avec cet e-mail.')
      return { confirmationRequise: !data.session }
    },

    async connecter(email, motDePasse) {
      const sb = await client()
      const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password: motDePasse })
      if (error) throw new Error(messageAuth(error.message))
    },

    async deconnecter() {
      const sb = await client()
      await sb.auth.signOut()
    },

    async demanderNouveauMotDePasse(email) {
      const sb = await client()
      const { error } = await sb.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: window.location.origin + import.meta.env.BASE_URL,
      })
      if (error) throw new Error(messageAuth(error.message))
    },

    ecouterRecuperation(rappel) {
      // Arrivée par le lien de l'e-mail : l'adresse contient « type=recovery » (lu avant que Supabase ne l'efface).
      if (ARRIVEE_PAR_LIEN) setTimeout(rappel, 0)
      let arreter = () => {}
      let annule = false
      void client().then((sb) => {
        if (annule) return
        const { data } = sb.auth.onAuthStateChange((evenement) => {
          if (evenement === 'PASSWORD_RECOVERY') setTimeout(rappel, 0)
        })
        arreter = () => data.subscription.unsubscribe()
      })
      return () => {
        annule = true
        arreter()
      }
    },

    async changerMotDePasse(motDePasse) {
      const sb = await client()
      const { error } = await sb.auth.updateUser({ password: motDePasse })
      if (error) {
        const m = error.message.toLowerCase()
        if (m.includes('different from the old')) throw new Error("Choisissez un mot de passe différent de l'ancien.")
        if (m.includes('session')) throw new Error('Le lien a expiré. Redemandez un e-mail « Mot de passe oublié ».')
        throw new Error(messageAuth(error.message))
      }
    },

    async majProfil(champs) {
      const sb = await client()
      const { data } = await sb.auth.getUser()
      if (!data.user) throw new Error('Connectez-vous pour continuer.')
      const modifs: Record<string, unknown> = {}
      if (champs.pseudo !== undefined) modifs.pseudo = champs.pseudo.trim()
      if (champs.preferences) modifs.preferences = champs.preferences
      const { error } = await sb.from('profils').update(modifs).eq('id', data.user.id)
      if (error) throw new Error(refusDeLaBase(error.message) ?? "L'enregistrement a échoué. Vérifiez votre connexion puis réessayez.")
      return versUtilisateur(sb, data.user)
    },

    async creerDemande(n) {
      const sb = await client()
      const { liste, envoyes } = await televerser(sb, n.medias)
      const [couverture, ...galerie] = liste
      if (!couverture) throw new Error('Ajoutez une photo ou une vidéo.')
      // user_id est rempli automatiquement par la base (auth.uid()).
      const { error } = await sb.from('soumissions').insert({
        formule: n.formule,
        nom: n.nom,
        telephone: n.telephone,
        email: n.email || null,
        titre: n.titre,
        description: n.description,
        lien: n.lien || null,
        url_media: couverture.url,
        type_media: couverture.type,
        galerie,
        montant: n.montant,
        operateur: n.operateur,
        ref_transaction: n.refTransaction,
      })
      if (error) {
        if (envoyes.length) await sb.storage.from(SEAU).remove(envoyes)
        throw new Error(refusDeLaBase(error.message) ?? "L'enregistrement de votre demande a échoué. Vérifiez votre connexion puis réessayez.")
      }
    },

    async mesDemandes() {
      const sb = await client()
      const { data: auth } = await sb.auth.getUser()
      if (!auth.user) throw new Error('Connectez-vous pour continuer.')
      const { data, error } = await sb
        .from('soumissions')
        .select(COLONNES_DEMANDE)
        .eq('user_id', auth.user.id)
        .order('date', { ascending: false })
      if (error || !data) echec('Le chargement de vos demandes')
      return (data as LigneDemande[]).map(versDemande)
    },

    async toutesLesDemandes() {
      const sb = await client()
      // Les règles RLS ne renvoient toutes les lignes qu'à un compte admin.
      const { data, error } = await sb.from('soumissions').select(COLONNES_DEMANDE).order('date', { ascending: false }).limit(500)
      if (error || !data) echec('Le chargement des demandes')
      return (data as LigneDemande[]).map(versDemande)
    },

    async changerStatut(id, statut, motif = '') {
      const sb = await client()
      // La date de publication est fixée par la base au moment où le statut passe à « publie ».
      const { error } = await sb
        .from('soumissions')
        .update({ statut, motif_refus: statut === 'refuse' ? motif.trim() || null : null })
        .eq('id', id)
      if (error) echec('La mise à jour')
    },

    async supprimerDemande(id) {
      const sb = await client()
      const avant = await adressesDe(sb, id)
      const { error } = await sb.from('soumissions').delete().eq('id', id)
      if (error) echec('La suppression')
      await effacerFichiers(sb, avant, [])
      await sb.from('commentaires').delete().eq('media_id', `pub-${id}`)
    },

    async modifierDemande(id, m) {
      const sb = await client()
      const modifs: Record<string, unknown> = {
        titre: m.titre.trim(),
        description: m.description.trim(),
        lien: m.lien.trim() || null,
      }
      // Nouveaux médias : envoyés d'abord ; les anciens ne sont effacés qu'une fois la demande mise à jour.
      const avant = m.medias ? await adressesDe(sb, id) : []
      let envoyes: string[] = []
      let apres: string[] = []
      if (m.medias) {
        const t = await televerser(sb, m.medias)
        envoyes = t.envoyes
        const [couverture, ...galerie] = t.liste
        if (!couverture) throw new Error('Gardez au moins une photo ou une vidéo.')
        modifs.url_media = couverture.url
        modifs.type_media = couverture.type
        modifs.galerie = galerie
        apres = t.liste.map((e) => e.url)
      }
      const { data, error } = await sb.from('soumissions').update(modifs).eq('id', id).select('id')
      if (error || !data?.length) {
        if (envoyes.length) await sb.storage.from(SEAU).remove(envoyes)
        if (error && refusDeLaBase(error.message)) throw new Error(refusDeLaBase(error.message)!)
        echec('La modification')
      }
      if (m.medias) await effacerFichiers(sb, avant, apres)
    },

    async modifierMaDemande(id, m) {
      const sb = await client()
      const avant = m.medias ? await adressesDe(sb, id) : []
      let envoyes: string[] = []
      let liste: ElementMedia[] | null = null
      if (m.medias) {
        const t = await televerser(sb, m.medias)
        envoyes = t.envoyes
        liste = t.liste
        if (!liste.length) throw new Error('Gardez au moins une photo ou une vidéo.')
      }
      const { error } = await sb.rpc('modifier_ma_demande', {
        p_id: id,
        p_titre: m.titre.trim(),
        p_description: m.description.trim(),
        p_lien: m.lien.trim(),
        p_url_media: liste ? liste[0].url : null,
        p_type_media: liste ? liste[0].type : null,
        p_galerie: liste ? liste.slice(1) : null,
      })
      if (error) {
        if (envoyes.length) await sb.storage.from(SEAU).remove(envoyes)
        if (refusDeLaBase(error.message)) throw new Error(refusDeLaBase(error.message)!)
        echec('La modification')
      }
      if (liste) await effacerFichiers(sb, avant, liste.map((e) => e.url))
    },

    async supprimerMaDemande(id) {
      const sb = await client()
      const { data, error } = await sb.rpc('supprimer_ma_demande', { p_id: id })
      if (error) echec('La suppression')
      const urls = Array.isArray(data) ? (data as string[]) : typeof data === 'string' ? [data] : []
      await effacerFichiers(sb, urls, [])
    },

    async publierDirect(p) {
      const sb = await client()
      const { liste, envoyes } = await televerser(sb, p.medias)
      const [couverture, ...galerie] = liste
      if (!couverture) throw new Error('Ajoutez une photo ou une vidéo.')
      const { error } = await sb.from('soumissions').insert({
        formule: p.formule,
        nom: NOM_SITE,
        telephone: '',
        titre: p.titre,
        description: p.description,
        lien: p.lien || null,
        url_media: couverture.url,
        type_media: couverture.type,
        galerie,
        montant: 0,
        statut: 'publie',
      })
      if (error) {
        if (envoyes.length) await sb.storage.from(SEAU).remove(envoyes)
        throw new Error(refusDeLaBase(error.message) ?? 'La publication a échoué. Vérifiez votre connexion puis réessayez.')
      }
    },
    async epingler(id, oui) {
      const sb = await client()
      const { data, error } = await sb.from('soumissions').update({ epingle: oui }).eq('id', id).select('id')
      if (error) throw new Error(refusDeLaBase(error.message) ?? 'L’épinglage a échoué. Vérifiez votre connexion puis réessayez.')
      if (!data?.length) echec('L’épinglage')
    },

    async telechargerMedia(d) {
      const reponse = await fetch(d.urlMedia)
      if (!reponse.ok) echec('Le téléchargement')
      return reponse.blob()
    },

    async contenusPublies() {
      const sb = await client()
      const { data, error } = await sb
        .from('contenus_publies')
        .select('id, formule, titre, description, lien, url_media, type_media, temporaire, date_publication, epingle, galerie')
        .order('date_publication', { ascending: false })
        .limit(300)
      if (error || !data) return { medias: [], pub: null }

      const medias: Media[] = []
      let pub: PubPubliee | null = null
      for (const l of data as LignePubliee[]) {
        if (l.formule === 'publicite') {
          if (!pub && encoreAffiche(l.date_publication, l.temporaire, DUREE_PUBLICITE_JOURS)) {
            pub = { type: l.type_media, src: l.url_media, lien: l.lien ?? '', titre: l.titre }
          }
        } else if (encoreAffiche(l.date_publication, l.temporaire, DUREE_AFFICHAGE_JOURS)) {
          medias.push({
            id: `pub-${l.id}`,
            titre: l.titre,
            categorie: l.temporaire ? 'Annonce' : 'Actualité',
            date: l.date_publication,
            type: l.type_media,
            src: l.url_media,
            texte: l.description,
            epingle: Boolean(l.epingle),
            galerie: (Array.isArray(l.galerie) ? l.galerie : []).map((e) => ({ type: e.type, src: e.url })),
          })
        }
      }
      return { medias, pub }
    },

    async commentaires(mediaId, apres) {
      const sb = await client()
      const { data: auth } = await sb.auth.getSession()
      const moi = auth.session?.user.id
      let requete = sb
        .from('commentaires')
        .select('id, media_id, user_id, pseudo, texte, date', { count: 'exact' })
        .eq('media_id', mediaId)
      // La suite : les commentaires plus anciens que le dernier affiché (même date : on départage par l'identifiant).
      if (apres) requete = requete.or(`date.lt.${apres.date},and(date.eq.${apres.date},id.lt.${apres.id})`)
      const { data, error, count } = await requete
        .order('date', { ascending: false })
        .order('id', { ascending: false })
        .limit(PAR_PAGE_COMMENTAIRES)
      if (error || !data) return { liste: [], total: 0 }
      const liste = (data as LigneCommentaire[]).map(
        (c): Commentaire => ({ id: c.id, mediaId: c.media_id, pseudo: c.pseudo, texte: c.texte, date: c.date, aMoi: c.user_id === moi }),
      )
      return { liste, total: count ?? liste.length }
    },

    async commenter(mediaId, texte) {
      const sb = await client()
      const propre = texte.trim().slice(0, LIMITES.commentaire)
      if (!propre) throw new Error('Écrivez un message.')
      // user_id et pseudo sont remplis par la base (on ne peut pas écrire au nom de quelqu'un d'autre).
      const { data, error } = await sb
        .from('commentaires')
        .insert({ media_id: mediaId, texte: propre })
        .select('id, media_id, user_id, pseudo, texte, date')
        .single()
      if (error || !data) throw new Error((error && refusDeLaBase(error.message)) ?? "L'envoi du commentaire a échoué. Réessayez dans un instant.")
      const c = data as LigneCommentaire
      return { id: c.id, mediaId: c.media_id, pseudo: c.pseudo, texte: c.texte, date: c.date, aMoi: true }
    },

    async supprimerCommentaire(id) {
      const sb = await client()
      const { error } = await sb.from('commentaires').delete().eq('id', id)
      if (error) echec('La suppression')
    },
  }
}
