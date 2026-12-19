import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import AdSlot from './components/AdSlot'
import Footer from './components/Footer'
import Header from './components/Header'
import MediaDetail from './components/MediaDetail'
import Medias from './components/Medias'
import SideNav from './components/SideNav'
import { useMiseAJour } from './lib/miseAJour'
import { useRetour } from './lib/retour'
import ClickSpark from './components/bits/ClickSpark'
import EclatCoins from './components/bits/EclatCoins'
import Noise from './components/bits/Noise'
import Compte from './components/compte/Compte'
import NouveauMotDePasse from './components/compte/NouveauMotDePasse'
import Contact from './components/contact/Contact'
import { DEMO_EN_LOCAL } from './config'
import actusDemo from './data/actus.json'
import videosDemo from './data/videos.json'
import { backend } from './lib/backend'
import { ContexteNavigation, FournisseurSession } from './lib/session'
import type { Media, PubPubliee, Section } from './types'

const TITRES: Record<Section, string> = {
  medias: 'Medias',
  publier: 'Publier un contenu',
  compte: 'Mon compte',
}

/** Contenus de démonstration : uniquement en local (npm run dev). En ligne, la grille démarre vide. */
const AFFICHER_DEMO = import.meta.env.DEV && DEMO_EN_LOCAL

/** Le plus récent en premier. */
const parDate = (a: Media, b: Media) => b.date.localeCompare(a.date)

export default function App() {
  return (
    <FournisseurSession>
      <Site />
    </FournisseurSession>
  )
}

function Site() {
  const [section, setSection] = useState<Section>('medias')
  const [ouvert, setOuvert] = useState<Media | null>(null)
  const [publies, setPublies] = useState<{ medias: Media[]; pub: PubPubliee | null }>({ medias: [], pub: null })
  // Première arrivée sur la page : apparition en cascade (header → nav → cartes → pub → footer).
  const [arrivee, setArrivee] = useState(true)

  // Recharge les contenus publiés. Renvoie la liste à jour (ou null si le réseau a échoué).
  // Si rien n'a changé, la grille n'est pas redessinée.
  const charger = useCallback(async () => {
    try {
      const frais = await backend.contenusPublies()
      setPublies((avant) => (JSON.stringify(avant) === JSON.stringify(frais) ? avant : frais))
      return frais
    } catch {
      return null
    }
  }, [])
  const rafraichir = useCallback(() => void charger(), [charger])

  useEffect(rafraichir, [rafraichir])

  // Toujours à jour, sans F5 : on recharge quand on revient sur l'onglet, et toutes les 60 s
  // tant que la page est visible (une validation par l'admin apparaît donc toute seule).
  useEffect(() => {
    const auRetour = () => {
      if (document.visibilityState === 'visible') rafraichir()
    }
    document.addEventListener('visibilitychange', auRetour)
    window.addEventListener('focus', auRetour)
    const t = window.setInterval(auRetour, 60_000)
    return () => {
      document.removeEventListener('visibilitychange', auRetour)
      window.removeEventListener('focus', auRetour)
      window.clearInterval(t)
    }
  }, [rafraichir])

  // Médias : TOUTES les images et vidéos publiées (8 épinglés en haut, puis les autres par pages).
  const medias = useMemo(
    () =>
      [
        ...publies.medias,
        // Démo locale : les 8 premières actualités de démonstration sont « épinglées ».
        ...(AFFICHER_DEMO ? [...(actusDemo as Media[]).map((m, i) => ({ ...m, epingle: i < 8 })), ...(videosDemo as Media[])] : []),
      ].sort(parDate),
    [publies],
  )

  const aller = useCallback(
    (s: Section) => {
      setOuvert(null)
      setAOuvrir(null)
      setArrivee(false)
      setSection(s)
      if (s === 'medias') rafraichir()
    },
    [rafraichir],
  )

  const fermer = useCallback(() => setOuvert(null), [])
  // Bouton Retour du téléphone : ferme la publication ouverte (au lieu de quitter le site).
  useRetour(ouvert !== null, fermer)
  // Nouvelle version du site publiée : rechargement au retour sur l'onglet, seulement si rien n'est en cours.
  useMiseAJour(section === 'medias' && ouvert === null)

  // Accueil : on remet la page Medias à zéro (recherche, page) et on remonte en haut.
  const [cleAccueil, setCleAccueil] = useState(0)
  const accueil = useCallback(() => {
    setOuvert(null)
    setAOuvrir(null)
    setArrivee(false)
    setSection('medias')
    setCleAccueil((n) => n + 1)
    window.scrollTo({ top: 0, behavior: 'smooth' })
    rafraichir()
  }, [rafraichir])

  // Publication à ouvrir dès que la page Medias est en place (sinon sa carte, qui apparaît après,
  // reprendrait la place de la vue agrandie pendant l'animation).
  const [aOuvrir, setAOuvrir] = useState<Media | null>(null)
  const voirPublication = useCallback(
    async (idDemande: string) => {
      const id = `pub-${idDemande}`
      // On part tout de suite vers la page Medias…
      setOuvert(null)
      setAOuvrir(null)
      setArrivee(false)
      setSection('medias')
      window.scrollTo({ top: 0 })
      // …et on va chercher la liste À JOUR avant d'ouvrir (une validation toute récente y est donc).
      const frais = await charger()
      const m = (frais?.medias ?? medias).find((x) => x.id === id)
      if (m) setAOuvrir(m)
      return !!m
    },
    [charger, medias],
  )
  useEffect(() => {
    if (!aOuvrir || section !== 'medias') return
    const t = window.setTimeout(() => {
      setOuvert(aOuvrir)
      setAOuvrir(null)
    }, 450)
    return () => window.clearTimeout(t)
  }, [aOuvrir, section])

  // Pas de défilement de la page derrière une carte agrandie (mobile).
  // (Page ET corps verrouillés, sans « rebond » : sinon le navigateur du téléphone cache sa barre d'adresse
  //  en faisant glisser la page derrière, et le bas de la publication se décale.)
  useEffect(() => {
    const cibles = [document.documentElement, document.body]
    for (const el of cibles) {
      el.style.overflow = ouvert ? 'hidden' : ''
      el.style.overscrollBehavior = ouvert ? 'none' : ''
    }
    return () => {
      for (const el of cibles) {
        el.style.overflow = ''
        el.style.overscrollBehavior = ''
      }
    }
  }, [ouvert])

  const navigation = useMemo(
    () => ({ section, aller, medias: publies.medias, pub: publies.pub, rafraichir, voirPublication, accueil }),
    [section, aller, publies, rafraichir, voirPublication, accueil],
  )

  const delaiCartes = arrivee ? 0.26 : 0.04

  return (
    <ContexteNavigation.Provider value={navigation}>
      <MotionConfig reducedMotion="user">
        <Noise />
        <ClickSpark />
        <EclatCoins />

        <div className="relative flex min-h-dvh flex-col pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0 fit:h-dvh fit:overflow-hidden">
          {/* Lumière diffuse qui tombe sous le header, comme un projecteur. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-[70dvh] bg-[radial-gradient(58%_62%_at_50%_9%,rgba(255,255,255,0.105),transparent_72%)]"
          />

          <Header />

          {/* Tablette / mobile : la pub passe en bandeau sous le header. */}
          <AdSlot variante="bandeau" delai={0.2} className="z-10 mx-[max(12px,2.5vw)] mt-4 shrink-0 lg:hidden" />

          {/* z-30 : sur mobile, la carte agrandie (plein écran) passe au-dessus du header. */}
          <main className="relative z-30 mx-[max(12px,2.5vw)] my-4 grid flex-1 grid-cols-1 gap-4 md:grid-cols-[64px_minmax(0,1fr)] md:gap-6 lg:grid-cols-[clamp(132px,10.5vw,210px)_minmax(0,1fr)_14vw] lg:gap-[clamp(20px,3.4vw,64px)] xl:grid-cols-[clamp(132px,10.5vw,210px)_minmax(0,1fr)_17vw] fit:my-[3.4dvh] fit:min-h-0">
            <SideNav section={section} onChange={aller} />

            <section aria-label={TITRES[section]} className="relative min-h-[50dvh] min-w-0 fit:min-h-0">
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${section}-${cleAccueil}`}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.28, ease: [0.2, 0.7, 0.2, 1] }}
                  className="fit:h-full"
                >
                  {section === 'medias' && <Medias items={medias} onOuvrir={setOuvert} delaiBase={delaiCartes} inactive={!!ouvert} />}
                  {section === 'publier' && <Contact />}
                  {section === 'compte' && <Compte />}
                </motion.div>
              </AnimatePresence>

              {/* Carte agrandie : elle grandit depuis sa place dans la grille. */}
              <AnimatePresence>{ouvert && <MediaDetail key={ouvert.id} media={ouvert} onFermer={fermer} />}</AnimatePresence>
            </section>

            <AdSlot variante="colonne" delai={arrivee ? 0.75 : 0} className="hidden lg:block" />
          </main>

          <Footer delai={0.85} />
        </div>

        {/* Arrivée par le lien « Mot de passe oublié » : choisir le nouveau mot de passe. */}
        <NouveauMotDePasse />

      </MotionConfig>
    </ContexteNavigation.Provider>
  )
}
