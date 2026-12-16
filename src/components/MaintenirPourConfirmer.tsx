import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

const DUREE_MS = 1500

type Props = {
  /** Lancé seulement quand le bouton a été maintenu jusqu'au bout. */
  onConfirme: () => void
  children: ReactNode
  /** Nom lu par les lecteurs d'écran (bouton icône). */
  etiquette?: string
  disabled?: boolean
  className?: string
}

/**
 * « Maintenir pour confirmer » : il faut garder le doigt (ou la souris, ou Entrée / Espace)
 * appuyé ~1,5 s. Une barre rouge remplit le bouton ; si on lâche avant, rien ne se passe.
 */
export default function MaintenirPourConfirmer({ onConfirme, children, etiquette, disabled = false, className = '' }: Props) {
  const [appui, setAppui] = useState(false)
  const minuteur = useRef<number | null>(null)
  const action = useRef(onConfirme)
  action.current = onConfirme

  const arreter = () => {
    if (minuteur.current !== null) window.clearTimeout(minuteur.current)
    minuteur.current = null
    setAppui(false)
  }

  const commencer = () => {
    if (disabled || minuteur.current !== null) return
    setAppui(true)
    minuteur.current = window.setTimeout(() => {
      minuteur.current = null
      setAppui(false)
      navigator.vibrate?.(30)
      action.current()
    }, DUREE_MS)
  }

  useEffect(() => arreter, [])

  const touche = (e: KeyboardEvent<HTMLButtonElement>, bas: boolean) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    if (bas) commencer()
    else arreter()
  }

  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={etiquette}
      title={etiquette ? `${etiquette} : maintenir appuyé` : 'Maintenir appuyé pour confirmer'}
      onPointerDown={(e) => {
        if (e.button === 0) commencer()
      }}
      onPointerUp={arreter}
      onPointerLeave={arreter}
      onPointerCancel={arreter}
      onKeyDown={(e) => touche(e, true)}
      onKeyUp={(e) => touche(e, false)}
      onBlur={arreter}
      onContextMenu={(e) => e.preventDefault()}
      className={`relative select-none overflow-hidden [-webkit-touch-callout:none] [touch-action:manipulation] disabled:opacity-60 ${className}`}
    >
      {/* La barre qui se remplit pendant l'appui. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 origin-left bg-rouge"
        style={{
          transform: `scaleX(${appui ? 1 : 0})`,
          transition: `transform ${appui ? DUREE_MS : 200}ms ${appui ? 'linear' : 'ease-out'}`,
        }}
      />
      <span className="relative flex items-center justify-center gap-1.5">{children}</span>
    </button>
  )
}
