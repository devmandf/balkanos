import { useSyncExternalStore } from 'react'

/** Écran de téléphone (largeur de moins de 768 px). */
const REQUETE = '(max-width: 767px)'

function abonner(rappel: () => void) {
  const m = window.matchMedia(REQUETE)
  m.addEventListener('change', rappel)
  return () => m.removeEventListener('change', rappel)
}

/** Vrai sur un écran de téléphone : on y montre la version « plein écran, au doigt » des médias. */
export function useTelephone() {
  return useSyncExternalStore(
    abonner,
    () => window.matchMedia(REQUETE).matches,
    () => false,
  )
}
