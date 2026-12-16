import { AsYouType, getCountries, getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js'
import { useMemo, useState } from 'react'

export const PAYS_DEPART: CountryCode = 'SN'

/** Tous les pays, nommés en français et triés (Sénégal par défaut). */
function listePays() {
  const noms = new Intl.DisplayNames(['fr'], { type: 'region' })
  return getCountries()
    .map((code) => ({ code, nom: noms.of(code) ?? code, indicatif: getCountryCallingCode(code) }))
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
}

/** Met en forme les chiffres tapés selon le pays : « 771572284 » → « 77 157 22 84 ». */
export function formaterNumero(pays: CountryCode, saisie: string) {
  const chiffres = saisie.replace(/\D/g, '')
  const indicatif = getCountryCallingCode(pays)
  if (!chiffres) return ''
  return new AsYouType().input(`+${indicatif}${chiffres}`).replace(/^\+\d+\s?/, '')
}

/** Le numéro complet enregistré : « +221 77 157 22 84 » (20 caractères au plus). */
export function numeroComplet(pays: CountryCode, saisie: string) {
  const chiffres = saisie.replace(/\D/g, '')
  if (!chiffres) return ''
  const n = parsePhoneNumberFromString(chiffres, pays)
  if (n?.isValid()) {
    const joli = n.formatInternational()
    return joli.length <= 20 ? joli : n.number
  }
  return `+${getCountryCallingCode(pays)} ${formaterNumero(pays, chiffres)}`.slice(0, 20)
}

export function numeroValide(pays: CountryCode, saisie: string) {
  return Boolean(parsePhoneNumberFromString(saisie.replace(/\D/g, ''), pays)?.isValid())
}

type Props = {
  pays: CountryCode
  saisie: string
  onChange: (pays: CountryCode, saisie: string) => void
  champ: string
}

/** Choix du pays (l'indicatif s'affiche tout seul) puis le numéro, mis en forme pendant la saisie. */
export default function Telephone({ pays, saisie, onChange, champ }: Props) {
  const tous = useMemo(listePays, [])
  const [actif, setActif] = useState(false)
  // L'indicatif est écrit DANS la case, devant le numéro (même ligne, même police : parfaitement aligné).
  // Case vide et pas touchée : on affiche seulement « Numéro » en gris.
  const prefixe = `+${getCountryCallingCode(pays)} `
  const affiche = actif || saisie ? prefixe + saisie : ''

  /** Empêche le curseur d'entrer dans l'indicatif. */
  const garderCurseur = (el: HTMLInputElement) => {
    if ((el.selectionStart ?? 0) < prefixe.length) {
      const fin = Math.max(el.selectionEnd ?? 0, prefixe.length)
      el.setSelectionRange(prefixe.length, fin)
    }
  }

  return (
    <>
      <div className="relative">
        <select
          aria-label="Pays"
          value={pays}
          onChange={(e) => {
            const p = e.target.value as CountryCode
            onChange(p, formaterNumero(p, saisie))
          }}
          className={`${champ} cursor-pointer appearance-none pr-12 [color-scheme:dark]`}
        >
          {tous.map((p) => (
            <option key={p.code} value={p.code} className="bg-[#141417] text-white">
              {p.nom} (+{p.indicatif})
            </option>
          ))}
        </select>
        {/* Flèche « ouvrir la liste », bien à l'intérieur de la case. */}
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-white/70"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </div>
      <input
        type="tel"
        inputMode="tel"
        aria-label="Numéro"
        placeholder="Numéro"
        autoComplete="tel-national"
        maxLength={24}
        value={affiche}
        onFocus={(e) => {
          setActif(true)
          const el = e.currentTarget
          requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length))
        }}
        onBlur={() => setActif(false)}
        onSelect={(e) => garderCurseur(e.currentTarget)}
        onChange={(e) => {
          const v = e.target.value
          const p = prefixe.trim()
          const reste = v.startsWith(p) ? v.slice(p.length) : v
          // Numéro collé avec son indicatif (« +33 6 12… ») : on choisit le pays tout seul.
          if (reste.trim().startsWith('+')) {
            const n = parsePhoneNumberFromString(reste.trim())
            if (n?.country) return onChange(n.country, formaterNumero(n.country, n.nationalNumber))
          }
          if (v.startsWith(p)) return onChange(pays, formaterNumero(pays, reste))
          // Indicatif abîmé (effacement) : on le garde tel quel.
          onChange(pays, saisie)
        }}
        className={champ}
      />
    </>
  )
}
