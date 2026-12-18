import { useEffect, useRef } from 'react'

/**
 * Bouton « Retour » du téléphone (ou ← du navigateur) : il ferme ce qui est ouvert, du plus récent au plus ancien,
 * au lieu de quitter le site. Image en plein écran → publication → liste des médias → (le retour quitte le site).
 *
 * Chaque fenêtre ouverte ajoute une étape dans l'historique du navigateur.
 * - Retour : le navigateur retire l'étape, on ferme la fenêtre du dessus.
 * - Fermée autrement (✕, Échap, glisser) : on retire nous-mêmes l'étape, sans rien fermer d'autre.
 */

type Etape = { fermer: () => void }

const pile: Etape[] = []
let aIgnorer = 0
let installe = false

function installer() {
  if (installe) return
  installe = true
  // Le site gère lui-même la position de défilement : pas de saut quand on revient en arrière.
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
  window.addEventListener('popstate', () => {
    if (aIgnorer > 0) {
      aIgnorer--
      return
    }
    pile.pop()?.fermer()
  })
}

/** Tant que `ouvert` est vrai, le bouton Retour appelle `fermer` (une seule fois). */
export function useRetour(ouvert: boolean, fermer: () => void) {
  const dernier = useRef(fermer)
  dernier.current = fermer

  useEffect(() => {
    if (!ouvert) return
    installer()
    const etape: Etape = { fermer: () => dernier.current() }
    // Ajout différé : en développement, React monte et démonte une fois pour vérifier ; on n'empile rien pour ce faux départ.
    const minuteur = window.setTimeout(() => {
      pile.push(etape)
      history.pushState({ balkanos: pile.length }, '')
    }, 0)
    return () => {
      window.clearTimeout(minuteur)
      const k = pile.indexOf(etape)
      if (k < 0) return // déjà retirée par le bouton Retour
      pile.splice(k, 1)
      aIgnorer++
      history.back()
    }
  }, [ouvert])
}
