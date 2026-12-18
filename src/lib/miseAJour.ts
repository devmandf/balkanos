import { useEffect, useRef } from 'react'

/*
  Mise à jour automatique du site.
  Quand la personne REVIENT sur l'onglet après l'avoir quitté au moins 2 minutes,
  on regarde discrètement si une nouvelle version du site a été publiée.
  Si oui, on recharge la page tout de suite (avant qu'elle ait commencé à faire quelque chose),
  mais seulement si rien n'est en cours : aucune fenêtre ouverte, aucune vidéo qui joue,
  aucun texte en train d'être écrit, et on est sur la page des médias.
  Sinon, on attend le prochain retour sur l'onglet.
  Jamais de minuterie : tant qu'on reste sur le site, il ne se recharge pas.
*/

const ABSENCE_MIN = 2 * 60_000

/** Nom du fichier principal du site actuellement chargé (ex. « index-AbC123.js »). */
function versionActuelle(): string | null {
  const s = [...document.scripts].map((x) => x.src).find((src) => /\/assets\/index-[^/]+\.js$/.test(src))
  return s ? s.split('/').pop()! : null
}

/** Nom du fichier principal de la version en ligne (null si on n'arrive pas à savoir). */
async function versionEnLigne(): Promise<string | null> {
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}?v=${Date.now()}`, { cache: 'no-store' })
    if (!r.ok) return null
    const m = (await r.text()).match(/assets\/(index-[^"'/]+\.js)/)
    return m ? m[1] : null
  } catch {
    return null
  }
}

/** Rien n'est en cours sur la page : on peut recharger sans rien faire perdre. */
function rienEnCours(): boolean {
  if (document.querySelector('[role="dialog"]')) return false
  if ([...document.querySelectorAll('video')].some((v) => !v.paused && !v.ended)) return false
  const champs = [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')]
  if (champs.some((c) => c === document.activeElement || (c.type !== 'checkbox' && c.type !== 'radio' && c.value.trim() !== ''))) return false
  return true
}

/** `libre` : l'application dit qu'on est sur la page des médias, sans publication ouverte. */
export function useMiseAJour(libre: boolean) {
  const libreRef = useRef(libre)
  libreRef.current = libre

  useEffect(() => {
    // Seulement sur le site publié (pas pendant les essais sur l'ordinateur).
    if (!import.meta.env.PROD) return
    const actuelle = versionActuelle()
    if (!actuelle) return
    let partiA = document.visibilityState === 'hidden' ? Date.now() : 0
    let enCours = false

    const changement = async () => {
      if (document.visibilityState === 'hidden') {
        partiA = Date.now()
        return
      }
      const absence = partiA ? Date.now() - partiA : 0
      partiA = 0
      if (absence < ABSENCE_MIN || enCours) return
      enCours = true
      const enLigne = await versionEnLigne()
      enCours = false
      if (enLigne && enLigne !== actuelle && libreRef.current && rienEnCours()) window.location.reload()
    }

    document.addEventListener('visibilitychange', changement)
    return () => document.removeEventListener('visibilitychange', changement)
  }, [])
}
