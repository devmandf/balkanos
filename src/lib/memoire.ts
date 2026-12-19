import { useCallback, useState, type SetStateAction } from 'react'

/*
  Brouillons gardés en mémoire tant que la page reste ouverte.
  Comme useState, mais la valeur survit quand on change d'onglet ou de section
  (le formulaire est effacé de l'écran, pas son contenu).
  Rien n'est écrit sur l'appareil : fermer ou recharger la page efface tout.
*/

const memoire = new Map<string, unknown>()

export function useEtatGarde<T>(cle: string, initial: T | (() => T)) {
  const [valeur, setValeur] = useState<T>(() => {
    if (memoire.has(cle)) return memoire.get(cle) as T
    return typeof initial === 'function' ? (initial as () => T)() : initial
  })
  const changer = useCallback(
    (suivante: SetStateAction<T>) =>
      setValeur((avant) => {
        const v = typeof suivante === 'function' ? (suivante as (a: T) => T)(avant) : suivante
        memoire.set(cle, v)
        return v
      }),
    [cle],
  )
  return [valeur, changer] as const
}

/** Efface les brouillons dont le nom commence par `prefixe` (après un envoi, pour repartir de zéro). */
export function oublier(prefixe: string) {
  for (const cle of [...memoire.keys()]) if (cle.startsWith(prefixe)) memoire.delete(cle)
}
