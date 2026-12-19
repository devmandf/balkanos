import { FORMATS_IMAGE, FORMATS_VIDEO, LIMITES } from '../config'
import type { TypeMedia } from '../types'

const MO = 1024 * 1024

export const FORMATS_ACCEPTES = [...FORMATS_IMAGE, ...FORMATS_VIDEO].join(',')

function dureeVideo(url: string): Promise<number> {
  return new Promise((resolve) => {
    const v = document.createElement('video')
    v.preload = 'metadata'
    v.onloadedmetadata = () => resolve(v.duration)
    v.onerror = () => resolve(NaN)
    v.src = url
  })
}

/**
 * Vérifie le format, le poids et (pour une vidéo) la durée d'un fichier choisi.
 * `url` = adresse locale créée avec URL.createObjectURL(fichier).
 */
export async function verifierFichier(fichier: File, url: string): Promise<{ type: TypeMedia | null; erreur: string | null }> {
  if (FORMATS_IMAGE.includes(fichier.type)) {
    if (fichier.size > LIMITES.imageMo * MO)
      return {
        type: 'image',
        erreur: `Image trop lourde : « ${nomCourt(fichier.name)} » pèse ${poids(fichier.size)}. Chaque image doit faire moins de ${LIMITES.imageMo} Mo.`,
      }
    return { type: 'image', erreur: null }
  }
  if (FORMATS_VIDEO.includes(fichier.type)) {
    if (fichier.size > LIMITES.videoMo * MO)
      return {
        type: 'video',
        erreur: `Vidéo trop lourde : « ${nomCourt(fichier.name)} » pèse ${poids(fichier.size)}. La vidéo doit faire moins de ${LIMITES.videoMo} Mo.`,
      }
    const d = await dureeVideo(url)
    if (Number.isNaN(d)) return { type: 'video', erreur: 'Cette vidéo ne peut pas être lue. Essayez un autre fichier MP4.' }
    if (d > LIMITES.videoSecondes + 0.5) return { type: 'video', erreur: `Vidéo trop longue (maximum ${LIMITES.videoSecondes} secondes).` }
    return { type: 'video', erreur: null }
  }
  return { type: null, erreur: 'Format non accepté. Formats possibles : JPG, PNG, WEBP ou MP4.' }
}

/** Nom de fichier raccourci pour un message (« mon-tres-long-no….jpg »). */
function nomCourt(nom: string): string {
  return nom.length > 28 ? `${nom.slice(0, 18)}…${nom.slice(-7)}` : nom
}

/** 1 536 000 → « 1,5 Mo » */
export function poids(octets: number): string {
  return octets >= MO ? `${(octets / MO).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(octets / 1024))} Ko`
}

export const TEXTE_FORMATS = `JPG, PNG, WEBP (max ${LIMITES.imageMo} Mo) · MP4 (max ${LIMITES.videoMo} Mo, ${LIMITES.videoSecondes} s)`
/** Rappel court des poids maximum, affiché sous la zone d'ajout. */
export const TEXTE_POIDS = `Photo : ${LIMITES.imageMo} Mo max · Vidéo : ${LIMITES.videoMo} Mo max, ${LIMITES.videoSecondes} s`

/** Photo plus lourde que la limite (elle sera allégée automatiquement). */
export function imageTropLourde(fichier: File): boolean {
  return FORMATS_IMAGE.includes(fichier.type) && fichier.size > LIMITES.imageMo * MO
}

/**
 * Allège une photo trop lourde, sur l'appareil, avant l'envoi :
 * taille réduite (2 560 px au plus grand côté, puis moins si besoin) et qualité un peu plus basse,
 * jusqu'à passer sous la limite. Une photo avec transparence (PNG / WEBP) la garde (WEBP).
 * Renvoie null si la photo ne peut pas être lue.
 */
export async function allegerImage(fichier: File): Promise<File | null> {
  const limite = LIMITES.imageMo * MO * 0.95
  let image: ImageBitmap
  try {
    image = await createImageBitmap(fichier)
  } catch {
    return null
  }
  const transparence = fichier.type === 'image/png' || fichier.type === 'image/webp'
  const grand = Math.max(image.width, image.height)
  let cote = Math.min(2560, grand)
  try {
    for (let essai = 0; essai < 10; essai++) {
      const echelle = cote / grand
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(image.width * echelle))
      c.height = Math.max(1, Math.round(image.height * echelle))
      const ctx = c.getContext('2d')!
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(image, 0, 0, c.width, c.height)
      const qualite = [0.88, 0.8, 0.72][essai % 3]
      const voulu = transparence ? 'image/webp' : 'image/jpeg'
      let blob = await new Promise<Blob | null>((r) => c.toBlob(r, voulu, qualite))
      // Navigateur qui ne sait pas faire de WEBP : JPEG (la transparence devient noire).
      if (blob && blob.type !== voulu) blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', qualite))
      if (blob && blob.size <= limite) {
        const ext = blob.type === 'image/webp' ? 'webp' : 'jpg'
        return new File([blob], fichier.name.replace(/\.[^.]+$/, '') + '.' + ext, { type: blob.type, lastModified: Date.now() })
      }
      // Encore trop lourde : on réduit la taille toutes les 3 qualités essayées.
      if (essai % 3 === 2) cote = Math.round(cote * 0.75)
    }
    return null
  } finally {
    image.close()
  }
}
