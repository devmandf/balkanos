import { useEffect } from 'react'

/**
 * De temps en temps, un éclat de lumière file autour d'un coin d'un cadre (panneaux, boutons).
 * Coin, cadre et sens tirés au hasard ; il passe vite puis disparaît. Rien n'est cliquable.
 */

const CIBLES = '.surface, [data-spark], [role="radio"]'
const SVG = 'http://www.w3.org/2000/svg'
/** Couleurs du thème (rouge Balkanos, rose, framboise, violet). */
const COULEURS = ['#ff2d3a', '#ff3d6e', '#ff5c8a', '#d4267a', '#b026ff']
/** Longueur de l'éclat (en % du tracé), épaisseur au milieu (px), nombre de couches du fuseau. */
const LONGUEUR = 34
const EPAISSEUR = 3.4
const COUCHES = 9

type Coin = 'hg' | 'hd' | 'bd' | 'bg'

const hasard = (min: number, max: number) => min + Math.random() * (max - min)

/** Le tracé qui longe un bord, tourne dans le coin arrondi, puis longe l'autre bord. */
function trace(coin: Coin, l: number, h: number, r: number, bras: number) {
  const a = 0.5 // sur le trait de la bordure
  const L = l - a
  const H = h - a
  switch (coin) {
    case 'hd':
      return `M ${L - r - bras} ${a} H ${L - r} A ${r} ${r} 0 0 1 ${L} ${a + r} V ${a + r + bras}`
    case 'bd':
      return `M ${L} ${H - r - bras} V ${H - r} A ${r} ${r} 0 0 1 ${L - r} ${H} H ${L - r - bras}`
    case 'bg':
      return `M ${a + r + bras} ${H} H ${a + r} A ${r} ${r} 0 0 1 ${a} ${H - r} V ${H - r - bras}`
    default:
      return `M ${a} ${a + r + bras} V ${a + r} A ${r} ${r} 0 0 1 ${a + r} ${a} H ${a + r + bras}`
  }
}

/** Le cadre est-il bien visible à cet endroit (pas caché par une fenêtre ouverte) ? */
function visibleEn(el: Element, x: number, y: number) {
  if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false
  const dessus = document.elementFromPoint(x, y)
  return !!dessus && (el === dessus || el.contains(dessus))
}

function lancerEclat() {
  const candidats = [...document.querySelectorAll<HTMLElement>(CIBLES)].filter((el) => {
    const b = el.getBoundingClientRect()
    return b.width >= 60 && b.height >= 32 && b.bottom > 0 && b.top < innerHeight && b.right > 0 && b.left < innerWidth
  })
  for (let essai = 0; essai < 6 && candidats.length; essai++) {
    const el = candidats.splice(Math.floor(Math.random() * candidats.length), 1)[0]
    const b = el.getBoundingClientRect()
    const coin = (['hg', 'hd', 'bd', 'bg'] as const)[Math.floor(Math.random() * 4)]
    const style = getComputedStyle(el)
    const rayon = parseFloat(
      { hg: style.borderTopLeftRadius, hd: style.borderTopRightRadius, bd: style.borderBottomRightRadius, bg: style.borderBottomLeftRadius }[coin],
    )
    const r = Math.max(2, Math.min(rayon || 0, b.width / 2, b.height / 2))
    // Un point juste à l'intérieur du coin choisi doit appartenir au cadre.
    const px = coin === 'hg' || coin === 'bg' ? b.left + 3 : b.right - 3
    const py = coin === 'hg' || coin === 'hd' ? b.top + 3 : b.bottom - 3
    if (!visibleEn(el, px, py)) continue

    const bras = Math.min(100, b.width * 0.35, b.height * 0.5)
    const d = trace(coin, b.width, b.height, r - 0.5, bras)

    const svg = document.createElementNS(SVG, 'svg')
    svg.setAttribute('aria-hidden', 'true')
    svg.setAttribute('width', String(b.width))
    svg.setAttribute('height', String(b.height))
    Object.assign(svg.style, {
      position: 'fixed',
      left: `${b.left}px`,
      top: `${b.top}px`,
      overflow: 'visible',
      pointerEvents: 'none',
      zIndex: '40',
    })

    // Une couleur du thème, avec une ombre lumineuse de la même couleur.
    const couleur = COULEURS[Math.floor(Math.random() * COULEURS.length)]
    svg.style.filter = `drop-shadow(0 0 3px ${couleur}) drop-shadow(0 0 9px ${couleur}99)`

    // Forme en fuseau : fine aux deux bouts, épaisse au milieu.
    // Plusieurs traits centrés au même point : plus ils sont épais, plus ils sont courts.
    const sens = Math.random() < 0.5
    const duree = hasard(1500, 2200)
    const options: KeyframeAnimationOptions = { duration: duree, easing: 'cubic-bezier(0.4, 0, 0.3, 1)', fill: 'forwards' }
    for (let k = 1; k <= COUCHES; k++) {
      const longueur = LONGUEUR * Math.sqrt(1 - ((k - 1) / COUCHES) ** 2)
      const p = document.createElementNS(SVG, 'path')
      p.setAttribute('d', d)
      p.setAttribute('pathLength', '100')
      p.setAttribute('fill', 'none')
      p.setAttribute('stroke', couleur)
      p.setAttribute('stroke-width', String((EPAISSEUR * k) / COUCHES))
      p.setAttribute('stroke-linecap', 'butt')
      p.setAttribute('stroke-dasharray', `${longueur} 400`)
      svg.appendChild(p)
      // Le centre du fuseau va d'un bout du tracé à l'autre (ou l'inverse).
      const depart = -LONGUEUR / 2
      const arrivee = 100 + LONGUEUR / 2
      const [c1, c2] = sens ? [depart, arrivee] : [arrivee, depart]
      p.animate([{ strokeDashoffset: -(c1 - longueur / 2) }, { strokeDashoffset: -(c2 - longueur / 2) }], options)
    }
    document.body.appendChild(svg)
    svg
      .animate([{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], options)
      .finished.finally(() => svg.remove())
    return
  }
}

export default function EclatCoins() {
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let minuteur = 0
    const suivant = () => {
      // Pas tout le temps : entre 3 et 9 secondes entre deux éclats.
      minuteur = window.setTimeout(() => {
        if (!document.hidden) lancerEclat()
        suivant()
      }, hasard(3000, 9000))
    }
    suivant()
    return () => clearTimeout(minuteur)
  }, [])
  return null
}
