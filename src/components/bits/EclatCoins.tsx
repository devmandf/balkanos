import { useEffect } from 'react'

/**
 * De temps en temps, un éclat de lumière file autour d'un coin d'un cadre (panneaux, boutons).
 * Coin, cadre et sens tirés au hasard ; il glisse puis disparaît. Rien n'est cliquable.
 */

/** Cadres qui peuvent recevoir l'éclat (sauf les boutons Medias / Publier : ils ont déjà leur repère rouge). */
const CIBLES = ':is(.surface, [data-spark], [role="radio"]):not([data-sans-eclat])'
const SVG = 'http://www.w3.org/2000/svg'
/** Couleurs du thème (rouge Balkanos, rose, framboise, violet). */
const COULEURS = ['#ff2d3a', '#ff3d6e', '#ff5c8a', '#d4267a', '#b026ff']
/** Longueur de l'éclat (part du tracé), épaisseur au milieu (px), finesse du dessin. */
const LONGUEUR = 0.34
const EPAISSEUR = 3.6
const POINTS = 32

type Coin = 'hg' | 'hd' | 'bd' | 'bg'

const hasard = (min: number, max: number) => min + Math.random() * (max - min)

/** Le tracé qui longe un bord, tourne dans le coin arrondi, puis longe l'autre bord. */
function trace(coin: Coin, l: number, h: number, r: number, bras: number) {
  const a = EPAISSEUR / 2 // le fuseau reste à l'intérieur du cadre, collé à la bordure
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
    const bras = Math.min(100, b.width * 0.35, b.height * 0.5)
    // Tout le parcours doit être visible : le coin et le bout des deux bras appartiennent au cadre
    // (un cadre à moitié caché par le défilement ou par un autre élément est laissé de côté).
    const gauche = coin === 'hg' || coin === 'bg'
    const haut = coin === 'hg' || coin === 'hd'
    const px = gauche ? b.left + 3 : b.right - 3
    const py = haut ? b.top + 3 : b.bottom - 3
    const loin = r + bras * 1.4 + 4 // l'éclat déborde un peu au-delà du bout des bras
    const qx = gauche ? b.left + loin : b.right - loin
    const qy = haut ? b.top + loin : b.bottom - loin
    if (!visibleEn(el, px, py) || !visibleEn(el, qx, py) || !visibleEn(el, px, qy)) continue
    const d = trace(coin, b.width, b.height, Math.max(1, r - EPAISSEUR / 2), bras)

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
      // Rien ne sort du cadre (ni l'éclat ni son ombre) : on coupe à sa forme arrondie.
      clipPath: `inset(0 round ${style.borderRadius})`,
    })

    // Une couleur du thème, avec une ombre lumineuse de la même couleur.
    const couleur = COULEURS[Math.floor(Math.random() * COULEURS.length)]
    svg.style.filter = `drop-shadow(0 0 3px ${couleur}) drop-shadow(0 0 9px ${couleur}99)`

    // Le tracé sert de rail (invisible) ; l'éclat est une forme pleine en fuseau qui glisse dessus.
    const rail = document.createElementNS(SVG, 'path')
    rail.setAttribute('d', d)
    rail.setAttribute('fill', 'none')
    rail.setAttribute('stroke', 'none')
    const eclat = document.createElementNS(SVG, 'path')
    eclat.setAttribute('fill', couleur)
    svg.append(rail, eclat)
    document.body.appendChild(svg)

    const total = rail.getTotalLength()
    const longueur = total * LONGUEUR
    const debutRail = rail.getPointAtLength(0)
    const finRail = rail.getPointAtLength(total)
    const tangente = (a: { x: number; y: number }, b: { x: number; y: number }) => {
      const n = Math.hypot(b.x - a.x, b.y - a.y) || 1
      return { x: (b.x - a.x) / n, y: (b.y - a.y) / n }
    }
    const tDebut = tangente(debutRail, rail.getPointAtLength(Math.min(1, total)))
    const tFin = tangente(rail.getPointAtLength(Math.max(0, total - 1)), finRail)
    // Point du rail à la distance s (prolongé en ligne droite au-delà des deux bouts).
    const point = (s: number) => {
      if (s < 0) return { x: debutRail.x + tDebut.x * s, y: debutRail.y + tDebut.y * s }
      if (s > total) return { x: finRail.x + tFin.x * (s - total), y: finRail.y + tFin.y * (s - total) }
      const p = rail.getPointAtLength(s)
      return { x: p.x, y: p.y }
    }

    /** Dessine le fuseau centré à la distance c : pointu aux deux bouts, épais au milieu. */
    const dessiner = (c: number) => {
      const gauche: string[] = []
      const droite: string[] = []
      for (let i = 0; i <= POINTS; i++) {
        const u = i / POINTS
        const s = c - longueur / 2 + u * longueur
        const p = point(s)
        const a = point(s - 0.6)
        const b2 = point(s + 0.6)
        const t = tangente(a, b2)
        const demi = (EPAISSEUR / 2) * Math.pow(Math.sin(Math.PI * u), 1.25)
        gauche.push(`${(p.x - t.y * demi).toFixed(2)} ${(p.y + t.x * demi).toFixed(2)}`)
        droite.unshift(`${(p.x + t.y * demi).toFixed(2)} ${(p.y - t.x * demi).toFixed(2)}`)
      }
      eclat.setAttribute('d', `M ${gauche.join(' L ')} L ${droite.join(' L ')} Z`)
    }

    // Sens aléatoire ; on accélère puis ralentit en douceur.
    const sens = Math.random() < 0.5
    const duree = hasard(1500, 2200)
    const depart = -longueur / 2
    const arrivee = total + longueur / 2
    const lisse = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2)
    const t0 = performance.now()
    const image = (maintenant: number) => {
      const x = Math.min(1, (maintenant - t0) / duree)
      const k = lisse(sens ? x : 1 - x)
      dessiner(depart + (arrivee - depart) * k)
      svg.style.opacity = String(Math.min(1, x / 0.2, (1 - x) / 0.2))
      if (x < 1) requestAnimationFrame(image)
      else svg.remove()
    }
    requestAnimationFrame(image)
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
